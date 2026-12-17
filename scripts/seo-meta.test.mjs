/**
 * SEO META LENGTHS, PINNED (src/lib/seo-meta.ts).
 *
 * An audit (2026-12) found 18 <title>s over 60 characters, 43 descriptions
 * under 70 and 48 pages on the default share image. The fix put the lengths
 * in code, because article copy arrives by automated Substack sync and a
 * hand-kept list goes stale with the next post. This pins the helpers and the
 * hand-written article titles in src/data/seo-overrides.json.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  TITLE_MAX,
  DESCRIPTION_MIN,
  DESCRIPTION_MAX,
  fitTitleName,
  composeTitle,
  articleTitle,
  fitDescription,
  articleDescription,
  ogImageFromItems,
} from '../src/lib/seo-meta.ts';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BRAND = 'BE Unconventional HQ';
let failures = 0;
const test = (name, fn) => {
  try { fn(); console.log(`  ok  ${name}`); } catch (err) { failures++; console.error(`  FAIL ${name}\n${err.message}`); }
};

test('a title that fits keeps the brand suffix', () => {
  assert.equal(composeTitle('Events', BRAND), 'Events | BE Unconventional HQ');
  assert.equal(composeTitle('Events', BRAND, 2), 'Events - Page 2 | BE Unconventional HQ');
});

test('a long title drops the brand before it loses words', () => {
  const name = 'The Boys Season 5 Episode 5: The Chaos Finally Clicks';
  assert.equal(composeTitle(name, BRAND), name);
});

test('a title too long even alone is cut at a word boundary, never at a separator (P10)', () => {
  const t = fitTitleName("How Resident Evil Makes Being in the Theater Feel Like You're Actually Holding a Controller");
  assert.ok(t.length <= TITLE_MAX, t);
  assert.ok(/…$/.test(t) && !/\s…$/.test(t), t);
  assert.equal(
    fitTitleName('Avengers: Doomsday | When Cinematic Hype Meets Toy-Grade Merchandise Everywhere'),
    'Avengers: Doomsday | When Cinematic Hype Meets Toy-Grade…',
  );
  // A name that fits is the whole name, separators and all.
  assert.equal(fitTitleName('Dune: Part Three | Teaser'), 'Dune: Part Three | Teaser');
});

test('every composed title is at most 60 characters, whatever the input', () => {
  for (const name of ['x'.repeat(200), 'word '.repeat(40), 'A | B | C '.repeat(12)]) {
    assert.ok(composeTitle(name, BRAND).length <= TITLE_MAX);
    assert.ok(composeTitle(name, BRAND, 3).length <= TITLE_MAX);
  }
});

test('every hand-written article title fits on its own and names a real article', () => {
  const overrides = JSON.parse(fs.readFileSync(path.join(repoRoot, 'src/data/seo-overrides.json'), 'utf8')).articleTitles;
  const articles = JSON.parse(fs.readFileSync(path.join(repoRoot, 'src/data/articles.json'), 'utf8'));
  const list = Array.isArray(articles) ? articles : articles.articles ?? Object.values(articles);
  const slugs = new Set(list.map((a) => a.slug));
  for (const [slug, title] of Object.entries(overrides)) {
    // 64, not TITLE_MAX: the owner set the Dune title (62) word for word on
    // 2026-12-11. Anything longer should be a shorter name, not a waiver.
    assert.ok(title.length <= 64, `${slug}: ${title.length} characters`);
    assert.ok(slugs.has(slug), `${slug} is not an article slug (renamed or removed?)`);
    assert.ok(!/—/.test(title), `${slug}: no em dashes in visitor copy`);
  }
});

test('an article title ALWAYS carries the brand (owner, 2026-12-11)', () => {
  assert.equal(articleTitle('Clayface Review', BRAND), 'Clayface Review | BE Unconventional HQ');
  const long = 'The Boys Season 5 Episode 5: The Chaos Finally Clicks';
  assert.equal(articleTitle(long, BRAND), `${long} | BE Unconventional HQ`);
  // An override is used verbatim; a long headline is fitted, never pasted whole.
  assert.equal(
    articleTitle('ignored', BRAND, 'Dune: Part Three | The Architecture of Viral Theater Marketing'),
    'Dune: Part Three | The Architecture of Viral Theater Marketing | BE Unconventional HQ',
  );
  const fitted = articleTitle("How Resident Evil Makes Being in the Theater Feel Like You're Actually Holding a Controller", BRAND);
  assert.ok(fitted.endsWith(' | BE Unconventional HQ') && fitted.length <= TITLE_MAX + BRAND.length + 3, fitted);
});

test('every hand-written article description names a real article and fits', () => {
  const descs = JSON.parse(fs.readFileSync(path.join(repoRoot, 'src/data/seo-overrides.json'), 'utf8')).articleDescriptions ?? {};
  const articles = JSON.parse(fs.readFileSync(path.join(repoRoot, 'src/data/articles.json'), 'utf8'));
  const list = Array.isArray(articles) ? articles : articles.articles ?? Object.values(articles);
  const slugs = new Set(list.map((a) => a.slug));
  for (const [slug, text] of Object.entries(descs)) {
    assert.ok(slugs.has(slug), `${slug} is not an article slug`);
    assert.ok(text.length >= DESCRIPTION_MIN && text.length <= DESCRIPTION_MAX, `${slug}: ${text.length} characters`);
    assert.ok(!/—/.test(text), `${slug}: no em dashes in visitor copy`);
  }
});

test('a description is cut at a sentence, else a word, never past 155', () => {
  const long = 'First sentence that runs on for quite a while to set things up properly here. '.repeat(3);
  const out = fitDescription(long);
  assert.ok(out.length <= DESCRIPTION_MAX, `${out.length}: ${out}`);
  assert.ok(/[.…]$/.test(out) && !/\s…$/.test(out), out);
});

test('a short description gets the longest tail that fits, all or nothing', () => {
  const out = fitDescription('Boundary-pushing auteur cinema and elevated horror. A24 news, reviews and analysis from BE Unconventional HQ', [
    'Videos, articles and event coverage, all in one hub.',
    'All in one hub.',
  ]);
  assert.ok(out.length >= DESCRIPTION_MIN && out.length <= DESCRIPTION_MAX, `${out.length}: ${out}`);
  assert.ok(out.endsWith('.'));
});

test("an article's description is the author's own words, in range", () => {
  const godzilla = {
    excerpt: 'The Human Cost of a Monster Attack',
    preview: [
      "Toho's follow-up doubles down on the human cost of a Godzilla-scale attack. Even if it doesn't top Minus One, it demands an IMAX screen.",
    ],
  };
  assert.equal(articleDescription(godzilla), godzilla.preview[0], 'the opening paragraph, when the subtitle is short');
  const inRange = 'x'.repeat(130);
  assert.equal(articleDescription({ excerpt: inRange, preview: ['other'] }), inRange, 'a subtitle already in range wins');
});

test('og image: the first item with an absolute https image, else nothing', () => {
  assert.equal(ogImageFromItems([{ image: '' }, { image: '/relative.jpg' }, { image: 'https://a/b.jpg' }]), 'https://a/b.jpg');
  assert.equal(ogImageFromItems([{ thumbnailUrl: 'https://i.ytimg.com/vi/x/maxresdefault.jpg' }]), 'https://i.ytimg.com/vi/x/maxresdefault.jpg');
  assert.equal(ogImageFromItems([]), undefined);
});

test('homepage og:image stays on the site brand logo (site.image), never overridden by lead story art', () => {
  const homeSrc = fs.readFileSync(path.join(repoRoot, 'src/pages/index.astro'), 'utf8');
  assert.ok(!/homeOgImage|heroOgCandidate/.test(homeSrc), 'src/pages/index.astro must not compute homeOgImage from feed.hero[0]');
  assert.ok(!/<Layout[^>]*\bimage=/.test(homeSrc), 'src/pages/index.astro must leave <Layout image> at its site.image logo default');
});

if (failures > 0) {
  console.error(`\nseo-meta: ${failures} failing test(s)`);
  process.exit(1);
}
console.log('seo-meta: all passed');
