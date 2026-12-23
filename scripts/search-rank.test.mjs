/*
  THE SHARED SEARCH RANKING ENGINE (src/lib/search-rank.ts).

  One engine ranks for the command palette, WebMCP and the server MCP. It
  replaced two copies of a bare Fuse.js search (threshold 0.4, no relevance
  gate) that put Clayface first for "Dune review", the Disney and PlayStation
  hubs under "DC Studios", and every review on the site under "FYC".

  Offline, on fixed fixtures, so a content sync can never turn it red. The
  built-index matrix (precision and MRR over real content) lives in
  scripts/e2e-search-relevance.test.mjs.
*/
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const {
  normalizeText, compactText, parseQuery, rankSearch, isValidEntry,
  dedupeEntries, canonicalKey, defaultSuggestions, isUpcomingEvent,
} = await import(join(ROOT, 'src/lib/search-rank.ts'));

let passed = 0;
let failed = 0;
function test(name, fn) {
  try { fn(); console.log(`  ✓ ${name}`); passed += 1; }
  catch (e) { console.log(`  ✗ ${name}\n    ${e.message}`); failed += 1; }
}

const NOW = new Date(2026, 11, 15, 12);
const yt = (id) => `https://www.youtube.com/watch?v=${id}`;

const FIXTURE = [
  { id: 'dc-comics', slug: 'dc-comics', type: 'hub', title: 'DC Hub', url: '/featured/dc-comics', hubCategory: 'franchise', aliases: ['dc studios', 'dc comics', 'dcu'] },
  { id: 'disney', slug: 'disney', type: 'hub', title: 'Disney Hub', url: '/featured/disney', hubCategory: 'studio', tags: ['disney', 'pixar'] },
  { id: 'marvel-comics', slug: 'marvel-comics', type: 'hub', title: 'Marvel Hub', url: '/featured/marvel-comics', hubCategory: 'franchise', aliases: ['marvel', 'mcu'] },
  { id: 'warner-bros', slug: 'warner-bros', type: 'hub', title: 'Warner Bros. Hub', url: '/featured/warner-bros', hubCategory: 'studio', aliases: ['warner bros', 'wb'] },
  { id: 'playstation', slug: 'playstation', type: 'hub', title: 'PlayStation Hub', url: '/featured/playstation', hubCategory: 'gaming', aliases: ['ps5'] },
  { id: 'apple-tv-plus', slug: 'apple-tv-plus', type: 'hub', title: 'Apple TV+ Hub', url: '/featured/apple-tv-plus', hubCategory: 'streamer', aliases: ['apple tv plus', 'apple tv'] },
  { id: 'fyc-hub', type: 'hub', title: 'FYC Oscars 2026', url: '/fyc', aliases: ['fyc', 'for your consideration', 'awards season'], pinFor: ['fyc'] },
  { id: 'about', type: 'page', title: 'About', url: '/about', aliases: ['masthead'], excludeFromDefault: true },
  { id: 'ethics', type: 'page', title: 'Ethics Policy', url: '/ethics', aliases: ['editorial standards'], excludeFromDefault: true },

  { id: 'a-dune-mkt', type: 'article', title: 'Dune: Part Three | The Architecture of Viral Theater Marketing', url: '/intel/dune-mkt', date: '2026-12-01', kind: 'NEWS', category: 'film', fyc: true, hubs: ['warner-bros'] },
  { id: 'a-dune-rev', type: 'article', title: 'Dune: Part Three Review', url: '/intel/dune-rev', date: '2026-11-20', kind: 'REVIEW', category: 'film', fyc: true, hubs: ['warner-bros'] },
  { id: 'v-clayface', type: 'video', title: 'Clayface Review: The Best DCU Movie Yet?', url: yt('clayface001'), date: '2026-12-10', kind: 'REVIEW', category: 'film', hubs: ['dc-comics'], tags: ['dc studios', 'review'] },
  { id: 'a-hexed', type: 'article', title: 'Hexed: How Walt Disney Animation Broke Its Own Mold', url: '/intel/hexed', date: '2026-11-25', kind: 'ANALYSIS', category: 'film', fyc: true, hubs: ['disney'] },
  { id: 'v-spidey', type: 'video', title: 'Spider-Man Brand New Day Review', url: yt('spidey00001'), date: '2026-08-01', kind: 'REVIEW', category: 'film', hubs: ['marvel-comics'] },
  { id: 'v-lanterns', type: 'video', title: 'Lanterns Finale Review', url: yt('lanterns001'), date: '2026-10-01', kind: 'REVIEW', category: 'tv', hubs: ['dc-comics'] },
  { id: 'v-oscar-tag', type: 'video', title: 'Sinners Movie Review', url: yt('sinners0001'), date: '2026-04-01', kind: 'REVIEW', category: 'film', tags: ['sinners', 'oscar buzz'] },
  { id: 'a-about-time', type: 'article', title: 'About Time: A Rewatch', url: '/intel/about-time', date: '2026-03-01', kind: 'REVIEW', category: 'film' },

  { id: 'ev-oscars', slug: 'the-oscars', type: 'event', title: 'The Oscars', url: '/events/the-oscars', date: '2027-03-14' },
  { id: 'ev-cancelled', slug: 'cancelled-con', type: 'event', title: 'Cancelled Con', url: '/events/cancelled-con', date: '2027-02-01', status: 'cancelled' },
  { id: 'ev-past', slug: 'old-con', type: 'event', title: 'Old Con', url: '/events/old-con', date: '2026-07-23', endDate: '2026-07-26' },
];

