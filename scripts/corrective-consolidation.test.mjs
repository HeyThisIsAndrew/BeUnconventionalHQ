/**
 * Corrective Consolidation & Design Consistency regression suite.
 * Guards DESIGN-001..005, TITLE-001..013, NAV-001..007, INTEL-001..002,
 * EVENT-001..004, FYC-001..003, and DATA-001..003.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { formatEventDateRange } from '../src/lib/events.ts';
import { collectSeasonCoverage, fycStudioKey, FYC_NO_STUDIO_KEY } from '../src/lib/fyc.ts';
import { rankSearch } from '../src/lib/search-rank.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFileSync(join(ROOT, rel), 'utf8');

test('DESIGN-001..005: mandatory cinematic play mark and editorial width consistency', () => {
  assert.ok(existsSync(join(ROOT, 'src/components/CinematicPlayMark.astro')));
  const mark = read('src/components/CinematicPlayMark.astro');
  assert.match(mark, /play-button-wrapper/);
  assert.match(mark, /M8 5v14l11-7z/);

  const globalBase = read('src/styles/global-base.css');
  assert.match(globalBase, /\.play-button-wrapper--stage/);
  assert.match(globalBase, /\.play-button-wrapper--compact/);

  for (const rel of [
    'src/dev-routes/titles/[slug].astro',
    /* Titles and Featured share these since 2026-12-21. */
    'src/components/tiles/ShortsPlayerRail.astro',
    'src/components/tiles/SpreadPanel.astro',
  ]) {
    const src = read(rel);
    assert.ok(src.includes('CinematicPlayMark'), `${rel} must use CinematicPlayMark`);
    assert.ok(!/border-radius:\s*999|border-radius:\s*50%[\s\S]{0,120}play/i.test(src), `${rel} must not define a circular play badge`);
  }
});

