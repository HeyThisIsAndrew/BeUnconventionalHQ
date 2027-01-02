/**
 * The FYC pipeline (brief, 2026-12-16): film identity, studio attribution,
 * coverage type, the creator's FYC playlist, and editorial survival across
 * syncs. Michael (vb4YjO1vWw8) is the real-world fixture: a Lionsgate film
 * (owner, 2026-12-23), its tags say "Movie Review" and it is a filmmaker Q&A
 * panel. It was tagged Universal Pictures too until then, so both tag lists
 * are checked.
 *
 * Offline. Run: node scripts/fyc-pipeline.test.mjs
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import {
  collectSeasonCoverage, buildFilmCollection, buildFycBadgeIndex, fycBadgeFor, titleFor,
  companyFor, resolveFycCompany, fycStudioWins, seasonLineup, ymdInSeason, activeSeason,
} from '../src/lib/fyc.ts';
import { getDisplayTagSlots } from '../src/lib/tags.ts';
import { mapSanityVideo } from '../src/lib/videos.ts';
import {
  planVideoSync, collectPlaylistMembership, resolvePlaylistMembership, readTrackedPlaylists,
} from './sync-youtube.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const fyc = JSON.parse(readFileSync(join(ROOT, 'src/data/fyc.json'), 'utf8'));
const store = JSON.parse(readFileSync(join(ROOT, 'src/data/videos.json'), 'utf8'));
const OSCARS = fyc.seasons.find((s) => s.slug === 'oscars-2026');
const lineup = seasonLineup(fyc, OSCARS);
const FYC_PLAYLIST = 'PLU1mAdUdtCEc';

const MICHAEL_TAGS = ['Movies', 'Film', 'FYC 2026', 'FYC', 'Oscars 2026', 'Award Season', 'Event', 'Movie Review', 'Review',
  'Michael movie', 'Michael 2026', 'Michael Jackson movie', 'Michael Jackson biopic', 'Jaafar Jackson', 'Michael FYC screening',
  'Variety FYC Q&A', 'WME Variety screening', 'Antoine Fuqua', 'Graham King', 'For Your Consideration', 'Oscar consideration',
  'Michael Jackson movie review', 'FYC Q&A panel', 'Lionsgate', 'Lionsgate Entertainment'];

const video = (over = {}) => ({
  youtubeId: 'vb4YjO1vWw8',
  title: 'Jaafar Jackson on 3 Years Preparing for Michael & Shooting Bad on Day 1',
  link: 'https://www.youtube.com/watch?v=vb4YjO1vWw8',
  publishedAt: '2026-12-17T00:08:22Z',
  youtubeTags: MICHAEL_TAGS,
  hubs: [],
  durationSeconds: 875,
  ...over,
});
const cover = (videos, shorts = [], extra = {}) =>
  collectSeasonCoverage(OSCARS, { articles: [], videos, shorts, ...lineup, allowMock: false, ...extra });

test('Michael from its tags alone: film Michael, Lionsgate, Q&A (no override needed)', () => {
  const [m] = cover([video()]);
  assert.equal(m.filmKey, 'michael');
  assert.equal(m.filmTitle, 'Michael', 'never the whole headline');
  assert.equal(m.filmResolvedBy, 'title-data');
  assert.equal(m.company?.key, 'lionsgate');
  assert.equal(m.companyResolvedBy, 'title-data');
  assert.equal(m.brandName, 'LIONSGATE');
  assert.equal(m.brandLogo, '/logos/fyc/lionsgate.svg', 'its own mark');
  assert.equal(m.typeLabel, 'Q&A', 'a Q&A panel tag beats the generic "Movie Review" tag');
  assert.equal(m.title, video().title, 'the YouTube headline is kept as the piece title');
});

test('Michael stays Lionsgate even with a Universal tag and the Universal hub', () => {
  const [m] = cover([video({ youtubeTags: [...MICHAEL_TAGS, 'Universal Pictures'], hubs: ['universal'] })]);
  assert.equal(m.company?.key, 'lionsgate');
  assert.equal(m.brandName, 'LIONSGATE');
});

test('Michael with the stored editorial override resolves the same way, marked as an override', () => {
  const [m] = cover([video({ editorial: { fycSeason: 'oscars-2026', fycFilm: 'michael', fycOutlet: 'lionsgate', fycFormat: 'Q&A' } })]);
  assert.equal(m.filmResolvedBy, 'override');
  assert.equal(m.companyResolvedBy, 'override');
  assert.equal(m.company?.key, 'lionsgate');
  assert.equal(m.typeLabel, 'Q&A');
});

test('the live store: Michael is on the hub as Michael / Lionsgate / Q&A, and in the FYC playlist', () => {
  const doc = store.find((d) => d._id === 'youtube-vb4YjO1vWw8');
  assert.ok(doc, 'Michael is in the store');
  assert.deepEqual(doc.playlists, [FYC_PLAYLIST]);
  assert.equal(doc.editorial?.fycFormat, 'Q&A');
  const mapped = mapSanityVideo(doc);
  assert.deepEqual(mapped.playlists, [FYC_PLAYLIST], 'the field survives mapping');
  const [m] = cover([mapped]);
  assert.equal(m.filmTitle, 'Michael');
  assert.equal(m.company?.key, 'lionsgate');
  assert.ok(!doc.hubs.includes('universal'), 'and off the Universal hub');
  assert.equal(getDisplayTagSlots(mapped).type, 'Q&A', 'every card reads Q&A too');
});

test('Lionsgate keeps its factual association, its lineup tile and its own logo', () => {
  const title = OSCARS.titles.find((t) => t.key === 'michael');
  assert.deepEqual(title.distributors, ['lionsgate']);
  const lionsgate = fyc.companies.find((c) => c.key === 'lionsgate');
  assert.ok(lionsgate, 'Lionsgate stays in the lineup');
  assert.equal(lionsgate.logo, '/logos/fyc/lionsgate.svg');
  const [m] = cover([video({ hubs: [], youtubeTags: ['FYC 2026', 'Lionsgate'], title: 'Some Lionsgate film Q&A' })]);
  assert.equal(m.company?.key, 'lionsgate');
  assert.equal(m.brandLogo, lionsgate.logo, 'its own mark, never another company\'s');
  assert.equal(m.brandName, 'LIONSGATE');
});

test('future Michael coverage groups under ONE dossier; the bare word "Michael" never claims a piece', () => {
  const items = cover([
    video(),
    video({ youtubeId: 'aaaaaaaaaa1', link: 'https://www.youtube.com/watch?v=aaaaaaaaaa1', title: 'Michael Review', youtubeTags: ['FYC 2026', 'Michael movie', 'Review'], hubs: [] }),
  ]);
  const films = buildFilmCollection(items, OSCARS, lineup.companies).filter((d) => d.filmKey === 'michael');
  assert.equal(films.length, 1);
  assert.equal(films[0].items.length, 2);
  assert.equal(films[0].brandName, 'LIONSGATE', 'the dossier takes the title\'s primary studio');
  assert.equal(titleFor('Michael Bay talks Transformers', ['Michael', 'Michael Bay'], OSCARS.titles), null);
  assert.equal(titleFor('Michael', ['Michael Jackson biopic'], OSCARS.titles)?.key, 'michael');
  /* An article tagged with the person, not the film's own tag, became a film of
     its own named after the headline (2026-12-24). */
  assert.equal(titleFor('Michael and The Secret AI Dubbing', ['Michael', 'michael jackson', 'Lionsgate'], OSCARS.titles)?.key, 'michael');
  /* His review carries the studio and the actor but no Michael tag, and stood
     in the Film Collection as a second film called "Michael Review" (2027-01-01). */
  assert.equal(titleFor('Michael Review: I Wish I Had Seen This in IMAX', ['Lionsgate', 'Jaafar Jackson', 'FYC 2026'], OSCARS.titles)?.key, 'michael');
});

