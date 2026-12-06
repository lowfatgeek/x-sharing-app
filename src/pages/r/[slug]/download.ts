import type { APIRoute } from 'astro';
import {
  getPublishedResourceBySlug,
  getSettings,
  hasVisitorUnlocked,
} from '../../../lib/db/index.ts';
import { getStorage } from '../../../lib/storage.ts';

export const GET: APIRoute = async ({ params, locals, redirect }) => {
  const slug = params.slug ?? '';
  const resource = getPublishedResourceBySlug(slug);

  if (!resource || resource.target_type !== 'file' || !resource.file_key) {
    return redirect(resource ? `/r/${resource.slug}` : '/', 302);
  }

  const visitorId = locals.visitorId;
  if (!visitorId || !hasVisitorUnlocked(resource.id, visitorId)) {
    return redirect(`/r/${resource.slug}`, 302);
  }

  try {
    const signedUrl = await getStorage().createSignedFileDownload(
      resource.file_key,
      resource.file_name || 'download'
    );

    if (!signedUrl) {
      console.error(
        `[download] Stored file missing from storage for resource id=${resource.id}, key="${resource.file_key}"`
      );
      const settings = getSettings();
      const html = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>File unavailable — ${settings.site_name}</title>
  </head>
  <body style="background:#080808;color:#f5f5f2;font-family:sans-serif;padding:48px 20px;max-width:640px;margin:0 auto;">
    <h1 style="font-size:32px;margin:0 0 12px;">This file is unavailable.</h1>
    <p style="color:#a5a5a5;margin:0 0 24px;">The file for this resource could not be found in storage.</p>
    <a href="/r/${resource.slug}" style="color:#ff914d;">Back to resource</a>
  </body>
</html>`;
      return new Response(html, {
        status: 404,
        headers: {
          'Content-Type': 'text/html; charset=utf-8',
          'Cache-Control': 'no-store',
        },
      });
    }

    return new Response(null, {
      status: 302,
      headers: {
        Location: signedUrl,
        'Cache-Control': 'no-store',
      },
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error(`[download] Error generating signed download for resource id=${resource.id}: ${msg}`);
    return new Response('This file is unavailable.', {
      status: 404,
      headers: { 'Content-Type': 'text/plain; charset=utf-8' },
    });
  }
};
