/**
 * The `hq_verified` cookie: proof that this browser passed Turnstile recently.
 *
 * SECURITY-001 (production audit, 2026-12-16). The cookie used to be the bare
 * string `true`, and `requireHuman()` skipped the bot check whenever the
 * cookie EXISTED, so any script sending `Cookie: hq_verified=1` walked past
 * Turnstile on every public form. A cookie that skips a check has to be one
 * the server issued, so it is now `v1.<issuedAt>.<nonce>.<sig>`:
 *
 *   - `sig` is HMAC-SHA256 over the other three parts, domain-separated from
 *     every other HQ signature (newsletter-prefs.ts uses its own DOMAIN).
 *   - It is honoured for at most MAX_AGE_SECONDS from `issuedAt`, whatever
 *     the browser's own Max-Age says, and not from the future.
 *   - Verification uses `crypto.subtle.verify`, which compares in constant
 *     time.
 *
 * With no secret there is no skip at all: every submit runs the invisible
 * challenge, which costs the reader nothing they can see. Never fall back to
 * an unsigned value.
 *
 * Plain module (no astro or cloudflare imports) so scripts/human-cookie.test.mjs
 * exercises it under node.
 */

export const HUMAN_COOKIE = 'hq_verified';
/** One hour. The old cookie lasted a day; an hour still covers a visit. */
export const MAX_AGE_SECONDS = 60 * 60;
/** Clock skew tolerated for an `issuedAt` slightly in the future. */
const FUTURE_SKEW_SECONDS = 60;
const VERSION = 'v1';
const DOMAIN = 'HQ_TURNSTILE_COOKIE_V1';
const encoder = new TextEncoder();

const b64url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const fromB64url = (s: string): Uint8Array<ArrayBuffer> => {
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
};

async function key(secret: string, usage: 'sign' | 'verify'): Promise<CryptoKey> {
  return crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, [usage]);
}

const signedPart = (issuedAt: number, nonce: string) => `${DOMAIN}\n${VERSION}.${issuedAt}.${nonce}`;

/** A fresh cookie value, or null when there is no secret to sign it with. */
export async function signHumanCookie(secret: string | undefined, nowMs = Date.now()): Promise<string | null> {
  if (!secret) return null;
  const issuedAt = Math.floor(nowMs / 1000);
  const nonce = b64url(crypto.getRandomValues(new Uint8Array(12)));
  const sig = new Uint8Array(
    await crypto.subtle.sign('HMAC', await key(secret, 'sign'), encoder.encode(signedPart(issuedAt, nonce))),
  );
  return `${VERSION}.${issuedAt}.${nonce}.${b64url(sig)}`;
}

/** True only for a value this server signed with `secret` in the last MAX_AGE_SECONDS. */
export async function verifyHumanCookie(
  secret: string | undefined,
  value: string | undefined | null,
  nowMs = Date.now(),
): Promise<boolean> {
  if (!secret || typeof value !== 'string' || value.length > 200) return false;
  const parts = value.split('.');
  if (parts.length !== 4) return false;
  const [version, issuedRaw, nonce, sigRaw] = parts;
  if (version !== VERSION || !/^\d{10}$/.test(issuedRaw) || !/^[A-Za-z0-9_-]{16}$/.test(nonce)) return false;
  const issuedAt = Number(issuedRaw);
  const now = Math.floor(nowMs / 1000);
  if (issuedAt > now + FUTURE_SKEW_SECONDS || now - issuedAt > MAX_AGE_SECONDS) return false;
  let sig: Uint8Array<ArrayBuffer>;
  try { sig = fromB64url(sigRaw); } catch { return false; }
  if (sig.length !== 32) return false;
  return crypto.subtle.verify('HMAC', await key(secret, 'verify'), sig, encoder.encode(signedPart(issuedAt, nonce)));
}
