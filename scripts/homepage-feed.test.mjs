/**
 * The homepage content model (src/lib/homepage-feed.ts).
 *
 * The previous homepage attempt white-screened on date math over an empty
 * array. These assert the builder survives every empty or malformed input it
 * can be handed, never repeats a story, and only ever emits copy it was given.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  buildHomepageFeed,
  mapArticle,
  mapVideo,
  toTime,
  formatDuration,
  readTimeFromHtml,
  normalizeCategory,
  pickPullQuote,
  newUntil,
  NEW_FOR_MS,
  isEventStory,
} from '../src/lib/homepage-feed.ts';
import { pickFeaturedHighlights } from '../src/lib/featured-highlights.ts';

let passed = 0;
const test = (name, fn) => {
  try {
    fn();
    passed++;
  } catch (err) {
    process.exitCode = 1;
    console.error(`✗ ${name}\n  ${err.message}`);
  }
};

const deps = {
  timeZone: 'America/Los_Angeles',
  articleHref: (a) => (a.slug ? `/intel/${a.slug}` : ''),
  isExternalArticle: () => false,
  articleImage: (raw) => ({ src: raw, srcset: '' }),
  videoImage: (raw) => ({ src: raw, srcset: '' }),
};

const art = (n, over = {}) =>
  mapArticle(
    {
      guid: `g${n}`,
      slug: `a${n}`,
      title: `Article ${n}`,
      excerpt: `Deck ${n}`,
      image: `https://img/${n}.jpg`,
      category: 'Film',
      contentType: 'Review',
      isoDate: `2026-09-${String(10 + n).padStart(2, '0')}T12:00:00Z`,
      tags: [],
      bodyHtml: '<p>word</p>',
      ...over,
    },
    deps,
  );
const vid = (n, over = {}) =>
  mapVideo(
    {
      youtubeId: `v${n}`,
      title: `Video ${n}`,
      description: 'First line here. Second line.',
      thumbnail: `https://i.ytimg.com/vi/v${n}/hqdefault.jpg`,
      category: 'TV',
      publishedAt: `2026-08-${String(10 + n).padStart(2, '0')}T12:00:00Z`,
      durationSeconds: 768,
      ...over,
    },
    deps,
  );

test('hero chips carry the /feed metadata pair, never "Video"', () => {
  /* WHOSE and WHAT (getDisplayTagSlots, src/lib/tags.ts), as on /feed. The
     chips used to read FILM | VIDEO: the row label and the play button. */
  const v = vid(1, { badge1: 'SONY PICTURES', coverageType: 'REACTION' });
  assert.equal(v.brand, 'SONY PICTURES');
  assert.equal(v.kicker, 'REACTION');
  const tagged = vid(2, { youtubeTags: ['Lanterns', 'Lanterns Review'] });
  assert.equal(tagged.brand, 'DC');
  assert.equal(tagged.kicker, 'REVIEW');
  const bare = vid(3);
  assert.equal(bare.brand, '');
  assert.equal(bare.kicker, '', 'an unclassified video must not fall back to "Video"');
  /* Owner brief P3 (2026-12-17): an ARTICLE is a REVIEW only with a score;
     unscored, it reads ANALYSIS. A video review keeps its label. */
  assert.equal(art(4, { contentType: 'Review' }).kicker, 'ANALYSIS');
  assert.equal(art(5, { contentType: 'Review', editorial: { score: { value: 8, best: 10 } } }).kicker, 'REVIEW');
});

test('empty stores build an empty page, not a crash', () => {
  const feed = buildHomepageFeed([], [], { featured: { title: 'Lanterns', match: 'lanterns' } });
  assert.deepEqual(feed.hero, []);
  assert.equal(feed.intel.lead, null);
  assert.deepEqual(feed.intel.orbit, []);
  assert.equal(feed.featured, null);
  assert.equal(feed.quote, null);
  assert.deepEqual(feed.rail, []);
});

test('non-array and null inputs are tolerated', () => {
  assert.doesNotThrow(() => buildHomepageFeed(undefined, null));
  assert.doesNotThrow(() => buildHomepageFeed([null, undefined], [null]));
});

test('unparseable dates never produce Invalid Date', () => {
  assert.equal(toTime('not a date'), 0);
  assert.equal(toTime(undefined), 0);
  assert.equal(toTime(''), 0);
  const a = art(1, { isoDate: 'garbage' });
  assert.equal(a.publishDate, '');
  assert.equal(a.displayDate, '');
  assert.doesNotThrow(() => buildHomepageFeed([a], []));
});

