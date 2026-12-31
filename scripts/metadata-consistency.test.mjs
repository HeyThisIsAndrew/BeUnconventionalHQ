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

import { fycStudioWins } from '../src/lib/fyc.ts';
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

test('a piece naming RIVAL studios carries no brand tag (owner, 2026-12-15)', () => {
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

test('only RIVAL MAKERS clear the brand: platforms and licensed characters do not (owner, 2026-12-15)', () => {
  const byTitle = (re) => [...articles, ...docs].find((it) => it && re.test(String(it.title ?? '')));
  const brandOf = (re) => {
    const it = byTitle(re);
    assert.ok(it, `${re} is in the store`);
    return getDisplayTagSlots(it);
  };
  /* A streamer is where a film plays, not who made it. */
  assert.equal(brandOf(/^The Invite \|/).brand, 'A24');
  /* Marvel owns the character; Sony Pictures made the film. */
  assert.equal(brandOf(/Beyond the Spider-Verse Trailer Reaction/).brand, 'SONY PICTURES');
  assert.equal(brandOf(/^Spider-Man Brand New Day Review/).brand, 'SONY PICTURES');
  /* A licensed game or product belongs to its maker, not the franchise. */
  assert.equal(brandOf(/^Marvel's Wolverine Analysis/).brand, 'PLAYSTATION');
  assert.equal(brandOf(/Give me the Deadpool and Wolverine BOOTY/).brand, 'XBOX');
  assert.equal(brandOf(/Losing My Mind I NEED This Xbox Controller/).brand, 'XBOX', 'the platform tagged first');
  /* Fallout is a Prime Video series; the Xbox tag is the game it adapts (owner). */
  assert.equal(brandOf(/Fallout Series Premiere Reaction/).brand, 'PRIME VIDEO');
  /* GTA VI is Rockstar's; the consoles are where it plays. */
  assert.equal(brandOf(/^Grand Theft Auto VI \| The World/).brand, 'ROCKSTAR GAMES');
  /* A bare "GTA VI" tag on a piece that only mentions it earns nothing. */
  assert.notEqual(brandOf(/^The Game Awards 2026 \| Tickets On Sale Now/).brand, 'ROCKSTAR GAMES');
  /* Real rivalries still carry no brand. */
  for (const re of [/^Dune: Part Three vs\. Avengers/, /Deadpool or Batman/, /^The State of DC Studios Under Skydance/, /Netflix Ends Up With Warner Bros/]) {
    assert.equal(brandOf(re).house, true, String(re));
  }
  /* Animation alone still says something. */
  assert.equal(getDisplayTagSlots({ tags: ['Animation', 'Adult Animation'] }).brand, 'ANIMATION');
});

test('an editor can ENFORCE a brand on a video (badge1) or an article (editorial.brand)', () => {
  const dvsa = articles.find((a) => /^Dune: Part Three vs\. Avengers/.test(a.title));
  const forced = getDisplayTagSlots({ ...dvsa, editorial: { ...(dvsa.editorial ?? {}), brand: 'WARNER BROS' } });
  assert.equal(forced.brand, 'WARNER BROS', 'beats the rivalry rule');
  assert.equal(forced.forced, true, 'marked so no FYC studio replaces it');
  assert.equal(forced.house, undefined);
  assert.equal(getDisplayTagSlots({ badge1: 'A24', tags: ['HBO Max'] }).forced, true);
  assert.equal(getDisplayTagSlots({ tags: ['A24'] }).forced, undefined);
  /* Every FYC studio override defers to it. */
  for (const f of ['src/components/ContentCard.astro', 'src/components/MagazineRail.astro', 'src/components/IntelMagazine.astro',
    'src/components/FeedSpotlightHero.astro', 'src/lib/hub-badges.ts', 'src/components/home/HeroAccordionPanel.astro']) {
    const src = readFileSync(join(ROOT, f), 'utf8');
    /* Through the one shared rule (fycStudioWins, src/lib/fyc.ts), which
       refuses a forced brand; asserted on the function below. */
    const lines = src.split('\n').filter((l) => /[sS]tudioWins\b/.test(l) && /brand/.test(l));
    assert.ok(lines.length, `${f} applies an FYC studio`);
  }
  const fyc = { studioLabel: 'UNIVERSAL PICTURES' };
  assert.equal(fycStudioWins(fyc, { forced: true }), false, 'a forced brand always wins');
  assert.equal(fycStudioWins({ ...fyc, studioDecided: true }, { forced: true }), false, 'even over a decided studio');
  assert.equal(fycStudioWins(fyc, { house: true }), false, 'an inferred studio never beats the house rule');
  assert.equal(fycStudioWins({ ...fyc, studioDecided: true }, { house: true }), true, 'a decided one does (Michael)');
  assert.equal(fycStudioWins(fyc, {}), true);
  assert.equal(fycStudioWins({ studioLabel: '' }, {}), false);
  /* The CMS offers the field on both editors. */
  const cms = readFileSync(join(ROOT, 'src/components/admin/LocalCmsApp.tsx'), 'utf8');
  assert.match(cms, /<BrandTagField[^>]*value=\{doc\.badge1/, 'video editor');
  assert.match(cms, /<BrandTagField[^>]*value=\{doc\.editorial\?\.brand/, 'article editor');
});

test('"nerd culture" is not DC: the DC pattern is anchored', () => {
  assert.equal(getDisplayTagSlots({ tags: ['Hulu', 'nerd culture'] }).brand, 'HULU');
  assert.equal(getDisplayTagSlots({ tags: ['nerd culture'] }).brand, '');
  for (const t of ['DC', 'DCU', 'DC Studios', 'DC Comics', 'the DCU', 'DCEU']) {
    assert.equal(getDisplayTagSlots({ tags: [t] }).brand, 'DC', t);
  }
});

test('Harry Potter resolves to HARRY POTTER (not HBO Max, Warner Bros, or stray DC tags)', () => {
  assert.equal(getDisplayTagSlots({ tags: ['Harry Potter', 'HBO Max', 'Warner Bros'] }).brand, 'HARRY POTTER');
  const hpVideo = videos.find((v) => v._id === 'youtube-RqaB36H9q-4');
  assert.ok(hpVideo, 'youtube-RqaB36H9q-4 is in the store');
  assert.equal(getDisplayTagSlots(hpVideo).brand, 'HARRY POTTER');
});

test('Peacock, Neon, Focus Features, MUBI, and GKIDS resolve cleanly; Universal + Peacock do not clash', () => {
  assert.equal(getDisplayTagSlots({ tags: ['Peacock'] }).brand, 'PEACOCK');
  assert.equal(getDisplayTagSlots({ tags: ['NEON'] }).brand, 'NEON');
  assert.equal(getDisplayTagSlots({ tags: ['NEON Films'] }).brand, 'NEON');
  assert.equal(getDisplayTagSlots({ tags: ['Focus Features'] }).brand, 'FOCUS FEATURES');
  assert.equal(getDisplayTagSlots({ tags: ['MUBI'] }).brand, 'MUBI');
  assert.equal(getDisplayTagSlots({ tags: ['GKIDS'] }).brand, 'GKIDS');
  const uniPeacock = getDisplayTagSlots({ tags: ['Universal Pictures', 'Peacock'] });
  assert.equal(uniPeacock.brand, 'UNIVERSAL PICTURES');
  assert.equal(uniPeacock.house, undefined);
});

if (ownerDecisions.length) console.log(`\n  Owner decision pending (FYC word outside the coverage types):\n    ${ownerDecisions.join('\n    ')}`);
console.log(`\n${failed ? '❌' : '✅'} ${passed} passed, ${failed} failed.`);
if (failed) process.exit(1);
