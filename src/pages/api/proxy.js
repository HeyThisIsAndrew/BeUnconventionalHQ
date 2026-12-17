export const prerender = false;

import { handleImageProxy } from '../../lib/image-proxy.ts';

/* Instagram CDN images only. Every rule lives in src/lib/image-proxy.ts,
   where scripts/image-proxy.test.mjs exercises it with mocked upstreams. */
export async function GET({ request }) {
  return handleImageProxy(request);
}
