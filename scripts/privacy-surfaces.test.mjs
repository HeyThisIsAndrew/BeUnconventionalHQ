/*
  SECURITY-002 (production audit, 2026-12-16): the code-level privacy fixes,
  the ones that need no legal decision.

  1. Every YouTube frame the site writes uses youtube-nocookie.com. The
     homepage Featured shelf was the one still on www.youtube.com/embed.
     (`/lab` is exempt: it is the deliberate control for hard rule 15. A
     JSON-LD `embedUrl` is metadata for search engines, not a frame.)
  2. Every email field, and the form around it, is masked from Microsoft
     Clarity's session replay (`data-clarity-mask="true"`).
  3. The newsletter fine print links to the privacy policy.

  Whether the GTM tags themselves (Meta, TikTok, Clarity) stay, and the
  /privacy wording, are the owner's and counsel's call and are NOT decided
  here.
*/
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true })) {
    const rel = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(rel, out);
    else if (/\.(astro|ts|tsx|js|mjs)$/.test(entry.name)) out.push(rel);
  }
  return out;
}

let failures = 0;
function check(name, fn) {
  try { fn(); console.log(`  ok  ${name}`); }
  catch (error) { failures += 1; console.error(`  FAIL  ${name}\n        ${error.message}`); }
}

const files = walk('src').filter((rel) => !rel.includes(`${path.sep}lab${path.sep}`) && !rel.startsWith(path.join('src', 'pages', 'lab')));

console.log('\nSECURITY-002: privacy surfaces');

check('no YouTube frame is written against www.youtube.com/embed', () => {
  const offenders = [];
  for (const rel of files) {
    read(rel).split('\n').forEach((line, i) => {
      if (/www\.youtube\.com\/embed\//.test(line) && !/"embedUrl"|embedUrl:/.test(line)) offenders.push(`${rel}:${i + 1}`);
    });
  }
  assert.deepEqual(offenders, [], `use https://www.youtube-nocookie.com/embed/ instead:\n${offenders.join('\n')}`);
});

check('FeaturedHighlights builds its frame on youtube-nocookie', () => {
  assert.match(read('src/components/FeaturedHighlights.astro'), /frame\.src = `https:\/\/www\.youtube-nocookie\.com\/embed\//);
});

check('every email input is masked from session replay', () => {
  const offenders = [];
  for (const rel of files.filter((f) => f.endsWith('.astro'))) {
    for (const tag of read(rel).match(/<input\b[^>]*type="email"[^>]*>/g) ?? []) {
      if (!/data-clarity-mask="true"/.test(tag)) offenders.push(`${rel}: ${tag.slice(0, 80)}`);
    }
  }
  assert.deepEqual(offenders, []);
});

check('the newsletter form and the /newsletter preferences block are masked whole', () => {
  assert.match(read('src/components/NewsletterForm.astro'), /id="newsletter-form"\s+novalidate\s+data-clarity-mask="true"/);
  assert.match(read('src/pages/newsletter.astro'), /id="prefs"[^>]*data-clarity-mask="true"/);
  assert.match(read('src/pages/newsletter.astro'), /id="prefs-request"[^>]*data-clarity-mask="true"/);
});

check('the fine print under the newsletter form links to /privacy', () => {
  assert.match(read('src/components/NewsletterForm.astro'), /class="newsletter-fineprint">[^<]*\{MESSAGES\.newsletterFineprint\} <a href="\/privacy">Privacy Policy<\/a>/);
});

console.log(failures === 0 ? '\nAll privacy-surface checks passed.\n' : `\n${failures} check(s) failed.\n`);
process.exit(failures === 0 ? 0 : 1);