const ids = (q, opts) => rankSearch(FIXTURE, q, opts).map((r) => r.item.id);

console.log('Normalisation');
test('punctuation, case, accents and possessives fold together', () => {
  assert.equal(normalizeText('Spider-Man'), 'spider man');
  assert.equal(normalizeText('SPIDER  MAN'), 'spider man');
  assert.equal(normalizeText('Gunn’s'), 'gunn');
  assert.equal(normalizeText("Gunn's"), 'gunn');
  assert.equal(normalizeText('Pokémon'), 'pokemon');
  assert.equal(normalizeText('Apple TV+'), 'apple tv plus');
  assert.equal(compactText('Spider-Man'), 'spiderman');
});

test('Spider-Man, Spider Man, Spiderman and Spidr Man all find it first', () => {
  for (const q of ['Spider-Man', 'Spider Man', 'spiderman', 'Spidr Man']) {
    assert.equal(ids(q)[0], 'v-spidey', `"${q}"`);
  }
});

console.log('\nTiers');
test('a hub beats every article for its own name, and its aliases', () => {
  assert.equal(ids('DC')[0], 'dc-comics');
  assert.equal(ids('DC Studios')[0], 'dc-comics');
  assert.equal(ids('Warner Brothers')[0], 'warner-bros', 'query rewrite');
  assert.equal(ids('WB')[0], 'warner-bros');
  assert.equal(ids('PS5')[0], 'playstation');
  assert.equal(ids('Apple TV')[0], 'apple-tv-plus', '"tv" inside a name is not the TV category');
});

test('"DC Studios" returns only DC things: no Disney, no PlayStation', () => {
  const r = ids('DC Studios');
  assert.ok(!r.includes('disney') && !r.includes('playstation') && !r.includes('marvel-comics'),
    `unrelated hubs leaked in: ${r.join(', ')}`);
  assert.ok(r.includes('v-clayface') && r.includes('v-lanterns'), 'DC hub members belong');
});

test('a title hub leads the newer stories that open on the same words', () => {
  const hub = (slug, title, releaseDate) => ({ id: `title-${slug}`, type: 'hub', label: 'Title Hub', title: `${title} Coverage`, url: `/titles/${slug}`, aliases: [title.toLowerCase()], excludeFromDefault: true, releaseDate });
  const set = [
    ...FIXTURE,
    hub('spider-man-a-released', 'Spider-Man: A Released Film', '2026-07-31'),
    hub('spider-man-beyond-the-spider-verse', 'Spider-Man: Beyond the Spider-Verse', '2027-06-18'),
    { id: 'a-spidey-new', type: 'article', title: 'Spider-Man: Something Published Today', url: '/intel/spidey-new', date: '2026-12-15' },
  ];
  const run = (q) => rankSearch(set, q, { now: NOW }).map((r) => r.item.id);
  for (const q of ['Spider-Man', 'spider man', 'Spiderman', 'Spider-M']) {
    assert.equal(run(q)[0], 'title-spider-man-beyond-the-spider-verse', `"${q}": the film still to come leads`);
    assert.ok(run(q).includes('a-spidey-new') && run(q).includes('v-spidey'), `"${q}": the stories are still listed`);
  }
  assert.equal(run('Spider-Man review')[0], 'v-spidey', 'an asked-for review still leads');
});

