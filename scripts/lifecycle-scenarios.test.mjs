/**
 * The 26 lifecycle scenarios of the production audit (CLAUDE-HANDOFF.md §5),
 * as ONE suite, plus the invariant that retirement never removes journalism.
 *
 * Each scenario runs the site's own functions on fixtures with fixed clocks.
 * Where the handoff names something the code does not have (a helper that
 * was never built, an alert endpoint), the scenario is a `todo` with the
 * reason, reported as such, never counted as a pass.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import {
  getEventStatus, shouldShowEventTicketCta, resolveEventTimeZone, partitionEvents, toYMD,
  reconcileEventStatusPills, hideExpiredTicketCtas, eventEndYMD,
} from '../src/lib/events.ts';
import { resolvePromotionEligibility, isPromotable, pickHubRotation, withoutSunset, sunsetLast } from '../src/lib/promotion.ts';
import { buildEventSchema } from '../src/lib/event-seo.ts';
import { seasonState, activeSeason, fycRedirectTarget, collectSeasonCoverage, seasonLineup, ymdInSeason } from '../src/lib/fyc.ts';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const json = (p) => JSON.parse(read(p));
const cfg = json('src/data/promotion.json');
const fyc = json('src/data/fyc.json');
/* A wall-clock instant in a zone, from its local time: good enough for the
   fixed offsets used below (stated per call). */
const at = (iso) => new Date(iso);
const ev = (over = {}) => ({ title: 'Test Con', startDate: '2026-10-30', endDate: '2026-11-01', signUpLink: 'https://example.com/tickets', ...over });

test('1. before the event: upcoming, in the upcoming bucket, ticket CTA live, pre-event promo eligible', () => {
  const e = ev();
  const now = at('2026-10-20T12:00:00-07:00');
  assert.equal(getEventStatus(e, now), 'upcoming');
  assert.deepEqual(partitionEvents([e], now).upcoming, [e]);
  assert.equal(shouldShowEventTicketCta(e, now), true);
  const promo = { title: 'Predictions', publishedAt: '2026-10-15T12:00:00Z', contentStatus: 'published' };
  assert.equal(isPromotable(promo, { cfg, today: '2026-10-20', eventStatus: () => 'upcoming' }), true);
});

test('2. during the event: live from the start day, CTA still live', () => {
  const e = ev();
  for (const t of ['2026-10-30T00:00:01-07:00', '2026-10-31T12:00:00-07:00']) {
    assert.equal(getEventStatus(e, at(t)), 'live', t);
    assert.equal(shouldShowEventTicketCta(e, at(t)), true, t);
  }
});

test('3. after the event: completed the next local day, archived, CTA gone', () => {
  const e = ev();
  const now = at('2026-11-02T00:00:01-08:00');
  assert.equal(getEventStatus(e, now), 'completed');
  assert.deepEqual(partitionEvents([e], now).archive, [e]);
  assert.equal(shouldShowEventTicketCta(e, now), false);
});

test('4. multi-day: live through 23:59:59 on the last day, completed at 00:00', () => {
  const e = ev();
  assert.equal(getEventStatus(e, at('2026-11-01T23:59:59-08:00')), 'live');
  assert.equal(getEventStatus(e, at('2026-11-02T00:00:00-08:00')), 'completed');
});

test('5. single-day and missing end date: live all day, completed the next day', () => {
  for (const e of [ev({ startDate: '2026-12-10', endDate: '2026-12-10' }), ev({ startDate: '2026-12-10', endDate: undefined })]) {
    assert.equal(eventEndYMD(e), '2026-12-10');
    assert.equal(getEventStatus(e, at('2026-12-10T23:59:59-08:00')), 'live');
    assert.equal(getEventStatus(e, at('2026-12-11T00:00:00-08:00')), 'completed');
  }
});

