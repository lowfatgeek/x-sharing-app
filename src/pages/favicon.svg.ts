import type { APIRoute } from 'astro';
import { getSettings } from '../lib/db/index.ts';
import { normalizeHexColor } from '../lib/validation.ts';

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export const GET: APIRoute = () => {
  const settings = getSettings();
  const accent = normalizeHexColor(settings.accent_color) ?? '#ff914d';
  const mark = escapeXml((settings.brand_mark || 'R').slice(0, 2));
  const fontSize = mark.length > 1 ? 15 : 19;

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" width="32" height="32">
  <rect width="32" height="32" rx="6" fill="${accent}" />
  <text x="16" y="17" text-anchor="middle" dominant-baseline="central" font-family="system-ui, -apple-system, sans-serif" font-weight="700" font-size="${fontSize}" fill="#080808">${mark}</text>
</svg>`;

  return new Response(svg, {
    status: 200,
    headers: {
      'Content-Type': 'image/svg+xml; charset=utf-8',
      'Cache-Control': 'public, max-age=300',
    },
  });
};
