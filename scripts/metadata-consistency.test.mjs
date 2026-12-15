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
const { getDisplayTagSlots, COVERAGE_TYPES, brandLabelForName, brandCompaniesOf } = await import(join(ROOT, 'src/lib/tags.ts'));
const ownerDecisions = [];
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
      /* An editor's FYC word outside the coverage types is FYC's own
         vocabulary until the owner decides it joins the closed set (Q&A
         did, 2026-12-15). Listed, never silently passed. */
      const explicit = String(source.fycFormat || source.editorial?.fycFormat || '').trim().toUpperCase();
      if (explicit && !COVERAGE_TYPES.includes(explicit)) { ownerDecisions.push(`${item.title}: /fyc ${shown}, cards ${site}`); continue; }
      const expected = site || (item.kind === 'article' ? 'ARTICLE' : 'VIDEO');
      if (shown !== expected) mismatches.push(`${item.title}: /fyc ${shown}, site ${expected}`);
    }
  }
  assert.ok(checked > 0, 'no FYC items were checked; the fixture paths have drifted');
  assert.deepEqual(mismatches, []);
});

test('an editor\'s fycFormat in the closed set wins on every card, not only on /fyc', () => {
  assert.equal(getDisplayTagSlots({ editorial: { fycFormat: 'Review' }, youtubeTags: ['Reaction'] }).type, 'REVIEW');
  /* Q&A joined the set (owner, 2026-12-15): the Hexed filmmaker Q&A is a Q&A on every card. */
  assert.equal(getDisplayTagSlots({ editorial: { fycFormat: 'Q&A' }, youtubeTags: ['Reaction'] }).type, 'Q&A');
  assert.equal(getDisplayTagSlots({ fycFormat: 'q and a' }).type, 'Q&A');
  /* A word outside the set still never reaches a card. */
  assert.equal(getDisplayTagSlots({ editorial: { fycFormat: 'Panel' }, youtubeTags: ['Reaction'] }).type, 'REACTION');
});

test('Q&A comes from an exact tag only, never from an event name like "Hexed Q&A"', () => {
  assert.equal(getDisplayTagSlots({ youtubeTags: ['Q&A', 'Reaction'] }).type, 'Q&A');
  assert.equal(getDisplayTagSlots({ youtubeTags: ['Hexed Q&A', 'Reaction'] }).type, 'REACTION');
});

test('a bare Sony tag is Sony Pictures; PlayStation needs its own tag (owner, 2026-12-15)', () => {
  assert.equal(getDisplayTagSlots({ tags: ['Sony', 'Resident Evil'] }).brand, 'SONY PICTURES');
  assert.equal(getDisplayTagSlots({ tags: ['Sony Pictures'] }).brand, 'SONY PICTURES');
  assert.equal(getDisplayTagSlots({ tags: ['PlayStation', 'Ghost of Yotei'] }).brand, 'PLAYSTATION');
  assert.equal(getDisplayTagSlots({ tags: ['PS5'] }).brand, 'PLAYSTATION');
});

test('a hub names itself in the card vocabulary (context branding)', () => {
  assert.equal(brandLabelForName('Marvel'), 'MARVEL');
  assert.equal(brandLabelForName('Warner Bros.'), 'WARNER BROS');
  assert.equal(brandLabelForName('Sony Pictures'), 'SONY PICTURES');
  assert.equal(brandLabelForName('Disney+'), 'DISNEY+');
  assert.equal(brandLabelForName(''), '');
});

test('badge2 still outranks the editor format, and patterns still apply without one', () => {
  assert.equal(getDisplayTagSlots({ badge2: 'INTERVIEW', fycFormat: 'Q&A' }).type, 'INTERVIEW');
  assert.equal(getDisplayTagSlots({ badge2: 'REVIEW', fycFormat: 'Q&A' }).type, 'REVIEW');
  assert.equal(getDisplayTagSlots({ tags: ['Movie Review'], contentType: 'Analysis' }).type, 'REVIEW');
});

test('a piece naming brands from more than one company carries no brand tag (owner, 2026-12-15)', () => {
  const dvsa = articles.find((a) => /^Dune: Part Three vs\. Avengers/.test(a.title));
  assert.ok(dvsa, 'the Dune vs. Avengers article is in the store');
  const slots = getDisplayTagSlots(dvsa);
  assert.equal(slots.brand, '', 'Warner Bros AND Marvel: neither studio, and no house tag either');
  assert.equal(slots.house, true);
  assert.equal(slots.type, 'ANALYSIS', 'the metadata reads ANALYSIS alone');
  assert.equal(getDisplayTagSlots({ tags: ['Warner Bros', 'Marvel'] }).brand, '');
  /* Nothing anywhere may print the HQ's own name as a brand tag. */
  for (const it of [...articles, ...videos]) {
    assert.notEqual(getDisplayTagSlots(it).brand.toUpperCase(), 'BE UNCONVENTIONAL HQ', it.title);
  }
  /* One company's brands never conflict. */
  assert.equal(getDisplayTagSlots({ tags: ['Batman', 'Warner Bros', 'HBO Max'] }).brand, 'DC');
  assert.equal(getDisplayTagSlots({ tags: ['Star Wars', 'Disney'] }).brand, 'DISNEY');
  assert.equal(getDisplayTagSlots({ tags: ['Sony', 'PlayStation'] }).brand, 'SONY PICTURES');
  /* Animation is a form, not a company. */
  assert.equal(getDisplayTagSlots({ tags: ['Disney', 'Animation'] }).brand, 'DISNEY');
  /* An editor's badge1 is still the editor's call. */
  assert.equal(getDisplayTagSlots({ badge1: 'MARVEL', tags: ['Warner Bros', 'Marvel'] }).brand, 'MARVEL');
  assert.deepEqual(brandCompaniesOf({ tags: ['Marvel Studios', 'WB Pictures'] }).sort(), ['DISNEY', 'WBD']);
});

test('"nerd culture" is not DC: the DC pattern is anchored', () => {
  assert.equal(getDisplayTagSlots({ tags: ['Hulu', 'nerd culture'] }).brand, 'HULU');
  assert.equal(getDisplayTagSlots({ tags: ['nerd culture'] }).brand, '');
  for (const t of ['DC', 'DCU', 'DC Studios', 'DC Comics', 'the DCU', 'DCEU']) {
    assert.equal(getDisplayTagSlots({ tags: [t] }).brand, 'DC', t);
  }
});

if (ownerDecisions.length) console.log(`\n  Owner decision pending (FYC word outside the coverage types):\n    ${ownerDecisions.join('\n    ')}`);
console.log(`\n${failed ? '❌' : '✅'} ${passed} passed, ${failed} failed.`);
if (failed) process.exit(1);
