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
  chose its own value keeps it. /api/* and /_actions/* are never indexed, and
  neither is anything on the site's workers.dev and pages.dev copies (the
  static half of that rule is at the end of public/_headers).
*/
const BASELINE: Record<string, string> = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'X-Frame-Options': 'SAMEORIGIN',
  'Permissions-Policy': 'geolocation=(), camera=(), microphone=()',
  'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
  'Cross-Origin-Opener-Policy': 'same-origin-allow-popups',
};

export function isSiteCopy(hostname: string): boolean {
  return /\.(workers|pages)\.dev$/.test(hostname);
}

export function securityHeadersFor(pathname: string, hostname = ''): Record<string, string> {
  const out = { ...BASELINE };
  if (pathname.startsWith('/api/') || pathname.startsWith('/_actions/') || isSiteCopy(hostname)) out['X-Robots-Tag'] = 'noindex';
  return out;
}

export function applySecurityHeaders(response: Response, pathname: string, hostname = ''): Response {
  const wanted = securityHeadersFor(pathname, hostname);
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

export const onRequest = defineMiddleware(async (context, next) => {
  const response = await next();
  if (context.isPrerendered) return response;
  return applySecurityHeaders(response, context.url.pathname, context.url.hostname);
});
