/*
  SECURITY-001 (production audit, 2026-12-16): the Turnstile skip cookie and
  the form rate limiter, exercised for real under node.

  The old cookie was the bare string `true`, and requireHuman() skipped the
  bot check whenever the cookie existed, so `Cookie: hq_verified=1` walked
  past Turnstile on every public form. These checks prove a forged, tampered,
  expired, future-dated or foreign-key cookie is refused.
*/
import assert from 'node:assert/strict';
import { signHumanCookie, verifyHumanCookie, MAX_AGE_SECONDS } from '../src/lib/human-cookie.ts';
import { checkFormRateLimit } from '../src/lib/form-rate-limit.ts';

let failures = 0;
async function check(name, fn) {
  try { await fn(); console.log(`  ok  ${name}`); }
  catch (error) { failures += 1; console.error(`  FAIL  ${name}\n        ${error.message}`); }
}

const SECRET = 'test-secret-a-long-random-string';
const NOW = Date.UTC(2026, 11, 16, 20, 0, 0);

console.log('\nhuman-cookie: only a cookie this server signed skips the challenge');

await check('a freshly signed cookie verifies', async () => {
  const value = await signHumanCookie(SECRET, NOW);
  assert.ok(value);
  assert.equal(await verifyHumanCookie(SECRET, value, NOW), true);
});

await check('the forged values from the audit are refused', async () => {
  for (const forged of ['1', 'true', 'yes', '', 'v1', 'v1.1.1.1']) {
    assert.equal(await verifyHumanCookie(SECRET, forged, NOW), false, `accepted "${forged}"`);
  }
  assert.equal(await verifyHumanCookie(SECRET, undefined, NOW), false);
});

await check('a tampered timestamp, nonce or signature is refused', async () => {
  const value = await signHumanCookie(SECRET, NOW);
  const [v, ts, nonce, sig] = value.split('.');
  const flip = (s) => (s[0] === 'A' ? 'B' : 'A') + s.slice(1);
  assert.equal(await verifyHumanCookie(SECRET, [v, String(Number(ts) + 1), nonce, sig].join('.'), NOW), false);
  assert.equal(await verifyHumanCookie(SECRET, [v, ts, flip(nonce), sig].join('.'), NOW), false);
  assert.equal(await verifyHumanCookie(SECRET, [v, ts, nonce, flip(sig)].join('.'), NOW), false);
});

await check('a cookie signed with another key is refused', async () => {
  const value = await signHumanCookie('some-other-secret', NOW);
  assert.equal(await verifyHumanCookie(SECRET, value, NOW), false);
});

await check(`it expires after ${MAX_AGE_SECONDS}s, whatever the browser keeps`, async () => {
  const value = await signHumanCookie(SECRET, NOW);
  assert.equal(await verifyHumanCookie(SECRET, value, NOW + MAX_AGE_SECONDS * 1000), true);
  assert.equal(await verifyHumanCookie(SECRET, value, NOW + (MAX_AGE_SECONDS + 1) * 1000), false);
});

await check('a cookie dated in the future is refused', async () => {
  const value = await signHumanCookie(SECRET, NOW + 10 * 60 * 1000);
  assert.equal(await verifyHumanCookie(SECRET, value, NOW), false);
});

await check('with no secret nothing is signed and nothing skips', async () => {
  assert.equal(await signHumanCookie(undefined, NOW), null);
  assert.equal(await signHumanCookie('', NOW), null);
  const value = await signHumanCookie(SECRET, NOW);
  assert.equal(await verifyHumanCookie(undefined, value, NOW), false);
});

await check('two cookies signed in the same second differ (nonce)', async () => {
  assert.notEqual(await signHumanCookie(SECRET, NOW), await signHumanCookie(SECRET, NOW));
});

console.log('\nform-rate-limit: 429 after the budget, fail open on an outage');

const req = (ip) => new Request('https://example.test/_actions/subscribe', { method: 'POST', headers: ip ? { 'CF-Connecting-IP': ip } : {} });
function fakeLimiter(limit) {
  const seen = new Map();
  return {
    keys: seen,
    async limit({ key }) { const n = (seen.get(key) ?? 0) + 1; seen.set(key, n); return { success: n <= limit }; },
  };
}

await check('the sixth request from one address to one action is limited', async () => {
  const limiter = fakeLimiter(5);
  const outcomes = [];
  for (let i = 0; i < 6; i++) outcomes.push(await checkFormRateLimit(limiter, 'subscribe', req('203.0.113.9')));
  assert.deepEqual(outcomes, ['allowed', 'allowed', 'allowed', 'allowed', 'allowed', 'limited']);
});

await check('the budget is per action and per address', async () => {
  const limiter = fakeLimiter(1);
  assert.equal(await checkFormRateLimit(limiter, 'subscribe', req('203.0.113.9')), 'allowed');
  assert.equal(await checkFormRateLimit(limiter, 'newsletterLink', req('203.0.113.9')), 'allowed');
  assert.equal(await checkFormRateLimit(limiter, 'subscribe', req('198.51.100.4')), 'allowed');
  assert.equal(await checkFormRateLimit(limiter, 'subscribe', req('203.0.113.9')), 'limited');
});

await check('no binding (astro dev) or no client address skips, never blocks', async () => {
  assert.equal(await checkFormRateLimit(undefined, 'subscribe', req('203.0.113.9')), 'skipped');
  assert.equal(await checkFormRateLimit(fakeLimiter(0), 'subscribe', req(null)), 'skipped');
});

await check('a limiter that throws allows the request', async () => {
  const broken = { async limit() { throw new Error('binding down'); } };
  const original = console.error; console.error = () => {};
  try { assert.equal(await checkFormRateLimit(broken, 'subscribe', req('203.0.113.9')), 'allowed'); }
  finally { console.error = original; }
});

console.log(failures === 0 ? '\nAll human-cookie checks passed.\n' : `\n${failures} check(s) failed.\n`);
process.exit(failures === 0 ? 0 : 1);
