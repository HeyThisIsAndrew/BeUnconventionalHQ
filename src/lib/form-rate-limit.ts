/**
 * Per-address rate limiting for the public form actions (SECURITY-001).
 *
 * Backed by a Workers Rate Limiting binding (`FORM_RATE_LIMITER` in
 * wrangler.jsonc), not KV: KV is eventually consistent, so a burst reads the
 * same stale count, and every request would cost a write against the free
 * tier's daily allowance. The binding is local to the edge location and free.
 *
 * Keyed on action + CF-Connecting-IP, so one reader filling in two different
 * forms does not spend one budget. With no binding (`astro dev`) or no client
 * address there is nothing to key on and the request is allowed: this is a
 * brake on scripts, and Turnstile is still the gate.
 *
 * A binding that throws is treated as "allowed" and logged. A limiter outage
 * must not become a signup outage.
 *
 * Plain module, exercised by scripts/human-cookie.test.mjs under node.
 */

export interface RateLimiterLike {
  limit(options: { key: string }): Promise<{ success: boolean }>;
}

export type RateLimitOutcome = 'allowed' | 'limited' | 'skipped';

export async function checkFormRateLimit(
  limiter: RateLimiterLike | undefined | null,
  label: string,
  request: Request,
): Promise<RateLimitOutcome> {
  if (!limiter || typeof limiter.limit !== 'function') return 'skipped';
  const ip = request.headers.get('CF-Connecting-IP');
  if (!ip) return 'skipped';
  try {
    const { success } = await limiter.limit({ key: `${label}:${ip}` });
    return success ? 'allowed' : 'limited';
  } catch (error) {
    console.error(`[actions.${label}] rate limiter failed, allowing:`, error);
    return 'allowed';
  }
}
