/**
 * What the site promotes (src/data/promotion.json, src/lib/promotion.ts).
 *
 * The owner, 2026-12-13: Lanterns is old, so stop pushing it, but delete
 * nothing; keep the homepage Featured section, generic for now (no Lanterns,
 * no FYC, no Harry Potter until it has coverage and the owner flips it); hide
 * the Feed's featured row cleanly until something is featured again.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  isSunset, isSunsetSeries, withoutSunset, sunsetLast, featuredCollections, pickHubRotation,
} from '../src/lib/promotion.ts';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const read = (p) => readFileSync(join(root, p), 'utf8');
const config = JSON.parse(read('src/data/promotion.json'));
const videos = JSON.parse(read('src/data/videos.json'));
const articles = JSON.parse(read('src/data/articles.json'));

const lantern = { title: 'Lanterns Finale Review', series: 'Lanterns', youtubeTags: ['lanterns'], date: '2026-10-20' };
const lanternArticle = { title: 'Lanterns | The Grounded Blueprint', tags: ['Lanterns', 'DC'], date: '2026-10-01' };
const other = { title: 'Blue Eye Samurai', tags: ['Netflix'], date: '2026-12-10' };

test('config: Lanterns is sunset and the Feed featured row is off (until the owner features a show)', () => {
  assert.deepEqual(config.sunsetSeries, ['Lanterns']);
  assert.equal(config.feedFeaturedRow.enabled, false);
  assert.ok(config.homeFeatured.excludeHubs.includes('harry-potter'), 'Harry Potter stays out until the owner flips it');
  assert.equal(config.homeFeatured.excludeFyc, true, 'FYC has its own hub, slide and /featured card');
});

test('a sunset series is matched by its series field or an exact tag, never a substring', () => {
  assert.ok(isSunset(lantern, config));
  assert.ok(isSunset(lanternArticle, config));
  assert.ok(!isSunset(other, config));
  assert.ok(!isSunset({ title: 'Green Lantern ring vlog', tags: ['green lantern'] }, config));
  assert.ok(isSunsetSeries('lanterns', config));
  assert.ok(!isSunsetSeries('X-Men ’97', config));
});

test('nothing is deleted: withoutSunset filters a copy, sunsetLast keeps every item', () => {
  const list = [lantern, other, lanternArticle];
  assert.deepEqual(withoutSunset(list, config), [other]);
  assert.deepEqual(sunsetLast(list, config), [other, lantern, lanternArticle]);
  assert.equal(list.length, 3);
  const inStore = [...videos, ...articles].filter((i) => isSunset(i, config)).length;
  assert.ok(inStore >= 20, `the Lanterns pieces are all still in the stores (${inStore})`);
});

test('the Feed featured row: off means no collection at all, flagged or not', () => {
  const flagged = { ...lantern, featuredSeries: true };
  const items = [flagged, lantern, { title: 'X1', series: 'X-Men ’97', date: '2025-05-01' }, { title: 'X2', series: 'X-Men ’97', date: '2025-05-08' }];
  assert.deepEqual(featuredCollections(items, config), []);
  const on = { ...config, feedFeaturedRow: { enabled: true } };
  const names = featuredCollections(items, on).map((c) => c.name);
  assert.ok(!names.includes('Lanterns'), 'a sunset series never takes the row, even flagged');
  assert.deepEqual(names, ['X-Men ’97'], 'with the row on, the fallback is the next real series');
  assert.deepEqual(featuredCollections(items, { feedFeaturedRow: { enabled: true } }).map((c) => c.name), ['Lanterns'],
    'the row code still works: un-sunset, the flagged series comes straight back');
});

test('homepage Featured rotation: one per current hub, rotating by day, no excluded items, never empty', () => {
  const now = new Date('2026-12-13T12:00:00Z');
  const items = [
    { id: 'm', hubs: ['marvel'], date: '2026-12-11' },
    { id: 'm2', hubs: ['marvel'], date: '2026-12-01' },
    { id: 'd', hubs: ['dc-comics'], date: '2026-12-05', series: 'Lanterns' },
    { id: 'd2', hubs: ['dc-comics'], date: '2026-11-30' },
    { id: 'a', hubs: ['a24'], date: '2026-12-10', fyc: true },
    { id: 'n', hubs: ['netflix'], date: '2026-12-09' },
    { id: 'h', hubs: ['harry-potter'], date: '2026-12-12' },
    { id: 's', hubs: ['star-wars'], date: '2025-01-01' },
  ];
  const hubs = ['marvel', 'dc-comics', 'a24', 'netflix', 'harry-potter', 'star-wars'].map((slug) => ({ slug, title: slug }));
  const opts = {
    matchesHub: (i, slug) => i.hubs.includes(slug),
    isExcluded: (i) => i.fyc || isSunset(i, config),
    excludeHubs: ['harry-potter'],
    now,
    maxAgeDays: 120,
  };
  const pick = pickHubRotation(items, hubs, opts);
  const ids = pick.map((p) => p.item.id);
  assert.equal(ids.length, 4, 'four slots, none empty');
  assert.equal(new Set(ids).size, 4, 'no repeats');
  for (const banned of ['d', 'a', 'h']) assert.ok(!ids.includes(banned), `${banned} must not be featured`);
  assert.deepEqual(new Set(pick.filter((p) => p.hub).map((p) => p.hub.slug)), new Set(['marvel', 'dc-comics', 'netflix']),
    'each CURRENT hub leads once (Star Wars is stale, Harry Potter excluded, A24 only had FYC)');
  const tomorrow = pickHubRotation(items, hubs, { ...opts, now: new Date('2026-12-14T12:00:00Z') }).map((p) => p.item.id);
  assert.notDeepEqual(tomorrow.slice(0, 3), ids.slice(0, 3), 'the order rotates by build day');
  assert.deepEqual(pickHubRotation(items, hubs, opts).map((p) => p.item.id), ids, 'deterministic for a day');
});

test('homepage Featured rotation: a day whose hub leads are all articles still includes a video', () => {
  const items = [
    { id: 'a1', hubs: ['marvel'], date: '2026-12-11', type: 'article' },
    { id: 'a2', hubs: ['dc-comics'], date: '2026-12-10', type: 'article' },
    { id: 'a3', hubs: ['netflix'], date: '2026-12-09', type: 'article' },
    { id: 'a4', hubs: ['a24'], date: '2026-12-08', type: 'article' },
    { id: 'v1', hubs: ['marvel'], date: '2026-12-01', type: 'video', youtubeId: 'abc' },
    { id: 'vOld', hubs: ['netflix'], date: '2025-01-01', type: 'video', youtubeId: 'old' },
  ];
  const hubs = ['marvel', 'dc-comics', 'netflix', 'a24'].map((slug) => ({ slug, title: slug }));
  const isVideo = (i) => i.type === 'video';
  const base = { matchesHub: (i, slug) => i.hubs.includes(slug), maxAgeDays: 120, limit: 4 };
  for (const day of ['2026-12-13', '2026-12-14', '2026-12-15', '2026-12-16']) {
    const now = new Date(`${day}T12:00:00Z`);
    const without = pickHubRotation(items, hubs, { ...base, now }).map((p) => p.item.id);
    assert.ok(!without.includes('v1'), `${day}: without the option, the four hub leads are all articles`);
    const pick = pickHubRotation(items, hubs, { ...base, now, mustInclude: isVideo }).map((p) => p.item.id);
    assert.equal(pick.length, 4, `${day}: still four slots`);
    assert.ok(pick.includes('v1'), `${day}: the newest fresh video is in`);
    assert.ok(!pick.includes('vOld'), `${day}: never a video past maxAgeDays`);
  }
  const noVideo = items.filter((i) => !isVideo(i));
  assert.equal(pickHubRotation(noVideo, hubs, { ...base, now: new Date('2026-12-15T12:00:00Z'), mustInclude: isVideo }).length, 4,
    'with no video at all it is the plain rotation, never empty');
});

test('wiring: every promotional surface reads promotion.json, and the Lanterns code is kept', () => {
  assert.match(read('src/components/FeedGrid.astro'), /featuredCollections\(safeAllItems, promotion\)/);
  assert.match(read('src/components/FeedGrid.astro'), /alreadyShown: demoted/);
  assert.match(read('src/components/HomeSpotlightBar.astro'), /featuredCollections\(items, promotionConfig/);
  assert.match(read('src/data/homepage-featured.ts'), /isSunsetSeries\(settings\.series, promotion\)/);
  assert.match(read('src/data/homepage-feed.ts'), /withoutSunset\(getAllArticles\(\), promotion\)/);
  assert.match(read('src/data/homepage-feed.ts'), /withoutSunset\(await getVideosUnified\(\), promotion\)/);
  assert.match(read('src/pages/intel/[...page].astro'), /withoutSunset\(getArticleFeedItems\(\), promotion\)/);
  assert.match(read('src/components/FeedRowBanner.astro'), /<section|<div/, 'the banner component still exists');
  assert.match(read('src/components/FeedGrid.astro'), /<FeedRowBanner/, 'and the row still renders it when a show is featured');
});