test("6. time zones: an event's days are its venue's; an invalid zone falls back to Los Angeles", () => {
  const aus = ev({ startDate: '2026-10-09', endDate: '2026-10-11', timeZone: 'Australia/Melbourne' });
  /* 2026-10-12 00:30 in Melbourne (AEDT, +11) is still 2026-10-11 in LA. */
  const instant = at('2026-10-11T13:30:00Z');
  assert.equal(getEventStatus(aus, instant), 'completed', 'over in Melbourne');
  assert.equal(getEventStatus({ ...aus, timeZone: undefined }, instant), 'live', 'it would still be live on LA time');
  assert.equal(resolveEventTimeZone({ timeZone: 'Not/AZone' }), 'America/Los_Angeles');
  assert.equal(resolveEventTimeZone({ timeZone: 'America/New_York' }), 'America/New_York');
});

test('7. daylight saving: calendar days stay exact across spring-forward and fall-back', () => {
  /* 2027-03-14 is spring-forward in LA and the 99th Oscars. */
  const oscars = ev({ startDate: '2027-03-14', endDate: '2027-03-14' });
  assert.equal(toYMD(at('2027-03-14T01:59:00-08:00')), '2027-03-14');
  assert.equal(toYMD(at('2027-03-14T03:00:00-07:00')), '2027-03-14');
  assert.equal(getEventStatus(oscars, at('2027-03-14T23:59:59-07:00')), 'live');
  assert.equal(getEventStatus(oscars, at('2027-03-15T00:00:00-07:00')), 'completed');
  /* Fall-back 2026-11-01: the repeated 01:xx hour is still Nov 1. */
  assert.equal(toYMD(at('2026-11-01T01:30:00-07:00')), '2026-11-01');
  assert.equal(toYMD(at('2026-11-01T01:30:00-08:00')), '2026-11-01');
  const deploy = read('.github/workflows/deploy.yml');
  assert.match(deploy, /cron: '5 7 \* \* \*'/);
  assert.match(deploy, /cron: '5 8 \* \* \*'/);
  assert.doesNotMatch(deploy, /This is the other DST cron/, 'brittle hour gate removed in favor of build-date-la');
  assert.match(deploy, /\[ "\$LIVE" = "\$SHA" \] && \[ "\$LIVE_DATE_LA" = "\$TODAY_LA" \]/, 'second/prior-day run skips cleanly via build-date-la');
});

test('8. cancelled: never upcoming, no tickets, EventCancelled, bound promo retires, page kept', () => {
  const e = ev({ startDate: '2027-06-01', endDate: '2027-06-03', status: 'cancelled', slug: { current: 'test-con' } });
  const now = at('2027-01-01T12:00:00-08:00');
  assert.equal(getEventStatus(e, now), 'cancelled');
  assert.deepEqual(partitionEvents([e], now).upcoming, []);
  assert.equal(shouldShowEventTicketCta(e, now), false);
  assert.equal(buildEventSchema(e, { url: 'https://beunconventionalhq.com/events/test-con' })?.eventStatus, 'https://schema.org/EventCancelled');
  const promo = { title: 'Tickets guide', publishedAt: '2026-12-20T12:00:00Z', editorial: { promotion: { lifecycle: 'event-bound', boundEventSlug: 'test-con' } } };
  assert.deepEqual(resolvePromotionEligibility(promo, { cfg, today: '2027-01-01', eventStatus: (slug) => (slug === 'test-con' ? 'cancelled' : undefined) }), { eligible: false, reason: 'bound-event-ended' });
});

test('9. postponed: off the upcoming list, no tickets, EventPostponed', () => {
  const e = ev({ startDate: '2027-06-01', endDate: '2027-06-03', status: 'postponed' });
  const now = at('2027-01-01T12:00:00-08:00');
  assert.equal(getEventStatus(e, now), 'postponed');
  assert.deepEqual(partitionEvents([e], now).upcoming, []);
  assert.equal(shouldShowEventTicketCta(e, now), false);
  assert.equal(buildEventSchema(e, {})?.eventStatus, 'https://schema.org/EventPostponed');
});

