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
  'src/components/OfficialSocials.astro',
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

// 3. OfficialSocials renders the YouTube subscribe CTA + the remaining 8 OFFICIAL_SOCIALS = 9 accounts,
//    and BOTH /links (inline) and /about (stacked) render it, so the two pages cannot drift apart.
const sharedSrc = stripComments(read('src/components/OfficialSocials.astro'));
assert.match(sharedSrc, /site\.socials\.youtubeSubscribe/, 'OfficialSocials: must render YouTube subscribe CTA');
assert.match(sharedSrc, /OFFICIAL_SOCIALS\.filter\(\s*\(s\)\s*=>\s*s\.key\s*!==\s*'youtube'\s*\)/, 'OfficialSocials: grid must render the other 8 OFFICIAL_SOCIALS');
assert.match(sharedSrc, /\byt-mark\b/, 'OfficialSocials: the YouTube CTA starts with the YouTube mark');
// Owner, 2026-12-14: YouTube's own button, the mark and one word, on one line.
assert.match(sharedSrc, /<span class="hq-yt-cta-label">Subscribe<\/span>/, 'OfficialSocials: the YouTube CTA reads "Subscribe"');
assert.match(sharedSrc, /aria-label="Subscribe on YouTube"/, 'OfficialSocials: the CTA names its destination for screen readers');
assert.doesNotMatch(sharedSrc, /Watch &amp; Subscribe/, 'OfficialSocials: the two-line label is back');
const linksSrc = stripComments(read('src/pages/links.astro'));
assert.match(linksSrc, /<OfficialSocials[^>]*layout="inline"/, 'links.astro: must render OfficialSocials inline (icon beside name)');
const aboutSocialsSrc = stripComments(read('src/components/SocialsSection.astro'));
assert.match(aboutSocialsSrc, /<OfficialSocials[^>]*layout="stacked"/, 'SocialsSection (/about): must render OfficialSocials stacked (icon above name)');
assert.match(stripComments(read('src/pages/about.astro')), /<SocialsSection\s*\/>/, 'about.astro: must render SocialsSection');
for (const [rel, src] of [['src/pages/links.astro', linksSrc], ['src/components/SocialsSection.astro', aboutSocialsSrc]]) {
  assert.doesNotMatch(src, /bsky\.app|instagram\.com|tiktok\.com|youtube\.com\/@/, `${rel}: no hand-typed account URL; read OFFICIAL_SOCIALS through OfficialSocials`);
}
assert.equal(site.socials.bluesky, 'https://bsky.app/profile/beunconventionalhq.com', 'official Bluesky is the HQ account');
assert.equal(OFFICIAL_SOCIALS.find((s) => s.key === 'bluesky').href, site.socials.bluesky, 'OFFICIAL_SOCIALS bluesky reads site.socials.bluesky');
assert.deepEqual(
  OFFICIAL_SOCIALS.map((s) => s.key),
  ['youtube', 'instagram', 'tiktok', 'bluesky', 'threads', 'x', 'facebook', 'substack', 'letterboxd'],
  'owner-approved order: YouTube CTA, then Instagram TikTok Bluesky Threads / X Facebook Substack Letterboxd',
);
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
