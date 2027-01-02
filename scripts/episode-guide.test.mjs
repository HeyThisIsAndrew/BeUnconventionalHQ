/*
  Episode guide (src/lib/episode-guide.ts): a hub's schedule, built from the
  air dates in its document and nothing else. Dates stay YYYY-MM-DD strings
  (CLAUDE.md hard rule 1), so this runs under a zone west of Greenwich too:
  TZ=America/Los_Angeles node scripts/episode-guide.test.mjs
*/
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildEpisodeGuide, episodesNamedIn } from '../src/lib/episode-guide.ts';

const docs = JSON.parse(readFileSync(new URL('../src/data/videos.json', import.meta.url), 'utf8'));
const hp = docs.find((d) => d._type === 'featuredBrand' && d.slug?.current === 'harry-potter');
let passed = 0;
const t = (name, fn) => { fn(); passed++; console.log('  ok ', name); };

t('the Harry Potter guide is the owner-supplied schedule: 8 episodes, 2 on Dec 25, Sundays Jan 3 to Feb 7', () => {
  const g = buildEpisodeGuide(hp, { today: '2026-12-01' });
  assert.ok(g);
  assert.equal(g.count, 8);
  assert.equal(g.days.length, 7);
  assert.deepEqual(g.days[0], {
    airDate: '2026-12-25', label: 'Fri, Dec 25, 2026', shortLabel: 'Fri, Dec 25', premiere: true, state: 'next', review: null,
    episodes: [{ number: 1, title: 'The Boy Who Lived', hasTitle: true }, { number: 2, title: 'The Sorting Hat', hasTitle: true }],
  });
  assert.deepEqual(g.days.slice(1).map((d) => d.label), [
    'Sun, Jan 3, 2027', 'Sun, Jan 10, 2027', 'Sun, Jan 17, 2027', 'Sun, Jan 24, 2027', 'Sun, Jan 31, 2027', 'Sun, Feb 7, 2027',
  ]);
  assert.equal(g.summary, 'Premieres Friday, Dec 25, 2026 with two episodes. Eight episodes in all, then weekly on Sundays through Feb 7, 2027.');
});

t('no invented titles: HBO has named the first two, and the rest read "Episode N"', () => {
  const titled = Object.fromEntries(hp.episodeGuide.episodes.filter((e) => e.title).map((e) => [e.number, e.title]));
  assert.equal(titled[1], 'The Boy Who Lived');
  assert.equal(titled[2], 'The Sorting Hat');
  for (const e of buildEpisodeGuide(hp).days.flatMap((d) => d.episodes)) assert.equal(e.title, titled[e.number] ?? `Episode ${e.number}`);
});

t('a title, once added, replaces "Episode N"', () => {
  const g = buildEpisodeGuide({ episodeGuide: { episodes: [{ number: 1, airDate: '2027-01-03', title: 'Pilot' }] } }, { today: '2026-12-01' });
  assert.equal(g.days[0].episodes[0].title, 'Pilot');
  assert.equal(g.summary, 'Premieres Sunday, Jan 3, 2027.');
});

t('"weekly" only when it is: an irregular gap says "through" instead', () => {
  const g = buildEpisodeGuide({ episodeGuide: { episodes: [
    { number: 1, airDate: '2027-01-03' }, { number: 2, airDate: '2027-01-10' }, { number: 3, airDate: '2027-01-24' },
  ] } }, { today: '2026-12-01' });
  assert.equal(g.summary, 'Premieres Sunday, Jan 3, 2027. Three episodes in all, through Jan 24, 2027.');
});

t('no guide, an empty one, or only malformed dates render nothing', () => {
  assert.equal(buildEpisodeGuide({}), null);
  assert.equal(buildEpisodeGuide(null), null);
  assert.equal(buildEpisodeGuide({ episodeGuide: { episodes: [] } }), null);
  assert.equal(buildEpisodeGuide({ episodeGuide: { episodes: [{ number: 1, airDate: 'soon' }] } }), null);
});

t('what has aired, what is next, what is later', () => {
  const g = buildEpisodeGuide(hp, { today: '2027-01-03' });
  assert.deepEqual(g.days.map((d) => d.state), ['aired', 'aired', 'next', 'upcoming', 'upcoming', 'upcoming', 'upcoming']);
  assert.equal(g.aired, 3);
  assert.match(g.summary, /^Premiered Friday, Dec 25, 2026 with two episodes\./);
});

t('episode numbers in a headline', () => {
  for (const [text, numbers] of [
    ['Harry Potter Episode 3 Review', [3]], ['Harry Potter Ep. 4: The Troll', [4]], ['Episodes 1 & 2 Review', [1, 2]],
    ['Episodes 5-7 recap', [5, 6, 7]], ['Episode 3 and Episode 4', [3, 4]], ['Why 2 Hours Already Beats the Movies', []],
    ['Keep 3 wands', []], ['Episode 2027', []],
  ]) assert.deepEqual(episodesNamedIn(text), numbers, text);
});

t('the owner links the first two episodes to the review that covers them both', () => {
  const ids = hp.episodeGuide.episodes.filter((e) => e.airDate === '2026-12-25').map((e) => e.review);
  const review = docs.find((d) => d.youtubeId === ids[0]);
  assert.ok(review && ids.every((id) => id === ids[0]));
  const g = buildEpisodeGuide(hp, { coverage: [review], today: '2027-01-01' });
  assert.equal(g.days[0].review, review);
  assert.ok(g.days.slice(1).every((d) => d.review === null), 'no other episode borrows it');
});

t('a weekly review attaches itself by its headline or an exact tag', () => {
  const at = (title, publishedAt, more = {}) => ({ title, publishedAt, ...more });
  const reaction = at('Harry Potter Episode 3 Reaction', '2027-01-04T05:00:00Z', { youtubeTags: ['Reaction'] });
  const review = at('Harry Potter Episode 3 Review', '2027-01-05T05:00:00Z', { youtubeTags: ['Review'] });
  const early = at('Harry Potter Episode 4 Predictions', '2027-01-05T05:00:00Z');
  const tagged = at('The Mirror Changes Everything', '2027-01-18T20:00:00Z', { youtubeTags: ['Episode 5', 'Harry Potter episode 6 preview'] });
  const article = { title: 'Harry Potter Episode 6 Review', date: '2027-01-24', tags: ['Review'] };
  const { days } = buildEpisodeGuide(hp, { coverage: [reaction, review, early, tagged, article], today: '2027-01-25' });
  const of = (n) => days.find((d) => d.episodes.some((e) => e.number === n)).review;
  assert.equal(of(3), review, 'a review beats an earlier reaction');
  assert.equal(of(4), null, 'nothing published before the episode aired is its review');
  assert.equal(of(5), tagged, 'an exact tag counts, a search phrase does not');
  assert.equal(of(6), article, 'an article dated the day it aired');
});

t('the hub page renders the guide from the helper, never from hardcoded dates', () => {
  const page = readFileSync(new URL('../src/pages/featured/[slug].astro', import.meta.url), 'utf8');
  const guide = readFileSync(new URL('../src/components/featured/EpisodeGuide.astro', import.meta.url), 'utf8');
  assert.match(page, /buildEpisodeGuide\(event as any, \{ coverage: unifiedContent \}\)/);
  assert.match(page, /<EpisodeGuide guide=\{episodeGuide\}/);
  assert.match(guide, /<time class="eg-date" datetime=\{day\.airDate\}>/);
  assert.ok(!/2026-12-25|Dec 25/.test(page + guide), 'no schedule date in the template');
});

console.log(`✅ ${passed} passed, 0 failed.`);
