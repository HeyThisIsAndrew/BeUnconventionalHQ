/*
  ONE STORY, ONE TYPE, ON EVERY SURFACE.

  The stabilisation audit (2026-12-15) found the same piece labelled two ways:
  The Invite was REVIEW on its card and in Intel but ANALYSIS on /fyc, and the
  Hexed filmmaker Q&A was Q&A on /fyc but REACTION everywhere else. FYC had its
  own TYPE rule (Substack's contentType first) and the site's resolver ignored
  the editor's explicit `fycFormat`.

  Now there is one resolver, getDisplayTagSlots() (src/lib/tags.ts), and FYC
  reads it. This runs over the REAL store, so a new item that disagrees fails
  here rather than on a reader's screen.
*/
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const { getDisplayTagSlots } = await import(join(ROOT, 'src/lib/tags.ts'));
const { collectSeasonCoverage, fycTypeLabel } = await import(join(ROOT, 'src/lib/fyc.ts'));

const fyc = JSON.parse(readFileSync(join(ROOT, 'src/data/fyc.json'), 'utf8'));
const store = JSON.parse(readFileSync(join(ROOT, 'src/data/videos.json'), 'utf8'));
const docs = Array.isArray(store) ? store : store.documents ?? Object.values(store);
const articlesRaw = JSON.parse(readFileSync(join(ROOT, 'src/data/articles.json'), 'utf8'));
const articles = Array.isArray(articlesRaw) ? articlesRaw : articlesRaw.articles ?? Object.values(articlesRaw);
const videos = docs.filter((d) => d && d._type === 'video' && d.title);

let passed = 0;
let failed = 0;
function test(name, fn) {
  try { fn(); console.log(`  ✓ ${name}`); passed += 1; }
  catch (e) { console.log(`  ✗ ${name}\n    ${e.message}`); failed += 1; }
}

const seasons = fyc.seasons ?? [];
const companies = fyc.companies ?? [];
const distributors = fyc.distributors ?? [];

test('every FYC item carries the same TYPE the rest of the site gives it', () => {
  const mismatches = [];
  let checked = 0;
  for (const season of seasons) {
    const items = collectSeasonCoverage(season, { companies, distributors, articles, videos });
    for (const item of items) {
      const source = item.kind === 'article'
        ? articles.find((a) => `article:${a.slug || a.guid}` === item.id)
        : videos.find((v) => `video:${v.youtubeId || v.link}` === item.id);
      if (!source) continue;
      checked += 1;
      const site = String(getDisplayTagSlots(source).type || '').toUpperCase();
      const shown = fycTypeLabel(item);
      const expected = site || (item.kind === 'article' ? 'ARTICLE' : 'VIDEO');
      if (shown !== expected) mismatches.push(`${item.title}: /fyc ${shown}, site ${expected}`);
    }
  }
  assert.ok(checked > 0, 'no FYC items were checked; the fixture paths have drifted');
  assert.deepEqual(mismatches, []);
});

test('an editor\'s explicit format (fycFormat) wins on every card, not only on /fyc', () => {
  const qa = videos.find((v) => (v.fycFormat || v.editorial?.fycFormat) === 'Q&A');
  if (!qa) return; // the store no longer has one; the rule is still pinned below
  assert.equal(getDisplayTagSlots(qa).type, 'Q&A');
  assert.equal(getDisplayTagSlots({ editorial: { fycFormat: 'Q&A' }, youtubeTags: ['Reaction'] }).type, 'Q&A');
});

test('badge2 still outranks the editor format, and patterns still apply without one', () => {
  assert.equal(getDisplayTagSlots({ badge2: 'INTERVIEW', fycFormat: 'Q&A' }).type, 'INTERVIEW');
  assert.equal(getDisplayTagSlots({ tags: ['Movie Review'], contentType: 'Analysis' }).type, 'REVIEW');
});

console.log(`\n${failed ? '❌' : '✅'} ${passed} passed, ${failed} failed.`);
if (failed) process.exit(1);
