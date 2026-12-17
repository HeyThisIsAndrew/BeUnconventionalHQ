/**
 * /api/proxy (src/lib/image-proxy.ts), against mocked upstreams. Whatever it
 * relays is served from our own origin, so anything that is not a plain
 * raster image from Instagram's CDN must be refused.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { handleImageProxy, validateProxyTarget, PROXY_MAX_BYTES } from '../src/lib/image-proxy.ts';

const IG = 'https://scontent-lax3-1.cdninstagram.com/v/t51/abc.jpg?stp=1';
const req = (target) => new Request(`https://beunconventionalhq.com/api/proxy?url=${encodeURIComponent(target)}`);
const upstream = (body, init = {}) => async () => new Response(body, init);
let calls = 0;
const never = async () => { calls++; throw new Error('fetch must not be called'); };

test('a real Instagram JPEG is relayed with safe headers', async () => {
  const res = await handleImageProxy(req(IG), upstream(new Uint8Array([0xff, 0xd8, 0xff]), { headers: { 'content-type': 'image/jpeg', 'content-length': '3' } }));
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('content-type'), 'image/jpeg');
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
  assert.match(res.headers.get('content-security-policy'), /default-src 'none'; sandbox/);
  assert.equal(res.headers.get('access-control-allow-origin'), 'https://beunconventionalhq.com');
  assert.deepEqual([...new Uint8Array(await res.arrayBuffer())], [0xff, 0xd8, 0xff]);
});

test('targets off the allowlist never reach fetch', async () => {
  for (const bad of [
    'https://evil.com/x.jpg',
    'https://cdninstagram.com/x.jpg',
    'https://evilcdninstagram.com/x.jpg',
    'https://scontent.cdninstagram.com.evil.com/x.jpg',
    'http://scontent.cdninstagram.com/x.jpg',
    'https://user:pw@scontent.cdninstagram.com/x.jpg',
    'https://scontent.cdninstagram.com:8443/x.jpg',
    'javascript:alert(1)',
    'not a url',
  ]) {
    calls = 0;
    const res = await handleImageProxy(req(bad), never);
    assert.ok(res.status === 400 || res.status === 403, `${bad} -> ${res.status}`);
    assert.equal(calls, 0, `${bad} was fetched`);
  }
  assert.equal((await handleImageProxy(new Request('https://beunconventionalhq.com/api/proxy'), never)).status, 400);
  assert.ok('url' in validateProxyTarget('https://scontent.cdninstagram.com:443/x.jpg'), 'the default port is fine');
});

test('SVG, HTML, JavaScript and unknown types are refused (415)', async () => {
  for (const type of ['image/svg+xml', 'text/html', 'application/javascript', 'text/javascript', 'application/octet-stream', '', 'image/x-icon']) {
    const res = await handleImageProxy(req(IG), upstream('<svg onload=alert(1)>', { headers: { 'content-type': type } }));
    assert.equal(res.status, 415, `${type || '(none)'} was relayed`);
  }
  const ok = await handleImageProxy(req(IG), upstream('x', { headers: { 'content-type': 'IMAGE/WEBP; charset=binary' } }));
  assert.equal(ok.status, 200, 'type matching ignores case and parameters');
  assert.equal(ok.headers.get('content-type'), 'image/webp');
});

test('redirects are never followed, and fetch is told not to', async () => {
  let seen;
  const res = await handleImageProxy(req(IG), async (_u, init) => { seen = init; return new Response(null, { status: 302, headers: { location: 'https://evil.com/' } }); });
  assert.equal(seen.redirect, 'manual');
  assert.equal(res.status, 502);
});

test('oversized responses are refused, by header or by streamed size', async () => {
  const declared = await handleImageProxy(req(IG), upstream('x', { headers: { 'content-type': 'image/png', 'content-length': String(PROXY_MAX_BYTES + 1) } }));
  assert.equal(declared.status, 413);
  const big = new Uint8Array(PROXY_MAX_BYTES + 10);
  const streamed = await handleImageProxy(req(IG), upstream(new ReadableStream({ start(c) { c.enqueue(big); c.close(); } }), { headers: { 'content-type': 'image/png' } }));
  assert.equal(streamed.status, 200, 'headers are sent before the body is read');
  await assert.rejects(streamed.arrayBuffer(), /too large/);
});

test('upstream failures become plain errors, never relayed bodies', async () => {
  assert.equal((await handleImageProxy(req(IG), upstream('gone', { status: 404 }))).status, 404);
  assert.equal((await handleImageProxy(req(IG), upstream('rate limited', { status: 429 }))).status, 502);
  assert.equal((await handleImageProxy(req(IG), async () => { throw new TypeError('network'); })).status, 502);
});