test('the film a headline names outranks the films its tags mention', () => {
  const tags = ['The Odyssey', 'Dune Part Three', 'Avengers Doomsday', 'universal pictures', 'FYC 2026'];
  assert.equal(titleFor('I Went Back to IMAX HQ for The Odyssey in 70mm', tags, OSCARS.titles)?.key, 'the-odyssey');
  assert.equal(titleFor('Dune: Part Three Review', tags, OSCARS.titles)?.key, 'dune-part-three');
  const [m] = cover([video({ title: 'I Went Back to IMAX HQ for The Odyssey in 70mm', youtubeTags: tags, hubs: ['universal'] })]);
  assert.equal(m.filmTitle, 'The Odyssey');
});

test('a genuine multi-studio comparison stays neutral (no hub, no title): the house rule holds', () => {
  const companies = fyc.companies;
  assert.equal(companyFor(['Warner Bros', 'Disney'], [], companies), null);
  assert.equal(companyFor(['Warner Bros', 'Disney'], ['warner-bros', 'disney'], companies), null, 'two hubs is still a comparison');
  assert.equal(companyFor(['Lionsgate', 'Universal Pictures'], ['universal'], companies)?.key, 'universal', 'one hub settles it');
  const r = resolveFycCompany({ tags: ['Warner Bros', 'Disney'] }, companies);
  assert.equal(r.company, null);
  assert.equal(r.companyResolvedBy, 'none');
  const dvsa = getDisplayTagSlots({ youtubeTags: ['Warner Bros', 'Marvel Studios', 'Disney', 'Review'] });
  assert.equal(dvsa.house, true);
  assert.equal(fycStudioWins({ studioLabel: 'WARNER BROS' }, dvsa), false, 'an inferred studio never beats it');
});

