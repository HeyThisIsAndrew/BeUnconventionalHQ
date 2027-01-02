/**
 * The FYC season hub (src/lib/fyc.ts, src/data/fyc.json, scripts/fyc.md).
 *   - a season shows only inside its dates, both ends included, TBD never;
 *   - coverage is the season's EXACT tag or the owner's picks, nothing else;
 *   - a company badge needs exactly one company in the item's own metadata;
 *   - the curated 12-company brands row, in the owner's order, plus ONE
 *     "Independent & Other" tile; distributors never get tiles of their own;
 *   - the hub runs on live coverage only (tag, aliases, the owner's picks).
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  seasonInfo,
  seasonState, activeSeason, endedSeasons, datedSeasons, formatYmd, formatShortYmd,
  formatDuration, extractArticleParagraphs, buildEditorialEdition, sortNewestFirst,
  companyFor, collectSeasonCoverage, countByCompany,
  groupByCompany, companiesWithCoverage, fycRedirectTarget, isMockEnabled,
  fycMeta, fycStudioMark, fycPreviewText, FYC_PREVIEW_CAPS,
  fycFilmSummary, clipWords, fycDisplayLabel, fycStudioKey, fycTypeLabel, fycFormat,
  fycCoverageType, fycCoverageTypeKey, fycFilmMeta, fycCoverageMeta, fycFilmArtwork,
  fycStripStudios, distributorFor, subsidiaryFor, fycNavKey, seasonLineup, FYC_OTHER_GROUP_KEY,
} from '../src/lib/fyc.ts';
import * as fycLib from '../src/lib/fyc.ts';
import { FYC_LOGO_ASPECT, FYC_LOGO_SCALE, fycLogoScale } from '../src/lib/fyc-logo.ts';
import { nomineeGroups } from '../src/lib/awards.ts';
const resolveMockCoverage = fycLib.resolveMockCoverage;

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const CONFIG = JSON.parse(readFileSync(join(ROOT, 'src/data/fyc.json'), 'utf8'));
const ARTICLES = JSON.parse(readFileSync(join(ROOT, 'src/data/articles.json'), 'utf8'));
const VIDEOS = JSON.parse(readFileSync(join(ROOT, 'src/data/videos.json'), 'utf8'));
const OSCARS = CONFIG.seasons.find((s) => s.slug === 'oscars-2026');
const EMMYS = CONFIG.seasons.find((s) => s.slug === 'emmys-2027');
const COMPANIES = CONFIG.companies;

test('the current season: the 99th Academy Awards, 2026–27 season, the route keeps its slug, dates come from the schedule', () => {
  assert.equal(OSCARS.slug, 'oscars-2026', 'the route /fyc/oscars-2026 is never renamed without the owner');
  assert.equal(OSCARS.tag, 'FYC Oscars 2026', 'the coverage tag is the owner\'s contract with Substack and YouTube');
  /* Owner brief P7 (2026-12-17): the hub is named for the ceremony and its
     season, and the hero no longer reads "OSCARS 2026 2026–2027 SEASON". */
  assert.equal(OSCARS.title, '99th Academy Awards (2026–27 season)');
  assert.equal(OSCARS.credentialBadge, 'Oscars');
  assert.equal(OSCARS.seasonLabel, '2026–27 Season');
  assert.equal(OSCARS.eyebrow, 'The Road to the Oscars');
  assert.equal(OSCARS.award, '99th Academy Awards');
  assert.equal(OSCARS.eventHref, '/events/oscars-2027');
  // The deck names the ceremony through the season's awardName, never in copy.
  assert.ok(OSCARS.heroDeck.includes('{awardName}') && !/Academy|Oscar|Emmy|\d{4}/.test(OSCARS.heroDeck), 'heroDeck takes the award from config');
  assert.equal(
    seasonInfo(OSCARS).heroDeck,
    'Independent coverage of the films, performances and filmmakers shaping the road to the 99th Academy Awards.',
  );
  assert.equal(
    seasonInfo({ slug: 'x', title: 'Emmys', awardName: '79th Emmy Awards' }).heroDeck,
    'Independent coverage of the films, performances and filmmakers shaping the road to the 79th Emmy Awards.',
    'a season without its own deck gets the default, with its own award',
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
  assert.equal(info.credentialYear, 'OSCARS');
  assert.equal(info.heroSubline, 'FOR YOUR CONSIDERATION · 99TH ACADEMY AWARDS');
  assert.equal(info.nominationsWhen, 'January 21, 2027');
  assert.equal(info.ceremonyWhen, 'March 14, 2027');
  assert.equal(info.ledger.current.value, 'Preliminary voting');
  assert.equal(info.ledger.next.value, 'Shortlists');
});

/* The Studio Navigation Amendment (the owner, 2026-12-13): a curated primary
   lineup in this order, never extended by coverage. */