test('pages answer to their names and aliases', () => {
  assert.equal(ids('editorial standards')[0], 'ethics');
  assert.equal(ids('masthead')[0], 'about');
});

test('"About" opens the About page and does not drag in every title with the word', () => {
  assert.deepEqual(ids('About'), ['about']);
});

console.log('\nFYC');
test('"FYC" is the hub, then only verified FYC coverage', () => {
  const r = rankSearch(FIXTURE, 'FYC');
  assert.equal(r[0].item.id, 'fyc-hub');
  for (const { item } of r.slice(1)) assert.ok(item.fyc, `${item.id} is not FYC coverage`);
  assert.ok(!r.some(({ item }) => item.id === 'v-clayface'), 'a review is not FYC coverage because it is a review');
});

test('"For Your Consideration" and "awards season" mean FYC', () => {
  assert.deepEqual(ids('For Your Consideration'), ids('FYC'));
  assert.equal(ids('awards season')[0], 'fyc-hub');
});

test('"Oscars" finds the hub and the event, never an unrelated review', () => {
  const r = ids('Oscars');
  assert.ok(r.indexOf('ev-oscars') > -1 && r.indexOf('ev-oscars') < 3);
  assert.ok(!r.includes('v-clayface'));
});

console.log('\nIntent');
test('intent words parse out of the subject', () => {
  const q = parseQuery('Dune review');
  assert.equal(q.subject, 'dune');
  assert.equal(q.kind, 'REVIEW');
  const f = parseQuery('film reviews');
  assert.equal(f.category, 'film');
  assert.equal(f.kind, 'REVIEW');
  assert.equal(f.subject, '');
});

test('"Dune review" puts the Dune review first and never another film\'s review', () => {
  const r = ids('Dune review');
  assert.equal(r[0], 'a-dune-rev');
  assert.ok(!r.includes('v-clayface') && !r.includes('v-spidey'), `off-subject reviews: ${r.join(', ')}`);
});

test('"film reviews" lists film reviews only', () => {
  const r = rankSearch(FIXTURE, 'film reviews');
  assert.ok(r.length > 0);
  for (const { item } of r) {
    assert.equal(item.kind, 'REVIEW', item.id);
    assert.equal(item.category, 'film', item.id);
  }
});

test('"upcoming events" lists the events page or upcoming events, never past or cancelled', () => {
  const r = ids('upcoming events', { now: NOW });
  assert.ok(!r.includes('ev-past') && !r.includes('ev-cancelled'));
});

console.log('\nAs you type');
test('an unfinished word finds what it is the start of', () => {
  assert.equal(ids('Dun')[0], 'a-dune-mkt');
  assert.ok(ids('Dun').includes('a-dune-rev'));
  assert.equal(ids('Marv')[0], 'marvel-comics', 'the hub leads for the start of its own name');
  assert.ok(ids('Hexe').includes('a-hexed'));
  assert.ok(ids('Clayf').includes('v-clayface'));
});

test('earlier words are whole, the last is the one being typed', () => {
  assert.equal(ids('Dune: Part Th')[0], 'a-dune-mkt');
  assert.equal(ids('dune rev')[0], 'a-dune-rev', '"rev" is the start of Review');
  assert.ok(ids('Spider-M').includes('v-spidey'));
  assert.ok(ids('spiderm').includes('v-spidey'), 'a joined pair counts, as in the whole-word tier');
  assert.ok(!ids('dune rev').includes('v-clayface'), 'every finished word must still be there');
});

test('hubs and pages answer from the first letter, titles from the second', () => {
  assert.ok(ids('M').includes('marvel-comics'));
  assert.ok(!ids('M').some((id) => id.startsWith('a-') || id.startsWith('v-')), 'one letter never lists titles');
  assert.ok(ids('Ma').includes('a-dune-mkt'), 'two letters reach titles ("Marketing")');
});

test('an unfinished intent word is completed, so the intent still filters', () => {
  assert.deepEqual(ids('Dune rev'), ids('Dune review'));
  assert.deepEqual(ids('dune revi'), ids('Dune review'));
});

test('a name leads over an alias, and the start of a name over a later word', () => {
  assert.equal(ids('M')[0], 'marvel-comics', 'Marvel before Masthead');
  assert.ok(ids('A').includes('apple-tv-plus'), 'one letter that is a stopword still starts a name');
  assert.ok(!ids('A').some((id) => id.startsWith('a-') || id.startsWith('v-')));
});