test('Q&A: panel and FYC Q&A tags count, an event name ("Hexed Q&A") still does not', () => {
  assert.equal(getDisplayTagSlots({ youtubeTags: ['Review', 'FYC Q&A panel'] }).type, 'Q&A');
  assert.equal(getDisplayTagSlots({ youtubeTags: ['Review', 'Variety FYC Q&A'] }).type, 'Q&A');
  assert.equal(getDisplayTagSlots({ youtubeTags: ['Reaction', 'Hexed Q&A'] }).type, 'REACTION');
  assert.equal(getDisplayTagSlots({ youtubeTags: ['Movie Review'] }).type, 'REVIEW');
});

test('an ordinary film review with generic tags (Movies, Oscars, Review, Award Season) is not FYC', () => {
  const items = cover([video({ youtubeId: 'bbbbbbbbbb2', link: 'https://www.youtube.com/watch?v=bbbbbbbbbb2', title: 'A Review', youtubeTags: ['Movies', 'Oscars', 'Review', 'Award Season', 'Universal Pictures'], hubs: ['universal'] })]);
  assert.equal(items.length, 0);
});

test('the FYC playlist: membership in-season is a pick (Shorts too); out of season it claims nothing', () => {
  const base = { title: 'Behind the scenes', youtubeTags: ['Movies'], hubs: [] };
  const inSeason = video({ ...base, youtubeId: 'cccccccccc3', link: 'https://www.youtube.com/watch?v=cccccccccc3', publishedAt: '2026-12-20T18:00:00Z', playlists: [FYC_PLAYLIST] });
  const oldOne = video({ ...base, youtubeId: 'dddddddddd4', link: 'https://www.youtube.com/watch?v=dddddddddd4', publishedAt: '2025-01-05T18:00:00Z', playlists: [FYC_PLAYLIST] });
  const short = video({ ...base, youtubeId: 'eeeeeeeeee5', link: 'https://www.youtube.com/shorts/eeeeeeeeee5', publishedAt: '2026-12-21T18:00:00Z', playlists: [FYC_PLAYLIST] });
  const other = video({ ...base, youtubeId: 'ffffffffff6', link: 'https://www.youtube.com/watch?v=ffffffffff6', publishedAt: '2026-12-20T18:00:00Z', playlists: ['PLsomeoneElse123'] });
  const ids = cover([inSeason, oldOne, other], [short]).map((i) => i.youtubeId).sort();
  assert.deepEqual(ids, ['cccccccccc3', 'eeeeeeeeee5']);
  assert.ok(ymdInSeason('2026-12-07', OSCARS) && ymdInSeason('2027-03-14', OSCARS) && !ymdInSeason('2027-03-15', OSCARS));
  assert.deepEqual(readTrackedPlaylists(fyc), [FYC_PLAYLIST]);
});

