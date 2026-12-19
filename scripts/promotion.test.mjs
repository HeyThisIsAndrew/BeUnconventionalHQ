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
  resolvePromotionEligibility, isPromotable, isActivePin, promotionKey, laDayOrdinal,
} from '../src/lib/promotion.ts';
import { linksToRetiredStory } from '../src/lib/instagram-visibility.ts';
import { getEventStatus } from '../src/lib/events.ts';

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
  /* CONTENT-001: the homepage filters through the one eligibility rule,
     which still includes the sunset check (resolvePromotionEligibility). */
  assert.match(read('src/data/homepage-feed.ts'), /getAllArticles\(\)\.filter\(promotable\)/);
  assert.match(read('src/data/homepage-feed.ts'), /\(await getVideosUnified\(\)\)\.filter\(promotable\)/);
  assert.match(read('src/pages/intel/[...page].astro'), /withoutSunset\(getArticleFeedItems\(\), promotion\)/);
  /* CONTENT-008: the category pages follow the same rule, and their video
     strip is the category's own. */
  const topic = read('src/pages/intel/topic/[category]/[...page].astro');
  assert.match(topic, /sunsetLast\(inCategory, promotionConfig as PromotionConfig\)\.slice\(0, MAGAZINE_SIZE\)/);
  assert.match(topic, /inCategory\.filter\(\(a\) => !spread\.has\(a\)\)/, 'the archive grid keeps everything the spread does not');
  assert.match(topic, /withoutSunset\(\(await getVideoItems\(\)\)\.filter\(inCategoryVideo\), promotionConfig as PromotionConfig\)/);
  assert.doesNotMatch(topic, /\(await getVideoItems\(\)\)\.slice\(0, 4\)/, 'no unfiltered channel-wide strip');
  assert.match(read('src/components/FeedRowBanner.astro'), /<section|<div/, 'the banner component still exists');
  assert.match(read('src/components/FeedGrid.astro'), /<FeedRowBanner/, 'and the row still renders it when a show is featured');
});


// ─── CONTENT-001/002: resolvePromotionEligibility (production audit 2026-12-16)
const eventsBySlug = new Map(videos.filter((d) => d._type === 'event').map((e) => [e.slug.current, e]));
const ctxAt = (iso, cfg = config) => {
  const now = new Date(iso);
  const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles' }).format(now);
  return { cfg, today: day, eventStatus: (slug) => (eventsBySlug.has(slug) ? getEventStatus(eventsBySlug.get(slug), now) : undefined) };
};
const art = (slug) => articles.find((a) => a.slug === slug);
const tgaTop3 = art('the-game-awards-2026-my-top-three');
const tgaTickets = art('the-game-awards-2026-tickets-on-sale');
const gta = art('grand-theft-auto-vi-the-worlds-biggest');

test('the three audited promos are keyed in promotion.json', () => {
  for (const a of [tgaTop3, tgaTickets, gta]) assert.ok(a, 'article exists');
  assert.equal(config.items[promotionKey(tgaTop3)].boundEventSlug, 'the-game-awards-2026');
  assert.equal(config.items[promotionKey(tgaTickets)].boundEventSlug, 'the-game-awards-2026');
  assert.equal(config.items[promotionKey(gta)].lifecycle, 'campaign-promo');
});

test('scenario 1/2: TGA previews are promotable before and during the show (Dec 9, Dec 10 PST)', () => {
  assert.equal(resolvePromotionEligibility(tgaTop3, ctxAt('2026-12-09T20:00:00Z')).eligible, true);
  assert.equal(resolvePromotionEligibility(tgaTop3, ctxAt('2026-12-11T07:30:00Z')).eligible, true, '23:30 PST Dec 10');
});

test('scenario 3/12: they retire at midnight after the show, and stay retired', () => {
  for (const when of ['2026-12-11T08:00:30Z', '2026-12-16T20:00:00Z', '2027-06-01T20:00:00Z']) {
    assert.deepEqual(resolvePromotionEligibility(tgaTop3, ctxAt(when)), { eligible: false, reason: 'bound-event-ended' });
    assert.equal(resolvePromotionEligibility(tgaTickets, ctxAt(when)).eligible, false);
  }
});

test('scenario 12: GTA VI sweepstakes retires after promoteUntil (LA day)', () => {
  assert.equal(isPromotable(gta, ctxAt('2026-11-20T07:59:00Z')), true, '23:59 PST Nov 19');
  assert.deepEqual(resolvePromotionEligibility(gta, ctxAt('2026-11-20T08:00:30Z')), { eligible: false, reason: 'promote-until-passed' });
});

