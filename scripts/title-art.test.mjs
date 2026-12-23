/**
 * A title's picture shows that title and no other (src/lib/title-art.ts), and
 * a hub or title is dated by ALL its coverage, Shorts included
 * (src/lib/latest-coverage.ts).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { mayStandFor, pickArtPiece, titlesNamedIn } from '../src/lib/title-art.ts';
import { formatCoverageDay, getLatestCoverageDate } from '../src/lib/latest-coverage.ts';

const ROOT = process.cwd();
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const readJson = (rel) => JSON.parse(read(rel));

const registry = readJson('src/data/title-registry.json').titles;
const articles = readJson('src/data/articles.json');
const videos = readJson('src/data/videos.json').filter((d) => ['video', 'short'].includes(d._type));
const catalog = Object.values(registry).map((t) => ({
  slug: t.slug,
  title: t.displayTitle,
  match: t.match ? new RegExp(t.match, 'i') : undefined,
  aliases: t.aliases,
}));
const pieces = [
  ...articles.map((a) => ({ title: a.title, thumbnail: a.image, isoDate: a.isoDate, contentType: 'article' })),
  ...videos.map((v) => ({
    title: v.title,
    thumbnail: v.thumbnailUrl,
    isoDate: v.publishedAt,
    contentType: v._type === 'short' || v.isShort ? 'short' : 'video',
    isShort: v._type === 'short' || v.isShort,
  })),
].filter((p) => p.title && p.thumbnail);

test('no title is pictured by a piece that names a second title', () => {
  for (const def of catalog) {
    const piece = pickArtPiece(pieces, def, catalog);
    if (!piece) continue;
    assert.deepEqual(titlesNamedIn(piece.title, catalog), [def.slug], `${def.slug} would be pictured by "${piece.title}"`);
    /* Coyote vs. Acme has one in its own name. */
    assert.doesNotMatch(piece.title.replace(def.title, ''), /\bvs\b/i, `${def.slug}: a comparison shows two films`);
    assert.ok(!piece.isShort, `${def.slug}: a Short's cover is the presenter, not the title`);
  }
});

test('registry art borrowed from an article follows the same rule', () => {
  const byImage = new Map(articles.map((a) => [a.image, a]));
  for (const def of catalog) {
    const art = registry[def.slug].art;
    if (art?.kind !== 'article-art') continue;
    const piece = byImage.get(art.src);
    assert.ok(piece, `${def.slug}: its art is not any published article's image`);
    assert.deepEqual(titlesNamedIn(piece.title, catalog), [def.slug], `${def.slug}: "${piece.title}"`);
  }
});

test('the Dune vs. Doomsday comparison stands for neither film', () => {
  const versus = { title: 'Dune: Part Three vs. Avengers: Doomsday | A Rivalry or Epic Collaboration?', thumbnail: 'x' };
  for (const slug of ['dune-part-three', 'avengers-doomsday']) {
    assert.equal(mayStandFor(versus, catalog.find((d) => d.slug === slug), catalog), false, slug);
  }
});

test('titles still waiting for official art', () => {
  const missing = catalog.filter((d) => !registry[d.slug].art).map((d) => d.title);
  if (missing.length) console.log(`  ${missing.length} titles have no \`art\` in title-registry.json: ${missing.join('; ')}`);
  for (const def of catalog) {
    for (const field of ['art', 'logo']) {
      const value = registry[def.slug][field];
      if (value) assert.ok(value.src && value.credit && value.kind, `${def.slug}.${field} needs src, credit and kind`);
      if (!value?.src.startsWith('/assets/titles/')) continue;
      const files = field === 'art' ? [480, 760, 1200, 1600, 1920].map((w) => value.src.replace(/-\d+\.webp$/, `-${w}.webp`)) : [value.src];
      if (field === 'logo') assert.match(value.src, /-\d+x\d+\.webp$/, 'a committed logo names its size');
      for (const file of files) assert.ok(fs.existsSync(`public${file}`), `${file} is missing`);
    }
  }
});

test('a hub whose newest item is a Short is dated by the Short', () => {
  const story = { isoDate: '2026-11-06T17:00:00.000Z', contentType: 'article' };
  const short = { publishedAt: '2026-11-10T03:30:00Z', isShort: true };
  /* 03:30Z on the 10th is still the 9th where the HQ publishes. */
  assert.equal(getLatestCoverageDate([story, short]), '2026-11-09');
  assert.equal(getLatestCoverageDate([short, story]), '2026-11-09');
  assert.equal(formatCoverageDay('2026-11-09'), 'Nov 9, 2026');
  assert.equal(getLatestCoverageDate([]), '');
});

test('every place that dates a hub or title reads the one helper', () => {
  for (const rel of [
    'src/pages/featured/[slug].astro',
    'src/components/featured/featured-helpers.ts',
    'src/dev-routes/titles/index.astro',
    'src/dev-routes/titles/[slug].astro',
  ]) {
    assert.match(read(rel), /getLatestCoverageDate\(/, rel);
  }
  assert.match(read('src/pages/featured/[slug].astro'), /getLatestCoverageDate\(\[\.\.\.unifiedContent, \.\.\.matchedShorts\]\)/);
});

test('a pushed title states its date, trailers and search copy in full', () => {
  for (const [slug, t] of Object.entries(registry)) {
    if (t.releaseDate) assert.match(t.releaseDate, /^\d{4}-\d{2}-\d{2}$/, slug);
    if (t.seoTitle) assert.ok(t.seoTitle.length <= 60, `${slug}: seoTitle is cut short in search`);
    if (t.seoDescription) assert.ok(t.seoDescription.length >= 120 && t.seoDescription.length <= 160, `${slug}: seoDescription length`);
    if (t.shareImage) assert.ok(fs.existsSync(`public${t.shareImage}`), `${slug}: ${t.shareImage} is missing`);
    for (const s of t.stills ?? []) {
      assert.ok(s.name && /^\d+%$/.test(s.focus), `${slug}: a still needs its character's name and focus`);
      for (const f of [s.src, s.src.replace('-1600.', '-800.')]) assert.ok(fs.existsSync(`public${f}`), `${slug}: ${f} is missing`);
    }
    for (const v of t.trailers ?? []) {
      assert.match(v.id, /^[\w-]{11}$/, `${slug}: trailer id`);
      assert.match(v.date, /T.*[+-]\d{2}:\d{2}$/, `${slug}: ${v.id} needs its posting time and offset`);
      assert.ok(v.title && v.source && v.note && v.seconds > 0, `${slug}: ${v.id} is incomplete`);
    }
  }
});

test('the release countdown is counted in the browser, never baked into the page', () => {
  const page = read('src/dev-routes/titles/[slug].astro');
  assert.match(page, /<strong data-release-days hidden><\/strong>/);
  assert.match(page, /if \(!\(left > 0\)\) return;/, 'no number on or after opening day');
});

test('/feed/videos keeps its h1 off the screen', () => {
  assert.match(read('src/layouts/FeedLayout.astro'), /<h1 class="sr-only"[^>]*>\{spotlightHeading\}/);
});