test('the unfinished word never completes a stopword', () => {
  assert.ok(!ids('th').includes('ev-oscars'), '"th" is not "The" Oscars');
  assert.deepEqual(ids('the'), []);
});

test('a typo in the word being typed is forgiven once it is long enough', () => {
  assert.equal(ids('Marvl')[0], 'marvel-comics');
  assert.ok(ids('Clayfce').includes('v-clayface'));
  assert.ok(!ids('Mrv').includes('marvel-comics'), 'under four letters, no typo');
});

test('a finished word ranks exactly as it did: prefixes are a fallback', () => {
  const before = ids('dc');
  assert.equal(before[0], 'dc-comics');
  assert.ok(!before.includes('disney'));
  assert.equal(ids('Dune review')[0], 'a-dune-rev');
});

console.log('\nNoise');
test('nonsense returns nothing rather than the nearest-looking thing', () => {
  assert.deepEqual(ids('xqzvbn wplm'), []);
});

test('short words never fuzz: "DC" does not match "DCU"-less "Disney"', () => {
  assert.ok(!ids('DC').includes('disney'));
  assert.ok(!ids('wb').includes('a-about-time'));
});

test('a blank or stopword query returns nothing', () => {
  assert.deepEqual(ids(''), []);
  assert.deepEqual(ids('   '), []);
  assert.deepEqual(ids('the'), []);
});

test('the type filter and the limit are honoured', () => {
  const r = rankSearch(FIXTURE, 'review', { type: 'video', limit: 2 });
  assert.ok(r.length > 0 && r.length <= 2);
  assert.ok(r.every(({ item }) => item.type === 'video'));
});

test('ranking is deterministic: same input, same order, whatever the input order', () => {
  const a = ids('review');
  const b = rankSearch([...FIXTURE].reverse(), 'review').map((r) => r.item.id);
  assert.deepEqual(a, b);
});

console.log('\nRecord hygiene');
test('invalid records are rejected', () => {
  const bad = [
    { id: 'x1', type: 'video', title: 'No URL', url: '' },
    { id: 'x2', type: 'video', title: 'Hash', url: '#' },
    { id: 'x3', type: 'page', title: 'Script', url: 'javascript:alert(1)' },
    { id: 'x4', type: 'page', title: 'Undefined', url: '/featured/undefined' },
    { id: 'x5', type: 'page', title: '', url: '/x' },
    { id: 'x6', type: 'page', title: 'Relative', url: 'intel' },
    null,
  ];
  for (const e of bad) assert.equal(isValidEntry(e), false, JSON.stringify(e));
  assert.equal(isValidEntry({ id: 'ok', type: 'page', title: 'OK', url: '/ok' }), true);
});

test('duplicates collapse on the canonical id, first one wins', () => {
  const a = { id: 'v1', type: 'video', title: 'A', url: 'https://www.youtube.com/watch?v=abcdefghijk' };
  const b = { id: 'v1-dupe', type: 'video', title: 'A again', url: 'https://youtu.be/abcdefghijk' };
  const c = { id: 'p', type: 'page', title: 'P', url: '/p' };
  assert.equal(canonicalKey(a), canonicalKey(b));
  assert.deepEqual(dedupeEntries([a, b, c]).map((e) => e.id), ['v1', 'p']);
});

console.log('\nDefault view');
test('cancelled and finished events are never volunteered', () => {
  const view = defaultSuggestions(FIXTURE, { size: 30, now: NOW }).map((e) => e.id);
  assert.ok(view.includes('ev-oscars'));
  assert.ok(!view.includes('ev-cancelled'), 'cancelled');
  assert.ok(!view.includes('ev-past'), 'finished');
  assert.ok(!view.includes('about') && !view.includes('ethics'), 'excludeFromDefault');
});

test('isUpcomingEvent reads status and end date', () => {
  assert.equal(isUpcomingEvent(FIXTURE.find((e) => e.id === 'ev-cancelled'), NOW), false);
  assert.equal(isUpcomingEvent({ type: 'event', title: 'x', url: '/x', date: '2026-12-14', endDate: '2026-12-16' }, NOW), true);
});

console.log(`\n${failed ? '❌' : '✅'} ${passed} passed, ${failed} failed.`);
if (failed) process.exit(1);