test('scenario 12: a campaign-promo with no end date retires campaignPromoDays after publishing', () => {
  const promo = { guid: 'x1', isoDate: '2026-11-01T18:00:00Z' };
  const cfg = { items: { 'article:x1': { lifecycle: 'campaign-promo' } }, campaignPromoDays: 21 };
  assert.equal(isPromotable(promo, { cfg, today: '2026-11-22' }), true);
  assert.deepEqual(resolvePromotionEligibility(promo, { cfg, today: '2026-11-23' }), { eligible: false, reason: 'campaign-expired' });
});

test('scenario 8: a cancelled event retires its bound promos at once, before its dates', () => {
  const promo = { guid: 'p1' };
  const cfg = { items: { 'article:p1': { lifecycle: 'event-bound', boundEventSlug: 'future' } } };
  assert.equal(isPromotable(promo, { cfg, today: '2026-12-16', eventStatus: () => 'upcoming' }), true);
  assert.equal(isPromotable(promo, { cfg, today: '2026-12-16', eventStatus: () => 'cancelled' }), false);
  assert.equal(isPromotable(promo, { cfg, today: '2026-12-16', eventStatus: () => 'postponed' }), true, 'postponed is not over');
});

test('scenario 14/16: evergreen work and post-event coverage are never retired by these rules', () => {
  const ctx = ctxAt('2027-12-01T20:00:00Z');
  const evergreen = articles.filter((a) => !config.items[promotionKey(a)] && !(config.sunsetSeries ?? []).some((n) => isSunset(a, config)));
  assert.ok(evergreen.length >= articles.length - 10, `${evergreen.length} of ${articles.length}`);
  for (const a of evergreen) assert.equal(resolvePromotionEligibility(a, ctx).eligible, true, a.slug);
});

test('scenario 15: manual retire, needs-review, and pins with pinUntil (read, never created)', () => {
  const cfg = { items: { 'video:abc': { lifecycle: 'retired' }, 'video:pin': { pinUntil: '2026-12-20' } }, sunsetSeries: ['Lanterns'] };
  assert.deepEqual(resolvePromotionEligibility({ youtubeId: 'abc' }, { cfg, today: '2026-12-16' }), { eligible: false, reason: 'retired-manual' });
  assert.deepEqual(resolvePromotionEligibility({ youtubeId: 'rr', requiresReview: true }, { cfg, today: '2026-12-16' }), { eligible: false, reason: 'needs-review' });
  const pinned = { youtubeId: 'pin', featured: true, series: 'Lanterns' };
  assert.equal(isActivePin(pinned, { cfg, today: '2026-12-20' }), true);
  assert.equal(resolvePromotionEligibility(pinned, { cfg, today: '2026-12-20' }).reason, 'pinned');
  assert.equal(isActivePin(pinned, { cfg, today: '2026-12-21' }), false);
  assert.equal(resolvePromotionEligibility(pinned, { cfg, today: '2026-12-21' }).reason, 'sunset-series', 'an expired pin falls back to the normal rules');
  assert.equal(isActivePin({ youtubeId: 'n' }, { cfg, today: '2026-12-21' }), false);
});

test('scenario 15: skipLatest lives in promotion.json, not in TypeScript', () => {
  assert.deepEqual(config.skipLatest, ['article:228746986']);
  const feed = read('src/data/homepage-feed.ts');
  assert.match(feed, /new Set\(promotion\.skipLatest \?\? \[\]\)/);
  assert.doesNotMatch(feed, /'article:\d+'/);
});

test('hard rule 13: promotion.json never pins, and no item in the stores gained a pin here', () => {
  for (const meta of Object.values(config.items ?? {})) assert.equal(meta.pinUntil, undefined);
  assert.doesNotMatch(read('src/lib/promotion.ts'), /\.featured\s*=(?!=)/, 'reads pins, never assigns one');
});

test('scenario 13: when a hub lead retires, the rotation promotes the next eligible story with no empty slot', () => {
  const hubs = [{ slug: 'games', title: 'Games' }, { slug: 'film', title: 'Film' }];
  const items = [
    { id: 'old-promo', hub: 'games', date: '2026-12-09', retired: true },
    { id: 'games-2', hub: 'games', date: '2026-12-05' },
    { id: 'film-1', hub: 'film', date: '2026-12-08' },
    { id: 'film-2', hub: 'film', date: '2026-11-01' },
  ];
  const picks = pickHubRotation(items, hubs, {
    matchesHub: (i, slug) => i.hub === slug, isExcluded: (i) => i.retired, now: new Date('2026-12-16T20:00:00Z'), limit: 3,
  });
  assert.equal(picks.length, 3);
  assert.ok(!picks.some((p) => p.item.id === 'old-promo'));
  assert.ok(picks.some((p) => p.item.id === 'games-2' && p.hub?.slug === 'games'));
});