test('mappers reject records with no title or no destination', () => {
  assert.equal(art(1, { title: '' }), null);
  assert.equal(art(1, { slug: '' }), null);
  assert.equal(vid(1, { youtubeId: '' }), null);
  assert.equal(vid(1, { isShort: true }), null, 'the rail is long-form only');
});

test('Intel takes leftover articles after the hero while Watching stays newest-first', () => {
  const articles = [1, 2, 3, 4, 5, 6, 7, 8].map(n => art(n, { category: 'Film' }));
  const videos = [1, 2, 3, 4, 5, 6].map(n => vid(n, { category: 'TV' }));
  const feed = buildHomepageFeed(articles, videos);
  const heroIds = new Set(feed.hero.map(p => p.story.id));
  assert.equal(feed.hero.find(p => p.key === 'latest').story.id, 'article:g8');
  assert.equal(feed.hero.find(p => p.key === 'film').story.id, 'article:g7');
  assert.equal(feed.intel.lead.id, 'article:g6', 'Intel leads with the newest leftover article not in the hero');
  assert.ok(![feed.intel.lead, ...feed.intel.orbit].some(s => heroIds.has(s.id)), 'Intel does not repeat hero articles when leftovers exist');
  assert.equal(feed.rail[0].id, 'video:v6');
  for (const list of [feed.hero.map(p => p.story), [feed.intel.lead, ...feed.intel.orbit], feed.rail]) {
    const ids = list.map(story => story.id);
    assert.equal(new Set(ids).size, ids.length, 'a section must remain internally unique');
  }
});

test('hero panels keep the fixed order; LATEST takes the newest, each category its newest left', () => {
  const articles = [
    art(1, { category: 'Film' }),
    art(2, { category: 'TV' }),
    art(3, { category: 'Games' }),
    art(4, { category: 'Events' }),
    art(5, { category: 'Film' }),
  ];
  const feed = buildHomepageFeed(articles, []);
  /* Latest first (pipeline brief, 2026-12-16): the accordion opens panel 0. */
  assert.deepEqual(feed.hero.map((p) => p.key), ['latest', 'film', 'tv', 'games', 'events']);
  assert.equal(feed.hero[1].story.id, 'article:g1', 'FILM shows the newest Film story LATEST left');
  const latest = feed.hero[0];
  assert.equal(latest.story.id, 'article:g5', 'LATEST is the newest story of all');
  assert.equal('isNew' in latest, false, 'NEW is decided in the browser from newUntil(), not baked into the build');
});

test('event coverage of any category fills the Events tile; its own category takes the next newest', () => {
  /* Andrew, 2026-12: The Game Awards article is category Games, tagged
     "Events" and "Event". The Events tile kept LA Comic Con (category Events,
     months older) because only the category field was read. */
  const articles = [
    art(1, { category: 'Events' }),                                   // LA Comic Con
    art(2, { category: 'Games' }),                                    // older Games story
    art(3, { category: 'Games', tags: ['Gaming', 'Events', 'Event'] }), // The Game Awards
    art(4, { category: 'Film' }),
    art(5, { category: 'Film' }),                                     // newest: LATEST
  ];
  const feed = buildHomepageFeed(articles, []);
  const tile = (key) => feed.hero.find((p) => p.key === key)?.story.id;
  assert.deepEqual(feed.hero.map((p) => p.key), ['latest', 'film', 'games', 'events'], 'panels keep the fixed order');
  assert.equal(tile('events'), 'article:g3', 'the event-tagged Games story takes Events');
  assert.equal(tile('games'), 'article:g2', 'Games takes its next newest story');
  assert.equal(tile('latest'), 'article:g5');

  // An untagged Games story never reaches Events.
  const plain = buildHomepageFeed([art(1, { category: 'Events' }), art(2, { category: 'Games' })], []);
  assert.equal(plain.hero.find((p) => p.key === 'events')?.story.id, 'article:g1');

  // A video's topics count too.
  const v = vid(1, { category: 'Film', tags: ['film', 'events'] });
  assert.equal(v.isEvent, true);

  // A featured: true event-tagged story takes precedence in Events even when cross-category (owner rule 4).
  const pinned = buildHomepageFeed([
    art(1, { category: 'Events' }),
    art(2, { category: 'Games', tags: ['Events'], editorial: { featured: true } }),
    art(3, { category: 'Film' }),
  ], []);
  assert.equal(pinned.hero.find((p) => p.key === 'events')?.story.id, 'article:g2');
  assert.equal(pinned.hero.find((p) => p.key === 'latest')?.story.id, 'article:g3');
});

