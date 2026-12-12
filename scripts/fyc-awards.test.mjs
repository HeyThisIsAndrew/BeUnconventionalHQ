// Offline tests for src/lib/awards.ts, the /fyc awards model (FYC-049 to
// FYC-052). Run: node scripts/fyc-awards.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolveAwards, entryProblems, awardsReview, categoriesByItem, refMatches, AWARD_STATUS } from '../src/lib/awards.ts';

const fyc = JSON.parse(readFileSync(new URL('../src/data/fyc.json', import.meta.url), 'utf8'));
const season = fyc.seasons.find((s) => s.slug === 'oscars-2026');
const cats = season.categories;
let n = 0;
const t = (name, fn) => { try { fn(); } catch (e) { e.message = `${name}: ${e.message}`; throw e; } n++; };
const item = (id, extra = {}) => ({ id, title: id, ...extra });
const entry = (extra) => ({ id: 'e', categoryId: 'animated-feature', filmKey: 'f', filmTitle: 'Film', status: 'hq-spotlight', approved: true, ...extra });

t('the season carries 24 categories: six major (four acting and directing person-first), the rest spotlights', () => {
  assert.equal(cats.length, 24);
  assert.equal(new Set(cats.map((c) => c.id)).size, 24);
  const major = cats.filter((c) => c.group === 'major').map((c) => c.id);
  assert.deepEqual(major, ['picture', 'directing', 'lead-actor', 'lead-actress', 'supporting-actor', 'supporting-actress']);
  assert.deepEqual(cats.filter((c) => c.personFirst).map((c) => c.id), major.slice(1));
  for (const c of cats) assert.ok(c.officialName && c.label, c.id);
  // Verified 2026-12-10 against Rule One of the 99th rules (24 categories).
  assert.equal(season.categoriesVerified, true);
  assert.equal(cats.length, 24);
  const names = cats.map((c) => c.officialName);
  for (const n of ['Casting', 'Music (Original Score)', 'Music (Original Song)', 'Makeup and Hairstyling', 'Live Action Short Film']) assert.ok(names.includes(n), n);
});

t('six distinct statuses, three official, and every official one needs a source', () => {
  assert.equal(Object.keys(AWARD_STATUS).length, 6);
  assert.equal(new Set(Object.values(AWARD_STATUS).map((s) => s.label)).size, 6);
  for (const k of ['shortlisted', 'nominated', 'winner']) {
    assert.equal(AWARD_STATUS[k].official, true);
    assert.ok(entryProblems(entry({ status: k }), cats).some((p) => /source/.test(p)), k);
    assert.deepEqual(entryProblems(entry({ status: k, sources: [{ label: 'Academy', url: 'https://example.org' }] }), cats), []);
  }
  assert.ok(entryProblems(entry({ status: 'verified-campaign' }), cats).length, 'a campaign needs evidence');
  assert.ok(entryProblems(entry({ status: 'editorial-contender' }), cats).some((p) => /analysis/.test(p)), 'a contender needs the owner\'s own analysis');
  assert.deepEqual(entryProblems(entry({}), cats), [], 'a spotlight claims nothing and needs nothing');
});

t('person-first categories refuse an entry with no person', () => {
  assert.ok(entryProblems(entry({ categoryId: 'lead-actress' }), cats).some((p) => /person/.test(p)));
  assert.deepEqual(entryProblems(entry({ categoryId: 'lead-actress', person: 'A Person' }), cats), []);
});

t('production renders approved entries only; the preview adds proposed ones, flagged', () => {
  const s = { categories: cats, awards: [entry({ id: 'a' }), entry({ id: 'p', approved: false })] };
  assert.deepEqual(resolveAwards(s, []).all.map((e) => e.id), ['a']);
  const preview = resolveAwards(s, [], { includeProposed: true }).all;
  assert.deepEqual(preview.map((e) => [e.id, e.proposed]), [['a', false], ['p', true]]);
});

