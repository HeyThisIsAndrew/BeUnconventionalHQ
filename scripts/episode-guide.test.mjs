/*
  Episode guide (src/lib/episode-guide.ts): a hub's schedule, built from the
  air dates in its document and nothing else. Dates stay YYYY-MM-DD strings
  (CLAUDE.md hard rule 1), so this runs under a zone west of Greenwich too:
  TZ=America/Los_Angeles node scripts/episode-guide.test.mjs
*/
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildEpisodeGuide } from '../src/lib/episode-guide.ts';

const docs = JSON.parse(readFileSync(new URL('../src/data/videos.json', import.meta.url), 'utf8'));
const hp = docs.find((d) => d._type === 'featuredBrand' && d.slug?.current === 'harry-potter');
let passed = 0;
const t = (name, fn) => { fn(); passed++; console.log('  ok ', name); };

t('the Harry Potter guide is the owner-supplied schedule: 8 episodes, 2 on Dec 25, Sundays Jan 3 to Feb 7', () => {
  const g = buildEpisodeGuide(hp);
  assert.ok(g);
  assert.equal(g.count, 8);
  assert.equal(g.days.length, 7);
  assert.deepEqual(g.days[0], {
    airDate: '2026-12-25', label: 'Fri, Dec 25, 2026', premiere: true,
    episodes: [{ number: 1, title: 'Episode 1' }, { number: 2, title: 'Episode 2' }],
  });
  assert.deepEqual(g.days.slice(1).map((d) => d.label), [
    'Sun, Jan 3, 2027', 'Sun, Jan 10, 2027', 'Sun, Jan 17, 2027', 'Sun, Jan 24, 2027', 'Sun, Jan 31, 2027', 'Sun, Feb 7, 2027',
  ]);
  assert.equal(g.summary, 'Premieres Friday, Dec 25, 2026 with two episodes. Eight episodes in all, then weekly on Sundays through Feb 7, 2027.');
});

t('no invented titles: the data carries none, every row reads "Episode N"', () => {
  assert.ok(hp.episodeGuide.episodes.every((e) => !('title' in e)));
  assert.ok(buildEpisodeGuide(hp).days.flatMap((d) => d.episodes).every((e) => e.title === `Episode ${e.number}`));
});

t('a title, once added, replaces "Episode N"', () => {
  const g = buildEpisodeGuide({ episodeGuide: { episodes: [{ number: 1, airDate: '2027-01-03', title: 'Pilot' }] } });
  assert.equal(g.days[0].episodes[0].title, 'Pilot');
  assert.equal(g.summary, 'Premieres Sunday, Jan 3, 2027.');
});

t('"weekly" only when it is: an irregular gap says "through" instead', () => {
  const g = buildEpisodeGuide({ episodeGuide: { episodes: [
    { number: 1, airDate: '2027-01-03' }, { number: 2, airDate: '2027-01-10' }, { number: 3, airDate: '2027-01-24' },
  ] } });
  assert.equal(g.summary, 'Premieres Sunday, Jan 3, 2027. Three episodes in all, through Jan 24, 2027.');
});

t('no guide, an empty one, or only malformed dates render nothing', () => {
  assert.equal(buildEpisodeGuide({}), null);
  assert.equal(buildEpisodeGuide(null), null);
  assert.equal(buildEpisodeGuide({ episodeGuide: { episodes: [] } }), null);
  assert.equal(buildEpisodeGuide({ episodeGuide: { episodes: [{ number: 1, airDate: 'soon' }] } }), null);
});

t('the hub page renders the guide from the helper, never from hardcoded dates', () => {
  const page = readFileSync(new URL('../src/pages/featured/[slug].astro', import.meta.url), 'utf8');
  assert.match(page, /const episodeGuide = buildEpisodeGuide\(event as any\);/);
  assert.match(page, /<time class="hub-episodes-date" datetime=\{day\.airDate\}>\{day\.label\}<\/time>/);
  assert.ok(!/2026-12-25|Dec 25, 2026/.test(page), 'no schedule date in the template');
});

console.log(`✅ ${passed} passed, 0 failed.`);