test('playlist sync: pages, dedupes, drops third-party and private entries, survives failures', async () => {
  const pages = {
    undefined: { items: [{ id: 'v1', ownerChannelId: 'UCme', privacyStatus: 'public' }, { id: 'v2', ownerChannelId: 'UCthem', privacyStatus: 'public' }], nextPageToken: 'p2' },
    p2: { items: [{ id: 'v1', ownerChannelId: 'UCme', privacyStatus: 'public' }, { id: 'v3', ownerChannelId: 'UCme', privacyStatus: 'private' }, { id: 'v4', ownerChannelId: 'UCme', privacyStatus: 'public' }] },
  };
  const yt = { getPlaylistItems: async (_id, token) => pages[String(token)] };
  const ok = await collectPlaylistMembership(yt, FYC_PLAYLIST, 'UCme');
  assert.equal(ok.ok, true);
  assert.deepEqual([...ok.ids].sort(), ['v1', 'v4']);

  const failing = { getPlaylistItems: async (_id, token) => { if (token) throw new Error('quota'); return pages.undefined; } };
  const bad = await collectPlaylistMembership(failing, FYC_PLAYLIST, 'UCme');
  assert.equal(bad.ok, false, 'a fetch cut short is a failure, never a partial answer');

  const stored = { playlists: [FYC_PLAYLIST] };
  assert.deepEqual(resolvePlaylistMembership('v9', stored, new Map([[FYC_PLAYLIST, bad]])), [FYC_PLAYLIST], 'a failed read keeps the membership');
  assert.deepEqual(resolvePlaylistMembership('v9', stored, new Map([[FYC_PLAYLIST, ok]])), [], 'a good read that omits it is a removal');
  assert.deepEqual(resolvePlaylistMembership('v4', {}, new Map([[FYC_PLAYLIST, ok]])), [FYC_PLAYLIST], 'a later addition is picked up');

  /* Malformed, truncated or rate-limited answers are failures, never an
     empty playlist (that would silently drop every membership). */
  for (const page of [undefined, null, {}, { items: null }, { error: { code: 429 } }]) {
    const r = await collectPlaylistMembership({ getPlaylistItems: async () => page }, FYC_PLAYLIST, 'UCme');
    assert.equal(r.ok, false, `${JSON.stringify(page)} must not read as empty`);
    assert.deepEqual(resolvePlaylistMembership('v9', stored, new Map([[FYC_PLAYLIST, r]])), [FYC_PLAYLIST]);
  }
  const loop = await collectPlaylistMembership({ getPlaylistItems: async () => ({ items: [], nextPageToken: 'same' }) }, FYC_PLAYLIST, 'UCme');
  assert.equal(loop.ok, false, 'a token that never advances stops as a failure');
  /* An unknown or unlisted status never admits a video (2026-12-17). */
  const mixed = await collectPlaylistMembership({ getPlaylistItems: async () => ({ items: [
    { id: 'u1', ownerChannelId: 'UCme', privacyStatus: '' },
    { id: 'u2', ownerChannelId: 'UCme', privacyStatus: 'unlisted' },
    { id: 'u3', ownerChannelId: 'UCme', privacyStatus: 'public' },
    { id: 'u4', ownerChannelId: '', privacyStatus: 'public' },
  ] }) }, FYC_PLAYLIST, 'UCme');
  assert.equal(mixed.ok, true);
  assert.deepEqual([...mixed.ids], ['u3'], 'only a known-public video of the channel\'s own counts');
  /* A page with no status on ANY item is a malformed answer: keep what was stored. */
  const noStatus = await collectPlaylistMembership({ getPlaylistItems: async () => ({ items: [{ id: 'v1', ownerChannelId: 'UCme' }] }) }, FYC_PLAYLIST, 'UCme');
  assert.equal(noStatus.ok, false);
  assert.deepEqual(resolvePlaylistMembership('v1', stored, new Map([[FYC_PLAYLIST, noStatus]])), [FYC_PLAYLIST]);
  /* A genuinely empty playlist is a real answer. */
  const empty = await collectPlaylistMembership({ getPlaylistItems: async () => ({ items: [] }) }, FYC_PLAYLIST, 'UCme');
  assert.equal(empty.ok, true);
  /* Idempotent: the same answer twice gives the same sorted membership. */
  const once = resolvePlaylistMembership('v4', {}, new Map([[FYC_PLAYLIST, ok]]));
  assert.deepEqual(resolvePlaylistMembership('v4', { playlists: once }, new Map([[FYC_PLAYLIST, ok]])), once);
});

test('editorial overrides and playlist membership survive repeated syncs', () => {
  const yt = { id: 'vb4YjO1vWw8', title: 'Retitled on YouTube', description: '', thumbnail: '', durationSeconds: 875, isShort: false, isLive: false,
    isEvent: true, viewCount: 10, publishedAt: '2026-12-17T00:08:22Z', tags: MICHAEL_TAGS };
  const match = { topicIds: ['film'], hubIds: [], requiresReview: false };
  let doc = store.find((d) => d._id === 'youtube-vb4YjO1vWw8');
  const editorial = structuredClone(doc.editorial);
  const failed = new Map([[FYC_PLAYLIST, { ok: false }]]);
  for (let i = 0; i < 3; i++) doc = planVideoSync(yt, match, doc, new Date(), i === 1 ? failed : null);
  assert.deepEqual(doc.editorial, editorial, 'fycSeason, fycFilm, fycOutlet and fycFormat are untouched');
  assert.deepEqual(doc.playlists, [FYC_PLAYLIST], 'kept through a run with no playlist answer and a failed one');
  assert.equal(doc.title, 'Retitled on YouTube', 'FACTUAL fields still sync');
});

