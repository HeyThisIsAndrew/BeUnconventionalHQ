/**
 * The FYC season hub (src/lib/fyc.ts, src/data/fyc.json, scripts/fyc.md).
 *   - a season shows only inside its dates, both ends included, TBD never;
 *   - coverage is the season's EXACT tag or the owner's picks, nothing else;
 *   - a company badge needs exactly one company in the item's own metadata;
 *   - the 12 studio/streamer outlets appear in the locked order with self-hosted SVGs;
 *   - mock coverage resolves cleanly with every mock item marked `isMock: true`.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  seasonState, activeSeason, endedSeasons, datedSeasons, formatYmd, formatShortYmd,
  companyFor, collectSeasonCoverage, resolveMockCoverage, countByCompany,
  groupByCompany, companiesWithCoverage, fycRedirectTarget, isMockEnabled,
} from '../src/lib/fyc.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const CONFIG = JSON.parse(readFileSync(join(ROOT, 'src/data/fyc.json'), 'utf8'));
const ARTICLES = JSON.parse(readFileSync(join(ROOT, 'src/data/articles.json'), 'utf8'));
const VIDEOS = JSON.parse(readFileSync(join(ROOT, 'src/data/videos.json'), 'utf8'));
const OSCARS = CONFIG.seasons.find((s) => s.slug === 'oscars-2026');
const EMMYS = CONFIG.seasons.find((s) => s.slug === 'emmys-2027');
const COMPANIES = CONFIG.companies;

test('the current season is FYC Oscars 2026, December 7, 2026 to March 14, 2027 with public ceremony dates', () => {
  assert.equal(OSCARS.title, 'FYC Oscars 2026');
  assert.equal(OSCARS.startDate, '2026-12-07');
  assert.equal(OSCARS.endDate, '2027-03-14');
  assert.equal(OSCARS.award, '99th Academy Awards');
  assert.equal(OSCARS.nominationsDate, '2027-01-21');
  assert.equal(OSCARS.ceremonyDate, '2027-03-14');
  assert.equal(OSCARS.eventHref, '/events/oscars-2027');
  assert.equal(
    OSCARS.heroDeck,
    "For Your Consideration is how studios campaign for Academy votes, with screenings, Q&As, and screeners. This is HQ's reviews, analysis, and video coverage of the films in that race for the 99th Academy Awards.",
  );
  assert.ok(OSCARS.intro && !/[—–]/.test(OSCARS.intro), 'intro exists and has no em or en dash');
});

test('the 12 outlets are in the locked order and each has a self-hosted SVG logo', () => {
  assert.deepEqual(
    COMPANIES.map((c) => c.key),
    [
      'warner-bros',
      'netflix',
      'apple',
      'disney',
      'universal',
      'focus-features',
      'a24',
      'neon',
      'sony',
      'amazon-mgm',
      'paramount',
      'mubi',
    ],
  );
  for (const c of COMPANIES) {
    if (c.logo) {
      assert.ok(c.logo.startsWith('/logos/fyc/'), `${c.key} logo must be self-hosted under /logos/fyc/`);
      assert.ok(existsSync(join(ROOT, 'public', c.logo)), `missing SVG file public${c.logo}`);
    }
  }
});

test('the Emmys 2027 season is a placeholder: no invented dates, never rendered', () => {
  assert.equal(EMMYS.startDate, null);
  assert.equal(EMMYS.endDate, null);
  assert.equal(seasonState(EMMYS, '2027-06-01'), 'tbd');
  assert.deepEqual(datedSeasons(CONFIG.seasons).map((s) => s.slug), ['oscars-2026']);
});

test('season window: both ends included, string dates', () => {
  assert.equal(seasonState(OSCARS, '2026-12-06'), 'upcoming');
  assert.equal(seasonState(OSCARS, '2026-12-07'), 'active');
  assert.equal(seasonState(OSCARS, '2027-03-14'), 'active');
  assert.equal(seasonState(OSCARS, '2027-03-15'), 'ended');
  assert.equal(activeSeason(CONFIG.seasons, '2027-01-01')?.slug, 'oscars-2026');
  assert.equal(activeSeason(CONFIG.seasons, '2027-03-15'), null);
  assert.deepEqual(endedSeasons(CONFIG.seasons, '2027-03-15').map((s) => s.slug), ['oscars-2026']);
  assert.deepEqual(endedSeasons(CONFIG.seasons, '2027-03-14'), []);
});

test('/fyc points at the running season, and at the archive outside it', () => {
  assert.equal(fycRedirectTarget(CONFIG.seasons, '2026-12-08'), '/fyc/oscars-2026');
  assert.equal(fycRedirectTarget(CONFIG.seasons, '2027-03-15'), '/fyc/archive');
  assert.equal(fycRedirectTarget(CONFIG.seasons, '2026-12-01'), '/fyc/archive');
});

test('dates format without being parsed as a Date (hard rule 1)', () => {
  assert.equal(formatYmd('2027-03-14'), 'March 14, 2027');
  assert.equal(formatYmd('2026-12-07'), 'December 7, 2026');
  assert.equal(formatShortYmd('2027-03-14'), 'MAR 14, 2027');
  assert.equal(formatYmd(null), '');
});

const article = (over = {}) => ({
  slug: 'a-review', guid: 'g1', title: 'A Review', link: '/intel/a-review', isExternal: false,
  isoDate: '2026-12-10T18:00:00.000Z', contentType: 'Review', tags: ['FYC Oscars 2026', 'A24'], ...over,
});
const video = (over = {}) => ({
  youtubeId: 'abc123', title: 'A Video', link: 'https://www.youtube.com/watch?v=abc123',
  publishedAt: '2026-12-11T01:00:00Z', coverageType: 'INTERVIEW', youtubeTags: ['FYC Oscars 2026'], hubs: ['netflix'], ...over,
});

test('coverage is the exact season tag, never a looser one', () => {
  const items = collectSeasonCoverage(OSCARS, {
    companies: COMPANIES,
    articles: [
      article(),
      article({ slug: 'loose', guid: 'g2', tags: ['FYC'] }),
      article({ slug: 'season', guid: 'g3', tags: ['FYC season', 'Oscars'] }),
      article({ slug: 'spaced', guid: 'g4', tags: ['fyc-oscars-2026'] }),
    ],
    videos: [video(), video({ youtubeId: 'x2', link: 'https://www.youtube.com/watch?v=x2', youtubeTags: ['Hexed FYC panel', 'FYC'] })],
    shorts: [video({ youtubeId: 's1', link: 'https://www.youtube.com/shorts/s1' })],
  });
  assert.deepEqual(items.map((i) => i.id).sort(), ['article:a-review', 'article:spaced', 'video:abc123']);
});

test('picks bring in an item by slug or YouTube id, including a Short', () => {
  const season = { ...OSCARS, picks: ['loose', 's1'] };
  const items = collectSeasonCoverage(season, {
    companies: COMPANIES,
    articles: [article({ slug: 'loose', tags: [] })],
    videos: [],
    shorts: [video({ youtubeId: 's1', link: 'https://www.youtube.com/shorts/s1', youtubeTags: [], coverageType: '' })],
  });
  assert.deepEqual(items.map((i) => [i.id, i.typeLabel]), [['article:loose', 'REVIEW'], ['video:s1', 'SHORT']]);
});

test('a company badge needs exactly one company in the item\'s own metadata', () => {
  assert.equal(companyFor(['A24'], [], COMPANIES)?.label, 'A24');
  assert.equal(companyFor(['Walt Disney Animation Studios', 'Disney'], ['disney'], COMPANIES)?.label, 'WALT DISNEY STUDIOS');
  assert.equal(companyFor([], ['netflix'], COMPANIES)?.label, 'NETFLIX');
  assert.equal(companyFor(['A24', 'Netflix'], [], COMPANIES), null, 'two companies is ambiguous');
  assert.equal(companyFor(['Film', 'Review'], [], COMPANIES), null, 'no company named, no badge');
  assert.equal(companyFor(['Disney Plus'], [], COMPANIES), null, 'not a substring match');
});

test('groups: by company, own reviews and interviews first, unbadged last', () => {
  const items = collectSeasonCoverage(OSCARS, {
    companies: COMPANIES,
    articles: [
      article({ slug: 'old-review', isoDate: '2026-12-08T10:00:00Z' }),
      article({ slug: 'new-news', isoDate: '2026-12-20T10:00:00Z', contentType: 'News' }),
      article({ slug: 'no-company', tags: ['FYC Oscars 2026'], isoDate: '2026-12-25T10:00:00Z' }),
    ],
    videos: [video()],
  });
  const groups = groupByCompany(items);
  assert.deepEqual(groups.map((g) => g.company?.label ?? null), ['A24', 'NETFLIX', null]);
  assert.deepEqual(groups[0].items.map((i) => i.id), ['article:old-review', 'article:new-news']);
  assert.deepEqual(companiesWithCoverage(groups).map((c) => c.label), ['A24', 'NETFLIX']);
  assert.equal(items.find((i) => i.id === 'article:old-review').dateLabel, 'December 8, 2026');
});

test('with nothing tagged there are no real items and no company chips', () => {
  const groups = groupByCompany(collectSeasonCoverage(OSCARS, { companies: COMPANIES, articles: [article({ tags: [] })], videos: [] }));
  assert.deepEqual(groups, []);
  assert.deepEqual(companiesWithCoverage(groups), []);
});

test('mock coverage populates 9 real HQ pieces (5 articles + 4 videos) with real artwork and keeps unrepresented outlets at zero count when allowMock is enabled', () => {
  const feedArticles = (Array.isArray(ARTICLES) ? ARTICLES : []).map((a) => ({
    ...a,
    link: a.hasBody && a.slug ? `/intel/${a.slug}` : a.link,
    isExternal: !(a.hasBody && a.slug),
  }));
  const longFormVideos = (Array.isArray(VIDEOS) ? VIDEOS : [])
    .filter((v) => !v.isShort && !v.isLive)
    .map((v) => ({
      ...v,
      link: v.youtubeId ? `https://www.youtube.com/watch?v=${v.youtubeId}` : v.link,
      thumbnailUrl: v.thumbnailUrl || v.thumbnail,
    }));
  assert.deepEqual(
    resolveMockCoverage(OSCARS, { articles: feedArticles, videos: longFormVideos, companies: COMPANIES, allowMock: false }),
    [],
    'mock coverage stays hidden in production when allowMock is false',
  );
  const mockItems = resolveMockCoverage(OSCARS, { articles: feedArticles, videos: longFormVideos, companies: COMPANIES, allowMock: true });
  assert.equal(mockItems.length, 9);
  assert.equal(mockItems.filter((i) => i.kind === 'article').length, 5);
  assert.equal(mockItems.filter((i) => i.kind === 'video' && i.youtubeId).length, 4);
  assert.ok(mockItems.every((i) => i.isMock === true && !i.isPlaceholder), 'every preview item resolves to a real published piece');
  assert.ok(mockItems.every((i) => typeof i.image === 'string' && i.image.length > 0), 'every card carries real film art or video thumbnail');
  assert.ok(existsSync(join(ROOT, 'public/logos/fyc/ketchup-entertainment.png')), 'Ketchup Entertainment logo asset must exist locally');
  assert.ok(
    mockItems.every((i) => typeof i.brandLogo === 'string' && i.brandLogo.length > 0 && existsSync(join(ROOT, 'public', i.brandLogo))),
    'every card resolves an existing self-hosted brand logo for its bottom-right pill',
  );
  assert.deepEqual(
    mockItems.map((i) => [i.outletLabel, i.typeLabel, i.kind]),
    [
      ['KETCHUP ENTERTAINMENT · OTHER / INDEPENDENT', 'REVIEW', 'article'],
      ['WALT DISNEY STUDIOS', 'VIDEO REVIEW', 'video'],
      ['WALT DISNEY STUDIOS', 'REVIEW', 'article'],
      ['WALT DISNEY STUDIOS', 'Q&A', 'video'],
      ['WARNER BROS PICTURES', 'NEWS', 'article'],
      ['SONY PICTURES', 'VIDEO', 'video'],
      ['KETCHUP ENTERTAINMENT · OTHER / INDEPENDENT', 'VIDEO REVIEW', 'video'],
      ['SONY PICTURES', 'REVIEW', 'article'],
      ['NETFLIX', 'REVIEW', 'article'],
    ],
  );
  const counts = countByCompany(mockItems, COMPANIES);
  assert.equal(counts.get('disney'), 3);
  assert.equal(counts.get('sony'), 2);
  assert.equal(counts.get('warner-bros'), 1);
  assert.equal(counts.get('netflix'), 1);
  assert.equal(counts.get('mubi'), 0, 'MUBI stays at 0 count to verify empty-state & 25% tile');
});

test('fyc hub removes Hexed hero art and LIMITED-TIME HUB, hides zero counts, renders card logo pills and format · date metadata', () => {
  const pageSrc = readFileSync(join(ROOT, 'src/pages/fyc/[season].astro'), 'utf8');
  const cardSrc = readFileSync(join(ROOT, 'src/components/fyc/FycCoverageCard.astro'), 'utf8');
  const monogramSrc = readFileSync(join(ROOT, 'src/components/fyc/FycMonogram.astro'), 'utf8');
  assert.ok(!/LIMITED-TIME HUB/i.test(pageSrc), 'LIMITED-TIME HUB wording must be removed from /fyc/oscars-2026');
  assert.ok(!/hexedArticle|hero-backdrop-plate|hub-stage|id="hero-iframe"|hub-rail/.test(pageSrc), 'All Hexed imagery and hero stage/rail must be removed from hero');
  assert.ok(/fyc-hero-grade/.test(pageSrc) && /fyc-hero-grain/.test(pageSrc) && /fyc-hero-vignette/.test(pageSrc), 'Hero must use deep black-to-red gradient with grain and vignette');
  assert.ok(/FOR YOUR CONSIDERATION · \$\{awardName\.toUpperCase\(\)\}/.test(pageSrc), 'Hero subline must read FOR YOUR CONSIDERATION · 99TH ACADEMY AWARDS');
  assert.ok(/2026 Awards Season/.test(pageSrc), '2026 Awards Season clarifying line must be present');
  assert.ok(/fyc-hero-event-btn/.test(pageSrc) && /fyc-hero-yt-btn/.test(pageSrc), 'Hero must keep Event Page and Watch on YouTube CTAs');
  assert.ok(!/fyc-outlet__zero/.test(pageSrc) && /count > 0 &&/.test(pageSrc) && /fyc-outlet__count/.test(pageSrc), 'Brands row must hide all zero counts and show count only when coverage exists');
  assert.ok(!/data-fyc-chip="all"/.test(pageSrc), 'ALL filter button must be removed');
  assert.ok(!/FILTER BY STUDIO/i.test(pageSrc), 'Filter header label must be removed');
  assert.ok(!/fyc-filter-bar__showing/i.test(pageSrc), 'SHOWING readout must be removed');
  assert.ok(/data-fyc-empty-text/.test(pageSrc) && /`No \$\{label\} FYC coverage published yet\.`/.test(pageSrc), 'Empty notice must preserve space after No');
  assert.ok(/data-fyc-chip="other-independent"/.test(pageSrc), 'Other / Independent bucket toggle must exist');
  assert.ok(/fyc-bottom-band/.test(pageSrc) && /:global\(body:has\(\.fyc-page\) footer\.site-footer\)/.test(pageSrc), 'Bottom band must tighten flat black gap before footer');
  assert.ok(/clamp\(210px,\s*24vw,\s*310px\)/.test(monogramSrc), 'FYC/26 hero monogram must be shrunk');
  assert.ok(/fyc-card__format/.test(cardSrc) && /fyc-card__brand-pill/.test(cardSrc) && /fyc-card__brand-logo/.test(cardSrc), 'Cards must keep ARTICLE/VIDEO top-left and add white logo pill bottom-right');
  assert.ok(/data-action="open-video"/.test(cardSrc) && /data-video-id=\{item\.youtubeId\}/.test(cardSrc), 'Video cards must open native #video-modal lightbox');
  assert.ok(!/\{item\.outletLabel\}/.test(cardSrc), 'Studio name must be removed from grey metadata line below card image');
  assert.ok(!/FycCredentialBadge/.test(cardSrc), 'Red FYC chip must not be rendered on coverage cards');
  assert.ok(!/fyc-card__mock/.test(cardSrc), 'MOCK badge must not be rendered on coverage cards');
  for (const rel of [pageSrc, cardSrc, monogramSrc]) {
    assert.ok(!/#d9162b/i.test(rel), 'Locked rule: zero #D9162B');
    assert.ok(!/Arial Black/i.test(rel), 'Locked rule: zero Arial Black');
  }
});

test('isMock gating filters mock CMS items in production and exposes them in preview', () => {
  assert.equal(isMockEnabled({ PUBLIC_FYC_ALLOW_MOCK: 'true' }), true);
  assert.equal(isMockEnabled({ PUBLIC_FYC_ALLOW_MOCK: 'false' }), false);
  assert.equal(isMockEnabled({ WORKERS_CI_BRANCH: 'feat/fyc-hub' }), true);
  assert.equal(isMockEnabled({ WORKERS_CI_BRANCH: 'main' }), false);
  const hiddenInProd = collectSeasonCoverage(OSCARS, {
    companies: COMPANIES,
    articles: [article({ slug: 'mock-cms', isMock: true })],
    videos: [],
    allowMock: false,
  });
  assert.deepEqual(hiddenInProd, []);
  const shownInPreview = collectSeasonCoverage(OSCARS, {
    companies: COMPANIES,
    articles: [article({ slug: 'mock-cms', isMock: true })],
    videos: [],
    allowMock: true,
  });
  assert.equal(shownInPreview.length, 1);
  assert.equal(shownInPreview[0].isMock, true);
});

test('canonical brand SVGs and --font-cinema-wide token meet locked system rules', () => {
  const globalCss = readFileSync(join(ROOT, 'src/styles/global-base.css'), 'utf8');
  assert.match(globalCss, /--font-cinema-wide:\s*var\(--font-display/);

  const canonicalSvgs = [
    'public/assets/fyc/fyc-concept-3-banner-monogram.svg',
    'public/assets/fyc/fyc-concept-1-metadata-badge.svg',
    'public/assets/fyc/fyc-concept-1-medium-card.svg',
    'public/assets/fyc/fyc-concept-1-small-bar.svg',
  ];
  for (const rel of canonicalSvgs) {
    const abs = join(ROOT, rel);
    assert.ok(existsSync(abs), `missing canonical SVG ${rel}`);
    const body = readFileSync(abs, 'utf8');
    const stripped = body.replace(/<!--[\s\S]*?-->/g, '');
    assert.ok(!/#d9162b/i.test(stripped), `${rel} must not contain #D9162B`);
    assert.ok(!/Arial Black|Barlow Condensed|Eurostile|Microgramma/i.test(stripped), `${rel} contains forbidden font reference`);
  }
});

test('the shipped config holds no picks: nothing is pre-selected for the owner', () => {
  assert.deepEqual(OSCARS.picks, []);
});

test('homepage FYC lives inside the HomeSpotlightBar carousel with no separate strip', () => {
  assert.equal(existsSync(join(ROOT, 'src/components/fyc/FycHomeStrip.astro')), false, 'FycHomeStrip.astro must be deleted');
  const indexSrc = readFileSync(join(ROOT, 'src/pages/index.astro'), 'utf8');
  const homeCss = readFileSync(join(ROOT, 'src/styles/modules/home.css'), 'utf8');
  const spotlightSrc = readFileSync(join(ROOT, 'src/components/HomeSpotlightBar.astro'), 'utf8');

  assert.ok(!/FycHomeStrip|fyc-home-strip/.test(indexSrc), 'index.astro must not render FycHomeStrip');
  assert.ok(!/fyc-home-strip/.test(homeCss), 'home.css must not keep .fyc-home-strip rules');
  assert.ok(/key:\s*'fyc'/.test(spotlightSrc), 'HomeSpotlightBar must define the FYC slide');
  assert.ok(/artFocus:\s*'keyart'/.test(spotlightSrc), 'FYC slide must use full-bleed keyart focus like Lanterns');
  assert.ok(/cta:\s*'See the coverage'/.test(spotlightSrc), 'FYC slide CTA must match Lanterns copy');
  assert.ok(/aria-label="FYC\/26"/.test(spotlightSrc), 'FYC slide must render inline Concept 3 FYC/26 SVG');
  assert.ok(/--font-cinema-wide/.test(spotlightSrc), 'FYC/26 SVG must use --font-cinema-wide');
  assert.ok(/#E60000/.test(spotlightSrc), 'FYC slide must use HQ red #E60000');
  assert.ok(!/FycCredentialBadge/.test(spotlightSrc), 'HomeSpotlightBar must not use the red FYC credential block');
  assert.ok(!/dismiss|spotlight-dismiss/i.test(spotlightSrc), 'HomeSpotlightBar must have no dismiss X button');
});
