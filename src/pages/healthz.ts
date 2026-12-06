import type { APIRoute } from 'astro';
import { sql } from 'drizzle-orm';
import { getDb } from '../lib/db/index.ts';

export const GET: APIRoute = () => {
  try {
    const db = getDb();
    db.get(sql`SELECT 1 AS ok`);
    return new Response(JSON.stringify({ ok: true }), {
      status: 200,
      headers: {
        'Content-Type': 'application/json',
        'Cache-Control': 'no-store',
      },
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Database error';
    console.error(`[healthz] Failed: ${msg}`);
    return new Response(JSON.stringify({ ok: false }), {
      status: 503,
      headers: {
        'Content-Type': 'application/json',
        'Cache-Control': 'no-store',
      },
    });
  }
};
