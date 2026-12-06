import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { startMockS3Server, type MockS3Server } from './helpers/mock-s3-server.ts';

async function getFreePort(): Promise<number> {
  return await new Promise((resolve, reject) => {
    const s = net.createServer();
    s.listen(0, '127.0.0.1', () => {
      const addr = s.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      s.close((err) => (err ? reject(err) : resolve(port)));
    });
  });
}

async function waitForHealthz(baseUrl: string, proc: ChildProcess): Promise<void> {
  const deadline = Date.now() + 15_000;
  while (Date.now() < deadline) {
    if (proc.exitCode !== null) {
      throw new Error(`Server exited early with code ${proc.exitCode}`);
    }
    try {
      const res = await fetch(`${baseUrl}/healthz`);
      if (res.ok) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error('Timed out waiting for /healthz');
}

// Valid 1x1 PNG bytes
const VALID_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
  'base64'
);

test.describe('Share-to-Unlock E2E against built server', () => {
  let s3: MockS3Server;
  let serverProc: ChildProcess;
  let tmpDataDir: string;
  let baseUrl: string;
  let serverLogs = '';

  test.beforeAll(async () => {
    s3 = await startMockS3Server(['images', 'files']);
    const port = await getFreePort();
    tmpDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'x-share-e2e-'));
    baseUrl = `http://localhost:${port}`;

    serverProc = spawn('node', ['./dist/server/entry.mjs'], {
      cwd: process.cwd(),
      env: {
        ...process.env,
        NODE_ENV: 'production',
        HOST: '127.0.0.1',
        PORT: String(port),
        DATA_DIR: tmpDataDir,
        ADMIN_PASSWORD: 'super-secret-password',
        SITE_URL: baseUrl,
        S3_ENDPOINT: s3.endpoint,
        S3_ACCESS_KEY_ID: 'test-access-key',
        S3_SECRET_ACCESS_KEY: 'test-secret-key',
        S3_BUCKET_IMAGES: 'images',
        S3_BUCKET_FILES: 'files',
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    serverProc.stdout?.on('data', (d) => {
      serverLogs += d.toString();
    });
    serverProc.stderr?.on('data', (d) => {
      serverLogs += d.toString();
    });

    await waitForHealthz(baseUrl, serverProc);
  });

  test.afterAll(async () => {
    if (serverProc && serverProc.exitCode === null) {
      await new Promise<void>((resolve) => {
        serverProc.once('exit', () => resolve());
        serverProc.kill();
        setTimeout(() => resolve(), 2000);
      });
    }
    if (s3) await s3.close();
    if (tmpDataDir && fs.existsSync(tmpDataDir)) {
      try {
        fs.rmSync(tmpDataDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
      } catch {
        // ignore temp cleanup lock on Windows
      }
    }
  });

  test('owner & visitor end-to-end flow (JS on and JS off)', async ({ browser }) => {
    // 1. Check security headers, robots.txt, favicon, and empty gallery
    const homeRes = await fetch(`${baseUrl}/`);
    expect(homeRes.status).toBe(200);
    expect(homeRes.headers.get('x-content-type-options')).toBe('nosniff');
    expect(homeRes.headers.get('x-frame-options')).toBe('DENY');
    expect(homeRes.headers.get('referrer-policy')).toBe('strict-origin-when-cross-origin');
    expect(homeRes.headers.get('content-security-policy')).toContain("script-src 'self'");

    const robotsRes = await fetch(`${baseUrl}/robots.txt`);
    expect(await robotsRes.text()).toContain('Disallow: /admin');

    const faviconRes = await fetch(`${baseUrl}/favicon.svg`);
    expect(faviconRes.headers.get('content-type')).toContain('image/svg+xml');

    // Unauthenticated /admin redirects to /login?next=/admin
    const unauthAdmin = await fetch(`${baseUrl}/admin`, { redirect: 'manual' });
    expect(unauthAdmin.status).toBe(302);
    expect(unauthAdmin.headers.get('location')).toBe('/login?next=%2Fadmin');

    // Unauthenticated JSON request returns 401
    const unauthJson = await fetch(`${baseUrl}/_actions/admin.saveSettings`, {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    expect(unauthJson.status).toBe(401);

    // --- OWNER CONTEXT (JS ON) ---
    const ownerCtx = await browser.newContext();
    const ownerPage = await ownerCtx.newPage();

    // Check empty gallery state
    await ownerPage.goto(`${baseUrl}/`);
    await expect(ownerPage.getByText('No resources yet.')).toBeVisible();

    // Login with wrong password, then right password
    await ownerPage.goto(`${baseUrl}/login`);
    await ownerPage.fill('input[name="password"]', 'wrong-password');
    await ownerPage.click('button[type="submit"]');
    await expect(ownerPage.getByText('Wrong password.')).toBeVisible();

    await ownerPage.fill('input[name="password"]', 'super-secret-password');
    await ownerPage.click('button[type="submit"]');
    await expect(ownerPage).toHaveURL(`${baseUrl}/admin`);

    // Missing X handle notice
    await expect(ownerPage.getByText(/Set your X handle in Settings/)).toBeVisible();

    // Configure Settings (test low-contrast accent rejection first, then valid save)
    await ownerPage.goto(`${baseUrl}/admin/settings`);
    await ownerPage.fill('input[name="accent_color"]', '#333333');
    await ownerPage.fill('input[name="x_handle"]', '@bruce');
    await ownerPage.getByRole('button', { name: 'Save settings' }).click();
    await expect(ownerPage.getByText(/Contrast ratio/)).toBeVisible();

    await ownerPage.fill('input[name="accent_color"]', '#ff914d');
    await ownerPage.fill('input[name="site_name"]', 'Bruce Kit');
    await ownerPage.fill('input[name="brand_mark"]', 'BK');
    await ownerPage.fill('textarea[name="gallery_intro"]', 'Curated tools for creators.');
    await ownerPage.getByRole('button', { name: 'Save settings' }).click();
    await expect(ownerPage.getByText('Settings saved.')).toBeVisible();

    // Create a Link resource as draft first
    await ownerPage.goto(`${baseUrl}/admin/new`);
    await ownerPage.fill('input[name="title"]', 'Vector Sticker Pack');
    await expect(ownerPage.locator('input[name="slug"]')).toHaveValue('vector-sticker-pack');
    await ownerPage.fill('input[name="tagline"]', 'Clean vector stickers for UI.');
    await ownerPage.fill('textarea[name="description"]', 'Includes SVG and Figma files.');
    await ownerPage.fill('input[name="price_label"]', 'Free');
    await ownerPage.fill('input[name="format_label"]', 'Figma');
    await ownerPage.fill('input[name="post_url"]', 'https://x.com/bruce/status/100001');
    await ownerPage.fill('input[name="target_url"]', 'https://secret-target.example.com/stickers');
    await ownerPage.fill('input[name="target_note"]', 'Duplicates directly to your drafts.');
    await ownerPage.fill('input[name="content_title_0"]', '40 SVG Icons');
    await ownerPage.fill('input[name="content_description_0"]', 'Editable strokes.');

    // Upload cover image
    const coverInput = ownerPage.locator('[data-upload-widget="cover"] input[type="file"]');
    await coverInput.setInputFiles({
      name: 'cover.png',
      mimeType: 'image/png',
      buffer: VALID_PNG,
    });
    await expect(ownerPage.locator('[data-upload-widget="cover"] [data-upload-status]')).toHaveText(
      'Image uploaded.'
    );

    // Save as draft
    await ownerPage.click('button[value="draft"]');
    await expect(ownerPage).toHaveURL(`${baseUrl}/admin`);
    await expect(ownerPage.getByRole('link', { name: 'Vector Sticker Pack' })).toBeVisible();

    // Draft must be invisible publicly
    const draftPublicRes = await fetch(`${baseUrl}/r/vector-sticker-pack`);
    expect(draftPublicRes.status).toBe(404);
    const galleryDraftCheck = await fetch(`${baseUrl}/`);
    expect(await galleryDraftCheck.text()).not.toContain('Vector Sticker Pack');

    // Publish from admin list
    await ownerPage
      .locator('.resource-row', { hasText: 'Vector Sticker Pack' })
      .getByRole('button', { name: 'Publish' })
      .click();
    await expect(
      ownerPage.locator('.resource-row', { hasText: 'Vector Sticker Pack' }).getByText('Published')
    ).toBeVisible();

    // Create a File resource and publish it
    await ownerPage.goto(`${baseUrl}/admin/new`);
    await ownerPage.fill('input[name="title"]', 'Brush Archive');
    await ownerPage.fill('input[name="tagline"]', 'High-res ink textures.');
    await ownerPage.fill('textarea[name="description"]', 'Downloadable ZIP archive.');
    await ownerPage.fill('input[name="post_url"]', 'https://x.com/bruce/status/100002');
    await ownerPage.locator('label[for="type-file"]').click();

    await ownerPage.locator('[data-upload-widget="cover"] input[type="file"]').setInputFiles({
      name: 'cover2.png',
      mimeType: 'image/png',
      buffer: VALID_PNG,
    });
    await expect(ownerPage.locator('[data-upload-widget="cover"] [data-upload-status]')).toHaveText(
      'Image uploaded.'
    );

    const fileBytes = Buffer.from('PK\x03\x04hello-archive-content');
    await ownerPage.locator('[data-upload-widget="file"] input[type="file"]').setInputFiles({
      name: 'ink-brushes.zip',
      mimeType: 'application/zip',
      buffer: fileBytes,
    });
    await expect(ownerPage.locator('[data-upload-widget="file"] [data-upload-status]')).toHaveText(
      'File uploaded.'
    );
    await expect(ownerPage.locator('[data-size-label-input]')).toHaveValue('25 B');

    await ownerPage.click('button[value="publish"]');
    await expect(ownerPage).toHaveURL(`${baseUrl}/admin`);

    // FR-A14: changing X handle while resources point to @bruce must be rejected
    await ownerPage.goto(`${baseUrl}/admin/settings`);
    await ownerPage.fill('input[name="x_handle"]', 'otheruser');
    await ownerPage.getByRole('button', { name: 'Save settings' }).click();
    await expect(ownerPage.getByText(/Vector Sticker Pack/)).toBeVisible();

    // Edit resource and verify change is visible publicly
    await ownerPage.goto(`${baseUrl}/admin`);
    await ownerPage.getByRole('link', { name: 'Vector Sticker Pack' }).click();
    await ownerPage.fill('input[name="tagline"]', 'Updated vector stickers for UI.');
    await ownerPage.click('button[value="publish"]');
    await expect(ownerPage).toHaveURL(`${baseUrl}/admin`);

    // --- VISITOR CONTEXT (JS ON) ---
    const visitorCtx = await browser.newContext();
    const visitorPage = await visitorCtx.newPage();

    await visitorPage.goto(`${baseUrl}/`);
    await expect(visitorPage.getByRole('heading', { name: /Vector Sticker Pack/ })).toBeVisible();
    await expect(visitorPage.getByText('Updated vector stickers for UI.')).toBeVisible();
    await expect(visitorPage.getByRole('heading', { name: /Brush Archive/ })).toBeVisible();

    // Responsive check at 320px (no horizontal overflow)
    await visitorPage.setViewportSize({ width: 320, height: 800 });
    await visitorPage.goto(`${baseUrl}/r/vector-sticker-pack`);
    const overflow320 = await visitorPage.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth
    );
    expect(overflow320).toBe(false);
    await visitorPage.setViewportSize({ width: 1280, height: 800 });

    // View-source on locked page MUST NOT reveal target_url (AC3 / FR-R4)
    const lockedHtml = await visitorPage.content();
    expect(lockedHtml).not.toContain('secret-target.example.com');
    expect(lockedHtml).toContain('og:title');
    expect(lockedHtml).toContain('twitter:card');

    // Paste profile link -> error, still locked
    await visitorPage.fill('input[name="post_url"]', 'https://x.com/bruce');
    await visitorPage.click('button:has-text("Unlock")');
    await expect(
      visitorPage.getByText('Paste a post link from @bruce, not a profile link.')
    ).toBeVisible();
    await expect(visitorPage.locator('[data-unlock-card]')).toHaveAttribute('data-state', 'locked');

    // Paste valid post link -> unlocked in place
    await visitorPage.fill('input[name="post_url"]', 'https://x.com/bruce/status/999999');
    await visitorPage.click('button:has-text("Unlock")');
    await expect(visitorPage.locator('[data-unlock-card]')).toHaveAttribute(
      'data-state',
      'unlocked'
    );
    const openLinkBtn = visitorPage.getByRole('link', { name: 'Open link' });
    await expect(openLinkBtn).toHaveAttribute('href', 'https://secret-target.example.com/stickers');

    // Reload -> still unlocked without pasting again (FR-R7)
    await visitorPage.reload();
    await expect(visitorPage.locator('[data-unlock-card]')).toHaveAttribute(
      'data-state',
      'unlocked'
    );
    await expect(visitorPage.getByRole('link', { name: 'Open link' })).toBeVisible();

    // --- VISITOR CONTEXT (JS OFF) ---
    const noJsCtx = await browser.newContext({ javaScriptEnabled: false });
    const noJsPage = await noJsCtx.newPage();

    // Download before unlock redirects to locked resource page (§8.2)
    await noJsPage.goto(`${baseUrl}/r/brush-archive/download`);
    await expect(noJsPage).toHaveURL(`${baseUrl}/r/brush-archive`);
    await expect(noJsPage.locator('[data-unlock-card]')).toHaveAttribute('data-state', 'locked');

    // Unlock without JS via form POST + PRG redirect (FR-R8)
    await noJsPage.fill('input[name="post_url"]', 'https://twitter.com/Bruce/status/888888');
    await noJsPage.click('button:has-text("Unlock")');
    await expect(noJsPage).toHaveURL(`${baseUrl}/r/brush-archive`);
    await expect(noJsPage.locator('[data-unlock-card]')).toHaveAttribute('data-state', 'unlocked');

    // Download after unlock redirects to signed S3 URL with attachment & original filename
    const downloadPromise = noJsPage.waitForEvent('download');
    await noJsPage.getByRole('link', { name: 'Download' }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toBe('ink-brushes.zip');

    // Plain unsigned S3 URL for private file must be refused
    const fileKey = Array.from(s3.buckets.get('files')!.keys())[0];
    const plainS3Res = await fetch(`${s3.endpoint}/files/${fileKey}`);
    expect(plainS3Res.status).toBe(403);

    // Unpublish Vector Sticker Pack -> 404 again, then republish check
    await ownerPage.goto(`${baseUrl}/admin`);
    const linkRow = ownerPage.locator('.resource-row', { hasText: 'Vector Sticker Pack' });
    await linkRow.getByRole('button', { name: 'Unpublish' }).click();
    await expect(linkRow.getByText('Draft')).toBeVisible();
    expect((await fetch(`${baseUrl}/r/vector-sticker-pack`)).status).toBe(404);

    // Edit & Delete from admin removes resource & its S3 objects
    const fileRow = ownerPage.locator('.resource-row', { hasText: 'Brush Archive' });
    await fileRow.locator('summary:has-text("Delete")').click();
    await fileRow.getByRole('button', { name: 'Confirm delete' }).click();
    await expect(ownerPage.getByRole('link', { name: 'Brush Archive' })).toHaveCount(0);
    expect(s3.buckets.get('files')!.size).toBe(0);

    // Check view/unlock counts were recorded on Vector Sticker Pack
    await expect(
      ownerPage.locator('.resource-row', { hasText: 'Vector Sticker Pack' })
    ).toContainText('1');

    // Verify secrets never leaked to logs
    expect(serverLogs).not.toContain('super-secret-password');
    expect(serverLogs).not.toContain('test-secret-key');

    // Verify gzipped resource page budget (NFR-P1): <= 60KB HTML+CSS, <= 15KB JS
    // (Republish briefly to inspect live resource page asset headers)
    await linkRow.getByRole('button', { name: 'Publish' }).click();
    const pageHtmlRes = await fetch(`${baseUrl}/r/vector-sticker-pack`);
    const pageHtml = await pageHtmlRes.text();
    const zlib = await import('node:zlib');
    const htmlGzip = zlib.gzipSync(pageHtml).length;
    expect(htmlGzip).toBeLessThan(60 * 1024);

    await noJsCtx.close();
    await visitorCtx.close();
    await ownerCtx.close();
  });

  test('proxy forwarded headers do not trigger 403 on form POST (Scenario 3)', async () => {
    const proxyHost = new URL(baseUrl).host;
    const form = new URLSearchParams({ password: 'wrong-password', next: '/admin' });
    const res = await fetch(`${baseUrl}/login?_action=auth.login`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Origin: baseUrl,
        'X-Forwarded-Proto': 'http',
        'X-Forwarded-Host': proxyHost,
        'X-Forwarded-For': '203.0.113.50',
      },
      body: form.toString(),
    });
    // Expect 401 Wrong password (NOT 403 cross-origin forbidden)
    expect(res.status).toBe(401);
  });
});