test('two event stories in one category: Events takes the newest remaining event-tagged story, category takes the next newest', () => {
  const feed = buildHomepageFeed([
    art(1, { category: 'Events' }),
    art(2, { category: 'Games', tags: ['Events'] }), // older event-tagged Games story
    art(3, { category: 'Games', tags: ['Events'] }), // newest event-tagged Games story
    art(4, { category: 'Film' }),
    art(5, { category: 'Film' }),
  ], []);
  const tile = (key) => feed.hero.find((p) => p.key === key)?.story.id;
  assert.equal(tile('events'), 'article:g3');
  assert.equal(tile('games'), 'article:g2');
});

test('skipLatest sends one story to its own tile, and a newer one still replaces it', () => {
  const opts = { skipLatest: new Set(['article:g3']) };
  const base = [art(1, { category: 'TV' }), art(2, { category: 'Film' }), art(3, { category: 'TV' })];
  const tile = (feed, key) => feed.hero.find((p) => p.key === key)?.story.id;
  const now = buildHomepageFeed(base, [], opts);
  assert.equal(tile(now, 'tv'), 'article:g3');
  assert.equal(tile(now, 'latest'), 'article:g2');
  const later = buildHomepageFeed([...base, art(4, { category: 'TV' }), art(5, { category: 'Film' })], [], opts);
  assert.equal(tile(later, 'tv'), 'article:g4', 'not a pin');
});

test('isEventStory: exact own tags or content type, never a substring', () => {
  assert.equal(isEventStory('Events', []), true);
  assert.equal(isEventStory('Games', ['Event']), true);
  assert.equal(isEventStory('Games', ['events']), true);
  assert.equal(isEventStory('Film', [], 'Event Coverage'), true);
  assert.equal(isEventStory('Games', ['Eventide', 'Game Awards Event Recap', 'The Game Awards']), false);
  assert.equal(isEventStory('Games', null), false);
});

test('a category takes its newest story whether article or video, even from the featured world', () => {
  /* Andrew's report: the TV panel showed an older article while the newest
     TV piece was a Lanterns video, because articles led every category and
     Featured claimed the whole Lanterns world before the hero picked. */
  /* g9 is the newest story of all, so LATEST takes it and TV gets its own. */
  const articles = [art(1, { category: 'TV' }), art(9, { category: 'Games', isoDate: '2026-12-01T12:00:00Z' })];
  const videos = [vid(1, { category: 'TV', title: 'Lanterns Episode 9', publishedAt: '2026-09-20T12:00:00Z' })];
  const feed = buildHomepageFeed(articles, videos, { featured: { title: 'Lanterns', match: 'lanterns' } });
  const tv = feed.hero.find((p) => p.key === 'tv');
  assert.equal(tv.story.type, 'video');
  assert.equal(tv.story.id, 'video:v1');
  const ids = [...feed.hero.map((p) => p.story.id), ...(feed.featured ? [feed.featured.lead.id, ...feed.featured.items.map((s) => s.id)] : [])];
  assert.equal(new Set(ids).size, ids.length, 'the hero and Featured never repeat a story');
});

test('newest wins: an older story never outranks a newer one in its tile unless pinned', () => {
  /* Andrew, 2026-12, "newest wins". The tiles used to prefer the Featured
     Highlights mix, which held a Nov 6 article over a Nov 26 Hexed video.
     A stray heroPicks option must change nothing. */
  const articles = [art(1, { category: 'Film', isoDate: '2026-11-06T12:00:00Z' })];
  const videos = [
    vid(1, { category: 'Film', title: 'Hexed Early Reaction', publishedAt: '2026-11-26T12:00:00Z' }),
    vid(2, { category: 'Film', title: 'Avengers Doomsday Trailer', publishedAt: '2026-11-30T12:00:00Z' }),
  ];
  const feed = buildHomepageFeed(articles, videos, { heroPicks: ['article:g1'] });
  assert.equal(feed.hero.find((p) => p.key === 'latest').story.id, 'video:v2');
  assert.equal(feed.hero.find((p) => p.key === 'film').story.id, 'video:v1', 'the newer video, not the older article');
});

