import { getActionContext } from 'astro:actions';
import { defineMiddleware } from 'astro:middleware';
import { isAdminAuthenticated } from './lib/auth.ts';
import { getSiteUrl } from './lib/env.ts';
import { sanitizeNextPath } from './lib/validation.ts';

const UUID_V4_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function getS3Origin(): string {
  const endpoint = process.env.S3_ENDPOINT?.trim();
  if (!endpoint) return '';
  try {
    return new URL(endpoint).origin;
  } catch {
    return '';
  }
}

function buildCspHeader(): string {
  const s3Origin = getS3Origin();
  const imgSrc = s3Origin ? `'self' data: ${s3Origin}` : `'self' data:`;
  const connectSrc = s3Origin ? `'self' ${s3Origin}` : `'self'`;
  return [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    `img-src ${imgSrc}`,
    `connect-src ${connectSrc}`,
    "font-src 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    "base-uri 'self'",
  ].join('; ');
}

function applySecurityHeaders(response: Response): Response {
  const headers = new Headers(response.headers);
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  headers.set('X-Frame-Options', 'DENY');
  headers.set('Content-Security-Policy', buildCspHeader());
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

function isHttpsRequest(request: Request, url: URL): boolean {
  const forwardedProto = request.headers.get('x-forwarded-proto')?.split(',')[0]?.trim();
  if (forwardedProto) return forwardedProto === 'https';
  if (url.protocol === 'https:') return true;
  return getSiteUrl().startsWith('https://');
}

export const onRequest = defineMiddleware(async (context, next) => {
  const { request, url, cookies } = context;
  const pathname = url.pathname;
  const secureCookie = isHttpsRequest(request, url);

  // Admin authentication check
  const isAdmin = await isAdminAuthenticated(context);
  context.locals.isAdmin = isAdmin;

  // Visitor ID cookie (PRD §10)
  const existingVisitorId = cookies.get('visitor_id')?.value;
  if (existingVisitorId && UUID_V4_REGEX.test(existingVisitorId)) {
    context.locals.visitorId = existingVisitorId;
  } else {
    const newVisitorId = crypto.randomUUID();
    context.locals.visitorId = newVisitorId;
    const isPublicOrUnlock =
      pathname === '/' || pathname.startsWith('/r/') || pathname.startsWith('/_actions/unlock');
    if (isPublicOrUnlock) {
      cookies.set('visitor_id', newVisitorId, {
        path: '/',
        httpOnly: true,
        sameSite: 'lax',
        secure: secureCookie,
        maxAge: 60 * 60 * 24 * 365,
      });
    }
  }

  const actionCtx = getActionContext(context);
  const action = actionCtx.action;
  const actionName = action?.name.replace(/\/+$/, '');

  const isAdminRoute = pathname === '/admin' || pathname.startsWith('/admin/');
  const isProtectedAction = Boolean(
    action && actionName !== 'auth.login' && actionName !== 'unlock'
  );

  if ((isAdminRoute || isProtectedAction) && !isAdmin) {
    const wantsJson =
      action?.calledFrom === 'rpc' ||
      request.headers.get('accept')?.includes('application/json') ||
      request.headers.get('content-type')?.includes('application/json');

    if (wantsJson) {
      return applySecurityHeaders(
        new Response(JSON.stringify({ error: 'Unauthorized' }), {
          status: 401,
          headers: { 'Content-Type': 'application/json' },
        })
      );
    }

    const nextPath = sanitizeNextPath(pathname + url.search);
    const loginUrl = `/login?next=${encodeURIComponent(nextPath)}`;
    return applySecurityHeaders(context.redirect(loginUrl, 302));
  }

  // Handle no-JS unlock form POST with PRG redirect (PRD FR-R8)
  if (actionName === 'unlock' && action?.calledFrom === 'form') {
    const result = await action.handler();
    if (!result.error) {
      return applySecurityHeaders(context.redirect(pathname, 303));
    }
    // Rate limit (429): keep 429 status while rendering the page with the error message
    if (result.error.status === 429) {
      actionCtx.setActionResult(action.name, actionCtx.serializeActionResult(result));
      const response = await next();
      return applySecurityHeaders(
        new Response(response.body, {
          status: 429,
          statusText: 'Too Many Requests',
          headers: response.headers,
        })
      );
    }
    // Validation error (400): store flash cookie and PRG redirect back to page
    cookies.set(
      'unlock_flash',
      JSON.stringify({
        message: result.error.message,
        postUrl: context.locals.unlockSubmittedUrl ?? '',
      }),
      {
        path: pathname,
        httpOnly: true,
        sameSite: 'lax',
        secure: secureCookie,
        maxAge: 60,
      }
    );
    return applySecurityHeaders(context.redirect(pathname, 303));
  }

  // Handle login redirect after successful form login
  if (actionName === 'auth.login' && action?.calledFrom === 'form') {
    const result = await action.handler();
    if (!result.error && result.data) {
      const target = sanitizeNextPath(result.data.next);
      return applySecurityHeaders(context.redirect(target, 303));
    }
    actionCtx.setActionResult(action.name, actionCtx.serializeActionResult(result));
    const response = await next();
    const status = result.error?.status === 429 ? 429 : result.error ? 401 : response.status;
    return applySecurityHeaders(
      new Response(response.body, {
        status,
        headers: response.headers,
      })
    );
  }

  // Handle logout redirect
  if (actionName === 'auth.logout' && action?.calledFrom === 'form') {
    await action.handler();
    return applySecurityHeaders(context.redirect('/login', 303));
  }

  const response = await next();
  return applySecurityHeaders(response);
});