t('a broken entry never renders, even approved', () => {
  const s = { categories: cats, awards: [entry({ status: 'winner' }), entry({ categoryId: 'nope' })] };
  assert.equal(resolveAwards(s, [], { includeProposed: true }).all.length, 0);
});

t('status is never inferred: coverage, dates or tags alone never put a film in a category', () => {
  const items = [item('article:hexed', { filmKey: 'hexed', tags: ['Best Picture', 'Oscars'] })];
  const r = resolveAwards({ categories: cats, awards: [] }, items, { includeProposed: true });
  assert.equal(r.all.length, 0);
  assert.ok(r.major.every((g) => g.entries.length === 0), 'majors exist as empty selectors');
  assert.equal(r.spotlight.length, 0, 'an empty spotlight is not rendered at all');
});

t('one film in several categories, several coverage pieces, ordered by status', () => {
  const items = [item('article:x'), item('video:abc', { youtubeId: 'abc' }), item('mock-1')];
  const s = { categories: cats, spotlightOrder: ['sound'], awards: [
    entry({ id: 'vfx', categoryId: 'visual-effects', coverage: ['x', 'abc'] }),
    entry({ id: 'snd', categoryId: 'sound', coverage: ['mock-1'] }),
    entry({ id: 'snd2', categoryId: 'sound', filmTitle: 'Another', status: 'winner', sources: [{ label: 's', url: 'https://example.org' }] }),
  ] };
  const r = resolveAwards(s, items);
  assert.deepEqual(r.spotlight.map((g) => g.category.id), ['sound', 'visual-effects'], 'the editor\'s order first');
  assert.deepEqual(r.spotlight[0].entries.map((e) => e.id), ['snd2', 'snd'], 'a winner before a spotlight');
  assert.deepEqual(r.spotlight[1].entries[0].coverageItems.map((i) => i.id), ['article:x', 'video:abc']);
  assert.deepEqual(categoriesByItem(r.all).get('article:x'), ['visual-effects']);
});

t('refs match an item id, an article slug or a YouTube id, never a substring', () => {
  assert.ok(refMatches('hexed', item('article:hexed')));
  assert.ok(refMatches('abc', item('video:abc', { youtubeId: 'abc' })));
  assert.ok(!refMatches('hex', item('article:hexed')));
});

t('only the owner approves: every approved entry carries the date he approved it', () => {
  /* Approval is the owner's alone. The Hexed HQ Spotlight was approved by him
     on 2026-12-12; an approved entry without approvedOn means someone else
     set it. */
  for (const a of season.awards.filter((x) => x.approved)) {
    assert.match(String(a.approvedOn ?? ''), /^\d{4}-\d{2}-\d{2}$/, `${a.id}: approved without approvedOn`);
  }
  const review = awardsReview(season);
  assert.equal(review.length, season.awards.length);
  for (const row of review) assert.ok(row.note.length > 20, `${row.id} carries a note for the owner`);
  assert.ok(season.awards.every((a) => !['shortlisted', 'nominated', 'winner', 'verified-campaign', 'editorial-contender'].includes(a.status)), 'nothing beyond HQ Spotlight is proposed on the owner\'s behalf');
});

t('the local layout fixture is fake, unapproved and never loaded without its flag', () => {
  const fx = JSON.parse(readFileSync(new URL('./fixtures/fyc-awards-fixture.json', import.meta.url), 'utf8'));
  assert.ok(fx.awards.every((a) => a.approved === false && a.status === 'hq-spotlight'));
  assert.ok(fx.awards.filter((a) => a.person).every((a) => /^Fixture /.test(a.person)));
  const page = readFileSync(new URL('../src/pages/fyc/[season].astro', import.meta.url), 'utf8');
  assert.match(page, /PUBLIC_FYC_AWARDS_FIXTURE === 'true'/);
  for (const wf of ['branch-preview.yml', 'deploy.yml']) {
    const y = readFileSync(new URL(`../.github/workflows/${wf}`, import.meta.url), 'utf8');
    assert.doesNotMatch(y, /PUBLIC_FYC_AWARDS_FIXTURE/, wf);
  }
});

console.log(`fyc-awards: ${n} passed`);