test('category panels prioritize category-featured stories over unfeatured picks or newer unfeatured stories', () => {
  const articles = [
    art(1, { category: 'Film', isoDate: '2026-10-26T12:00:00Z', featured: true }),
    art(2, { category: 'Games', isoDate: '2026-10-28T12:00:00Z', editorial: { featured: true } }),
  ];
  const videos = [
    vid(1, { category: 'Film', title: 'Newer Film Video', publishedAt: '2026-10-27T12:00:00Z' }),
    vid(2, { category: 'Games', title: 'Older Games Hit', publishedAt: '2026-08-01T12:00:00Z' }),
  ];
  const feed = buildHomepageFeed(articles, videos, { heroPicks: ['video:v1', 'video:v2'] });
  assert.equal(feed.hero.find((p) => p.key === 'film').story.id, 'article:g1', 'featured article wins Film over newer video in heroPicks');
  assert.equal(feed.hero.find((p) => p.key === 'games').story.id, 'article:g2', 'featured article wins Games over high-view video in heroPicks');
});

test('pickFeaturedHighlights: featured first, distinct categories, best performer, newest article', () => {
  const v = (id, category, day, extra = {}) => ({ youtubeId: id, category, publishedAt: `2026-09-${day}T12:00:00Z`, ...extra });
  const videos = [
    v('new1', 'Film', '20'),
    v('new2', 'Film', '19'),
    v('tv', 'TV', '10', { featured: true }),
    v('games', 'Games', '05', { viewCount: 9000 }),
    v('filmHit', 'Film', '04', { viewCount: 99000 }),
  ];
  const articles = [{ slug: 'la', title: 'L.A. Comic Con', isoDate: '2026-09-15T12:00:00Z' }, { slug: 'old', isoDate: '2026-01-01T12:00:00Z' }];
  const picks = pickFeaturedHighlights(videos, articles, (a) => `/intel/${a.slug}`);
  const ids = picks.map((p) => p.youtubeId || p.slug);
  assert.deepEqual([...ids].sort(), ['games', 'la', 'new1', 'tv'].sort(), 'featured TV, newest Film, best Games (a new category beats a bigger Film hit), newest article');
  assert.equal(picks.find((p) => p.slug === 'la').link, '/intel/la');
  assert.deepEqual(pickFeaturedHighlights([], [], () => ''), [], 'empty stores, empty pick');

  const featuredArticles = [
    { slug: 'newest', title: 'Newest Article', isoDate: '2026-10-28T12:00:00Z' },
    { slug: 'featured', title: 'Featured Article', isoDate: '2026-10-26T12:00:00Z', editorial: { featured: true } },
  ];
  const picksWithFeaturedArt = pickFeaturedHighlights(videos, featuredArticles, (a) => `/intel/${a.slug}`);
  assert.ok(picksWithFeaturedArt.some((p) => p.slug === 'featured'), 'manually featured article is picked over a newer unfeatured article');
});

test('a newer story takes LATEST and the one it displaces drops into its category tile', () => {
  /* Andrew, 2026-12: the Avengers Doomsday trailer went to Film and pushed
     Hexed into LATEST. LATEST is the newest story; Hexed moves to Film. */
  const videos = [
    vid(1, { category: 'Film', title: 'Hexed Early Reaction', publishedAt: '2026-11-26T00:00:00Z' }),
    vid(2, { category: 'Film', title: 'Avengers Doomsday Trailer', publishedAt: '2026-11-30T00:00:00Z' }),
  ];
  const feed = buildHomepageFeed([], videos);
  assert.equal(feed.hero.find((p) => p.key === 'latest').story.id, 'video:v2');
  assert.equal(feed.hero.find((p) => p.key === 'film').story.id, 'video:v1');
});

test('a pinned (featured) story keeps its category tile and never moves to LATEST', () => {
  const articles = [art(1, { category: 'Film', isoDate: '2026-11-30T12:00:00Z', editorial: { featured: true } })];
  const videos = [vid(1, { category: 'TV', title: 'Older TV', publishedAt: '2026-11-01T12:00:00Z' })];
  const feed = buildHomepageFeed(articles, videos);
  assert.equal(feed.hero.find((p) => p.key === 'film').story.id, 'article:g1');
  assert.equal(feed.hero.find((p) => p.key === 'latest').story.id, 'video:v1');
});

test('a category with no stories drops its panel instead of rendering empty', () => {
  const feed = buildHomepageFeed([art(1, { category: 'Film' }), art(2, { category: 'Film' })], []);
  assert.deepEqual(feed.hero.map((p) => p.key), ['latest', 'film']);
});

