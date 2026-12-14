// ONE ORDERED LIST OF OFFICIAL SOCIAL ACCOUNTS (src/data/site.js -> OFFICIAL_SOCIALS).
// Guards against drift across Footer, /links, /about socials, media/press kits,
// and Organization JSON-LD sameAs, and keeps the founder's personal accounts separate.
// Run: node scripts/socials.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { site, OFFICIAL_SOCIALS } from '../src/data/site.js';
import { SOCIAL_ICONS } from '../src/data/icons.js';

const ROOT = new URL('..', import.meta.url).pathname;
const read = (rel) => readFileSync(join(ROOT, rel), 'utf8');
const stripComments = (s) =>
  s
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/\/\*[\s\S]*?\*\//g, '');

// 1. Canonical OFFICIAL_SOCIALS integrity (9 accounts including Bluesky).
assert.equal(OFFICIAL_SOCIALS.length, 9, 'OFFICIAL_SOCIALS must have 9 official HQ accounts');
const keys = OFFICIAL_SOCIALS.map((s) => s.key);
const hrefs = OFFICIAL_SOCIALS.map((s) => s.href);
assert.equal(new Set(keys).size, 9, 'OFFICIAL_SOCIALS keys must be unique');
assert.equal(new Set(hrefs).size, 9, 'OFFICIAL_SOCIALS hrefs must be unique');
assert.ok(keys.includes('bluesky'), 'OFFICIAL_SOCIALS must include bluesky');
assert.ok(keys.includes('youtube'), 'OFFICIAL_SOCIALS must include youtube');

for (const social of OFFICIAL_SOCIALS) {
  assert.ok(social.label && social.handle && social.href, `${social.key} must have label, handle, and href`);
  assert.match(social.href, /^https:\/\//, `${social.key} href must be https`);
  assert.ok(
    Object.prototype.hasOwnProperty.call(SOCIAL_ICONS, social.icon),
    `${social.key} icon "${social.icon}" must exist in SOCIAL_ICONS`,
  );
}

// 2. Every official surface reads OFFICIAL_SOCIALS (no separate hardcoded lists).
const FULL_LIST_CONSUMERS = [
  'src/components/Footer.astro',
  'src/components/SocialsSection.astro',
  'src/pages/media-kit.astro',
  'src/pages/collaborations/press-kit.astro',
];
for (const rel of FULL_LIST_CONSUMERS) {
  const src = stripComments(read(rel));
  assert.match(src, /import\s*\{[^}]*\bOFFICIAL_SOCIALS\b[^}]*\}\s*from\s*['"][^'"]*data\/site\.js['"]/, `${rel}: must import OFFICIAL_SOCIALS`);
  assert.match(src, /\bOFFICIAL_SOCIALS\b/, `${rel}: must use OFFICIAL_SOCIALS`);
}

const layoutSrc = stripComments(read('src/layouts/Layout.astro'));
assert.match(layoutSrc, /import\s*\{[^}]*\bOFFICIAL_SOCIALS\b[^}]*\}\s*from\s*['"][^'"]*data\/site\.js['"]/, 'Layout.astro: must import OFFICIAL_SOCIALS');
assert.match(layoutSrc, /sameAs:\s*OFFICIAL_SOCIALS\.map\(/, 'Layout.astro: Organization sameAs must derive from OFFICIAL_SOCIALS');

// 3. /links renders YouTube subscribe CTA + remaining 8 OFFICIAL_SOCIALS grid items = 9 accounts.
const linksSrc = stripComments(read('src/pages/links.astro'));
assert.match(linksSrc, /import\s*\{[^}]*\bOFFICIAL_SOCIALS\b[^}]*\}\s*from\s*['"][^'"]*data\/site\.js['"]/, 'links.astro: must import OFFICIAL_SOCIALS');
assert.match(linksSrc, /site\.socials\.youtubeSubscribe/, 'links.astro: must render YouTube subscribe CTA');
assert.match(linksSrc, /OFFICIAL_SOCIALS\.filter\(\s*\(s\)\s*=>\s*s\.key\s*!==\s*'youtube'\s*\)/, 'links.astro: grid must render the other 8 OFFICIAL_SOCIALS');
assert.ok(site.socials.youtubeSubscribe.includes('sub_confirmation=1'), 'youtubeSubscribe must carry sub_confirmation=1');

// 4. Personal founder accounts stay strictly separate from OFFICIAL_SOCIALS.
const officialHrefSet = new Set(hrefs.map((u) => u.replace(/\/+$/, '').toLowerCase()));
for (const rel of ['src/pages/about.astro', 'src/pages/author/[slug].astro']) {
  const src = stripComments(read(rel));
  const block = src.match(/const\s+founderSocials\s*=\s*\[([\s\S]*?)\];/);
  assert.ok(block, `${rel}: expected founderSocials array`);
  const urls = [...block[1].matchAll(/url:\s*['"]([^'"]+)['"]/g)].map((m) => m[1]);
  assert.ok(urls.length >= 1, `${rel}: founderSocials must not be empty`);
  for (const url of urls) {
    assert.ok(
      !officialHrefSet.has(url.replace(/\/+$/, '').toLowerCase()),
      `${rel}: founderSocials must not mix in official HQ account ${url}`,
    );
  }
}

console.log(`socials: ${OFFICIAL_SOCIALS.length} OFFICIAL_SOCIALS verified across 6 official consumers; founder socials kept separate`);
