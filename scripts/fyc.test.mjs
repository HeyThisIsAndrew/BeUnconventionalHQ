/**
 * The FYC season hub (src/lib/fyc.ts, src/data/fyc.json, scripts/fyc.md).
 *   - a season shows only inside its dates, both ends included, TBD never;
 *   - coverage is the season's EXACT tag or the owner's picks, nothing else;
 *   - a company badge needs exactly one company in the item's own metadata;
 *   - with nothing tagged, there are no items and no company chips.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import {
  seasonState, activeSeason, endedSeasons, datedSeasons, formatYmd, companyFor,
  collectSeasonCoverage, groupByCompany, companiesWithCoverage, fycRedirectTarget,
} from '../src/lib/fyc.ts';

const CONFIG = JSON.parse(readFileSync(new URL('../src/data/fyc.json', import.meta.url), 'utf8'));
const OSCARS = CONFIG.seasons.find((s) => s.slug === 'oscars-2026');
const EMMYS = CONFIG.seasons.find((s) => s.slug === 'emmys-2027');
const COMPANIES = CONFIG.companies;

test('the current season is FYC Oscars 2026, December 7, 2026 to March 14, 2027', () => {
  assert.equal(OSCARS.title, 'FYC Oscars 2026');
  assert.equal(OSCARS.startDate, '2026-12-07');
  assert.equal(OSCARS.endDate, '2027-03-14');
  assert.ok(OSCARS.intro && !/[—–]/.test(OSCARS.intro), 'intro exists and has no em or en dash');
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
  assert.deepEqual(items.map((i) => [i.id, i.typeLabel]), [['article:loose', 'Review'], ['video:s1', 'Short']]);
});

test('a company badge needs exactly one company in the item\'s own metadata', () => {
  assert.equal(companyFor(['A24'], [], COMPANIES)?.label, 'A24');
  assert.equal(companyFor(['Walt Disney Animation Studios', 'Disney'], ['disney'], COMPANIES)?.label, 'DISNEY');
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

test('with nothing tagged there are no items and no company chips', () => {
  const groups = groupByCompany(collectSeasonCoverage(OSCARS, { companies: COMPANIES, articles: [article({ tags: [] })], videos: [] }));
  assert.deepEqual(groups, []);
  assert.deepEqual(companiesWithCoverage(groups), []);
});

test('the shipped config holds no picks: nothing is pre-selected for the owner', () => {
  assert.deepEqual(OSCARS.picks, []);
});