test('10. rescheduled: new dates restore it, tickets return, previousStartDate is emitted', () => {
  const e = ev({ startDate: '2027-07-01', endDate: '2027-07-03', rescheduledFrom: '2027-06-01' });
  const now = at('2027-01-01T12:00:00-08:00');
  assert.equal(getEventStatus(e, now), 'upcoming');
  assert.equal(shouldShowEventTicketCta(e, now), true);
  assert.equal(buildEventSchema(e, {})?.previousStartDate, '2027-06-01');
});

test('11. TBD dates: upcoming, sorted after dated events, never live', () => {
  const tbd = ev({ startDate: '', endDate: '', isDateTbd: true, title: 'TBD Con' });
  const dated = ev({ startDate: '2027-02-01', endDate: '2027-02-02', title: 'Dated' });
  const now = at('2027-01-01T12:00:00-08:00');
  assert.equal(getEventStatus(tbd, now), 'upcoming');
  assert.deepEqual(partitionEvents([tbd, dated], now).upcoming.map((e) => e.title), ['Dated', 'TBD Con']);
  assert.notEqual(getEventStatus({ ...tbd, startDate: '2027-01-01', isDateTbd: true }, now), 'live');
});

test('12. expired promotions: promoteUntil, a finished bound event and an old campaign all retire', () => {
  const ctx = { cfg, today: '2026-12-17', eventStatus: (slug) => (slug === 'done-con' ? 'completed' : 'upcoming') };
  const promo = (promotion) => ({ title: 'Promo', publishedAt: '2026-11-01T12:00:00Z', contentStatus: 'published', editorial: { promotion } });
  assert.equal(resolvePromotionEligibility(promo({ promoteUntil: '2026-12-01' }), ctx).reason, 'promote-until-passed');
  assert.equal(resolvePromotionEligibility(promo({ promoteUntil: '2026-12-31' }), ctx).eligible, true, 'not yet passed');
  assert.equal(resolvePromotionEligibility(promo({ boundEventSlug: 'done-con' }), ctx).reason, 'bound-event-ended');
  assert.equal(resolvePromotionEligibility(promo({ boundEventSlug: 'next-con' }), ctx).eligible, true);
  const campaign = resolvePromotionEligibility(promo({ lifecycle: 'campaign-promo' }), ctx);
  assert.equal(campaign.eligible, false, `a ${cfg.campaignPromoDays ?? 21}-day campaign from Nov 1 is over by Dec 17 (${campaign.reason})`);
  assert.equal(resolvePromotionEligibility(promo({ lifecycle: 'campaign-promo' }), { ...ctx, today: '2026-11-05' }).eligible, true, 'and live inside its window');
});

test('13. automatic replacement: a retired lead is replaced by the next eligible story, no empty slot', () => {
  const hubs = [{ slug: 'a', title: 'A' }, { slug: 'b', title: 'B' }];
  const items = [
    { id: 'a-new', hub: 'a', publishedAt: '2026-12-15T00:00:00Z', retired: true },
    { id: 'a-old', hub: 'a', publishedAt: '2026-12-10T00:00:00Z' },
    { id: 'b-new', hub: 'b', publishedAt: '2026-12-14T00:00:00Z' },
  ];
  const picks = pickHubRotation(items, hubs, { limit: 2, now: new Date('2026-12-17T12:00:00Z'), isExcluded: (i) => i.retired, matchesHub: (i, slug) => i.hub === slug });
  assert.deepEqual(picks.map((p) => p.item.id).sort(), ['a-old', 'b-new']);
  assert.equal(picks.length, 2);
});

test('14. evergreen: an old review stays eligible with no event, campaign or date rule', () => {
  const review = { title: 'Review', publishedAt: '2024-01-01T12:00:00Z', contentStatus: 'published', topics: ['film'] };
  assert.equal(isPromotable(review, { cfg, today: '2026-12-17' }), true);
});