test('TITLE-001..013: interactive editorial stage, inline playback, companion integration, and unified All Coverage', () => {
  const titlePage = read('src/dev-routes/titles/[slug].astro');
  assert.match(titlePage, /CinematicPlayMark[^>]*variant="stage"/);
  assert.match(titlePage, /getYouTubeEmbedUrl/);
  assert.match(read('src/lib/youtube-url.ts'), /youtube-nocookie\.com\/embed\//);
  assert.ok(!/data-action="open-video"/.test(titlePage), 'title hub stage must not open #video-modal');
  /* The address names the video on stage; a null state broke Back under ClientRouter. */
  assert.match(titlePage, /history\.replaceState\(history\.state,/);
  assert.match(titlePage, /aria-live="polite"/);
  assert.match(titlePage, /yt-mark/);

  const ledger = read('src/components/titles/TitleCoverageLedger.astro');
  assert.match(ledger, /All Coverage/);
  assert.ok(!/Coverage Ledger/.test(ledger), 'retired Coverage Ledger heading must not return');
  assert.ok(!/data-action="open-video"/.test(ledger), 'All Coverage must select onto stage, not open modal');

  const shorts = read('src/components/titles/TitleShortsRail.astro') + read('src/components/tiles/ShortsPlayerRail.astro');
  assert.ok(!/data-action="open-video"/.test(shorts), 'TitleShortsRail must select onto stage, not open modal');

  const helpers = read('src/components/titles/title-hub-helpers.ts');
  assert.ok(!/Companion/.test(helpers), 'redundant Companion label must not return');

  const videoPage = read('src/pages/videos/[slug].astro');
  assert.match(videoPage, /\?item=\$\{encodeURIComponent\(`video:\$\{entry\.youtubeId\}`\)\}/, 'video companion page links back to title hub item state');
});

test('NAV-001..007: mobile landscape desktop nav, non-overlapping view transitions, and scroll reset', () => {
  const navbarCss = read('src/styles/modules/navbar.css');
  assert.match(navbarCss, /\(orientation:\s*landscape\)\s*and\s*\(max-height:\s*500px\)\s*and\s*\(min-width:\s*561px\)/);

  const globalBase = read('src/styles/global-base.css');
  assert.match(globalBase, /::view-transition-old\(page-main\)[\s\S]*?mix-blend-mode:\s*normal/);
  assert.match(globalBase, /::view-transition-new\(page-main\)[\s\S]*?background-color:\s*var\(--color-black/);

  const layout = read('src/layouts/Layout.astro');
  assert.match(layout, /function forceInstantTop\(/);
  assert.match(layout, /el\.style\.filter\s*=\s*'none'/);
});

test('INTEL-001..002: Intel rail navigates directly to canonical article URLs on first click', () => {
  const intel = read('src/components/IntelMagazine.astro');
  const railClickBlock = intel.slice(intel.indexOf('railItems.forEach'));
  assert.ok(!/event\.preventDefault\(\)/.test(railClickBlock), 'Intel rail must not intercept article link clicks');
  assert.ok(existsSync(join(ROOT, 'src/pages/intel/topic/[category]/[...page].astro')));
});

test('EVENT-001..004: visible More Upcoming Events heading and full multi-day date ranges', () => {
  const eventsPage = read('src/pages/events/index.astro');
  assert.match(eventsPage, /<SectionHeading[^>]*title="More Upcoming Events"[^>]*id="upcoming-events-heading"/);

  const upcomingList = read('src/components/UpcomingEventsList.astro');
  assert.match(upcomingList, /formatEventDateRange/);
  assert.match(upcomingList, /uel-date-range/);

  // SXSW 2027 multi-day range check
  assert.equal(formatEventDateRange('2027-03-15', '2027-03-21', { year: true }), 'Mar 15–21, 2027');
});

test('FYC-001..003: mutually exclusive studio counts in season archive and Michael Lionsgate attribution', () => {
  const config = JSON.parse(read('src/data/fyc.json'));
  const articles = JSON.parse(read('src/data/articles.json'));
  const videos = JSON.parse(read('src/data/videos.json'));
  const oscars = config.seasons.find((s) => s.slug === 'oscars-2026');

  const items = collectSeasonCoverage(oscars, {
    articles: articles.map((a) => ({ ...a, link: a.hasBody && a.slug ? `/intel/${a.slug}` : a.link })),
    videos: videos.filter((v) => !v.isShort && !v.isLive).map((v) => ({ ...v, link: `https://www.youtube.com/watch?v=${v.youtubeId}` })),
    companies: config.companies,
    distributors: config.distributors,
    allowMock: false,
  });

  // Mutually exclusive studio keys sum to the exact total, whatever it is today
  const exactCounts = new Map();
  for (const item of items) {
    const key = fycStudioKey(item);
    exactCounts.set(key, (exactCounts.get(key) ?? 0) + 1);
  }
  const sum = [...exactCounts.values()].reduce((a, b) => a + b, 0);
  assert.equal(sum, items.length);
  assert.ok(exactCounts.get('ketchup-entertainment') > 0);
  assert.equal(fycStudioKey(items.find((i) => i.id === 'article:dune-part-three-vs-avengers-doomsday')), FYC_NO_STUDIO_KEY, 'a two-studio piece belongs to neither');

  // Michael is Lionsgate's (owner, 2026-12-23)
  const michael = items.find((i) => i.filmKey === 'michael');
  assert.ok(michael, 'Michael FYC item exists');
  assert.equal(michael.company?.key, 'lionsgate');

  const archiveSrc = read('src/components/fyc/FycSeasonArchive.astro');
  assert.match(archiveSrc, /FYC_NO_STUDIO_KEY/);
  assert.match(archiveSrc, /exactStudio/);
});

test('DATA-001..003: /press#contact anchor, getPublishedArticles, distinct Hexed videos, and search ranking', () => {
  const press = read('src/pages/press.astro');
  assert.match(press, /id="contact"/);
  assert.match(press, /getPublishedArticles/);

  const videos = JSON.parse(read('src/data/videos.json'));
  const v1 = videos.find((v) => v.youtubeId === 'hKdEutqFLT0');
  const v2 = videos.find((v) => v.youtubeId === 'oY2cOYPjzmw');
  assert.ok(v1 && v2, 'both Hexed videos exist in videos.json');
  assert.notEqual(v1.title, v2.title, 'Hexed videos remain distinct');
  assert.notEqual(v1.publishedAt, v2.publishedAt, 'Hexed video publish dates remain distinct');

  const articles = JSON.parse(read('src/data/articles.json'));
  const entries = [
    ...articles.map((a) => ({ id: a.slug, title: a.title, type: 'article', url: `/intel/${a.slug}`, date: a.isoDate, tags: a.tags || [] })),
    ...videos.filter((v) => v.youtubeId).map((v) => ({ id: v.youtubeId, title: v.title, type: 'video', url: `https://www.youtube.com/watch?v=${v.youtubeId}`, date: v.publishedAt, tags: [...(v.youtubeTags || []), ...(v.hubs || [])] })),
  ];
  const hexedResults = rankSearch(entries, 'hexed', { limit: 10 });
  assert.ok(hexedResults.length > 0);
  assert.ok(/hexed/i.test(hexedResults[0].item.title), 'top Hexed result must be a direct Hexed title match');
  assert.equal(hexedResults[0].tier, 2);
});
