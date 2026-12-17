import { defineMiddleware } from 'astro:middleware';

/*
  SECURITY-004 (audit 2026-12-16): public/_headers is applied by Cloudflare's
  static asset layer, so it never touches a response the Worker renders: the
  /api/* routes, Astro actions, /fyc, /img/yt and any on-demand page went out
  without nosniff, a referrer policy, frame protection or HSTS. This stamps
  the same baseline on those responses. Prerendered pages pass through here
  only at build time, where headers are discarded, so static pages are
  untouched: their headers stay in _headers.

  Only headers a response does not already set are added, so a route that
  chose its own value keeps it. /api/* and /_actions/* are never indexed.
*/
const BASELINE: Record<string, string> = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'X-Frame-Options': 'SAMEORIGIN',
  'Permissions-Policy': 'geolocation=(), camera=(), microphone=()',
  'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
};

export function securityHeadersFor(pathname: string): Record<string, string> {
  const out = { ...BASELINE };
  if (pathname.startsWith('/api/') || pathname.startsWith('/_actions/')) out['X-Robots-Tag'] = 'noindex';
  return out;
}

export function applySecurityHeaders(response: Response, pathname: string): Response {
  const wanted = securityHeadersFor(pathname);
  try {
    for (const [name, value] of Object.entries(wanted)) {
      if (!response.headers.has(name)) response.headers.set(name, value);
    }
    return response;
  } catch {
    /* Immutable headers (a fetched or redirect Response): copy, then stamp. */
    const copy = new Response(response.body, response);
    for (const [name, value] of Object.entries(wanted)) {
      if (!copy.headers.has(name)) copy.headers.set(name, value);
    }
    return copy;
  }
}

/** SEO-002: an event's overflow coverage page exists only when the event has
    more than the page shows. Its URL for any other event answers ONE 301 to
    the event, never a 404. Only a request that found no page gets here: a
    built overflow page is a static asset and is served before the Worker. */
export const EVENT_COVERAGE_PATH = /^\/events\/([a-z0-9-]+)\/coverage\/?$/;

export const onRequest = defineMiddleware(async (context, next) => {
  const response = await next();
  const orphan = response.status === 404 ? EVENT_COVERAGE_PATH.exec(context.url.pathname) : null;
  if (orphan) {
    return applySecurityHeaders(
      new Response(null, { status: 301, headers: { Location: `/events/${orphan[1]}`, 'Cache-Control': 'public, max-age=3600' } }),
      context.url.pathname,
    );
  }
  if (context.isPrerendered) return response;
  return applySecurityHeaders(response, context.url.pathname);
});