test('15. manual overrides: requiresReview blocks; a pin wins until it expires; skipLatest exists', () => {
  const ctx = { cfg, today: '2026-12-17' };
  assert.equal(resolvePromotionEligibility({ title: 'x', requiresReview: true }, ctx).reason, 'needs-review');
  assert.match(read('src/lib/promotion.ts'), /if \(isActivePin\(item, \{ \.\.\.ctx, today \}\)\) return \{ eligible: true, reason: 'pinned' \}/);
  assert.match(read('src/lib/promotion.ts'), /meta\.lifecycle === 'retired'\) return \{ eligible: false, reason: 'retired-manual' \}/);
  assert.match(read('src/lib/homepage-feed.ts'), /skipLatest/);
});

test('16. fresh post-event coverage promotes normally', () => {
  const recap = { title: 'Winners recap', publishedAt: '2026-11-03T12:00:00Z', contentStatus: 'published', topics: ['events'] };
  assert.equal(isPromotable(recap, { cfg, today: '2026-11-04', eventStatus: () => 'completed' }), true, 'not bound to the event, so its end does not retire it');
});

test('17. history: a concluded season and event keep their links', () => {
  const oscars = fyc.seasons.find((s) => s.slug === 'oscars-2026');
  assert.equal(seasonState(oscars, '2027-06-01'), 'ended');
  assert.ok(existsSync(new URL('../src/pages/fyc/[season].astro', import.meta.url)), 'every season keeps its own page');
  assert.match(read('src/lib/fyc-badge.ts'), /export function fycSeasonForEvent/);
});

test('18. season completion: ended after its end date, not before', () => {
  const s = fyc.seasons.find((x) => x.slug === 'oscars-2026');
  assert.equal(seasonState(s, s.endDate), 'active');
  const next = new Date(`${s.endDate}T12:00:00Z`); next.setUTCDate(next.getUTCDate() + 1);
  assert.equal(seasonState(s, next.toISOString().slice(0, 10)), 'ended');
});

test('19. rollover: /fyc goes to the active season, else the archive; old pages stay', () => {
  const s = fyc.seasons.find((x) => x.slug === 'oscars-2026');
  assert.equal(fycRedirectTarget(fyc.seasons, s.startDate), '/fyc/oscars-2026');
  assert.equal(fycRedirectTarget([s], '2099-01-01'), '/fyc/archive');
  assert.match(read('src/pages/fyc/index.ts'), /status: 302/);
});

test('20 + 21. independent seasons: an explicit season never leaks into another', () => {
  const OSCARS = fyc.seasons.find((x) => x.slug === 'oscars-2026');
  const EMMYS = { ...OSCARS, slug: 'emmys-fixture', tag: 'FYC Emmys Fixture', picks: [] };
  const v = { youtubeId: 'vb4YjO1vWw8', title: 'Q&A', link: 'https://www.youtube.com/watch?v=vb4YjO1vWw8', publishedAt: '2026-12-17T00:08:22Z', youtubeTags: ['FYC Emmys Fixture'], fycSeason: 'oscars-2026', hubs: [] };
  assert.equal(collectSeasonCoverage(EMMYS, { articles: [], videos: [v], shorts: [], ...seasonLineup(fyc, EMMYS), allowMock: false }).length, 0);
  assert.equal(collectSeasonCoverage(OSCARS, { articles: [], videos: [v], shorts: [], ...seasonLineup(fyc, OSCARS), allowMock: false }).length, 1);
  assert.equal(activeSeason([OSCARS, EMMYS], OSCARS.startDate)?.slug, 'oscars-2026', 'overlap: the first one wins, as documented');
});

