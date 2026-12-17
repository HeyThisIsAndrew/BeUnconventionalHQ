/**
 * The same-origin image relay behind /api/proxy (SECURITY-007, hardened
 * further 2026-12-17). Instagram's CDN refuses wsrv.nl, so card-images.ts
 * routes `*.cdninstagram.com` pictures through here. Nothing else.
 *
 * Whatever comes back is served FROM OUR ORIGIN, which is why every rule
 * below is about not letting it become active content: only raster image
 * types (an SVG can carry script), never a redirect off the allowed host, a
 * size cap, and a response CSP that forbids everything if a browser ever
 * tries to render it as a document.
 *
 * It once relayed GTM, GA, Meta, TikTok and Clarity scripts for Partytown.
 * Partytown is gone and the relay served a stale GTM container: never route
 * scripts through here again. `fetchImpl` exists only for the tests.
 */
export const PROXY_ALLOWED_HOST_SUFFIX = '.cdninstagram.com';
export const PROXY_ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/avif', 'image/gif'];
/** Instagram card images are a few hundred KB; 8 MB is generous. */
export const PROXY_MAX_BYTES = 8 * 1024 * 1024;

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Content-Security-Policy': "default-src 'none'; sandbox",
  'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
};

function deny(status: number, message: string): Response {
  return new Response(message, { status, headers: { 'Content-Type': 'text/plain; charset=utf-8', ...SECURITY_HEADERS } });
}

/** The parsed target if it is one we relay, else the reason it is not. */
export function validateProxyTarget(raw: string | null): { url: URL } | { status: number; message: string } {
  if (!raw) return { status: 400, message: 'Missing target url' };
  let target: URL;
  try {
    target = new URL(raw);
  } catch {
    return { status: 400, message: 'Invalid target url' };
  }
  if (target.protocol !== 'https:') return { status: 403, message: 'Forbidden proxy target' };
  if (target.username || target.password) return { status: 403, message: 'Forbidden proxy target' };
  if (target.port && target.port !== '443') return { status: 403, message: 'Forbidden proxy target' };
  const host = target.hostname.toLowerCase();
  if (!host.endsWith(PROXY_ALLOWED_HOST_SUFFIX) || host === PROXY_ALLOWED_HOST_SUFFIX.slice(1)) {
    return { status: 403, message: 'Forbidden proxy target' };
  }
  return { url: target };
}

/** Pass the body through, failing the stream once it passes the cap. */
function capped(body: ReadableStream<Uint8Array>, max: number): ReadableStream<Uint8Array> {
  let seen = 0;
  return body.pipeThrough(
    new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, controller) {
        seen += chunk.byteLength;
        if (seen > max) controller.error(new Error('proxy response too large'));
        else controller.enqueue(chunk);
      },
    }),
  );
}

export async function handleImageProxy(request: Request, fetchImpl: typeof fetch = fetch): Promise<Response> {
  const self = new URL(request.url);
  const checked = validateProxyTarget(self.searchParams.get('url'));
  if (!('url' in checked)) return deny(checked.status, checked.message);

  let upstream: Response;
  try {
    upstream = await fetchImpl(checked.url.toString(), {
      /* Never follow: a redirect could leave the allowed host. */
      redirect: 'manual',
      headers: {
        'User-Agent': request.headers.get('User-Agent') || 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        Accept: PROXY_ALLOWED_TYPES.join(', '),
      },
    });
  } catch {
    return deny(502, 'Error proxying image');
  }

  if (upstream.status >= 300 && upstream.status < 400) return deny(502, 'Proxy target redirected');
  if (!upstream.ok) return deny(upstream.status === 404 ? 404 : 502, 'Proxy target returned error');

  const type = (upstream.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
  if (!PROXY_ALLOWED_TYPES.includes(type)) return deny(415, 'Proxy target is not a supported image');

  const length = Number(upstream.headers.get('content-length') || '');
  if (Number.isFinite(length) && length > PROXY_MAX_BYTES) return deny(413, 'Proxy target too large');
  if (!upstream.body) return deny(502, 'Proxy target sent no body');

  return new Response(capped(upstream.body, PROXY_MAX_BYTES), {
    status: 200,
    headers: {
      'Content-Type': type,
      'Cache-Control': 'public, max-age=3600',
      'Access-Control-Allow-Origin': self.origin,
      ...SECURITY_HEADERS,
    },
  });
}
