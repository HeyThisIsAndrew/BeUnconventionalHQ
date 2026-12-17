/**
 * THE HQ DISPATCH's FYC module (src/lib/dispatch-fyc.ts): when it shows,
 * which stories it carries, and that it never invents anything.
 * Run: node scripts/dispatch-fyc.test.mjs
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import { fycModuleActive, planFycModule, newsletterSeason, FYC_MILESTONE_TOKEN } from '../src/lib/dispatch-fyc.ts';
import { FYC_MILESTONE_TOKEN as BOX_TOKEN } from '../src/lib/dispatch-boxes.ts';

const LA = (ymd, hm = '12:00') => Date.parse(`${ymd}T${hm}:00-08:00`);

const schedule = (verified) => ({
  timeZone: 'America/Los_Angeles',
  verified,
  milestones: [
    { key: 'nominations', kind: 'announcement', label: 'Nominations announced', start: '2027-01-21' },
    { key: 'ceremony', kind: 'ceremony', label: '99th Academy Awards', start: '2027-03-14' },
  ],
});

const story = (id, ymd, pick = false) => ({ id, link: `https://beunconventionalhq.com/articles/${id}`, ymd, title: `Story ${id}`, pick, html: `<tr data-id="${id}"></tr>` });

const block = (over = {}) => ({
  season: 'oscars-2026', mode: 'auto', activeFrom: '2027-01-04', activeTo: '2027-03-21', maxStories: 3, exclude: [],
  schedule: schedule(false), hubUrl: 'https://beunconventionalhq.com/fyc/oscars-2026',
  headHtml: '<HEAD>', milestoneHtml: `<M>${FYC_MILESTONE_TOKEN}</M>`, footHtml: '<FOOT>', stories: [], ...over,
});

test('one milestone token, shared by the renderer and the planner', () => {
  assert.equal(BOX_TOKEN, FYC_MILESTONE_TOKEN);
});

test('activation: the window decides, inclusive at both ends; mode on/off overrides it', () => {
  assert.equal(fycModuleActive(block(), '2027-01-03').active, false);
  assert.equal(fycModuleActive(block(), '2027-01-04').active, true);
  assert.equal(fycModuleActive(block(), '2027-03-21').active, true);
  assert.equal(fycModuleActive(block(), '2027-03-22').active, false);
  assert.equal(fycModuleActive(block({ mode: 'on' }), '2026-06-01').active, true);
  assert.equal(fycModuleActive(block({ mode: 'off' }), '2027-02-01').active, false);
  assert.equal(fycModuleActive(block({ activeFrom: null }), '2027-02-01').active, false, 'no window means off, never guessed');
  assert.equal(fycModuleActive(null, '2027-02-01').active, false);
});

test('outside the window the module is empty and the issue is unchanged', () => {
  const plan = planFycModule(block({ stories: [story('a', '2026-12-20')] }), { now: LA('2026-12-21'), since: LA('2026-12-14') });
  assert.equal(plan.active, false);
  assert.equal(plan.html, '');
  assert.deepEqual(plan.stories, []);
});

test('publish date, not the run day, decides the window', () => {
  const b = block({ stories: [story('a', '2027-01-02')] });
  assert.equal(planFycModule(b, { now: LA('2027-01-02'), since: LA('2026-12-28') }).active, false);
  assert.equal(planFycModule(b, { now: LA('2027-01-02'), publishYmd: '2027-01-04', since: LA('2026-12-28') }).active, true);
});

test('stories: picks first, then fresh coverage since the last issue, minus exclude, used links and the previous module', () => {
  const b = block({
    exclude: ['x'],
    stories: [story('new1', '2027-01-06'), story('x', '2027-01-06'), story('old', '2027-01-01'), story('pinned', '2026-11-01', true), story('main', '2027-01-06'), story('prev', '2027-01-06')],
  });
  const plan = planFycModule(b, {
    now: LA('2027-01-07'), since: LA('2027-01-03', '18:00'),
    usedLinks: ['https://beunconventionalhq.com/articles/main'], previousIds: ['prev'],
  });
  assert.deepEqual(plan.stories.map((s) => s.id), ['pinned', 'new1']);
  assert.ok(plan.html.startsWith('<HEAD>') && plan.html.endsWith('<FOOT>'));
});

test('a story in the main slots is not carried again: slots are absolute, season stories are paths', () => {
  /* The real shapes: /dispatch.json's items carry https links, the FYC block
     carries /intel/<slug>. Comparing the strings let Dune vs. Doomsday sit in
     a main slot AND in the module of the same issue. */
  const rel = (id) => ({ ...story(id, '2027-01-06'), link: `/intel/${id}` });
  const plan = planFycModule(block({ stories: [rel('dune-vs-doomsday'), rel('other')] }), {
    now: LA('2027-01-07'), since: LA('2027-01-03'),
    usedLinks: ['https://beunconventionalhq.com/intel/dune-vs-doomsday/'],
  });
  assert.deepEqual(plan.stories.map((s) => s.id), ['other']);
});