test('the brands row is the curated 12, in the owner\'s order, each logo self-hosted', () => {
  assert.deepEqual(
    COMPANIES.map((c) => c.key),
    [
      'disney',
      'warner-bros',
      'universal',
      'sony',
      'paramount',
      'netflix',
      'amazon-mgm',
      'apple',
      'a24',
      'neon',
      'focus-features',
      'lionsgate',
    ],
  );
  assert.equal(COMPANIES.find((c) => c.key === 'apple').label, 'APPLE ORIGINAL FILMS');
  assert.equal(CONFIG.otherGroup.label, 'Independent & Other');
  assert.ok(!COMPANIES.some((c) => c.key === 'mubi' || c.key === 'ketchup-entertainment'), 'MUBI and Ketchup are distributors, not tiles');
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
  /* A scored review: owner brief P3 (2026-12-17) labels an unscored one ANALYSIS. */
  isoDate: '2026-12-10T18:00:00.000Z', contentType: 'Review', score: { value: 8, best: 10 }, tags: ['FYC Oscars 2026', 'A24'], ...over,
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

test('a Short shows in the Shorts row and in no other section, even as the newest piece', () => {
  const season = { ...OSCARS, coverStoryId: undefined, picks: ['loose', 's1'] };
  const items = collectSeasonCoverage(season, {
    companies: COMPANIES,
    articles: [article({ slug: 'loose', tags: [] })],
    videos: [],
    shorts: [video({ youtubeId: 's1', link: 'https://www.youtube.com/shorts/s1', publishedAt: '2026-12-31T18:00:00Z' })],
  });
  assert.equal(sortNewestFirst(items)[0].id, 'video:s1', 'the Short is the newest piece');
  const { shorts, ...rest } = buildEditorialEdition(items, season, COMPANIES);
  assert.deepEqual(shorts.map((i) => i.id), ['video:s1']);
  assert.ok(!JSON.stringify(rest).includes('video:s1'), 'no other section holds it');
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
      article({ slug: 'new-news', title: 'Studio News', isoDate: '2026-12-20T10:00:00Z', contentType: 'News' }),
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

/* The page's own inputs, shaped as getArticleFeedItems / getVideosUnified
   shape them. Live data only: the hub carries no mock coverage. */
const liveInputs = () => ({
  articles: (Array.isArray(ARTICLES) ? ARTICLES : []).map((a) => ({
    ...a,
    link: a.hasBody && a.slug ? `/intel/${a.slug}` : a.link,
    isExternal: !(a.hasBody && a.slug),
  })),
  videos: (Array.isArray(VIDEOS) ? VIDEOS : [])
    .filter((v) => !v.isShort && !v.isLive)
    .map((v) => ({
      ...v,
      link: v.youtubeId ? `https://www.youtube.com/watch?v=${v.youtubeId}` : v.link,
      thumbnailUrl: v.thumbnailUrl || v.thumbnail,
    })),
  companies: COMPANIES,
  distributors: CONFIG.distributors,
});

test('live coverage: the season tag, its aliases and the owner\'s picks decide the pieces, no mock', () => {
  assert.equal(OSCARS.mockCoverage, undefined, 'the hub runs on live coverage only');
  assert.equal(typeof resolveMockCoverage, 'undefined');
  assert.deepEqual(OSCARS.tagAliases, ['FYC 2026', 'Oscars 99']);
  const items = collectSeasonCoverage(OSCARS, { ...liveInputs(), allowMock: true });
  /* Never a typed total: the store grows every time the owner publishes. The
     expected set is worked out here from the tags and picks alone, then pieces
     whose attribution once went wrong are checked by name. */
  const tight = (t) => String(t).toLowerCase().replace(/[^a-z0-9]+/g, '');
  const seasonTags = new Set([OSCARS.tag, ...OSCARS.tagAliases].map(tight));
  const belongs = (x, tags, id) => {
    const named = x.fycSeason || x.editorial?.fycSeason;
    if (OSCARS.picks.includes(id)) return true;
    if (named) return [OSCARS.slug, OSCARS.tag].map(tight).includes(tight(named));
    return (tags ?? []).some((t) => seasonTags.has(tight(t)));
  };
  const live = liveInputs();
  assert.deepEqual(items.map((i) => i.id).sort(), [
    ...live.articles.filter((a) => belongs(a, a.tags, a.slug)).map((a) => `article:${a.slug}`),
    ...live.videos.filter((v) => belongs(v, v.youtubeTags, v.youtubeId)).map((v) => `video:${v.youtubeId}`),
  ].sort());
  assert.ok(items.every((i) => !i.isMock && !i.isPlaceholder));
  assert.ok(items.every((i) => i.kind === 'article' || (i.kind === 'video' && i.youtubeId)));
  const films = new Set(items.map((i) => i.filmKey));
  for (const film of ['coyote-vs-acme', 'dune-part-three', 'hexed', 'michael', 'the-invite']) assert.ok(films.has(film), `${film} is covered`);
  for (const gone of ['resident-evil', 'the-last-house']) assert.ok(!films.has(gone), `${gone} is not under consideration`);
  assert.ok(existsSync(join(ROOT, 'public/logos/fyc/ketchup-entertainment.png')));
  assert.ok(items.every((i) => !i.brandLogo || existsSync(join(ROOT, 'public', i.brandLogo))), 'every logo is self-hosted');
  const counts = countByCompany(items, COMPANIES);
  const studioOf = (id) => { const i = items.find((x) => x.id === id); assert.ok(i, `${id} is on the hub`); return i.company?.key; };
  for (const c of COMPANIES) assert.equal(counts.get(c.key), items.filter((i) => i.company?.key === c.key).length, `${c.key} counts its own pieces`);
  for (const id of ['article:hexed-how-walt-disney-animation-studios', 'video:oY2cOYPjzmw', 'video:hKdEutqFLT0']) assert.equal(studioOf(id), 'disney', id);
  /* FYC-002 (audit 2026-12-16): Marvel Studios is a Disney subsidiary, so the
     Dune vs. Doomsday analysis names TWO companies (Warner Bros. and Disney)
     and is multi-studio: it no longer counts as Warner Bros. alone. */
  assert.equal(studioOf('article:dune-part-three-vs-avengers-doomsday'), undefined);
  for (const id of ['article:dune-part-three-the-architecture', 'video:TLklfm3gDp4']) assert.equal(studioOf(id), 'warner-bros', id);
  assert.equal(studioOf('article:the-invite-the-couples-movie-we-need'), 'a24');
  /* Coyote vs. Acme files under its own studio, never a vague bucket. */
  const coyote = items.filter((i) => i.filmKey === 'coyote-vs-acme');
  assert.ok(coyote.length > 0);
  assert.ok(coyote.every((i) => fycStudioKey(i) === 'ketchup-entertainment' && i.brandName === 'Ketchup Entertainment'));
  /* Q&A and Review are the editors' labels on the two Hexed videos. */
  assert.equal(fycTypeLabel(items.find((i) => i.id === 'video:hKdEutqFLT0')), 'Q&A');
  assert.equal(fycTypeLabel(items.find((i) => i.id === 'video:oY2cOYPjzmw')), 'REVIEW');
});

/* The Studio Navigation Amendment (the owner, 2026-12-13), superseding §3 of
   the launch brief ("every distributor with coverage gets a chip"): the row
   is the curated lineup plus ONE "Independent & Other" tile. Ketchup
   Entertainment's two pieces are reached through that tile and keep their
   own studio name everywhere they are attributed. */
test('brands row: the 12 plus one Independent & Other tile, never a distributor tile', () => {
  const items = collectSeasonCoverage(OSCARS, { ...liveInputs(), allowMock: false });
  const strip = fycStripStudios(items, COMPANIES, CONFIG.otherGroup);
  assert.equal(strip.length, COMPANIES.length + 1, 'twelve companies and one group tile');
  assert.deepEqual(strip.slice(0, COMPANIES.length).map((c) => c.key), COMPANIES.map((c) => c.key), 'the 12 keep the owner\'s order');
  const group = strip.at(-1);
  assert.equal(group.key, FYC_OTHER_GROUP_KEY);
  assert.equal(group.label, 'Independent & Other');
  assert.ok(group.group && !group.logo, 'the group tile is a wordmark, like a company with no logo');
  assert.equal(group.count, items.filter((i) => !i.company).length, 'the group is every piece without one of the 12');
  assert.equal(fycNavKey(items.find((i) => i.id === 'article:dune-part-three-vs-avengers-doomsday')), FYC_OTHER_GROUP_KEY, 'a two-studio analysis files here (FYC-002)');
  for (const d of CONFIG.distributors) assert.ok(!strip.some((c) => c.key === d.key), `${d.label} gets no tile of its own`);
  /* Every piece is reachable from exactly one tile, with the right count. */
  const byNav = new Map();
  for (const i of items) byNav.set(fycNavKey(i), (byNav.get(fycNavKey(i)) ?? 0) + 1);
  for (const [key, n] of byNav) assert.equal(strip.find((c) => c.key === key)?.count, n, `${key} is reachable with ${n}`);
  assert.equal(strip.reduce((s, c) => s + c.count, 0), items.length);
  /* Attribution is the real distributor, never the group's label. */
  const coyote = items.filter((i) => i.filmKey === 'coyote-vs-acme');
  assert.ok(coyote.every((i) => fycNavKey(i) === FYC_OTHER_GROUP_KEY && fycStudioKey(i) === 'ketchup-entertainment' && i.brandName === 'Ketchup Entertainment'));
  assert.ok(items.every((i) => i.brandName !== 'Independent & Other' && i.outletLabel !== 'Independent & Other'));
  /* A distributor nobody configured qualifies for the group automatically,
     and a configured one with coverage still gets no tile. */
  const ghostArticle = { slug: 'ghost', title: 'Ghost Film | Review', link: '/intel/ghost', isoDate: '2026-12-09T00:00:00Z', tags: ['FYC Oscars 2026', 'No Such Films'] };
  const withGhost = collectSeasonCoverage(OSCARS, { ...liveInputs(), articles: [...liveInputs().articles, ghostArticle], allowMock: false });
  const ghostItem = withGhost.find((i) => i.id === 'article:ghost');
  assert.equal(fycNavKey(ghostItem), FYC_OTHER_GROUP_KEY);
  const ghostStrip = fycStripStudios(withGhost, COMPANIES, CONFIG.otherGroup);
  assert.equal(ghostStrip.length, COMPANIES.length + 1, 'no tile is ever auto-created');
  assert.equal(ghostStrip.at(-1).count, group.count + 1, 'the group plus the ghost');
  const named = { key: 'no-such-films', label: 'No Such Films', logo: null, tags: ['no such films'] };
  const withNamed = collectSeasonCoverage(OSCARS, { ...liveInputs(), articles: [...liveInputs().articles, ghostArticle], distributors: [...CONFIG.distributors, named], allowMock: false });
  assert.equal(withNamed.find((i) => i.id === 'article:ghost').brandName, 'No Such Films', 'a configured distributor names its piece');
  assert.equal(fycStripStudios(withNamed, COMPANIES, CONFIG.otherGroup).length, COMPANIES.length + 1);
  /* An empty group is still shown, and never filters (as a company). */
  const noGroup = fycStripStudios(items.filter((i) => i.company), COMPANIES, CONFIG.otherGroup);
  assert.equal(noGroup.at(-1).count, 0);
  /* Distributors: keys are the slug of their label, logos self-hosted, exact tags. */
  for (const d of CONFIG.distributors) {
    assert.equal(d.key, d.label.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''), `${d.label}: key is the slug of its label`);
    assert.ok(!d.logo || existsSync(join(ROOT, 'public', d.logo)), `${d.label}: logo is self-hosted`);
  }
  assert.equal(distributorFor(['Ketchup Entertainment'], CONFIG.distributors)?.key, 'ketchup-entertainment');
  assert.equal(distributorFor(['ketchup'], CONFIG.distributors), null, 'exact tags only');
  assert.equal(distributorFor(['MUBI'], CONFIG.distributors)?.logo, '/logos/fyc/mubi.svg', 'MUBI keeps its logo as a distributor');
  const lib = readFileSync(join(ROOT, 'src/lib/fyc.ts'), 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '')
    .replace(/export const FYC_ACRONYMS[^\n]*/, ''); /* display casing, not a studio */
  for (const name of ['ketchup', 'mubi', 'gkids', 'pixar', 'illumination', 'lionsgate']) {
    assert.ok(!new RegExp(name, 'i').test(lib), `no studio is hardcoded in fyc.ts code (${name})`);
  }
});

test('subsidiaries: filed under the parent tile, attributed by their own name, never the parent\'s mark', () => {
  const disney = COMPANIES.find((c) => c.key === 'disney');
  const universal = COMPANIES.find((c) => c.key === 'universal');
  const sony = COMPANIES.find((c) => c.key === 'sony');
  assert.deepEqual(disney.subsidiaries.map((s) => s.label), ['Pixar Animation Studios', '20th Century Studios', 'Searchlight Pictures', 'Marvel Studios']);
  assert.ok(disney.tags.includes('walt disney animation studios'), 'WDAS stays Disney itself, so Hexed reads as Disney');
  assert.deepEqual(universal.subsidiaries.map((s) => s.label), ['DreamWorks Animation', 'Illumination']);
  assert.deepEqual(sony.subsidiaries.map((s) => s.label), ['Sony Pictures Animation', 'Sony Pictures Classics']);
  assert.ok(!COMPANIES.find((c) => c.key === 'focus-features').subsidiaries, 'Focus Features stays its own tile');
  /* No tag belongs to two entries anywhere in the lineup or the distributors. */
  const owner = new Map();
  const claim = (tag, who) => {
    const k = tag.toLowerCase().replace(/[^a-z0-9+]/g, '');
    assert.ok(!owner.has(k) || owner.get(k) === who, `tag "${tag}" is claimed by ${owner.get(k)} and ${who}`);
    owner.set(k, who);
  };
  for (const c of COMPANIES) {
    for (const tag of c.tags) claim(tag, c.key);
    for (const s of c.subsidiaries ?? []) for (const tag of s.tags) claim(tag, `${c.key}/${s.label}`);
  }
  for (const d of CONFIG.distributors) for (const tag of d.tags) claim(tag, d.key);

  assert.equal(companyFor(['Pixar'], [], COMPANIES)?.key, 'disney', 'a subsidiary tag files under its parent');
  assert.equal(subsidiaryFor(['Pixar'], disney)?.label, 'Pixar Animation Studios');
  assert.equal(subsidiaryFor(['Pixar', 'Searchlight Pictures'], disney), null, 'two subsidiaries named is ambiguous');
  assert.equal(companyFor(['Illumination', 'A24'], [], COMPANIES), null, 'two companies named stays ambiguous');
  const article = (tags) => ({ slug: 's', title: 'Elio | Review', link: '/intel/s', isoDate: '2026-12-09T00:00:00Z', tags: ['FYC Oscars 2026', ...tags] });
  const [pixar] = collectSeasonCoverage(OSCARS, { articles: [article(['Pixar', 'Disney'])], videos: [], companies: COMPANIES, distributors: CONFIG.distributors });
  assert.equal(pixar.company.key, 'disney');
  assert.equal(fycNavKey(pixar), 'disney');
  assert.equal(pixar.brandName, 'Pixar Animation Studios', 'the piece keeps its own studio name');
  assert.equal(fycStudioMark(pixar), null, 'no Disney castle on a Pixar piece: the name is shown instead');
  const [classics] = collectSeasonCoverage(OSCARS, { articles: [article(['Sony Pictures Classics'])], videos: [], companies: COMPANIES, distributors: CONFIG.distributors });
  assert.equal(fycNavKey(classics), 'sony');
  assert.equal(classics.brandName, 'Sony Pictures Classics');
  const [disneyOwn] = collectSeasonCoverage(OSCARS, { articles: [article(['Walt Disney Animation Studios', 'Disney'])], videos: [], companies: COMPANIES, distributors: CONFIG.distributors });
  assert.equal(disneyOwn.brandName, 'WALT DISNEY STUDIOS');
  assert.equal(fycStudioMark(disneyOwn)?.src, '/logos/fyc/disney.svg');
});

test('a season can carry its own lineup (Emmys networks); every caller resolves it through seasonLineup()', () => {
  const base = seasonLineup(CONFIG, OSCARS);
  assert.equal(base.companies, CONFIG.companies);
  assert.equal(base.distributors, CONFIG.distributors);
  assert.equal(base.otherGroup.label, 'Independent & Other');
  const networks = [
    { key: 'hbo', label: 'HBO', logo: null, tags: ['hbo'] },
    { key: 'netflix', label: 'NETFLIX', logo: null, tags: ['netflix'] },
  ];
  const emmys = { slug: 'emmys-mock', title: 'Emmys Mock', tag: 'FYC Emmys Mock', startDate: '2027-05-01', endDate: '2027-09-01', companies: networks, otherGroup: { label: 'Other Networks' } };
  const lineup = seasonLineup(CONFIG, emmys);
  assert.deepEqual(lineup.companies.map((c) => c.key), ['hbo', 'netflix']);
  assert.equal(lineup.otherGroup.label, 'Other Networks');
  const items = collectSeasonCoverage(emmys, {
    articles: [
      { slug: 'a', title: 'Show A | Review', link: '/intel/a', isoDate: '2027-06-01T00:00:00Z', tags: ['FYC Emmys Mock', 'HBO'] },
      { slug: 'b', title: 'Show B | Review', link: '/intel/b', isoDate: '2027-06-02T00:00:00Z', tags: ['FYC Emmys Mock', 'Hulu'] },
    ],
    videos: [],
    ...lineup,
  });
  const strip = fycStripStudios(items, lineup.companies, lineup.otherGroup);
  assert.deepEqual(strip.map((c) => [c.key, c.count]), [['hbo', 1], ['netflix', 0], [FYC_OTHER_GROUP_KEY, 1]]);
  assert.equal(strip.at(-1).label, 'Other Networks');
  for (const file of ['src/pages/fyc/[season].astro', 'src/lib/fyc-badge.ts', 'src/pages/dispatch.json.ts']) {
    const src = readFileSync(join(ROOT, file), 'utf8');
    assert.match(src, /seasonLineup\(fycConfig as FycConfig, /, `${file} resolves the season's lineup`);
    assert.ok(!/fycConfig\.companies/.test(src), `${file} never reads the config lineup directly`);
  }
});

test('every filtered element answers to its studio AND its tile; the archive stays granular', () => {
  const read = (f) => readFileSync(join(ROOT, f), 'utf8');
  for (const f of ['FycCoverStory', 'FycBehindTheFilm', 'FycFilmCollection', 'FycAwardsDesk', 'FycShorts', 'FycSeasonArchive']) {
    const src = read(`src/components/fyc/${f}.astro`);
    const company = (src.match(/data-fyc-company/g) ?? []).length;
    const nav = (src.match(/data-fyc-nav/g) ?? []).length;
    assert.ok(company > 0 && nav === company, `${f}: every data-fyc-company has a data-fyc-nav (${company}/${nav})`);
  }
  const page = read('src/pages/fyc/[season].astro');
  assert.match(page, /const isStudio = \(el: HTMLElement, key: string\) => el\.dataset\.fycCompany === key \|\| el\.dataset\.fycNav === key;/);
  /* The one single-attribute read left is the archive-pick lookup that finds
     which tile a granular studio sits under. */
  const filters = page.replace(/const isStudio[^\n]*/, '').replace(/pieces\.find\(\(r\) => r\.dataset\.fycCompany === key\)\?\.dataset\.fycNav/, '');
  assert.ok(!/dataset\.fycCompany (?:!==|===) key/.test(filters), 'no filter compares one attribute alone');
  const archive = read('src/components/fyc/FycSeasonArchive.astro');
  assert.match(archive, /r\.dataset\.fycCompany !== s\.studio && r\.dataset\.fycNav !== s\.studio/);
  assert.match(archive, /\.\.\.\[\.\.\.extraStudios\]/, 'every named distributor with coverage keeps its own archive option');
  assert.match(archive, /value: FYC_OTHER_GROUP_KEY/, 'the group is an archive option too, so both controls show one state');
  const desk = read('src/components/fyc/FycAwardsDesk.astro');
  assert.match(desk, /p\.dataset\.fycCompany !== company && p\.dataset\.fycNav !== company/);
});

test('a studio with no coverage is shown but never filters, and the hero never mislabels a piece', () => {
  const page = readFileSync(join(ROOT, 'src/pages/fyc/[season].astro'), 'utf8');
  assert.match(page, /aria-disabled=\{isEmpty \? 'true' : undefined\}/, 'empty chips are aria-disabled');
  assert.match(page, /if \(key !== null && coverageOf\(key\) === 0\) \{\s*showNote/, 'apply() refuses a studio with no coverage');
  assert.match(page, /role="status" data-fyc-studio-live/, 'the refusal is announced');
  assert.ok(!/data-hero-none/.test(page), 'the hero no longer keeps a piece under another studio\'s name');
  assert.match(page, /const logo = key && piece \? data\.logos\[key\] : undefined/, 'the hero logo only ever names the piece shown');
  assert.match(page, /fycStripStudios\(seasonItems, companies, otherGroup\)/);
});

test('the edition on live data: Hexed covers, every title is in the Film Collection A to Z, the archive holds everything', () => {
  assert.equal(formatDuration(359), '05:59');
  assert.equal(formatDuration(1494), '24:54');
  assert.equal(formatDuration(0), '');
  assert.deepEqual(
    extractArticleParagraphs('<p>Short</p><p>First real editorial paragraph &mdash; crisp and complete.</p><p>Second real paragraph.</p>', 2),
    ['First real editorial paragraph - crisp and complete.'],
  );
  const items = collectSeasonCoverage(OSCARS, { ...liveInputs(), allowMock: false });
  const edition = buildEditorialEdition(items, OSCARS, COMPANIES);
  assert.equal(edition.coverStory?.id, 'article:hexed-how-walt-disney-animation-studios');
  assert.equal(edition.coverStory?.filmKey, 'hexed');
  assert.notEqual(edition.behindTheFilm.lead?.filmKey, 'hexed', 'Behind the Film must not lead with the cover film');
  // Inside Awards Season holds up to five (the owner, 2026-12-14): the
  // behind-the-scenes pieces first, then other coverage, never the Cover
  // Story's own piece, never a piece twice.
  {
    const b = edition.behindTheFilm;
    const ids = [b.lead?.id, ...b.dispatches.map((d) => d.item.id)].filter(Boolean);
    assert.ok(ids.length <= 5, `Inside Awards Season lists ${ids.length} pieces (max 5)`);
    assert.equal(new Set(ids).size, ids.length, 'no piece twice in Inside Awards Season');
    assert.ok(!ids.includes(edition.coverStory?.id), 'the Cover Story piece does not repeat in Inside Awards Season');
  }
  /* Every title, A to Z (a leading "The" ignored), each once. */
  const shelf = edition.filmCollection.map((d) => d.filmTitle);
  assert.deepEqual(shelf, [...shelf].sort((a, b) => a.replace(/^The /, '').localeCompare(b.replace(/^The /, ''))), 'A to Z');
  assert.equal(new Set(shelf).size, shelf.length, 'each title once');
  for (const title of ['Coyote vs. Acme', 'Dune: Part Three', 'Hexed', 'The Invite', 'Michael']) assert.ok(shelf.includes(title), `${title} is on the shelf`);
  assert.notEqual(edition.filmCollection[edition.filmLeadIndex].filmKey, 'hexed', 'the flagship is not the cover film');
  const hexed = edition.filmCollection.find((d) => d.filmKey === 'hexed');
  const hexedPieces = items.filter((i) => i.filmKey === 'hexed');
  assert.deepEqual(hexed?.items.map((i) => i.id).sort(), hexedPieces.map((i) => i.id).sort());
  assert.equal(hexed?.articleCount, hexedPieces.filter((i) => i.kind === 'article').length);
  assert.equal(hexed?.videoCount, hexedPieces.filter((i) => i.kind === 'video').length);
  /* The owner's review (2026-12-12): Hexed's picture is its own promo art
     (the article cover), never the red-carpet portrait a hardcoded body-image
     index used to pick, and no film carries a line until the owner writes one. */
  assert.ok(hexedPieces.some((i) => i.kind === 'article' && i.image === hexed?.image), 'Hexed shows one of its own article covers');
  assert.equal(hexed?.imageSource, 'article');
  for (const d of edition.filmCollection) {
    assert.equal(fycFilmSummary(d).text, '', `${d.filmTitle}: no film-level copy yet, so no line (flagged in fyc-editorial-review.md)`);
    const m = fycFilmMeta(d);
    assert.ok(m.parts.every((p) => !/piece|coverage|latest/i.test(p)), `${d.filmTitle}: no counts or prefixes in its line`);
  }
  assert.equal(edition.filmCollection.reduce((n, d) => n + d.items.length, 0), items.length, 'no piece lost or doubled');
  assert.equal(edition.seasonArchive.length, items.length, 'the archive holds everything');
});

test('the title list: dataset titles with no coverage still appear, a title is never doubled', () => {
  const piece = (id, filmKey, filmTitle, extra = {}) => ({
    id, title: id, href: `/x/${id}`, external: false, kind: 'article', typeLabel: 'REVIEW',
    ymd: '2026-12-08', dateLabel: '', company: null, outletLabel: 'HQ', filmKey, filmTitle, priority: 0, ...extra,
  });
  const season = { ...OSCARS, coverStoryId: undefined, titles: [{ key: 'zeta', title: 'Zeta', studioKey: 'neon' }, { key: 'an-alpha', title: 'An Alpha' }] };
  const edition = buildEditorialEdition([
    piece('a', 'beta', 'Beta'),
    piece('b', 'beta-alt-key', 'Beta'),
    piece('c', 'zeta', 'Zeta'),
  ], season, COMPANIES);
  assert.deepEqual(edition.filmCollection.map((d) => d.filmTitle), ['An Alpha', 'Beta', 'Zeta']);
  assert.equal(edition.filmCollection.find((d) => d.filmTitle === 'Beta').items.length, 2, 'deduped by title');
  assert.equal(edition.filmCollection.find((d) => d.filmTitle === 'An Alpha').items.length, 0);
  assert.equal(edition.filmCollection.find((d) => d.filmTitle === 'Zeta').companyKey, 'neon');
});

test('taxonomy: format and coverage type are separate, the Video filter catches video reviews and Q&As', () => {
  const v = (typeLabel) => ({ kind: 'video', youtubeId: 'x', typeLabel });
  const a = (typeLabel) => ({ kind: 'article', typeLabel });
  assert.equal(fycFormat(v('VIDEO REVIEW')), 'video');
  assert.equal(fycFormat(a('REVIEW')), 'article');
  assert.equal(fycCoverageType(v('VIDEO REVIEW')), 'Review');
  assert.equal(fycCoverageType(v('Q&A')), 'Q&A');
  assert.equal(fycCoverageTypeKey(v('Q&A')), 'q-a');
  /* Display: the stored label, as ContentCard prints it; never "Video · Review". */
  assert.equal(fycTypeLabel(v('VIDEO REVIEW')), 'REVIEW', 'the word VIDEO is dropped: the play mark and runtime say it');
  assert.equal(fycTypeLabel(a('News')), 'NEWS');
  assert.equal(fycTypeLabel(v('Q&A')), 'Q&A');
  assert.equal(fycTypeLabel(v('REVIEW')), 'REVIEW', 'a video prints its category alone (owner, 2026-12-12)');
  assert.equal(fycTypeLabel(a('REVIEW')), 'REVIEW');
  assert.equal(fycTypeLabel(v('')), 'VIDEO');
  assert.equal(fycTypeLabel(a('')), 'ARTICLE');
});

test('studio logos: the aspect table matches the files, and the optical scale stays in its clamp', () => {
  for (const [src, aspect] of Object.entries(FYC_LOGO_ASPECT)) {
    const file = join(ROOT, 'public', src);
    assert.ok(existsSync(file), `${src} exists`);
    let w, h;
    if (src.endsWith('.svg')) {
      const svg = readFileSync(file, 'utf8');
      const vb = svg.match(/viewBox="\s*[-\d.]+[\s,]+[-\d.]+[\s,]+([\d.]+)[\s,]+([\d.]+)/);
      assert.ok(vb, `${src} has a viewBox`);
      [w, h] = [Number(vb[1]), Number(vb[2])];
    } else {
      const buf = readFileSync(file);
      assert.equal(buf.toString('ascii', 1, 4), 'PNG', `${src} is a PNG`);
      [w, h] = [buf.readUInt32BE(16), buf.readUInt32BE(20)];
    }
    assert.ok(Math.abs(w / h - aspect) < 0.02, `${src}: table ${aspect}, file ${(w / h).toFixed(3)}`);
    const k = fycLogoScale(src);
    assert.ok(k >= FYC_LOGO_SCALE.min && k <= FYC_LOGO_SCALE.max, `${src} scale ${k}`);
  }
  assert.equal(fycLogoScale('/logos/fyc/unknown.svg'), 1);
});

test('Major Categories: nominees only, HQ prediction rank first, unranked A to Z, related coverage only where it exists', () => {
  const cat = (id) => ({ id, label: id, group: 'major' });
  const e = (id, status, extra = {}) => ({ id, categoryId: 'picture', filmKey: id, filmTitle: id, status, coverageItems: [], ...extra });
  const items = [{ id: 'p1', filmKey: 'beta' }, { id: 'p2', filmKey: 'zz' }];
  const groups = nomineeGroups([
    { category: cat('picture'), entries: [
      e('delta', 'nominated'), e('beta', 'nominated', { predictionRank: 2 }), e('spot', 'hq-spotlight'),
      e('alpha', 'winner', { predictionRank: 1 }), e('carol', 'nominated'),
    ] },
    { category: cat('directing'), entries: [e('only-spot', 'hq-spotlight')] },
    { category: cat('editing'), entries: [e('lone', 'nominated')] },
  ], items);
  assert.deepEqual(groups.map((g) => g.category.id), ['picture', 'editing'], 'a category with no official nominee is not shown');
  assert.deepEqual(groups[0].entries.map((x) => x.id), ['alpha', 'beta', 'carol', 'delta']);
  assert.deepEqual(groups[0].related.map((i) => i.id), ['p1']);
  assert.deepEqual(groups[1].related, [], 'no coverage, nothing related');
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

test('FYC-024: the metadata line is STUDIO | TYPE | DATE (article) or DATE | DURATION (video, owner brief P2), and the studio is a logo OR a name', () => {
  const disney = COMPANIES.find((c) => c.key === 'disney');
  const base = {
    id: 'x', title: 'X', href: '/x', external: false, kind: 'video', typeLabel: 'VIDEO REVIEW', ymd: '2026-12-07',
    dateLabel: '', company: disney, outletLabel: 'Disney', priority: 0, durationLabel: '07:50',
  };
  const withLogo = fycMeta(base);
  assert.equal(withLogo.mark?.src, disney.logo);
  assert.deepEqual(withLogo.parts, ['REVIEW', 'DEC 7, 2026', '07:50'], 'the logo is the studio slot: the name is not repeated');
  const noLogo = fycMeta({ ...base, company: null, outletLabel: 'Sony Pictures' });
  assert.equal(noLogo.mark, null);
  assert.deepEqual(noLogo.parts, ['SONY PICTURES', 'REVIEW', 'DEC 7, 2026', '07:50']);
  const article = fycMeta({ ...base, kind: 'article', typeLabel: 'REVIEW', ymd: '2026-12-01', company: null, outletLabel: 'Disney', durationLabel: undefined });
  assert.deepEqual(article.parts, ['DISNEY', 'REVIEW', 'DEC 1, 2026']);
  const noDuration = fycMeta({ ...base, durationLabel: undefined });
  assert.deepEqual(noDuration.parts, ['REVIEW', 'DEC 7, 2026'], 'a video with no duration falls back to its date');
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
  // §3 of the final pass: the words live in the season config, the template stays generic.
  const oscars = JSON.parse(read('src/data/fyc.json')).seasons.find((x) => x.slug === 'oscars-2026');
  assert.equal(oscars.eventLabel, 'View Oscars', 'FYC-030: the CTA reads View Oscars');
  assert.ok(/<span>\{eventLabel\}<\/span>/.test(page) && !/Oscars/.test(page.split('---')[2] ?? ''), 'the template names no award in its markup');
  assert.ok(!/>\s*26\s*</.test(page) && /mark=\{heroMark\}/.test(page), 'the FYC/26 year comes from the season heroMark, never the template');
  // Every other place the monogram renders reads the same season config.
  const featuredPage = read('src/pages/featured/index.astro');
  assert.ok(/mark=\{brand\.fyc\.mark\}/.test(featuredPage) && /mark: fycInfo\.heroMark/.test(featuredPage), '/featured: the FYC mark inherits the season heroMark');
  const bar = read('src/components/HomeSpotlightBar.astro');
  assert.ok(!/FYC\/26/.test(bar) && !/>\s*26\s*</.test(bar) && /fycInfo\.heroMark/.test(bar), 'homepage slide: no hardcoded FYC/26');
  const mono = read('src/components/fyc/FycMonogram.astro');
  assert.ok(/mark = 'FYC',/.test(mono) && !/OSCARS/.test(mono), 'the monogram defaults are season-neutral');
  assert.equal(seasonInfo(oscars).heroMark, 'FYC/26');
  assert.equal(seasonInfo({ ...oscars, heroMark: undefined }).heroMark, 'FYC', 'no heroMark means a year-less FYC, never a stale year');
  assert.equal(seasonInfo({ slug: 'x', title: 'Emmys', awardName: '79th Emmy Awards' }).monogramSubline, 'FOR YOUR CONSIDERATION · 79TH EMMY AWARDS');
  assert.ok(/grid-auto-columns: 1fr/.test(page) && /white-space: nowrap/.test(page), 'FYC-030: equal-width, non-wrapping CTAs');
  assert.ok(!/Roman numerals|I\.\s+The Cover Story/.test(page), 'FYC-028: no section numerals');
  assert.ok(/auto-progress\.css/.test(page), 'the homepage progress bar style is used');
  const progress = read('src/styles/modules/auto-progress.css');
  assert.ok(/#9b0000/i.test(progress) && /height: 3px/.test(progress), 'progress is the homepage spec: 3px, blood red, no gold');
});

test('FYC-019/020: /featured labels the row "Awards Season" on one line over the studio wall', () => {
  const featured = readFileSync(join(ROOT, 'src/pages/featured/index.astro'), 'utf8');
  /* The owner's call (2026-12-12): "Awards Season", not "FYC". The visible
     words are the accessible name, so nothing is hidden or duplicated. */
  assert.ok(/fyc: 'Awards Season'/.test(featured), 'the row label is Awards Season');
  assert.ok(/<span class="accordion-title-short">\{categoryLabels\.fyc\}<\/span>/.test(featured), 'shown as the title, not aria-hidden');
  assert.ok(!/aria-hidden="true">FYC<\/span>/.test(featured), 'no visible "FYC" label left');
  // The art and the grade are their own layers (::before, ::after), so the
  // generic row-hover `background` shorthand can never replace them.
  const art = featured.match(/\.accordion-section\[data-category='fyc'\] \.accordion-header-bg::before \{[\s\S]*?\}/)?.[0] ?? '';
  const grade = [...featured.matchAll(/\.accordion-section\[data-category='fyc'\] \.accordion-header-bg::after \{[^}]*\}/g)].map((m) => m[0]).join('\n');
  assert.ok(/fyc-home-\d+\.webp/.test(art), 'the heading bar carries the clean studio wall');
  assert.ok(/rgba\(0, 0, 0, 0\.9\d\)/.test(grade) && /rgba\(155, 0, 0/.test(grade), 'black-to-red grade');
  assert.ok(!/fyc-featured-\d+\.webp/.test(art), 'not the lettered card art');
});

test('/featured Awards Season banner: no darkening, no sliding, a slow zoom-out (owner bug report 2026-12-14)', () => {
  const featured = readFileSync(join(ROOT, 'src/pages/featured/index.astro'), 'utf8');
  // The box itself is flat in EVERY state, at a specificity above the generic
  // `.accordion-section.collapsed:hover .accordion-header-bg`, and animates
  // nothing: that rule's `background` + `transition: background` was the
  // darkening and the background-position slide.
  const box = featured.match(/\.accordion-section\[data-category='fyc'\] \.accordion-header-bg,\s*\.accordion-section\[data-category='fyc'\]\.collapsed:hover \.accordion-header-bg,\s*\.accordion-section\[data-category='fyc'\]\.expanded \.accordion-header-bg \{([^}]*)\}/)?.[1] ?? '';
  assert.match(box, /background: #050505;/);
  assert.match(box, /transition: none;/);
  assert.match(box, /filter: none;/);
  assert.match(box, /overflow: hidden;/);
  // The art zooms OUT on a slow transform to scale(1), never a background move.
  const art = featured.match(/\.accordion-section\[data-category='fyc'\] \.accordion-header-bg::before \{([^}]*)\}/)?.[1] ?? '';
  assert.match(art, /transform: scale\(1\.\d+\);/);
  const dur = Number(art.match(/transition: transform ([\d.]+)s/)?.[1]);
  assert.ok(dur >= 2, `the zoom stays slow (${dur}s)`);
  assert.match(featured, /\.accordion-section\[data-category='fyc'\]\.expanded \.accordion-header-bg::before \{\s*transform: scale\(1\);/);
  assert.match(featured, /@media \(hover: hover\) \{\s*\.accordion-section\[data-category='fyc'\]\.collapsed:hover \.accordion-header-bg::before \{\s*transform: scale\(1\);/);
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
  assert.ok(/fyc-hero-event-btn/.test(pageSrc), 'Hero must keep its Event Page CTA');
  // The owner, 2026-12-14: the hero's own Watch on YouTube is gone; the
  // hero card's button under its frame is the way out (hard rule 11).
  assert.ok(!/fyc-hero-yt-btn|data-hero-watch\b/.test(pageSrc), 'Hero carries no second Watch on YouTube beside the event button');
  assert.ok(!/fyc-outlet__(zero|count)/.test(pageSrc), 'FYC-060: studio tiles carry no counts');
  assert.ok(!/data-fyc-chip="all"/.test(pageSrc), 'ALL filter button must be removed');
  assert.ok(!/FILTER BY STUDIO/i.test(pageSrc), 'Filter header label must be removed');
  assert.ok(!/fyc-filter-bar__showing/i.test(pageSrc), 'SHOWING readout must be removed');
  assert.ok(/data-fyc-empty-text/.test(pageSrc) && /`No \$\{label\} FYC coverage published yet\.`/.test(pageSrc), 'Empty notice must preserve space after No');
  /* The owner removed the "Other / Independent" toggle and its Coming Soon box (2026-12-11). */
  assert.ok(!/data-fyc-chip="other-independent"|Other \/ Independent|Coming soon/i.test(componentSrcs[4]), 'no Other / Independent toggle or Coming Soon box');
  for (const k of ['film', 'cat', 'studio', 'type']) assert.ok(componentSrcs[4].includes(`data-archive-filter="${k}"`), `archive has the ${k} filter`);
  assert.ok(componentSrcs[4].includes('All {noun}s') && /All Categories/.test(componentSrcs[4]) && /All Studios/.test(componentSrcs[4]) && /All Types/.test(componentSrcs[4]), 'Title Case filter defaults');
  assert.ok(/data-archive-clear/.test(componentSrcs[4]) && /data-archive-count/.test(componentSrcs[4]), 'result count and Clear Filters');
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
  /* Live data only (owner, 2026-12-11): the page renders exactly the season's
     real coverage, on the preview as in production. */
  assert.ok(/collectSeasonCoverage\(season, \{[\s\S]*?allowMock: false/.test(pageSrc), 'the page never asks for mock coverage');
  assert.ok(!/resolveMockCoverage|mockItems/.test(pageSrc), 'no mock merge');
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
  /* The FYC mark is Syne 800. Since 2026-12-14 Syne is the ONE editorial
     token (--font-display); the duplicate --font-syne declaration of the same
     file was retired with Saira Condensed. Whatever the token is called, it
     must be Syne and must carry 800. */
  assert.match(globalCss, /--font-cinema-wide:\s*var\(--font-display/);
  const astroConfig = readFileSync(join(ROOT, 'astro.config.mjs'), 'utf8');
  assert.match(astroConfig, /name:\s*'Syne'[\s\S]{0,800}?cssVariable:\s*'--font-display'[\s\S]{0,160}weights:\s*\[[^\]]*800[^\]]*\]/);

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

/* The owner's direction (2026-12-11): live data, with Resident Evil and The
   Last House out. The picks are exactly the pieces he named, nothing added. */
test('the shipped picks are the owner\'s live selection and nothing else', () => {
  assert.deepEqual([...OSCARS.picks].sort(), [
    'coyote-vs-acme-looking-back-was-it', 'dune-part-three-the-architecture', 'geyEkOlupA0',
    'hKdEutqFLT0', 'hexed-how-walt-disney-animation-studios', 'oY2cOYPjzmw',
  ]);
  assert.ok(!OSCARS.picks.some((p) => /resident-evil|last-house/i.test(p)));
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
  assert.ok(/aria-label=\{slide\.fycMonogram\.mark\}/.test(spotlightSrc), 'FYC slide must render the inline Concept 3 monogram, named by the season heroMark');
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

test('FYC-062: a film\'s line is film-level copy the owner wrote, never a coverage excerpt', () => {
  const words = (n, end = '') => Array.from({ length: n }, (_, i) => `w${i}`).join(' ') + end;
  const art = { kind: 'article', ymd: '2026-11-01', title: 'A', deck: 'An article standfirst that runs long enough to describe the film.' };
  const vid = { kind: 'video', ymd: '2026-12-01', title: 'V', deck: 'A newer video standfirst that also runs long enough to count here.' };
  assert.deepEqual(fycFilmSummary({ synopsis: 'The owner wrote this.', items: [art, vid] }, 'An awards summary.'), { text: 'The owner wrote this.', source: 'title' }, 'the titles synopsis leads');
  assert.deepEqual(fycFilmSummary({ items: [art, vid] }, 'An awards summary.'), { text: 'An awards summary.', source: 'awards' });
  assert.deepEqual(fycFilmSummary({ items: [art, vid] }), { text: '', source: '' }, 'an article or video excerpt never stands in for the film');
  assert.deepEqual(fycFilmSummary({ synopsis: '   ', items: [art] }), { text: '', source: '' });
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
  assert.ok(!/\.deck\b|paragraphs/.test(src), 'the Film Collection never reads a coverage excerpt');
});

test('Film Collection metadata: [LOGO] | DATE for a film, TYPE | DATE | RUNTIME or TYPE | DATE for a row, no counts', () => {
  const logo = { brandLogo: '/logos/fyc/disney.svg', brandName: 'Disney', company: null, outletLabel: 'HQ' };
  const m = fycFilmMeta({ ...logo, newestYmd: '2026-12-01' });
  assert.ok(m.mark, 'the studio logo is the first part');
  assert.deepEqual(m.parts, ['DEC 1, 2026']);
  assert.deepEqual(m.sr, ['Latest coverage '], 'the date\'s meaning is for screen readers only');
  const named = fycFilmMeta({ brandLogo: '', brandName: 'Mubi Films', company: null, outletLabel: '', newestYmd: '2026-11-02' });
  if (!named.mark) assert.deepEqual(named.parts, ['MUBI FILMS', 'NOV 2, 2026']);
  const undated = fycFilmMeta({ ...logo, newestYmd: '' });
  assert.deepEqual(undated.parts, [], 'no date leaves the logo alone, never an empty part');

  const base = { id: 'x', title: 'T', href: '/x', external: false, priority: 0, company: null, outletLabel: 'HQ', filmKey: 'f', filmTitle: 'F', dateLabel: '' };
  assert.deepEqual(fycCoverageMeta({ ...base, kind: 'video', youtubeId: 'y', typeLabel: 'VIDEO REVIEW', durationLabel: '05:59', ymd: '2026-12-01' }).parts, ['REVIEW', 'DEC 1, 2026', '05:59']);
  assert.deepEqual(fycCoverageMeta({ ...base, kind: 'video', youtubeId: 'y', typeLabel: 'Q&A', durationLabel: '24:54', ymd: '2026-12-01' }).parts, ['Q&A', 'DEC 1, 2026', '24:54']);
  assert.deepEqual(fycCoverageMeta({ ...base, kind: 'article', typeLabel: 'REVIEW', ymd: '2026-12-01' }).parts, ['REVIEW', 'DEC 1, 2026']);
  assert.deepEqual(fycCoverageMeta({ ...base, kind: 'article', typeLabel: 'NEWS', ymd: '2026-11-02' }).parts, ['NEWS', 'NOV 2, 2026']);
  assert.deepEqual(fycCoverageMeta({ ...base, kind: 'video', youtubeId: 'y', typeLabel: 'VIDEO', durationLabel: '', ymd: '2026-11-02' }).parts, ['VIDEO', 'NOV 2, 2026'], 'no runtime falls back to the date');
  for (const meta of [m, fycCoverageMeta({ ...base, kind: 'article', typeLabel: 'REVIEW', ymd: '2026-12-01' })]) {
    assert.ok(meta.parts.every((p) => !/article|published|runtime|piece|latest/i.test(p)), 'no Article/Published/Runtime/Piece words on screen');
  }
});

test('Film Collection artwork: title image/poster/still first, then newest article cover, then newest video thumbnail', () => {
  assert.equal(fycFilmArtwork([
    { kind: 'video', image: 'https://i.ytimg.com/vi/x/hq.jpg', ymd: '2026-12-09' },
    { kind: 'article', image: 'https://s3/old.jpg', ymd: '2026-10-01' },
    { kind: 'article', image: 'https://s3/new.jpg', ymd: '2026-12-01' },
  ]), 'https://s3/new.jpg');
  assert.equal(fycFilmArtwork([
    { kind: 'video', image: 'https://i.ytimg.com/vi/old/hq.jpg', ymd: '2026-12-01' },
    { kind: 'video', image: 'https://i.ytimg.com/vi/new/hq.jpg', ymd: '2026-12-09' },
  ]), 'https://i.ytimg.com/vi/new/hq.jpg', 'falls back to newest video thumbnail when no article cover exists');
  assert.equal(fycFilmArtwork([
    { kind: 'video', youtubeId: 'abc123', ymd: '2026-12-09' },
  ]), 'https://i.ytimg.com/vi/abc123/hqdefault.jpg', 'synthesizes hqdefault from youtubeId when video has no image url');
  const lib = readFileSync(join(ROOT, 'src/lib/fyc.ts'), 'utf8');
  assert.ok(!/bodyImages\s*\[\s*\d/.test(lib), 'no film picks a body image by position');
});

test('Film Collection: one render path, every film server-rendered, the script builds no markup', () => {
  const src = readFileSync(join(ROOT, 'src/components/fyc/FycFilmCollection.astro'), 'utf8');
  const script = src.slice(src.indexOf('<script'), src.lastIndexOf('</script>'));
  assert.ok(script.length > 100, 'the script is present');
  for (const banned of ['createElement', 'innerHTML', 'insertAdjacentHTML', 'outerHTML', 'cloneNode']) {
    assert.ok(!script.includes(banned), `the Film Collection script must not build markup (${banned}); every film's panel is server-rendered`);
  }
  assert.match(src, /data-collection-panel/, 'each film has its own server-rendered panel');
  assert.match(src, /<FycCoverageRow/, 'rows come from the one shared component');
  const row = readFileSync(join(ROOT, 'src/components/fyc/FycCoverageRow.astro'), 'utf8');
  assert.match(row, /<button[^>]*data-kind="video"/, 'a video row is a button');
  assert.match(row, /<button[^>]*data-kind="article"/, 'a pick article row is a button');
  assert.match(row, /aria-pressed/, 'a pick row says whether it is showing');
  assert.ok(!/[\u25B6\u2192\u279C\u27A1]/.test(row + src), 'no glyph icons: the site SVGs only');
});

test('FYC-064: display labels are Title Case and keep acronyms whole', () => {
  assert.equal(fycDisplayLabel('Q&A'), 'Q&A');
  assert.equal(fycDisplayLabel('VIDEO REVIEW'), 'Video Review');
  assert.equal(fycDisplayLabel('all films'), 'All Films');
  assert.equal(fycDisplayLabel('ALL CATEGORIES'), 'All Categories');
  assert.equal(fycDisplayLabel('THE ROAD TO THE OSCARS'), 'The Road to the Oscars');
  assert.equal(fycDisplayLabel('FYC SCREENING'), 'FYC Screening');
  assert.equal(fycDisplayLabel('SAG-AFTRA PANEL'), 'SAG-AFTRA Panel');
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
  assert.ok(/<Button href="\/press\/kit"[^>]*>View Press Kit<\/Button>/.test(press), 'one shared button to the press kit');
  assert.ok(existsSync(join(ROOT, 'src/pages/press/kit.astro')), 'the press kit route exists');
  assert.ok(!/href="\/media-kit"|href="\/ethics"/.test(press), 'the three separate links are gone from the band');
  // The owner's 2026-12-11 redesign: ONE row (lockup | copy | button), never
  // the FYC-066 centred stack, over the EXISTING banner asset kept faint.
  assert.ok(/\.fyc-bridge \{[^}]*flex-direction: row;[^}]*justify-content: space-between;[^}]*text-align: left;/s.test(page), 'the bottom band is one space-between row');
  assert.ok(!/\.fyc-bridge \{[^}]*text-align: center;/s.test(page), 'no centred stack remains');
  assert.ok(/url\('\/dispatch\/fyc\/fyc-banner-1200x400\.jpg'\)/.test(page) && existsSync(join(ROOT, 'public/dispatch/fyc/fyc-banner-1200x400.jpg')), 'the band art is the existing FYC banner');
  assert.ok(/\.fyc-bridge::before \{[^}]*opacity: 0\.1;/s.test(page), 'the banner sits at 10% opacity');
  assert.ok(/<a href=\{eventHref\} class="fyc-bridge__btn">\{eventBridgeLabel\}<\/a>/.test(page), 'the band button reads its words from the season');
  assert.equal(CONFIG.seasons.find((x) => x.slug === 'oscars-2026').eventBridgeLabel, 'View the Oscars Event Page', 'button text unchanged');
});

/* ─── THE FYC BADGE (2026-12-11, the owner's call) ─────────────────────────
   "During award season, content that is visible on the FYC page needs to
   have a FYC badge." The badge's membership is the hub's own coverage, keyed,
   and src/lib/fyc-badge.ts asks only during an active season. */
test('FYC badge: every piece the hub shows matches in every card shape, nothing else does', () => {
  const items = collectSeasonCoverage(OSCARS, { ...liveInputs(), allowMock: false });
  const keys = fycLib.fycCoverageKeys(items);
  const isFyc = (item) => fycLib.isFycCoverage(keys, item);

  // Known hub pieces, in the shapes cards across the site hand over.
  for (const slug of ['the-invite-the-couples-movie-we-need', 'coyote-vs-acme-looking-back-was-it', 'hexed-how-walt-disney-animation-studios', 'dune-part-three-the-architecture']) {
    assert.ok(isFyc({ slug }), `article record ${slug}`);
    assert.ok(isFyc({ link: `/intel/${slug}` }), `feed item link ${slug}`);
    assert.ok(isFyc({ link: `https://beunconventionalhq.com/intel/${slug}/` }), `absolute link ${slug}`);
  }
  for (const id of ['TLklfm3gDp4', 'oY2cOYPjzmw', 'hKdEutqFLT0', 'geyEkOlupA0']) {
    assert.ok(isFyc({ youtubeId: id }), `video record ${id}`);
    assert.ok(isFyc({ link: `https://www.youtube.com/watch?v=${id}` }), `video link ${id}`);
    assert.ok(isFyc({ videoId: id }), `videoId ${id}`);
  }
  // Exactly the hub's pieces: every other article and video in the store is unbadged.
  const live = liveInputs();
  const badgedArticles = live.articles.filter(isFyc).map((a) => a.slug).sort();
  const badgedVideos = live.videos.filter(isFyc).map((v) => v.youtubeId).sort();
  assert.deepEqual(badgedArticles, items.filter((i) => i.kind === 'article').map((i) => i.id.slice('article:'.length)).sort());
  assert.deepEqual(badgedVideos, items.filter((i) => i.kind === 'video').map((i) => i.youtubeId).sort());
  assert.equal(badgedArticles.length + badgedVideos.length, items.length);

  // No keys (outside a season) means no badge, whatever the item.
  assert.equal(fycLib.isFycCoverage(null, { slug: 'hexed-how-walt-disney-animation-studios' }), false);
  assert.equal(fycLib.isFycCoverage(new Set(), { youtubeId: 'oY2cOYPjzmw' }), false);
  // A different site's path with the same slug is not ours.
  assert.equal(isFyc({ link: 'https://example.com/intel/hexed-how-walt-disney-animation-studios' }), false);
});

test('FYC badge: only during the season, decided by date like the hub', () => {
  assert.equal(activeSeason(CONFIG.seasons, '2026-12-06')?.slug ?? null, null, 'the day before the season: no badges');
  assert.equal(activeSeason(CONFIG.seasons, '2026-12-07')?.slug, 'oscars-2026');
  assert.equal(activeSeason(CONFIG.seasons, '2027-03-14')?.slug, 'oscars-2026', 'Oscars night still badges');
  assert.equal(activeSeason(CONFIG.seasons, '2027-03-15')?.slug ?? null, null, 'the day after: badges gone on the next build');
  const src = readFileSync(join(ROOT, 'src/lib/fyc-badge.ts'), 'utf8');
  assert.match(src, /activeSeason\(/, 'the badge asks for the ACTIVE season');
  assert.match(src, /collectSeasonCoverage\(/, 'membership is the hub\'s own rule');
  assert.match(src, /allowMock: false/, 'the same live inputs as the hub page');
});

/*
  The hub badge contract (the owner, 2026-12-13, replacing the 2026-12-12
  "overlay only, never in a metadata row, never a link on a card" rule):
  every FYC (and Harry Potter) badge is a REAL LINK to its hub, a sibling of
  the tile's own link or button and never inside it. On artwork it sits in
  the top-left corner; the article page ALSO carries it inline in its
  metadata line, its related rows and the video modal, which the owner asked
  for by name.
*/
test('hub badge: a real link on every surface with a picture, inline only where the owner asked', () => {
  const read = (p) => readFileSync(join(ROOT, p), 'utf8');
  // Cards: the corner chip, through the one component.
  for (const p of ['src/components/ContentCard.astro', 'src/components/MagazineRail.astro']) {
    assert.match(read(p), /<HubBadges[^>]*variant="overlay"/, `${p} renders the hub badge on its artwork`);
  }
  const intel = read('src/components/IntelMagazine.astro');
  assert.match(intel, /hub-badges hub-badges--overlay/, 'the Intel spread has an overlay badge slot');
  assert.match(intel, /renderHubBadges\(/, 'the Intel spread repaints the badge from the card');
  // Banners and stage panes (the owner, 2026-12-13): NOT a corner chip but a
  // button the same size as Watch / Read, to its right.
  const home = read('src/components/home/HeroAccordionPanel.astro');
  assert.ok(!/<HubBadges/.test(home), 'no corner badge on the homepage banner');
  // The homepage carousel (the owner, 2026-12-13): a red metadata chip just
  // before the date, not a button beside Watch / Read.
  assert.match(home, /<p class="acc-chips">[\s\S]*?story\.kicker[\s\S]*?acc-chip--hub[\s\S]*?href=\{b\.href\}[\s\S]*?story\.displayDate[\s\S]*?<\/p>/, 'the homepage banner carries the hub badge as a chip before the date');
  assert.ok(!/acc-cta--hub/.test(home), 'no hub button beside the banner CTA');
  for (const p of ['src/components/EventFeatured.astro', 'src/components/EventAnnouncement.astro', 'src/pages/featured/[slug].astro']) {
    const src = read(p);
    assert.ok(!/<HubBadges/.test(src), `${p}: no corner badge on a stage pane`);
    assert.match(src, /<div class="hub-stage-item-actions">[\s\S]*?hub-stage-item-action--hub" href=\{b\.href\}/, `${p}: hub buttons beside Read / Play`);
  }
  const feedHero = read('src/components/FeedSpotlightHero.astro');
  // /feed hero (the owner, 2026-12-13): in the copy row beside EXPLORE <HUB>,
  // last, and NOT on the stage pane.
  assert.match(feedHero, /<div class="feed-hero-actions">[\s\S]*?id="hero-featured-hub-btn"[\s\S]*?<span id="hero-fyc" class="hub-stage-item-hubs"/, 'the /feed hero carries hub buttons after EXPLORE in its copy row');
  const pane = feedHero.slice(feedHero.indexOf('id="hero-stage-item"'), feedHero.indexOf('id="hero-stage-item"') + 3000);
  assert.ok(!/hero-fyc|hub-stage-item-action--hub/.test(pane), 'no hub button on the /feed stage pane');
  assert.match(feedHero, /renderHubButtons\(/, 'the /feed hero repaints its hub buttons from the card');
  // Every FYC tag is square (the owner, 2026-12-14): no rule that styles
  // one may round its corners.
  const badgeCss = read('src/styles/modules/hub-badge.css');
  for (const [, sel, body] of badgeCss.matchAll(/([^{}]*(?:hub-badge-chip|hub-stage-item-action--hub)[^{}]*)\{([^}]*)\}/g)) {
    const r = body.match(/border-radius:\s*([^;]+);/);
    assert.ok(!r || /^0(px)?$/.test(r[1].trim()), `FYC tag rounded in "${sel.trim()}": ${r?.[1]}`);
  }
  assert.match(badgeCss, /\.hub-badge-chip \{[^}]*border-radius: 0;/, 'the FYC chip sets square corners itself');
  const hub = read('src/pages/fyc/[season].astro');
  // The owner's final preview spec (2026-12-14): the hero card follows the
  // shared frame pattern, ONE full-width button under the frame (Watch on
  // YouTube for a video, Read the Dispatch for an article), no FYC button,
  // no "Watch the Dispatch", nothing on the art but the lockup and play.
  const heroCard = hub.slice(hub.indexOf('data-hero-card>'), hub.indexOf('data-hero-note'));
  assert.ok(!/data-hero-badge|fyc-hero-card__action--fyc|data-hero-play-cta|Watch the Dispatch/.test(heroCard), 'the hero card has no FYC button and no Watch the Dispatch');
  assert.match(heroCard, /<\/div>\s*<\/div>\s*<div class="fyc-ov__actions">[\s\S]*?data-hero-read[\s\S]*?Read the Dispatch[\s\S]*?fyc-stage-watch fyc-ov__action"\s+data-hero-card-watch/, 'the hero card buttons sit under the frame: Read the Dispatch and Watch on YouTube');
  const lockup = heroCard.slice(heroCard.indexOf('data-hero-copy'), heroCard.indexOf('</div>', heroCard.indexOf('data-hero-copy')));
  assert.ok(lockup && !/<a\b|<button\b/.test(lockup), 'no button inside the lockup on the art');
  for (const p of ['src/components/fyc/FycCoverStory.astro', 'src/components/fyc/FycBehindTheFilm.astro']) {
    assert.match(read(p), /class="fyc-ov__art-link"[\s\S]{0,200}aria-hidden="true"\s+tabindex="-1"/, `${p}: an article's art opens the article (an overlay link out of the tab order)`);
  }
  // The component itself: an <a> with an href, never a span or a button.
  const comp = read('src/components/HubBadges.astro');
  assert.match(comp, /<a class:list=\{\['hub-badge'[\s\S]{0,80}href=\{b\.href\}/, 'each badge is a link to its hub');
  // No decorative FYC badge anywhere any more.
  const files = [];
  const walk = (d) => {
    for (const e of readdirSync(join(ROOT, d), { withFileTypes: true })) {
      if (e.isDirectory()) walk(`${d}/${e.name}`);
      else if (/\.(astro|ts|css)$/.test(e.name)) files.push(`${d}/${e.name}`);
    }
  };
  walk('src');
  const INLINE_OK = new Set([
    'src/pages/intel/[slug].astro',
    'src/layouts/Layout.astro',
    'src/styles/modules/hub-badge.css',
  ]);
  for (const f of files) {
    const src = read(f);
    assert.ok(!/<FycMark variant="overlay"/.test(src), `${f}: a decorative FYC badge`);
    if (/variant="inline"|hub-badges--inline|fyc-mark--inline/.test(src)) {
      assert.ok(INLINE_OK.has(f), `${f}: an inline badge outside the places the owner asked for`);
    }
    if (!f.endsWith('.css') && f !== 'src/lib/hub-badge-client.ts') {
      assert.ok(!/className\s*=\s*[`'"]hub-(badge|stage-item-action hub-stage-item-action--hub)/.test(src), `${f}: a script builds a badge outside hub-badge-client.ts`);
    }
  }
  // The article page: in the metadata line, and NOT on the cover (the owner,
  // 2026-12-13: "already in the top").
  const article = read('src/pages/intel/[slug].astro');
  assert.ok(!/variant="overlay"/.test(article), 'no hub badge on the article cover');
  const eyebrow = article.slice(article.indexOf('<div class="article-eyebrow">'), article.indexOf('<h1 class="article-title">'));
  assert.match(eyebrow, /<HubBadges badges=\{articleBadges\} variant="inline"/, 'the FYC chip sits in the metadata line');
  assert.match(read('src/styles/global.css'), /hub-badge\.css/, 'the badge style is global');
  // The click guard keeps a badge press from also running the tile.
  assert.match(read('src/layouts/Layout.astro'), /mountHubBadgeGuard\(\)/, 'the badge click guard is mounted once');
});

// Astro scopes a component's <style> to the markup the SERVER renders. A node
// a client script builds carries no scope attribute, so a plain scoped rule
// never reaches it: the Film Collection's coverage rows rendered as bare,
// centred buttons on every film after the first (iPhone report, 2026-12-12).
// Every class a script assigns must be styled through :global() (or in a
// global stylesheet), never by a bare scoped selector.
test('classes built by a client script are never styled by a bare scoped rule', () => {
  const dir = join(ROOT, 'src/components/fyc');
  const files = readdirSync(dir).filter((f) => f.endsWith('.astro'));
  let checked = 0;
  for (const f of files) {
    const src = readFileSync(join(dir, f), 'utf8');
    const scripts = [...src.matchAll(/<script(?![^>]*type="application\/json")[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]).join('\n');
    const built = new Set();
    for (const m of scripts.matchAll(/className\s*=\s*([^;]+);/g)) {
      for (const c of m[1].matchAll(/'([^']+)'/g)) c[1].split(/\s+/).forEach((x) => x && built.add(x));
    }
    const styles = [...src.matchAll(/<style(?![^>]*is:global)[^>]*>([\s\S]*?)<\/style>/g)].map((m) => m[1]).join('\n')
      .replace(/\/\*[\s\S]*?\*\//g, '');
    // Selector text only, with every :global(...) taken out.
    const selectors = [...styles.matchAll(/([^{}]+)\{/g)].map((m) => m[1].replace(/:global\([^)]*\)/g, ''));
    for (const cls of built) {
      const re = new RegExp(`\\.${cls.replace(/[-_]/g, (c) => `\\${c}`)}(?![\\w-])`);
      const bare = selectors.find((s) => re.test(s));
      assert.equal(bare, undefined, `${f}: .${cls} is built by a script but styled by a scoped rule: ${bare && bare.trim()}`);
      checked++;
    }
  }
  assert.ok(checked >= 1, `checked ${checked} script-built classes`);
});

const STATE_CLASSES_FROM_HELPERS = new Set(['is-turning']);
test('every scoped class is one this component renders (a child component\'s markup is never styled by a scoped rule)', () => {
  // Astro scopes a rule to markup THIS component renders. A rule naming a
  // class that only a child (FycMeta, FycCoverageRow) or a script renders
  // matches nothing, which is how the Film Collection rows lost their layout
  // on iPhone after an advance (2026-12-12). Style those globally instead.
  const dir = join(ROOT, 'src/components/fyc');
  let checked = 0;
  for (const f of readdirSync(dir).filter((x) => x.endsWith('.astro'))) {
    const src = readFileSync(join(dir, f), 'utf8');
    const styles = [...src.matchAll(/<style(?![^>]*is:global)[^>]*>([\s\S]*?)<\/style>/g)].map((m) => m[1]).join('\n')
      .replace(/\/\*[\s\S]*?\*\//g, '');
    const outside = src.replace(/<style[^>]*>[\s\S]*?<\/style>/g, '');
    const selectors = [...styles.matchAll(/([^{}@;]+)\{/g)].map((m) => m[1])
      .filter((sel) => !/^\s*(from|to|\d+%)/.test(sel))
      .map((sel) => sel.replace(/:global\((?:[^()]|\([^()]*\))*\)/g, '').replace(/:has\((?:[^()]|\([^()]*\))*\)/g, ''));
    const classes = new Set(selectors.flatMap((sel) => [...sel.matchAll(/\.([a-zA-Z][\w-]*)/g)].map((m) => m[1])));
    for (const cls of classes) {
      // A state class a shared helper puts on this component's OWN element
      // (close-x.ts turns the X): the element is rendered here, so the scoped
      // rule matches it.
      if (STATE_CLASSES_FROM_HELPERS.has(cls)) continue;
      const literal = new RegExp(`(^|[^\\w-])${cls.replace(/[-]/g, '\\-')}(?![\\w-])`).test(outside);
      // A BEM modifier built in a template literal (`fyc-cred--${tier}`).
      const built = /--/.test(cls) && outside.includes(`${cls.replace(/--[\w-]+$/, '--')}\${`);
      assert.ok(literal || built, `${f}: .${cls} is styled by a scoped rule but never rendered by ${f}`);
      checked++;
    }
  }
  assert.ok(checked > 50, `checked ${checked} scoped classes`);
});

test('FYC icons are the site SVGs, never text glyphs (iOS draws a bare U+25B6 as an emoji)', () => {
  const dir = join(ROOT, 'src/components/fyc');
  for (const f of readdirSync(dir).filter((x) => x.endsWith('.astro'))) {
    const src = readFileSync(join(dir, f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    assert.doesNotMatch(src, /[\u25B6\u25BA\u2192\u279C\u27A1]|\\u25B6/, `${f} has a glyph icon`);
  }
});

test('share card: the season\'s own 1200x630 card, from the preview\'s own address on a preview', () => {
  /* A link to the preview unfurled in iMessage as a blank white card
     (2026-12-13): og:image pointed at production, where the branch's card
     did not exist yet. */
  assert.match(OSCARS.ogImage, /^\/assets\/fyc\/[\w-]+\.jpg$/);
  const buf = readFileSync(join(ROOT, 'public', OSCARS.ogImage));
  let size = null;
  for (let i = 2; i < buf.length - 9; i++) {
    if (buf[i] === 0xff && (buf[i + 1] === 0xc0 || buf[i + 1] === 0xc2)) {
      size = { h: buf.readUInt16BE(i + 5), w: buf.readUInt16BE(i + 7) };
      break;
    }
  }
  assert.deepEqual(size, { w: 1200, h: 630 }, 'the share card is 1200x630');
  /* og:image:width / height state the file's REAL size, and alt says what
     it shows (the brief, 2026-12-13). */
  assert.deepEqual({ w: OSCARS.ogImageWidth, h: OSCARS.ogImageHeight }, size);
  assert.ok(OSCARS.ogImageAlt && OSCARS.ogImageAlt.includes(OSCARS.heroMark), 'the alt names the mark the card carries');
  assert.ok(!/\u2014/.test(OSCARS.ogImageAlt), 'no em dash');
  const fallback = readFileSync(join(ROOT, 'public/assets/fyc/fyc-og-1200x630.jpg'));
  for (let i = 2; i < fallback.length - 9; i++) {
    if (fallback[i] === 0xff && (fallback[i + 1] === 0xc0 || fallback[i + 1] === 0xc2)) {
      assert.deepEqual({ w: fallback.readUInt16BE(i + 7), h: fallback.readUInt16BE(i + 5) }, { w: 1200, h: 630 }, 'the fallback card is 1200x630 too');
      break;
    }
  }
  const layout = readFileSync(join(ROOT, 'src/layouts/Layout.astro'), 'utf8');
  /* A page's own width wins; the default 1200x630 card states its size too (SEO-008). */
  assert.match(layout, /\{\(imageWidth \|\| image === site\.image\) && <meta property="og:image:width" content=\{String\(imageWidth \|\| 1200\)\}/);
  assert.match(layout, /\{imageAlt && <meta property="og:image:alt"/);
  const page = readFileSync(join(ROOT, 'src/pages/fyc/[season].astro'), 'utf8');
  assert.match(page, /imageWidth=\{season\.ogImage \? season\.ogImageWidth : 1200\}/);
  assert.match(page, /image=\{new URL\(season\.ogImage \|\| '\/assets\/fyc\/fyc-og-1200x630\.jpg', shareOrigin\)/);
  assert.match(page, /const shareOrigin = import\.meta\.env\.PUBLIC_PREVIEW_ORIGIN \|\| Astro\.site/);
  // The preview's own address is set for EVERY branch build, by either
  // builder: scripts/preview-origin.test.mjs.
  const deploy = readFileSync(join(ROOT, '.github/workflows/deploy.yml'), 'utf8');
  assert.doesNotMatch(deploy, /PUBLIC_PREVIEW_ORIGIN/, 'production shares from production');
});

/* The FILM year, not the ceremony year (the owner, 2026-12-14: "It needs to
   be 26 ... the movies being nominated are releasing in 26"). An earlier
   pass (§12 of the 2026-12-13 supplement) branded the season with the
   ceremony year, FYC/27; the owner reversed it. The prominent branding
   (FYC/26, OSCARS 2026, FYC Oscars 2026) names the year the films were
   released; the ceremony's own facts (the 99th, March 14, 2027) stay as the
   Academy states them, and the URL slug does not change without the owner.
   Every season is held to the same rule: mark, badge and title agree. */
test('film-year branding: mark, badge and title agree on 2026, the slug is unchanged', () => {
  assert.equal(OSCARS.slug, 'oscars-2026', 'the route is not migrated without the owner');
  assert.equal(OSCARS.heroMark, 'FYC/26');
  /* The NAME follows the owner's 2026-12-17 brief (the ceremony and its
     season); the MARK keeps the film year, which is the 2026-12-14 call. */
  assert.equal(OSCARS.title, '99th Academy Awards (2026–27 season)');
  assert.equal(OSCARS.credentialBadge, 'Oscars');
  assert.equal(OSCARS.ogImage, '/assets/fyc/fyc-og-oscars-2026-1200x630.jpg', 'the share card shows FYC/26');
  assert.ok(OSCARS.ogImageAlt.startsWith('FYC/26,'), 'the share card alt names the mark it shows');
  assert.equal(OSCARS.seasonLabel, '2026–27 Season');
  assert.equal(OSCARS.awardName, '99th Academy Awards');
  for (const s of CONFIG.seasons) {
    const year = (s.title.match(/(20\d\d)\s*$/) || [])[1];
    if (!year) continue;
    if (s.heroMark) assert.equal(s.heroMark, `FYC/${year.slice(2)}`, `${s.slug}: the mark carries the year of "${s.title}"`);
    if (s.credentialBadge) assert.ok(s.credentialBadge.endsWith(year), `${s.slug}: the badge carries ${year}`);
  }
  for (const f of ['src/pages/fyc/[season].astro', 'src/pages/featured/index.astro', 'src/components/HomeSpotlightBar.astro']) {
    const code = readFileSync(join(ROOT, f), 'utf8').replace(/\/\*[\s\S]*?\*\/|\{\/\*[\s\S]*?\*\/\}|<!--[\s\S]*?-->/g, '');
    assert.ok(!/FYC\/2\d/.test(code), `${f}: no hardcoded FYC/YY outside comments`);
  }
});

test('wide screens: section bodies grow with their column, unchanged up to 1440', () => {
  const page = readFileSync(join(ROOT, 'src/pages/fyc/[season].astro'), 'utf8');
  assert.match(page, /\.fyc-page :is\(\.fyc-ed-wrap, \.fyc-press__inner\) \{\s*container-type: inline-size;\s*--fp: max\(1px, calc\(100cqi \/ 1388\.8\)\);\s*--fr: max\(1rem, calc\(12\.8 \* var\(--fp\)\)\);/);
  // The rows the owner found tiny on a 4K monitor: px that never grew.
  assert.match(page, /\.fyc-page \.fyc-pick__thumb \{[^}]*width: calc\(96 \* var\(--fp, 1px\)\);/);
  const cover = readFileSync(join(ROOT, 'src/components/fyc/FycCoverStory.astro'), 'utf8');
  assert.match(cover, /THUMB_SIZES = '\(min-width: 1441px\) 7vw, 112px'/);
});

test('alternating spreads: Cover Story frame left, Inside Awards Season list left; both picture-first stacked', () => {
  const behind = readFileSync(join(ROOT, 'src/components/fyc/FycBehindTheFilm.astro'), 'utf8');
  assert.match(behind, /\.fyc-behind-lead \{[^}]*grid-template-areas: 'list visual';/);
  assert.match(behind, /\.fyc-behind-lead \{\s*grid-template-columns: 1fr;\s*grid-template-areas: 'visual' 'list';/);
  // Markup order is the stacked order: the stage first (CLAUDE.md rule 7).
  assert.ok(behind.indexOf('class="fyc-behind-lead__visual') < behind.indexOf('class="fyc-behind-lead__list'));
});

test('discovery: an in-season FYC link in the navbar, an Awards Season rail on /feed after The Latest', () => {
  const nav = readFileSync(join(ROOT, 'src/components/Navbar.astro'), 'utf8');
  // Gated on the season by date, never a hardcoded slug, and never in
  // site.nav (the footer's six-link grid would orphan a seventh).
  assert.match(nav, /const fycNavSeason = activeSeason\(fycConfig\.seasons/);
  assert.match(nav, /fycNavSeason\s*\?\s*\[\.\.\.site\.nav, \{ label: 'FYC', href: `fyc\/\$\{fycNavSeason\.slug\}` \}\]\s*:\s*site\.nav/);
  const site = readFileSync(join(ROOT, 'src/data/site.js'), 'utf8');
  assert.ok(!/label: 'FYC'/.test(site), 'the FYC link is not a permanent site.nav entry');
  // After the season ends there is no active season, so no link.
  const after = String(OSCARS.endDate).replace(/^(\d{4})/, (y) => String(Number(y) + 1));
  assert.equal(activeSeason([OSCARS], after), null);

  const feed = readFileSync(join(ROOT, 'src/components/FeedGrid.astro'), 'utf8');
  assert.match(feed, /const fycSeason = await getFycBadgeSeason\(\);/);
  assert.match(feed, /if \(await isOnFycHub\(item\)\) fycItems\.push\(item\);/, 'rail membership is the badge test');
  assert.match(feed, /rails\.splice\(at \+ 1, 0, \{ id: 'fyc', title: fycSeason\.shortTitle \|\| 'Awards Season', items: fycItems, href: fycSeason\.href \}\)/);
  // 2026-12-17: the hub's full name ("99th Academy Awards (2026–27 season)")
  // stacked five lines deep as the row heading on a phone. Rows, cards and
  // sentences read the season's short name; only the hub page keeps the full one.
  assert.ok(OSCARS.shortTitle && OSCARS.shortTitle.length <= 20, 'the season has a short name that fits a row heading');
  assert.match(feed, /EXPLORE \{rail\.id === 'fyc' \? 'FYC' : rail\.title\.toUpperCase\(\)\}/, 'the row link stays short');
});

test('condensed tile: the content tile everywhere, format then FYC badge top left, words on the art', () => {
  // The owner, 2026-12-14: the Feed's tile became the global standard. Every
  // ContentCard but the magazine hero, never a second tile component.
  const card = readFileSync(join(ROOT, 'src/components/ContentCard.astro'), 'utf8');
  assert.match(card, /const isCinematic = variant !== 'hero';/);
  assert.match(card, /const isCondensed = isCinematic;/);
  assert.match(card, /isCondensed \? ' content-card--condensed' : ''/);
  // A badged tile carries its format label INSIDE the badge row, so the
  // FYC chip sits immediately to its right; otherwise it stays on the art.
  // Since the condensed spotlight (2026-12-14) every variant, the hero
  // included, leads with the chip, so the chip is gated on the badge row
  // alone. It carries `.tile-format`, the shared chip the Intel and Featured
  // selector tiles use outside a ContentCard.
  assert.match(card, /<HubBadges badges=\{hubBadges\} variant="overlay"><span class="content-card-format tile-format" aria-hidden="true">/);
  assert.match(card, /\{!hasHubLinks && \([\s\S]{0,400}?<span class="content-card-format tile-format" aria-hidden="true">/);
  const badges = readFileSync(join(ROOT, 'src/components/HubBadges.astro'), 'utf8');
  assert.match(badges, /<slot \/>\s*\{badges\.map/);
  const css = readFileSync(join(ROOT, 'src/styles/modules/home-cards.css'), 'utf8');
  const block = css.slice(css.indexOf("THE FEED'S CONDENSED TILE"));
  assert.ok(block.length > 100, 'the condensed block exists');
  // Words over the art, a two-line reserve, no play glyph, no description.
  // Selector lists since the `.tile-*` aliases joined these rules (2026-12-14).
  assert.match(block, /\.content-card\.content-card--condensed \.content-card-body,?[^{]*\{[^}]*position: absolute;[^}]*bottom: 0;/);
  assert.match(block, /--cc-lines: 2;[^}]*min-height: calc\(var\(--cc-lines\) \* 1\.15em\);/);
  assert.match(block, /\.content-card\.content-card--condensed \.play-button-wrapper \{\s*display: none;/);
  assert.match(card, /const isSpotlight = variant === 'hero';/);
  assert.match(card, /\{isSpotlight && \([\s\S]{0,300}?<p class="content-card-excerpt">/, 'only the hero variant renders a description');
  // The format chip is squared like the FYC chip beside it.
  assert.match(block, /\.content-card\.content-card--condensed \.content-card-format,?[^{]*\{[^}]*border-radius: 0;/);
});

test('Film Collection header: NOW SHOWING, studio | date, title as three rows that never overlap', () => {
  // The owner, 2026-12-14: the label collided with the studio logo and read
  // as one word.
  const src = readFileSync(join(ROOT, 'src/components/fyc/FycFilmCollection.astro'), 'utf8');
  assert.match(src, /\.fyc-dossier-cell__meta \{[^}]*flex-direction: column;[^}]*gap: clamp\(6px, calc\(7 \* var\(--fp, 1px\)\), 8px\);/);
  const now = src.slice(src.indexOf('.fyc-dossier-cell__now {'), src.indexOf('.fyc-dossier-cell__title {'));
  assert.match(now, /letter-spacing: 0\.1em;/);
  assert.match(now, /word-spacing: 0\.3em;/);
  assert.match(now, /text-transform: uppercase;/);
  // The mark is capped at its row and takes its real height (no negative
  // margins climbing into the label above).
  assert.match(src, /\.fyc-dossier-cell__meta :global\(\.fyc-dossier-cell__line\) \{[^}]*min-height: var\(--row-h\);[^}]*align-items: center;/);
  assert.match(src, /\.fyc-dossier-cell__meta :global\(\.fyc-dossier-cell__line \.fyc-meta__mark\) \{[^}]*margin-block: 0;[^}]*max-height: var\(--row-h\);/);
});

test('the ARTICLE / VIDEO label is square everywhere, like the FYC chip', () => {
  const css = readFileSync(join(ROOT, 'src/styles/modules/home-cards.css'), 'utf8');
  const rules = [...css.matchAll(/([^{}]*content-card-format[^{}]*)\{([^}]*)\}/g)];
  assert.ok(rules.length > 0);
  for (const [, sel, body] of rules) {
    const r = body.match(/border-radius:\s*([^;]+);/);
    if (r) assert.equal(r[1].trim(), '0', `${sel.trim()} must not round the label`);
  }
  // The rule is a selector list since `.tile-format` joined it (2026-12-14).
  assert.match(css, /\.content-card--cinematic \.content-card-format,?[^{]*\{[^}]*border-radius: 0;/);
});

test('related reading on the article page is the shared content tile, not a text list', () => {
  const list = readFileSync(join(ROOT, 'src/components/RelatedArticleList.astro'), 'utf8');
  assert.match(list, /import ContentCard from '\.\/ContentCard\.astro';/);
  assert.match(list, /<ContentCard item=\{item\} index=\{index\} imageSizes=\{SIZES\} \/>/);
  assert.ok(!/article-related-item|article-related-title/.test(list), 'no text-row markup left');
  assert.match(readFileSync(join(ROOT, 'src/components/ArticleSupportRail.astro'), 'utf8'), /<RelatedArticleList items=\{related\} layout="rail" \/>/);
});

test('Film Collection: an article row puts the article on the frame, it never leaves the page', () => {
  const src = readFileSync(join(ROOT, 'src/components/fyc/FycFilmCollection.astro'), 'utf8');
  const rows = src.match(/<FycCoverageRow[\s\S]*?\/>/g) || [];
  assert.equal(rows.length, 2, 'the flagship rows and the grid cell rows');
  for (const r of rows) {
    assert.match(r, /\bpick\b/, 'every Film Collection row is a pick row');
    assert.match(r, /'collection-entry'/, 'every row, article or video, carries its entry key');
  }
  assert.match(src, /const showArticle = \(d: number, i: number\)/);
  assert.match(src, /else showArticle\(d, i\)/, 'an article row is shown on the frame, not followed');
  assert.match(src, /setFycLink\(read, p\.href, p\.external\)/, 'Read the Dispatch points at the picked article');
  const page = readFileSync(join(ROOT, 'src/pages/fyc/[season].astro'), 'utf8');
  assert.match(page, /\.fyc-cov--pick\.is-active \{[^}]*border-left-color/, 'the row on the frame is marked like .fyc-pick');
});