test('scenario 6: the rotation turns at midnight in Los Angeles, not at UTC midnight', () => {
  // 23:30 PST Dec 15 is 07:30 UTC Dec 16: still the 15th in LA.
  assert.equal(laDayOrdinal(new Date('2026-12-16T07:30:00Z')), laDayOrdinal(new Date('2026-12-15T20:00:00Z')));
  assert.equal(laDayOrdinal(new Date('2026-12-16T08:00:30Z')), laDayOrdinal(new Date('2026-12-15T20:00:00Z')) + 1);
  assert.match(read('src/lib/promotion.ts'), /const day = laDayOrdinal\(new Date\(now\)\);/);
});

test('CONTENT-002: a Field Dispatches cross-post of a retired story leaves the carousel, by exact URL', () => {
  const paths = ['/intel/the-game-awards-2026-my-top-three'];
  assert.equal(linksToRetiredStory('Our read on it...\nhttps://beunconventionalhq.com/intel/the-game-awards-2026-my-top-three\n#TGA', paths), true);
  assert.equal(linksToRetiredStory('https://beunconventionalhq.com/intel/the-game-awards-2026-my-top-three-recap', paths), false);
  assert.equal(linksToRetiredStory('no link here', paths), false);
  const ig = read('src/lib/instagram.ts');
  assert.match(ig, /topicKeywords === undefined \? retiredArticlePaths\(getAllArticles\(\)\) : \[\]/, 'homepage only; hub rails keep every post');
});

test('invariant: retiring a promotion removes nothing from the stores, hubs, search or pages', () => {
  // Retirement is decided only at promotional call sites; the store readers never consult it.
  for (const f of ['src/lib/articles.ts', 'src/lib/videos-source.ts', 'src/lib/hub-coverage.ts', 'src/lib/search-index.ts']) {
    let src = '';
    try { src = read(f); } catch { continue; }
    assert.doesNotMatch(src, /resolvePromotionEligibility|isPromotable|promotable\b/, `${f} must not filter by promotion`);
  }
  for (const a of [tgaTop3, tgaTickets, gta]) assert.equal(a.hasBody, true, `${a.slug} still published`);
});

test('CONTENT-003: Events is a site category and vlogs are not auto-filed as Events', () => {
  assert.match(read('src/lib/videos.ts'), /events: 'Events'/);
  const cat = read('src/data/categorize.js');
  assert.doesNotMatch(cat, /\[2, \/\\b\(vlog\|/);
});

/* Section 13 (2026-12-17): e2e-homepage-freshness now applies the promotion
   rule to its expectation. These fixtures prove the rule itself, so that
   change cannot hide a regression: eligible new videos ARE promoted, a
   needs-review one is NOT, and needs-review is never unpublished. */
test('fixtures: a new eligible video is promotable; needs-review is not, and stays published', () => {
  const ctx = { cfg: config, today: '2026-12-17' };
  const fresh = { youtubeId: 'aaaaaaaaaa1', title: 'New review', publishedAt: '2026-12-16T17:00:00Z', contentStatus: 'published', topics: ['film'], requiresReview: false };
  const review = { ...fresh, youtubeId: 'bbbbbbbbbb2', topics: ['uncategorized'], requiresReview: true };
  assert.equal(isPromotable(fresh, ctx), true, 'eligible new content needs no pin');
  assert.deepEqual(resolvePromotionEligibility(review, ctx), { eligible: false, reason: 'needs-review' });
  /* The live store: the WB Studio Store vlog is held for review and is
     still a published video (the Feed's gate is contentStatus alone). */
  const store = JSON.parse(read('src/data/videos.json'));
  const vlog = store.find((d) => d.youtubeId === 'yVA4_YMuFgI');
  assert.equal(vlog.requiresReview, true);
  assert.equal(vlog.contentStatus, 'published', 'held off promotion, never unpublished');
  assert.equal(isPromotable(vlog, ctx), false);
  /* And the homepage reads through that rule (src/data/homepage-feed.ts). */
  assert.match(read('src/data/homepage-feed.ts'), /\(await getVideosUnified\(\)\)\.filter\(promotable\)/);
});
