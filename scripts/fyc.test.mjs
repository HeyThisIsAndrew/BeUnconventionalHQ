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
  seasonInfo,
  seasonState, activeSeason, endedSeasons, datedSeasons, formatYmd, formatShortYmd,
  formatDuration, extractArticleParagraphs, buildEditorialEdition,
  companyFor, collectSeasonCoverage, resolveMockCoverage, countByCompany,
  groupByCompany, companiesWithCoverage, fycRedirectTarget, isMockEnabled,
  fycMeta, fycStudioMark, fycPreviewText, FYC_PREVIEW_CAPS,
  fycFilmSummary, clipWords, fycDisplayLabel,
} from '../src/lib/fyc.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const CONFIG = JSON.parse(readFileSync(join(ROOT, 'src/data/fyc.json'), 'utf8'));
const ARTICLES = JSON.parse(readFileSync(join(ROOT, 'src/data/articles.json'), 'utf8'));
const VIDEOS = JSON.parse(readFileSync(join(ROOT, 'src/data/videos.json'), 'utf8'));
const OSCARS = CONFIG.seasons.find((s) => s.slug === 'oscars-2026');
const EMMYS = CONFIG.seasons.find((s) => s.slug === 'emmys-2027');
const COMPANIES = CONFIG.companies;

test('the current season: Oscars 2027 for the 2026–2027 season, the route keeps its slug, dates come from the schedule', () => {
  assert.equal(OSCARS.slug, 'oscars-2026', 'the route /fyc/oscars-2026 is never renamed without the owner');
  assert.equal(OSCARS.tag, 'FYC Oscars 2026', 'the coverage tag is the owner\'s contract with Substack and YouTube');
  assert.equal(OSCARS.title, 'FYC Oscars 2027');
  assert.equal(OSCARS.credentialBadge, 'OSCARS 2027');
  assert.equal(OSCARS.seasonLabel, '2026–2027 Season');
  assert.equal(OSCARS.eyebrow, 'The Road to the Oscars');
  assert.equal(OSCARS.award, '99th Academy Awards');
  assert.equal(OSCARS.eventHref, '/events/oscars-2027');
  assert.equal(
    OSCARS.heroDeck,
    'Independent coverage of the films, performances and filmmakers shaping the 2026–2027 awards season. Reviews, analysis, interviews, screenings and the road to the 99th Academy Awards.',
  );
  assert.ok(OSCARS.intro && !/—/.test(OSCARS.intro), 'intro exists and has no em dash');
  /* FYC-037: no second copy of an Academy date outside the schedule. */
  for (const k of ['nominationsDate', 'ceremonyDate', 'ceremonyLabel']) assert.equal(OSCARS[k], undefined, k);
  const keys = OSCARS.schedule.milestones.map((m) => m.key);
  for (const k of ['eligibility', 'preliminary-voting', 'shortlists', 'nominations-voting', 'nominations', 'final-voting', 'ceremony']) {
    assert.ok(keys.includes(k), `schedule has ${k}`);
  }
  assert.equal(OSCARS.schedule.timeZone, 'America/Los_Angeles');
  // Verified 2026-12-10 by the owner against the Academy's own pages. A
  // verified schedule cites ONLY Academy sources, and every milestone cites one.
  if (OSCARS.schedule.verified) {
    const official = new Set(OSCARS.schedule.sources.filter((s) => s.kind === 'official' && /^https:\/\/(www|press)\.oscars\.org\//.test(s.url)).map((s) => s.id));
    assert.equal(official.size, OSCARS.schedule.sources.length, 'a verified schedule lists only official oscars.org sources');
    for (const m of OSCARS.schedule.milestones) assert.ok(m.sources?.length && m.sources.every((id) => official.has(id)), `${m.key}: cites an official source`);
  }
  // Announcement times the Academy has not published are left out, never guessed.
  for (const k of ['shortlists', 'nominations']) assert.equal(OSCARS.schedule.milestones.find((m) => m.key === k).startTime, undefined, `${k}: no invented time`);
  assert.equal(OSCARS.categories.length, 24, 'the 99th has 24 competitive categories');
  assert.ok(!OSCARS.categories.some((c) => /stunt/i.test(c.id + c.officialName)), 'Stunt Design starts at the 100th');
  const info = seasonInfo(OSCARS, Date.parse('2026-12-10T20:00:00Z'));
  assert.equal(info.credentialYear, 'OSCARS 2027');
  assert.equal(info.heroSubline, 'FOR YOUR CONSIDERATION · 99TH ACADEMY AWARDS');
  assert.equal(info.nominationsWhen, 'January 21, 2027');
  assert.equal(info.ceremonyWhen, 'March 14, 2027');
  assert.equal(info.ledger.current.value, 'Preliminary voting');
  assert.equal(info.ledger.next.value, 'Shortlists');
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

test('fyc magazine edition groups 9 items across all 6 distinct editorial components cleanly', () => {
  assert.equal(formatDuration(359), '05:59');
  assert.equal(formatDuration(1494), '24:54');
  assert.equal(formatDuration(0), '');
  assert.deepEqual(
    extractArticleParagraphs('<p>Short</p><p>First real editorial paragraph &mdash; crisp and complete.</p><p>Second real paragraph.</p>', 2),
    ['First real editorial paragraph - crisp and complete.'],
  );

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

  const items = resolveMockCoverage(OSCARS, { articles: feedArticles, videos: longFormVideos, companies: COMPANIES, allowMock: true });
  const edition = buildEditorialEdition(items, OSCARS);

  assert.equal(edition.coverStory?.id, 'mock-disney-hexed');
  assert.equal(edition.coverCompanions.length, 2);
  assert.ok(edition.coverStill.length > 0 && edition.coverPullExcerpt.length > 40);
  assert.equal(edition.editorialDesk.length, 5);
  assert.ok(edition.editorialDesk.every((a) => Array.isArray(a.paragraphs) && a.paragraphs.length === 2));
  assert.equal(edition.screeningRoom.length, 4);
  assert.ok(edition.screeningRoom.every((v) => Boolean(v.youtubeId) && Boolean(v.durationLabel)));
  /* FYC-018: Hexed is the Cover Story and leads nothing else by default. */
  assert.equal(edition.coverStory?.filmKey, 'hexed');
  assert.notEqual(edition.screeningRoom[0].filmKey, 'hexed', 'Screening Room must not open on the cover film');
  assert.notEqual(edition.behindTheFilm.lead?.filmKey, 'hexed', 'Behind the Film must not lead with the cover film');
  assert.notEqual(edition.filmCollection[0].filmKey, 'hexed', 'Film Collection flagship must not be the cover film');
  assert.ok(edition.screeningRoom.some((v) => v.filmKey === 'hexed'), 'reordering never drops the cover film');
  assert.equal(edition.behindTheFilm.dispatches.length, 2, 'every other Behind piece goes to the carousel');
  assert.ok(edition.behindTheFilm.dispatches.some(({ item }) => item.id === 'mock-disney-hexed-qa'));
  assert.equal(edition.filmCollection.length, 5);
  const hexedDossier = edition.filmCollection.find((d) => d.filmKey === 'hexed');
  assert.equal(hexedDossier?.items.length, 3);
  assert.equal(edition.seasonArchive.length, 9);
});

test('FYC-018: with only the cover film to show, it still leads (no empty sections)', () => {
  const one = (id, kind, extra = {}) => ({
    id, title: id, href: `/x/${id}`, external: false, kind, typeLabel: kind === 'video' ? 'VIDEO' : 'REVIEW',
    ymd: '2026-12-08', dateLabel: '', company: null, outletLabel: 'HQ', filmKey: 'solo', filmTitle: 'Solo',
    priority: 0, ...extra,
  });
  const edition = buildEditorialEdition([one('a', 'article'), one('v', 'video', { youtubeId: 'abc' })]);
  assert.equal(edition.screeningRoom[0]?.id, 'v');
  assert.equal(edition.filmCollection[0]?.filmKey, 'solo');
});

test('FYC-024: the metadata line is STUDIO | TYPE | DATE (article) or DURATION (video), and the studio is a logo OR a name', () => {
  const disney = COMPANIES.find((c) => c.key === 'disney');
  const base = {
    id: 'x', title: 'X', href: '/x', external: false, kind: 'video', typeLabel: 'VIDEO REVIEW', ymd: '2026-12-07',
    dateLabel: '', company: disney, outletLabel: 'Disney', priority: 0, durationLabel: '07:50',
  };
  const withLogo = fycMeta(base);
  assert.equal(withLogo.mark?.src, disney.logo);
  assert.deepEqual(withLogo.parts, ['VIDEO REVIEW', '07:50'], 'the logo is the studio slot: the name is not repeated');
  const noLogo = fycMeta({ ...base, company: null, outletLabel: 'Sony Pictures' });
  assert.equal(noLogo.mark, null);
  assert.deepEqual(noLogo.parts, ['SONY PICTURES', 'VIDEO REVIEW', '07:50']);
  const article = fycMeta({ ...base, kind: 'article', typeLabel: 'REVIEW', ymd: '2026-12-01', company: null, outletLabel: 'Disney', durationLabel: undefined });
  assert.deepEqual(article.parts, ['DISNEY', 'REVIEW', 'DEC 1, 2026']);
  const noDuration = fycMeta({ ...base, durationLabel: undefined });
  assert.deepEqual(noDuration.parts, ['VIDEO REVIEW', 'DEC 7, 2026'], 'a video with no duration falls back to its date');
  assert.ok(!fycMeta(base).parts.some((p) => /^BY /.test(p)), 'no byline in a preview');
  const ketchup = fycStudioMark({ company: null, brandLogo: '/logos/fyc/ketchup-entertainment.png', brandName: 'Ketchup Entertainment', outletLabel: '' });
  assert.equal(ketchup?.mono, true, 'the PNG mark is drawn white with a filter');
});

test('FYC-023: a preview is ONE short string from the standfirst first, capped to the word targets', () => {
  // Realistic copy: ~6 characters a word, which is what the caps are sized for.
  const long = 'Bradley Cooper directs and stars opposite Carey Mulligan in a sweeping portrait of Leonard Bernstein, tracing the composer through decades of marriage, ambition and music. '.repeat(6).trim();
  const art = fycPreviewText({ kind: 'article', deck: long, paragraphs: ['ignored'] });
  assert.ok(art.length <= FYC_PREVIEW_CAPS.article + 1, `article preview ${art.length}`);
  const words = art.split(/\s+/).length;
  assert.ok(words >= 25 && words <= 50, `article preview is ${words} words`);
  assert.ok(!/\n/.test(art), 'never paragraphs');
  const vid = fycPreviewText({ kind: 'video', deck: long });
  assert.ok(vid.length <= FYC_PREVIEW_CAPS.video + 1, `video preview ${vid.length}`);
  const vWords = vid.split(/\s+/).length;
  assert.ok(vWords >= 20 && vWords <= 37, `video preview is ${vWords} words`);
  assert.equal(fycPreviewText({ kind: 'article', deck: '', paragraphs: ['Body first paragraph.'] }), 'Body first paragraph.', 'falls back to the first paragraph');
  assert.equal(fycPreviewText({ kind: 'article', deck: 'Short standfirst.', paragraphs: ['Body.'] }), 'Short standfirst.', 'the standfirst wins');
  assert.equal(fycPreviewText({ kind: 'video', deck: '• Bulleted line' }), 'Bulleted line', 'no list marker');
  const cover = fycPreviewText({ kind: 'article', deck: long }, FYC_PREVIEW_CAPS.cover);
  assert.ok(cover.length <= FYC_PREVIEW_CAPS.cover + 1 && cover.length > art.length);
});

test('FYC-022 to FYC-034: the refinement pass holds in the source', () => {
  const read = (rel) => readFileSync(join(ROOT, rel), 'utf8');
  const rotating = ['FycCoverStory', 'FycAwardsDesk', 'FycBehindTheFilm', 'FycFilmCollection'];
  for (const name of rotating) {
    const src = read(`src/components/fyc/${name}.astro`);
    assert.ok(/mountFycRotator\(/.test(src), `${name} rotates on the shared clock`);
    assert.ok(!/setInterval\(/.test(src), `${name} has no private timer`);
    assert.ok(/fycPreviewText\(|summary/.test(src), `${name} uses the capped preview`);
    assert.ok(!/\.play\(|playCurrent\(\)/.test(src.match(/select: \(i\) => \{?[^}]*\}?/)?.[0] ?? ''), `${name}: an automatic step never plays`);
  }
  const archive = read('src/components/fyc/FycSeasonArchive.astro');
  assert.ok(!/mountFycRotator/.test(archive), 'the Season Archive stays a static ledger');
  const desk = read('src/components/fyc/FycAwardsDesk.astro');
  assert.ok(!/fyc-desk-tags?\b/.test(desk), 'FYC-025: no tag chips under the Desk preview');
  assert.ok(!/first-letter|paragraphs\.map/.test(desk), 'no drop cap, no paragraph columns');
  const cover = read('src/components/fyc/FycCoverStory.astro');
  assert.ok(!/fyc-cover-quote|data-cover-byline|<blockquote/.test(cover), 'no pull quote or byline on the Cover');
  for (const name of rotating.slice(0, 3)) {
    assert.ok(/fyc-clamp/.test(read(`src/components/fyc/${name}.astro`)), `${name} clamps its copy`);
  }
  const rotator = read('src/lib/fyc-rotator.ts');
  assert.ok(/createAutoAdvance/.test(rotator) && /astro:before-swap/.test(rotator), 'one clock per section, destroyed on navigation');
  assert.ok(/'video'/.test(rotator), 'a playing video holds the rotation');
  assert.ok(/media: 7000/.test(rotator), 'media lists use the homepage 7s');
  const hero = read('src/components/home/HeroAccordion.astro');
  assert.ok(/createAutoAdvance/.test(hero) && /const DURATION = 7000/.test(hero), 'the homepage hero runs on the same clock');
  const page = read('src/pages/fyc/[season].astro');
  assert.ok(/<span>View Oscars<\/span>/.test(page) && !/View Oscars Event Page/.test(page), 'FYC-030: the CTA reads View Oscars');
  assert.ok(/grid-auto-columns: 1fr/.test(page) && /white-space: nowrap/.test(page), 'FYC-030: equal-width, non-wrapping CTAs');
  assert.ok(!/Roman numerals|I\.\s+The Cover Story/.test(page), 'FYC-028: no section numerals');
  assert.ok(/auto-progress\.css/.test(page), 'the homepage progress bar style is used');
  const progress = read('src/styles/modules/auto-progress.css');
  assert.ok(/#9b0000/i.test(progress) && /height: 3px/.test(progress), 'progress is the homepage spec: 3px, blood red, no gold');
});

test('FYC-019/020: /featured shows "FYC" on one line over the studio wall, and keeps the full name for assistive tech', () => {
  const featured = readFileSync(join(ROOT, 'src/pages/featured/index.astro'), 'utf8');
  assert.ok(/aria-hidden="true">FYC<\/span>/.test(featured), 'the visible label is FYC');
  assert.ok(/<span class="sr-only">\{categoryLabels\.fyc\}<\/span>/.test(featured) && /fyc: 'For Your Consideration'/.test(featured), 'the accessible name is For Your Consideration');
  const rule = featured.match(/\.accordion-section\[data-category='fyc'\] \.accordion-header-bg \{[\s\S]*?\}/)?.[0] ?? '';
  assert.ok(/fyc-home-\d+\.webp/.test(rule), 'the heading bar carries the clean studio wall');
  assert.ok(/rgba\(0, 0, 0, 0\.9\d\)/.test(rule) && /rgba\(155, 0, 0/.test(rule), 'black-to-red grade');
  assert.ok(!/fyc-featured-\d+\.webp/.test(rule), 'not the lettered card art');
});

test('fyc magazine hub renders its editorial components on dark HQ palette with upright Cinzel temporary display face and preserves hero/filter locks', () => {
  const pageSrc = readFileSync(join(ROOT, 'src/pages/fyc/[season].astro'), 'utf8');
  const componentFiles = [
    'src/components/fyc/FycCoverStory.astro',
    'src/components/fyc/FycAwardsDesk.astro',
    'src/components/fyc/FycBehindTheFilm.astro',
    'src/components/fyc/FycFilmCollection.astro',
    'src/components/fyc/FycSeasonArchive.astro',
  ];
  const componentSrcs = componentFiles.map((f) => readFileSync(join(ROOT, f), 'utf8'));

  assert.equal(existsSync(join(ROOT, 'src/components/fyc/FycCoverageCard.astro')), false, 'Old FycCoverageCard.astro must be deleted');
  for (const name of ['FycCoverStory', 'FycAwardsDesk', 'FycBehindTheFilm', 'FycFilmCollection', 'FycSeasonArchive', 'FycPressDesk']) {
    assert.ok(pageSrc.includes(name), `page must render ${name}`);
  }
  assert.ok(!/LIMITED-TIME HUB/i.test(pageSrc), 'LIMITED-TIME HUB wording must be removed from /fyc/oscars-2026');
  assert.ok(!/hexedArticle|hero-backdrop-plate|hub-stage|id="hero-iframe"|hub-rail/.test(pageSrc), 'All Hexed imagery and old stage/rail must be removed from hero');
  // The owner replaced the black-to-red grade with the neutral studio wall (2026-12-09).
  assert.ok(/fyc-hero-wall/.test(pageSrc) && /fyc-hero-grain/.test(pageSrc), 'Hero must use the studio wall with grain');
  assert.ok(/heroSubline/.test(pageSrc), 'Hero subline (FOR YOUR CONSIDERATION · 99TH ACADEMY AWARDS) comes from seasonInfo()');
  assert.ok(/info\.eyebrow/.test(pageSrc) && !/2026 Awards Season/.test(pageSrc), 'FYC-038: the eyebrow is the season\'s own ("The Road to the Oscars")');
  assert.ok(/fyc-hero-event-btn/.test(pageSrc) && /fyc-hero-yt-btn/.test(pageSrc), 'Hero must keep Event Page and Watch on YouTube CTAs');
  assert.ok(!/fyc-outlet__(zero|count)/.test(pageSrc), 'FYC-060: studio tiles carry no counts');
  assert.ok(!/data-fyc-chip="all"/.test(pageSrc), 'ALL filter button must be removed');
  assert.ok(!/FILTER BY STUDIO/i.test(pageSrc), 'Filter header label must be removed');
  assert.ok(!/fyc-filter-bar__showing/i.test(pageSrc), 'SHOWING readout must be removed');
  assert.ok(/data-fyc-empty-text/.test(pageSrc) && /`No \$\{label\} FYC coverage published yet\.`/.test(pageSrc), 'Empty notice must preserve space after No');
  assert.ok(/data-fyc-chip="other-independent"/.test(componentSrcs[4]), 'Other / Independent bucket toggle must exist');
  assert.ok(/cinzel-700-latin\.woff2/.test(pageSrc) && /--font-fyc-display/.test(pageSrc), 'Temporary Cinzel display face must be wired via --font-fyc-display');

  /* FYC-002/003: no folio numerals, no counts or instructions dressed as copy. */
  for (const src of [pageSrc, ...componentSrcs]) {
    assert.ok(!/fyc-ed-folio__num|fyc-desk-tab__num/.test(src), 'Roman numerals and tab numbers must be gone');
    assert.ok(!/SELECT TO READ|CURATED VIDEO PROGRAM|NOW SCREENING|FILMS IN THIS EDITION|CHRONOLOGICAL INDEX|COVER ESSAY ·|LEAD FEATURE|EDITION MONOGRAPH|Official Program ·/.test(src), 'debug or instruction copy is back');
    /* No gold: the champagne accent is gone, tokens and literals both. */
    assert.ok(!/champagne|#cbb58d|203,\s*181,\s*141/i.test(src), 'gold accents must not return');
    /* FYC-007/008/010: nothing on /fyc opens the #video-modal lightbox. */
    assert.ok(!/data-action="open-video"/.test(src), 'no lightbox on /fyc');
  }
  assert.ok(/fycMeta\(/.test(componentSrcs.slice(0, 4).join('\n')), 'sections build their metadata through fycMeta()');
  /* FYC-017: preview MERGES real tagged coverage with mock coverage. */
  assert.ok(/\.\.\.realItems,\s*\.\.\.mockItems\.filter/.test(pageSrc), 'real and mock coverage must merge, not replace each other');
  assert.ok(!/isMockFeed/.test(pageSrc));

  const allSources = [pageSrc, ...componentSrcs];
  for (const src of allSources) {
    assert.ok(!/#d9162b/i.test(src), 'Locked rule: zero #D9162B');
    assert.ok(!/Arial Black/i.test(src), 'Locked rule: zero Arial Black');
    assert.ok(!/#f3efe6\s*;[\s\S]{0,60}background/i.test(src), 'Must not reintroduce ivory/cream section backgrounds');
    assert.ok(!/font-style:\s*italic/i.test(src), 'Zero italic display typography permitted');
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

test('FYC artwork: one studio wall across the hub hero, homepage slide and /featured card', async () => {
  const { FYC_FIELD, FYC_HOME_ART, FYC_FEATURED_ART } = await import('../src/lib/fyc.ts');
  for (const set of [FYC_FIELD, FYC_FIELD.phone, FYC_FIELD.ultra, FYC_HOME_ART, FYC_FEATURED_ART]) {
    for (const part of set.srcset.split(',').map((s) => s.trim().split(' ')[0])) {
      assert.ok(existsSync(join(ROOT, 'public', part)), `missing FYC artwork rendition ${part}`);
    }
  }
  const read = (p) => readFileSync(join(ROOT, p), 'utf8');
  const hub = read('src/pages/fyc/[season].astro');
  const home = read('src/components/HomeSpotlightBar.astro');
  const featured = read('src/pages/featured/index.astro');
  const wall = read('src/styles/modules/fyc-wall.css').replace(/\/\*[\s\S]*?\*\//g, '');
  assert.ok(/fyc-wall\.css/.test(hub) && /FYC_FIELD/.test(hub), 'hub hero renders the live wall');
  assert.ok(/rotateY\(/.test(wall), 'the wall is turned in perspective');
  assert.ok(/FYC_HOME_ART/.test(home) && /FYC_FEATURED_ART/.test(featured), 'both placements use the baked wall');

  // ONE red light, kept low. v1 stacked five and became a red banner.
  const red = Number(wall.match(/--fyc-red:\s*([\d.]+)/)[1]);
  assert.ok(red > 0 && red <= 0.3, `--fyc-red is ${red}; the owner asked for a subtle accent`);
  assert.equal((wall.match(/radial-gradient\([^;]*rgba\((204|153), 0, 0/g) || []).length, 1, 'only one red gradient in the wall');
  assert.ok(!/fyc-hero-grade|fyc-hero-vignette|--fyc-red/.test(hub), 'the hero adds no red or vignette of its own');
  // The lockup is solid and the last thing in the wall, so nothing shows through it.
  const lockupRule = wall.match(/\.fyc-wall__lockup \{[^}]*\}/)[0];
  assert.ok(!/opacity|blend/.test(lockupRule), 'the foreground lockup stays opaque');
  assert.ok(hub.indexOf('class="fyc-hero-grain"') < hub.indexOf('class="fyc-wall__lockup"'), 'the grain is painted under the lockup');

  for (const [name, src] of [['HomeSpotlightBar', home], ['featured', featured]]) {
    assert.ok(!/limited-time hub/i.test(src), `${name} must not say "Limited-time hub"`);
    assert.ok(!/hexed-how-walt-disney-animation-studios/.test(src), `${name} must not use Hexed art for the FYC placement`);
  }
});

test('FYC-062: a film\'s line is the owner\'s synopsis, else an article standfirst, else a video\'s; never made from counts', () => {
  const words = (n, end = '') => Array.from({ length: n }, (_, i) => `w${i}`).join(' ') + end;
  const art = { kind: 'article', ymd: '2026-11-01', title: 'A', deck: 'An article standfirst that runs long enough to describe the film.' };
  const vid = { kind: 'video', ymd: '2026-12-01', title: 'V', deck: 'A newer video standfirst that also runs long enough to count here.' };
  assert.deepEqual(fycFilmSummary({ filmTitle: 'F', items: [art, vid] }, 'The owner wrote this.'), { text: 'The owner wrote this.', source: 'synopsis' });
  assert.equal(fycFilmSummary({ filmTitle: 'F', items: [vid, art] }).source, 'article', 'an article standfirst beats a newer video');
  assert.equal(fycFilmSummary({ filmTitle: 'F', items: [vid] }).source, 'video');
  const thin = { kind: 'article', ymd: '2026-11-01', title: 'Hexed Review', deck: 'Hexed Review' };
  assert.deepEqual(fycFilmSummary({ filmTitle: 'Hexed', items: [thin] }), { text: '', source: '' }, 'a title is not a description: omit and flag');
  // 25 to 45 words: a sentence end inside the window wins, else an ellipsis.
  assert.equal(clipWords(words(40)), words(40));
  const sentence = `${words(29)}. ${words(30)}`;
  assert.equal(clipWords(sentence).split(' ').length, 29);
  assert.ok(clipWords(sentence).endsWith('.'));
  assert.ok(clipWords(words(80)).endsWith('…'));
  assert.equal(clipWords(words(80)).split(' ').length, 45);

  const src = readFileSync(join(ROOT, 'src/components/fyc/FycFilmCollection.astro'), 'utf8');
  assert.ok(!/coverage spanning|written critique|video presentation/i.test(src), 'no generated "HQ coverage spanning..." line');
  assert.ok(!/'pieces?'|\bpieces?'\s*\)/.test(src) && !/d\.items\.length\}\s*\$\{/.test(src), 'FYC-061: no piece counts in the film meta');
});

test('FYC-064: display labels sentence-case a stored label and keep acronyms whole', () => {
  assert.equal(fycDisplayLabel('Q&A'), 'Q&A');
  assert.equal(fycDisplayLabel('VIDEO REVIEW'), 'Video review');
  assert.equal(fycDisplayLabel('FYC SCREENING'), 'FYC screening');
  assert.equal(fycDisplayLabel('SAG-AFTRA PANEL'), 'SAG-AFTRA panel');
  assert.equal(fycDisplayLabel('hq vfx dga wga'), 'HQ VFX DGA WGA');
  const archive = readFileSync(join(ROOT, 'src/components/fyc/FycSeasonArchive.astro'), 'utf8');
  assert.ok(!/charAt\(0\)/.test(archive), 'the archive filter labels go through fycDisplayLabel');
  assert.ok(!/Independent \(\{independentCount\}\)/.test(archive), 'FYC-060: no count on the Other / Independent tile');
});

test('FYC-059/065/066: the category selector is the studio strip, press is one button, the band is centred', () => {
  const desk = readFileSync(join(ROOT, 'src/components/fyc/FycAwardsDesk.astro'), 'utf8');
  const page = readFileSync(join(ROOT, 'src/pages/fyc/[season].astro'), 'utf8');
  const strip = readFileSync(join(ROOT, 'src/styles/modules/fyc-strip.css'), 'utf8');
  assert.ok(/class="fyc-strip fyc-strip--tabs"/.test(desk) && /class="fyc-outlet"/.test(desk), 'category tiles use the shared strip and tile');
  assert.ok(!/progress/i.test(desk.slice(desk.indexOf('fyc-strip--tabs'), desk.indexOf('fyc-strip--tabs') + 1500)), 'no progress bar in the selector');
  assert.ok(/aria-selected='true'\]/.test(strip), 'the red underline marks the selected category');
  assert.ok(!/\.fyc-strip-outer\s*\{/.test(page), 'the strip styles live once, in fyc-strip.css');
  assert.ok(/bestPrefix/.test(page), 'Major Categories tiles read "Best ..."');
  const press = readFileSync(join(ROOT, 'src/components/fyc/FycPressDesk.astro'), 'utf8');
  assert.ok(/<Button href="\/collaborations\/press-kit"[^>]*>View Press Kit<\/Button>/.test(press), 'one shared button to the press kit');
  assert.ok(existsSync(join(ROOT, 'src/pages/collaborations/press-kit.astro')), 'the press kit route exists');
  assert.ok(!/href="\/media-kit"|href="\/ethics"/.test(press), 'the three separate links are gone from the band');
  // The owner's 2026-12-11 redesign: ONE row (lockup | copy | button), never
  // the FYC-066 centred stack, over the EXISTING banner asset kept faint.
  assert.ok(/\.fyc-bridge \{[^}]*flex-direction: row;[^}]*justify-content: space-between;[^}]*text-align: left;/s.test(page), 'the bottom band is one space-between row');
  assert.ok(!/\.fyc-bridge \{[^}]*text-align: center;/s.test(page), 'no centred stack remains');
  assert.ok(/url\('\/dispatch\/fyc\/fyc-banner-1200x400\.jpg'\)/.test(page) && existsSync(join(ROOT, 'public/dispatch/fyc/fyc-banner-1200x400.jpg')), 'the band art is the existing FYC banner');
  assert.ok(/\.fyc-bridge::before \{[^}]*opacity: 0\.1;/s.test(page), 'the banner sits at 10% opacity');
  assert.ok(/<a href=\{eventHref\} class="fyc-bridge__btn">View the Oscars Event Page<\/a>/.test(page), 'button text and link unchanged');
});