test('the FYC badge and its deep links name the same film and studio as the hub', () => {
  const items = cover([video()]);
  const index = buildFycBadgeIndex('/fyc/oscars-2026', items, buildFilmCollection(items, OSCARS, lineup.companies));
  const badge = fycBadgeFor(index, video());
  assert.equal(badge.href, '/fyc/oscars-2026?film=michael');
  assert.equal(badge.studioHref, '/fyc/oscars-2026?studio=lionsgate');
  assert.equal(badge.studioLabel, 'LIONSGATE');
  assert.equal(badge.studioDecided, true);
  const own = getDisplayTagSlots(video());
  assert.ok(!own.house, 'its tags name one company now');
  assert.equal(fycStudioWins(badge, own), true);
  const both = getDisplayTagSlots(video({ youtubeTags: [...MICHAEL_TAGS, 'Universal Pictures'] }));
  assert.equal(both.house, true, 'tags naming two companies are the house\'s');
  assert.equal(fycStudioWins(badge, both), true, 'the decided studio is still what every card shows');
});

test('season rollover: the active season is chosen by date, a TBD season never activates', () => {
  assert.equal(activeSeason(fyc.seasons, '2026-12-16')?.slug, 'oscars-2026');
  assert.equal(activeSeason(fyc.seasons, '2027-03-15'), null);
  const emmys = fyc.seasons.find((s) => s.slug === 'emmys-2027');
  assert.equal(ymdInSeason('2027-06-01', emmys), false, 'null dates are TBD');
});

/* Cross-season precedence (2026-12-17). A FIXTURE Emmys season whose window
   overlaps Oscars and which shares a tag; fyc.json itself is untouched. */
test('an explicit season excludes every other season; tags and the playlist decide only unassigned items', () => {
  const EMMYS = { ...OSCARS, slug: 'emmys-2027-fixture', tag: 'FYC Emmys 2027', picks: [] };
  const emmyCover = (videos) => collectSeasonCoverage(EMMYS, { articles: [], videos, shorts: [], ...seasonLineup(fyc, EMMYS), allowMock: false });
  const assigned = video({ fycSeason: 'oscars-2026', youtubeTags: [...MICHAEL_TAGS, 'FYC Emmys 2027'], playlists: [FYC_PLAYLIST], publishedAt: '2026-12-20T18:00:00Z' });
  assert.deepEqual(cover([assigned], [], { playlists: [FYC_PLAYLIST] }).map((i) => i.youtubeId), ['vb4YjO1vWw8'], 'it stays in its own season');
  assert.deepEqual(emmyCover([assigned]), [], 'and never joins another through a tag or the playlist');
  const free = video({ youtubeTags: ['FYC Emmys 2027'], hubs: [] });
  assert.equal(emmyCover([free]).length, 1, 'an unassigned item still joins by tag');
  const pickedThere = video({ fycSeason: 'oscars-2026' });
  const emmysPick = { ...EMMYS, picks: ['vb4YjO1vWw8'] };
  assert.equal(collectSeasonCoverage(emmysPick, { articles: [], videos: [pickedThere], shorts: [], ...seasonLineup(fyc, emmysPick), allowMock: false }).length, 1, "the owner's pick for a season still wins");
});

test('playlist membership marks eligibility only: it never invents a studio, film or format', () => {
  const bare = video({ youtubeId: 'gggggggggg7', link: 'https://www.youtube.com/watch?v=gggggggggg7', title: 'A night out in Burbank', youtubeTags: ['vlog'], hubs: [], publishedAt: '2026-12-20T18:00:00Z', playlists: [FYC_PLAYLIST] });
  const [item] = cover([bare], [], { playlists: [FYC_PLAYLIST] });
  assert.ok(item, 'in-season playlist membership makes it eligible');
  assert.equal(item.company ?? null, null, 'no studio from membership');
  assert.equal(item.filmResolvedBy, 'headline', 'no season title from membership: it groups under its own headline');
  assert.notEqual(item.typeLabel, 'Q&A', 'no format from membership');
});