test('featured world matches whole words only and needs art for its lead', () => {
  /* g3 and g4 are newer, so the hero (which picks first) takes those and
     leaves the world's own article for Featured. */
  const articles = [art(1, { title: 'Lanternsmith weekly' }), art(2, { tags: ['Lanterns'] }), art(3), art(4)];
  const feed = buildHomepageFeed(articles, [], { featured: { title: 'Lanterns', match: 'lanterns' } });
  assert.equal(feed.featured.lead.id, 'article:g2');
  assert.equal(feed.featured.total, 1);
  const none = buildHomepageFeed([art(3)], [], { featured: { title: 'Lanterns', match: 'lanterns' } });
  assert.equal(none.featured, null, 'no matching story means no section');
});

test('pull quote is a verbatim sentence from the source, never with an em dash', () => {
  const long = 'This sentence is long enough to be a pull quote on the homepage for sure.';
  const s = art(1, { preview: [`Short. Here is one — with a dash that is long enough to qualify as a quote. ${long}`] });
  const q = pickPullQuote([s]);
  assert.equal(q.text, long);
  assert.ok(s.paragraphs[0].includes(q.text));
  assert.equal(pickPullQuote([art(2, { preview: ['Too short.'] })]), null);
});

test('formatting helpers', () => {
  assert.equal(formatDuration(768), '12:48');
  assert.equal(formatDuration(3723), '1:02:03');
  assert.equal(formatDuration(0), '');
  assert.equal(formatDuration('x'), '');
  assert.equal(readTimeFromHtml(''), '');
  assert.equal(readTimeFromHtml('<p>' + 'word '.repeat(460) + '</p>'), '2 min read');
  assert.equal(normalizeCategory('Gaming'), 'Games');
  assert.equal(normalizeCategory('General'), null);
});

test('the homepage sources its copy from the content module, not literals', () => {
  const page = fs.readFileSync(new URL('../src/pages/index.astro', import.meta.url), 'utf8');
  assert.match(page, /getHomepageFeed/, 'index.astro must read from src/data/homepage-feed.ts');
});

test('the homepage does not mount the splash hero', () => {
  const page = fs.readFileSync(new URL('../src/pages/index.astro', import.meta.url), 'utf8');
  assert.doesNotMatch(page, /import Hero from/, 'the splash is sunset; Hero.astro stays on disk, unmounted');
});

test('NEW lasts 24 hours from the publish time, and needs a real date', () => {
  const t = Date.parse('2026-09-20T15:00:00.000Z');
  assert.equal(NEW_FOR_MS, 24 * 60 * 60 * 1000);
  assert.equal(newUntil('2026-09-20T15:00:00.000Z'), t + NEW_FOR_MS);
  assert.equal(newUntil(''), null);
  assert.equal(newUntil('not a date'), null);
});

console.log(process.exitCode ? `FAILED (${passed} passed)` : `All ${passed} tests passed.`);


test('consecutive same-day publications take the hero first and Intel takes leftovers', () => {
  const articles = [art(1, { category: 'Film' })];
  const videos = [vid(1, { category: 'TV' })];
  for (let n = 2; n <= 4; n++) {
    articles.push(art(n, { category: 'Film', isoDate: `2026-10-28T0${n}:00:00Z` }));
    videos.push(vid(n, { category: 'TV', publishedAt: `2026-10-28T0${n}:30:00Z` }));
    const feed = buildHomepageFeed([...articles, articles[0]], [...videos, videos[0]], {
      heroPicks: [`article:g${n}`, `video:v${n}`], intelOrbit: 3, railLimit: 3,
    });
    const heroIds = new Set(feed.hero.map(p => p.story.id));
    assert.ok(heroIds.has(`article:g${n}`));
    assert.ok(heroIds.has(`video:v${n}`));
    assert.ok(feed.intel.lead, 'Intel still has a lead article');
    if (articles.some(a => !heroIds.has(a.id))) {
      assert.ok(!heroIds.has(feed.intel.lead.id), 'Intel lead is a leftover article not in the hero');
    }
    assert.equal(feed.rail[0].id, `video:v${n}`);
    assert.ok(feed.intel.orbit.length <= 3);
    assert.ok(feed.rail.length <= 3);
    assert.equal(new Set(feed.rail.map(item => item.id)).size, feed.rail.length);
  }
});

test('the latest article without an image still leads Intel because the hero skips artless stories', () => {
  const newer = art(2, { image: '' });
  const feed = buildHomepageFeed([art(1), newer], []);
  assert.equal(feed.intel.lead.id, newer.id);
  assert.equal(feed.intel.orbit[0].id, 'article:g1');
});
