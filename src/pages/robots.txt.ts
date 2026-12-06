import type { APIRoute } from 'astro';

export const GET: APIRoute = () => {
  const body = ['User-agent: *', 'Disallow: /admin', 'Disallow: /login', ''].join('\n');
  return new Response(body, {
    status: 200,
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
    },
  });
};