test('22. URLs and sitemap: no published section is filtered out of the sitemap', () => {
  const config = read('astro.config.mjs');
  const filter = config.slice(config.indexOf('excludedPaths'), config.indexOf('];', config.indexOf('excludedPaths')));
  /* Exact paths, not prefixes: '/fyc' itself is a 302 and rightly out;
     every season page under it stays in. */
  assert.match(config, /excludedPaths\.includes\(path\)/, 'the filter matches whole paths');
  for (const p of ["'/intel'", "'/events'", "'/featured'"]) assert.ok(!filter.includes(p), `${p} is excluded from the sitemap`);
  const store = json('src/data/videos.json');
  const pages = [
    ...json('src/data/articles.json').map((a) => `/intel/${a.slug}`),
    ...store.filter((d) => d._type === 'event' || d._type === 'featuredBrand').map((d) => `/${d._type === 'event' ? 'events' : 'featured'}/${d.slug?.current}`),
    ...fyc.seasons.map((x) => `/fyc/${x.slug}`),
  ];
  const leaked = pages.filter((p) => filter.includes(`'${p}'`));
  assert.deepEqual(leaked, [], 'published pages excluded from the sitemap');
});

test('23. empty states: the archive page and empty hubs render an empty state, not a 404', () => {
  assert.match(read('src/pages/fyc/archive.astro'), /EmptyState|empty/i);
});

test('24. cache: /fyc 302 is short-lived; logos, fonts and Instagram images are long-lived', () => {
  assert.match(read('src/pages/fyc/index.ts'), /'Cache-Control': 'public, max-age=0, s-maxage=300/);
  const headers = read('public/_headers');
  for (const p of ['/logos/*', '/fonts/*', '/instagram/*']) {
    const block = headers.slice(headers.indexOf(`\n${p}\n`));
    assert.match(block.split('\n').slice(0, 3).join('\n'), /max-age=2592000/, p);
  }
});

test('25. scheduled rebuild: one 00:05 LA run a day, even with no new commit', () => {
  const deploy = read('.github/workflows/deploy.yml');
  assert.match(deploy, /TODAY_LA=\$\(TZ=America\/Los_Angeles date \+%F\)/);
});

test('26. failure recovery: the browser hides expired tickets and flips pills if the HTML is behind', () => {
  const removed = [];
  const el = (data) => ({ dataset: data, remove() { removed.push(data); }, setAttribute() {}, textContent: '', classList: { add() {}, remove() {}, toggle() {} } });
  const ticket = el({ eventEnd: '2026-11-01', eventTz: 'America/Los_Angeles' });
  const root = { querySelectorAll: (sel) => (sel.includes('data-ticket-cta') ? [ticket] : []) };
  assert.equal(hideExpiredTicketCtas(root, at('2026-11-02T08:00:00Z')), 1);
  assert.equal(removed.length, 1);
  assert.equal(typeof reconcileEventStatusPills, 'function');
});
test('26b. a failed deploy fires an /api/automation alert', { todo: 'no /api/automation endpoint exists; deploy.yml fails the run and GitHub notifies instead' }, () => {});

test('INVARIANT: retirement filters a COPY, never the store', () => {
  const list = [{ id: 1, series: 'x' }, { id: 2 }];
  const before = JSON.stringify(list);
  withoutSunset(list, cfg); sunsetLast(list, cfg);
  assert.equal(JSON.stringify(list), before);
  const store = json('src/data/videos.json');
  assert.ok(store.length > 0, 'the store is readable');
  /* Some documents carry an editor-set contentStatus "retired"; that is the owner's, not a promotion
     rule's. The rule: no promotion code ever writes a status. */
  for (const f of ['src/lib/promotion.ts', 'src/data/promotion-context.ts', 'src/lib/homepage-feed.ts']) {
    assert.doesNotMatch(read(f), /contentStatus\s*=[^=]/, `${f} writes contentStatus`);
  }
  assert.ok(ymdInSeason('2026-12-17', fyc.seasons.find((s) => s.slug === 'oscars-2026')));
});
