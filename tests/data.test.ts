import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  createDbHandle,
  createResource,
  deleteResource,
  getPublishedResourceBySlug,
  getResourceById,
  getResourcesWithPostUrls,
  getSettings,
  getUnlockCount,
  hasVisitorUnlocked,
  incrementResourceViews,
  listAdminResources,
  listPublishedResources,
  recordUnlock,
  setResourceStatus,
  updateResource,
  updateSettings,
  type DbHandle,
} from '../src/lib/db/index.ts';
import { validatePostUrl } from '../src/lib/validation.ts';

describe('database layer', () => {
  let tmpDir: string;
  let handle: DbHandle;

  beforeEach(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'x-share-db-'));
    handle = await createDbHandle({
      dbPath: path.join(tmpDir, 'app.db'),
      backupsDir: path.join(tmpDir, 'backups'),
    });
  });

  afterEach(() => {
    handle.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('initializes default settings row', () => {
    const s = getSettings(handle.db);
    expect(s.site_name).toBe('Resources');
    expect(s.brand_mark).toBe('R');
    expect(s.accent_color).toBe('#ff914d');
    expect(s.x_handle).toBe('');
  });

  it('creates, publishes, updates, unpublishes, and hides drafts from public queries', () => {
    const draft = createResource(
      {
        slug: 'brush-pack',
        status: 'draft',
        title: 'Brush Pack',
        tagline: '40 ink brushes',
        description: 'Great brushes',
        cover_image: 'images/cover.png',
        post_url: 'https://x.com/creator/status/111',
        format_label: 'ZIP',
        size_label: '12 MB',
        price_label: 'Free',
        target_type: 'link',
        target_url: 'https://example.com/pack',
        file_key: '',
        file_name: '',
        file_size: null,
        button_label: '',
        target_note: 'No signup needed',
        contents_heading: '',
        contents: [{ title: 'Brushes', description: '40 files' }],
        preview_image: '',
        preview_caption: '',
        note_title: '',
        note_body: '',
      },
      handle.db,
      1000
    );

    expect(draft.published_at).toBeNull();
    expect(listPublishedResources(handle.db)).toHaveLength(0);
    expect(getPublishedResourceBySlug('brush-pack', handle.db)).toBeUndefined();

    const published = setResourceStatus(draft.id, 'published', handle.db, 2000)!;
    expect(published.status).toBe('published');
    expect(published.published_at).toBe(2000);
    expect(listPublishedResources(handle.db)).toHaveLength(1);
    expect(getPublishedResourceBySlug('brush-pack', handle.db)?.title).toBe('Brush Pack');

    const updated = updateResource(
      draft.id,
      {
        ...published,
        title: 'Brush Pack Pro',
        contents: published.contents,
      },
      handle.db,
      3000
    )!;
    expect(updated.title).toBe('Brush Pack Pro');
    expect(updated.published_at).toBe(2000);

    const unpublished = setResourceStatus(draft.id, 'draft', handle.db, 4000)!;
    expect(unpublished.status).toBe('draft');
    expect(unpublished.published_at).toBe(2000);
    expect(listPublishedResources(handle.db)).toHaveLength(0);
    expect(getPublishedResourceBySlug('brush-pack', handle.db)).toBeUndefined();
  });

  it('auto-fills size_label for file resources and tracks unique unlocks & views', () => {
    const fileRes = createResource(
      {
        slug: 'template-zip',
        status: 'published',
        title: 'Template ZIP',
        tagline: 'Ready to use',
        description: 'Full archive',
        cover_image: 'images/c.jpg',
        post_url: 'https://x.com/creator/status/222',
        format_label: 'ZIP archive',
        size_label: 'manual ignored',
        price_label: 'Free',
        target_type: 'file',
        target_url: 'https://should-be-cleared.example.com',
        file_key: 'files/abc/template.zip',
        file_name: 'template.zip',
        file_size: 24746393,
        button_label: '',
        target_note: 'ignored note',
        contents_heading: '',
        contents: [],
        preview_image: '',
        preview_caption: '',
        note_title: '',
        note_body: '',
      },
      handle.db,
      1000
    );

    expect(fileRes.size_label).toBe('23.6 MB');
    expect(fileRes.target_url).toBe('');
    expect(fileRes.target_note).toBe('');

    incrementResourceViews(fileRes.id, handle.db);
    incrementResourceViews(fileRes.id, handle.db);

    recordUnlock(fileRes.id, 'visitor-1', handle.db);
    recordUnlock(fileRes.id, 'visitor-1', handle.db);
    recordUnlock(fileRes.id, 'visitor-2', handle.db);

    expect(hasVisitorUnlocked(fileRes.id, 'visitor-1', handle.db)).toBe(true);
    expect(hasVisitorUnlocked(fileRes.id, 'visitor-3', handle.db)).toBe(false);
    expect(getUnlockCount(fileRes.id, handle.db)).toBe(2);

    const adminList = listAdminResources(handle.db);
    expect(adminList[0].views).toBe(2);
    expect(adminList[0].unlocks).toBe(2);

    const deleted = deleteResource(fileRes.id, handle.db);
    expect(deleted?.file_key).toBe('files/abc/template.zip');
    expect(getResourceById(fileRes.id, handle.db)).toBeUndefined();
    expect(getUnlockCount(fileRes.id, handle.db)).toBe(0);
  });

  it('supports checking FR-A14 X handle consistency against stored post URLs', () => {
    updateSettings(
      {
        site_name: 'Kit',
        brand_mark: 'K',
        accent_color: '#ff914d',
        x_handle: 'oldhandle',
        gallery_intro: '',
      },
      handle.db
    );

    createResource(
      {
        slug: 'one',
        status: 'published',
        title: 'One',
        tagline: 'Tag',
        description: 'Desc',
        cover_image: 'images/1.png',
        post_url: 'https://x.com/oldhandle/status/999',
        format_label: '',
        size_label: '',
        price_label: '',
        target_type: 'link',
        target_url: 'https://example.com',
        file_key: '',
        file_name: '',
        file_size: null,
        button_label: '',
        target_note: '',
        contents_heading: '',
        contents: [],
        preview_image: '',
        preview_caption: '',
        note_title: '',
        note_body: '',
      },
      handle.db
    );

    const rows = getResourcesWithPostUrls(handle.db);
    const mismatches = rows.filter((r) => !validatePostUrl(r.post_url, 'newhandle').valid);
    expect(mismatches).toHaveLength(1);
    expect(mismatches[0].title).toBe('One');
  });
});