test('a pick carried by the previous issue does not repeat', () => {
  const plan = planFycModule(block({ stories: [story('pinned', '2026-11-01', true)] }), { now: LA('2027-01-14'), since: LA('2027-01-07'), previousIds: ['pinned'] });
  assert.deepEqual(plan.stories, []);
});

test('the cap holds', () => {
  const stories = ['a', 'b', 'c', 'd', 'e'].map((id) => story(id, '2027-01-06'));
  const plan = planFycModule(block({ stories, maxStories: 2 }), { now: LA('2027-01-07'), since: LA('2027-01-01') });
  assert.equal(plan.stories.length, 2);
});

test('no coverage: a compact update (head and hub link), nothing invented', () => {
  const plan = planFycModule(block(), { now: LA('2027-01-07'), since: LA('2027-01-01') });
  assert.equal(plan.active, true);
  assert.equal(plan.html, '<HEAD><FOOT>');
  assert.match(plan.notes[0], /no new FYC coverage/);
});

test('milestone: left out (and noted) until the schedule is verified, then escaped into the slot', () => {
  const unverified = planFycModule(block(), { now: LA('2027-01-07'), since: LA('2027-01-01') });
  assert.equal(unverified.milestone, '');
  assert.equal(unverified.milestoneLeftOut, true);
  assert.ok(!unverified.html.includes('<M>'));
  assert.ok(unverified.notes.some((n) => /left out until the schedule is verified/.test(n)));

  const verified = planFycModule(block({ schedule: schedule(true) }), { now: LA('2027-01-07'), since: LA('2027-01-01') });
  assert.match(verified.milestone, /Nominations announced/);
  assert.ok(verified.html.includes(`<M>${verified.milestone}</M>`));
  assert.ok(!verified.html.includes(FYC_MILESTONE_TOKEN));
});

test('newsletterSeason: the season whose window is current or next', () => {
  const seasons = [
    { slug: 'old', newsletter: { mode: 'auto', activeFrom: '2026-01-05', activeTo: '2026-03-20' } },
    { slug: 'now', newsletter: { mode: 'auto', activeFrom: '2027-01-04', activeTo: '2027-03-21' } },
    { slug: 'none' },
  ];
  assert.equal(newsletterSeason(seasons, '2026-12-10')?.slug, 'now');
  assert.equal(newsletterSeason(seasons, '2027-04-01'), null);
});

test('fyc.json: the module ships with a window, no picks and no exclusions (the owner fills those)', () => {
  const fyc = JSON.parse(fs.readFileSync(new URL('../src/data/fyc.json', import.meta.url), 'utf8'));
  for (const season of fyc.seasons) {
    if (!season.newsletter) continue;
    const nl = season.newsletter;
    assert.ok(['auto', 'on', 'off'].includes(nl.mode), `${season.slug}: mode`);
    for (const d of [nl.activeFrom, nl.activeTo]) assert.match(d, /^\d{4}-\d{2}-\d{2}$/);
    assert.ok(nl.activeFrom <= nl.activeTo);
    assert.ok(Number.isInteger(nl.maxStories) && nl.maxStories > 0 && nl.maxStories <= 5);
    assert.deepEqual(nl.picks, [], 'picks are the owner\'s; never pre-filled');
  }
});

test('the milestone is read as of the publish day, not the drafting day', () => {
  // Drafted 2027-01-20 for 2027-01-25: nominations (01-21) have passed by then.
  const plan = planFycModule(block({ schedule: schedule(true) }), { now: LA('2027-01-20'), publishYmd: '2027-01-25', since: LA('2027-01-14') });
  assert.match(plan.milestone, /99th Academy Awards/);
  const sameDay = planFycModule(block({ schedule: schedule(true) }), { now: LA('2027-01-20'), since: LA('2027-01-14') });
  assert.match(sameDay.milestone, /Nominations announced/);
});
