// Offline tests for src/lib/awards-schedule.ts (the /fyc ledger and the
// newsletter's next milestone). Run: node scripts/awards-schedule.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  formatClock, formatMilestoneTimes, timelinePhaseOf, timeZoneShort,
  zonedStamp, milestoneSpan, scheduleState, buildLedger, formatMilestoneDates, nextMilestoneLine,
  buildSeasonTimeline, timeZoneLabel, SEASON_PHASE_KICKER, publicSchedule,
} from '../src/lib/awards-schedule.ts';

const fyc = JSON.parse(readFileSync(new URL('../src/data/fyc.json', import.meta.url), 'utf8'));
const season = fyc.seasons.find((s) => s.slug === 'oscars-2026');
const schedule = season.schedule;
let n = 0;
const t = (name, fn) => { try { fn(); } catch (e) { e.message = `${name}: ${e.message}`; throw e; } n++; };
/* A Los Angeles wall-clock time as an instant (PST is UTC-8 in Dec-Mar). */
const la = (stamp, offset = 8) => Date.parse(`${stamp}:00Z`) + offset * 3600000;

t('zonedStamp reads the wall clock in LA, including across UTC midnight', () => {
  assert.equal(zonedStamp(Date.parse('2026-12-11T03:30:00Z')), '2026-12-10T19:30');
  assert.equal(zonedStamp(Date.parse('2026-07-01T06:59:00Z')), '2026-06-30T23:59'); // PDT
});

t('a milestone without times covers whole days', () => {
  assert.deepEqual(milestoneSpan({ key: 'k', kind: 'announcement', label: 'x', start: '2026-12-15' }), { from: '2026-12-15T00:00', to: '2026-12-15T23:59' });
});

t('formatting: same month, across months, across years, single day', () => {
  assert.equal(formatMilestoneDates({ start: '2026-12-07', end: '2026-12-11' }), 'December 7–11, 2026');
  assert.equal(formatMilestoneDates({ start: '2027-02-25', end: '2027-03-04' }), 'February 25 – March 4, 2027');
  assert.equal(formatMilestoneDates({ start: '2026-12-28', end: '2027-01-03' }), 'December 28, 2026 – January 3, 2027');
  assert.equal(formatMilestoneDates({ start: '2027-03-14' }), 'March 14, 2027');
});

t('Dec 10, 2026: preliminary voting is current, shortlists next, Oscar night March 14', () => {
  const l = buildLedger(schedule, '99th Academy Awards', la('2026-12-10T12:00'));
  assert.equal(l.current.value, 'Preliminary voting');
  assert.equal(l.current.when, 'December 7–11, 2026');
  assert.equal(l.current.state, 'open');
  assert.equal(l.next.value, 'Shortlists');
  assert.equal(l.next.when, 'December 15, 2026');
  assert.equal(l.ceremony.value, '99th Academy Awards');
  assert.equal(l.ceremony.when, 'March 14, 2027');
});

t('a voting window beats the year-long eligibility period', () => {
  const s = scheduleState(schedule, la('2026-12-08T10:00'));
  assert.equal(s.current.milestone.key, 'preliminary-voting');
});

t('voting is never active after it closes (5 p.m. PT Friday)', () => {
  assert.equal(scheduleState(schedule, la('2026-12-11T16:59')).current.phase, 'open');
  const after = buildLedger(schedule, '99th Academy Awards', la('2026-12-11T17:01'));
  assert.equal(after.current.value, 'Preliminary voting closed');
  assert.equal(after.current.state, 'done');
  assert.equal(after.next.value, 'Shortlists');
});

t('before voting opens at 9 a.m. PT it is not open yet', () => {
  const s = scheduleState(schedule, la('2026-12-07T08:59'));
  assert.notEqual(s.current.milestone.key, 'preliminary-voting');
  assert.equal(s.next.key, 'preliminary-voting');
});

t('the gap after shortlists names the last finished stage, not the eligibility period', () => {
  const l = buildLedger(schedule, '99th Academy Awards', la('2026-12-20T12:00'));
  assert.equal(l.current.value, 'Shortlists announced');
  assert.equal(l.next.value, 'Nominations voting');
  assert.equal(l.next.when, 'January 11–15, 2027');
});

t('nominations day, final voting, the ceremony and after it', () => {
  assert.equal(buildLedger(schedule, 'x', la('2027-01-21T05:00')).current.value, 'Nominations');
  assert.equal(buildLedger(schedule, 'x', la('2027-03-01T12:00', 8)).current.value, 'Final voting');
  assert.equal(buildLedger(schedule, 'x', la('2027-03-14T18:00', 7)).current.value, '99th Academy Awards');
  const after = buildLedger(schedule, 'x', la('2027-03-16T12:00', 7));
  assert.equal(after.current.value, 'Winners announced');
  assert.equal(after.next.value, 'Season complete');
  assert.equal(after.ceremony.state, 'done');
});

t('the newsletter line is the next milestone', () => {
  assert.equal(nextMilestoneLine(schedule, la('2026-12-10T12:00')), 'Shortlists: December 15, 2026');
});

t('an empty or missing schedule never throws', () => {
  const l = buildLedger(null, '99th Academy Awards', Date.now());
  assert.equal(l.current.state, 'none');
  assert.equal(nextMilestoneLine({ timeZone: 'America/Los_Angeles', verified: false, milestones: [] }), '');
});

t('no Academy date is hardcoded outside the data (components read the schedule)', () => {
  for (const f of ['src/pages/fyc/[season].astro', 'src/components/fyc/FycCredentialBadge.astro', 'src/pages/dispatch.json.ts']) {
    const src = readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
    assert.doesNotMatch(src, /2027-01-21|2027-03-14|December 15, 2026|March 14, 2027/, f);
  }
});

t('fyc.json schedule sources: kind is official or secondary, and verified needs an official source', () => {
  for (const season of fyc.seasons) {
    const sch = season.schedule;
    if (!sch) continue;
    for (const s of sch.sources ?? []) assert.ok(['official', 'secondary'].includes(s.kind), `${season.slug}: source ${s.id} kind "${s.kind}"`);
    if (sch.verified) assert.ok((sch.sources ?? []).some((s) => s.kind === 'official'), `${season.slug}: verified with no official source`);
  }
});

/* The season tracker (buildSeasonTimeline): generic, verified dates only. */
const byKey = (tl, k) => tl.steps.find((s) => s.key === k);

t('tracker, voting open: phase open, the stage is current and red, shortlists next', () => {
  const tl = buildSeasonTimeline(schedule, la('2026-12-10T12:00'));
  assert.equal(tl.phase, 'open');
  assert.equal(tl.headline, 'Preliminary voting');
  assert.equal(tl.headlineWhen, 'December 7–11, 2026');
  assert.equal(tl.activeKey, 'preliminary-voting');
  assert.deepEqual(tl.next, { key: 'shortlists', name: 'Shortlists', when: 'December 15, 2026' });
  assert.equal(byKey(tl, 'preliminary-voting').state, 'open');
  assert.equal(byKey(tl, 'shortlists').state, 'next');
  assert.equal(byKey(tl, 'nominations').state, 'ahead');
  assert.equal(byKey(tl, 'bp-entry-second-half').state, 'done');
  assert.equal(byKey(tl, 'bp-entry-second-half').title, fycTitle('bp-entry-second-half', true));
  assert.equal(tl.steps.filter((s) => s.state === 'next').length, 1);
  const elig = tl.steps.find((s) => s.kind === 'period');
  assert.equal(elig.state, 'open');
  assert.equal(elig.stateLabel, 'Open', 'a standing period never reads In progress');
});

t('tracker kicker follows the phase: Upcoming, Current stage, Last milestone, Season complete', () => {
  const kick = (stamp) => SEASON_PHASE_KICKER[buildSeasonTimeline(schedule, la(stamp)).phase];
  assert.equal(kick('2026-12-10T12:00'), 'Current stage');
  assert.equal(kick('2026-12-13T12:00'), 'Last milestone', 'voting closed Dec 11, shortlists Dec 15: no stage is running');
  assert.equal(kick('2030-01-01T12:00'), 'Season complete');
  const first = [...schedule.milestones].filter((m) => m.kind !== 'period').map((m) => m.start).sort()[0];
  const ahead = { ...schedule, milestones: schedule.milestones.filter((m) => m.kind !== 'period') };
  assert.equal(SEASON_PHASE_KICKER[buildSeasonTimeline(ahead, la(`${first.slice(0, 4) - 1}-01-01T12:00`)).phase], 'Upcoming');
  const src = readFileSync(new URL('../src/components/fyc/FycSeasonTracker.astro', import.meta.url), 'utf8');
  assert.ok(!/>Current stage</.test(src), 'the kicker is never a fixed string');
  assert.equal((src.match(/SEASON_PHASE_KICKER\[tl\.phase\]/g) || []).length, 2, 'server render and client refresh both use it');
});

function fycTitle(key, done) {
  const m = schedule.milestones.find((x) => x.key === key);
  return done ? m.doneLabel || m.label : m.label;
}

t('tracker, between stages: the last stage reads as done and nothing is open on the bar', () => {
  const tl = buildSeasonTimeline(schedule, la('2026-12-12T12:00'));
  assert.equal(tl.phase, 'between');
  assert.equal(tl.headline, 'Preliminary voting closed');
  assert.equal(tl.headlineWhen, 'December 11, 2026');
  assert.equal(tl.next.key, 'shortlists');
  assert.equal(tl.bar.filter((s) => s.state === 'open').length, 0);
  assert.equal(byKey(tl, 'preliminary-voting').stateLabel, 'Complete');
});

t('tracker: the bar leaves out standing periods, the full timeline keeps them, in date order', () => {
  const tl = buildSeasonTimeline(schedule, la('2026-12-10T12:00'));
  assert.ok(!tl.bar.some((s) => s.kind === 'period'));
  assert.ok(tl.steps.some((s) => s.kind === 'period'));
  assert.equal(tl.steps.length, schedule.milestones.length);
  const order = tl.steps.map((s) => schedule.milestones.find((m) => m.key === s.key).start);
  assert.deepEqual(order, [...order].sort());
});

t('tracker, before the season and after it', () => {
  const before = buildSeasonTimeline(schedule, la('2025-11-01T12:00', 7));
  assert.equal(before.phase, 'ahead');
  assert.equal(before.headline, 'Season ahead');
  assert.ok(before.steps.every((s) => s.state === 'next' || s.state === 'ahead'));
  const after = buildSeasonTimeline(schedule, la('2027-03-16T12:00', 7));
  assert.equal(after.phase, 'complete');
  assert.equal(after.next, null);
  assert.ok(after.steps.every((s) => s.state === 'done'));
  assert.equal(after.headline, fycTitle('ceremony', true));
});

t('tracker: any season shape, any zone, no award named in the code', () => {
  const emmys = {
    timeZone: 'America/New_York',
    verified: false,
    milestones: [
      { key: 'a', kind: 'voting', label: 'Round one', doneLabel: 'Round one closed', start: '2030-06-01', end: '2030-06-05' },
      { key: 'b', kind: 'ceremony', label: 'The show', start: '2030-09-01' },
    ],
  };
  const tl = buildSeasonTimeline(emmys, Date.parse('2030-06-03T16:00:00Z'));
  assert.equal(tl.phase, 'open');
  assert.equal(tl.bar.length, 2);
  assert.equal(tl.timeZoneLabel, 'Eastern Time');
  assert.equal(timeZoneLabel('America/Los_Angeles'), 'Pacific Time');
  const src = readFileSync(new URL('../src/lib/awards-schedule.ts', import.meta.url), 'utf8');
  const tracker = src.slice(src.indexOf('The season tracker'));
  assert.doesNotMatch(tracker, /Oscar|Academy|Emmy/);
});

t('tracker: an empty, missing or broken schedule renders nothing and never throws', () => {
  assert.equal(buildSeasonTimeline(null).phase, 'none');
  assert.equal(buildSeasonTimeline({ timeZone: 'America/Los_Angeles', verified: false, milestones: [{ key: 'x', label: 'x', start: 'soon' }] }).phase, 'none');
  assert.equal(buildSeasonTimeline({ timeZone: 'Not/AZone', verified: false, milestones: [] }).timeZoneLabel, 'Not/AZone');
});

t('timeline: verified clock times, three phases by kind, last stage and progress', () => {
  assert.equal(formatClock('09:00'), '9:00 AM');
  assert.equal(formatClock('17:00'), '5:00 PM');
  assert.equal(formatClock('00:30'), '12:30 AM');
  assert.equal(formatClock('12:00'), '12:00 PM');
  assert.equal(formatClock('9am'), '');
  assert.equal(timeZoneShort('America/Los_Angeles'), 'PT');
  const tz = 'America/Los_Angeles';
  assert.equal(formatMilestoneTimes({ key: 'v', kind: 'voting', label: 'v', start: '2026-12-07', end: '2026-12-11', startTime: '09:00', endTime: '17:00' }, tz), 'Opens 9:00 AM, closes 5:00 PM PT');
  assert.equal(formatMilestoneTimes({ key: 'd', kind: 'deadline', label: 'd', start: '2026-11-12', endTime: '17:00' }, tz), 'By 5:00 PM PT');
  assert.equal(formatMilestoneTimes({ key: 'c', kind: 'ceremony', label: 'c', start: '2027-03-14', startTime: '16:00' }, tz), '4:00 PM PT');
  assert.equal(formatMilestoneTimes({ key: 'a', kind: 'announcement', label: 'a', start: '2026-12-15' }, tz), '', 'a whole-day milestone shows no time');
  assert.equal(timelinePhaseOf('period'), 'entries');
  assert.equal(timelinePhaseOf('deadline'), 'entries');
  assert.equal(timelinePhaseOf('voting'), 'race');
  assert.equal(timelinePhaseOf('announcement'), 'race');
  assert.equal(timelinePhaseOf('ceremony'), 'ceremony');
  const tl = buildSeasonTimeline(schedule, la('2026-12-14T12:00'));
  // Every step carries its own times, straight from the schedule.
  for (const st of tl.steps) {
    const m = schedule.milestones.find((x) => x.key === st.key);
    assert.equal(st.time, formatMilestoneTimes(m, schedule.timeZone), st.key);
    assert.equal(st.phase, timelinePhaseOf(m.kind), st.key);
  }
  assert.equal(tl.last.key, 'preliminary-voting');
  assert.equal(tl.last.title, fycTitle('preliminary-voting', true));
  assert.equal(tl.progress.total, tl.bar.length);
  assert.equal(tl.progress.done, tl.bar.filter((s) => s.state === 'done').length);
  assert.equal(buildSeasonTimeline(schedule, la('2000-01-01T12:00')).last, null);
});

t('the browser copy drops working notes and keeps the sources', () => {
  assert.ok(schedule.verificationNote, 'fixture: the stored schedule carries a verification note');
  assert.ok(schedule.milestones.some((m) => m.note), 'fixture: and milestone notes');
  const pub = publicSchedule(schedule);
  const json = JSON.stringify(pub);
  assert.ok(!('verificationNote' in pub));
  assert.ok(pub.milestones.every((m) => !('note' in m)));
  assert.ok(!json.includes(schedule.verificationNote.slice(0, 40)));
  assert.deepEqual(pub.sources, schedule.sources, 'source attribution is preserved');
  assert.equal(pub.milestones.length, schedule.milestones.length);
  // Same timeline from either copy: the notes never fed it.
  const at = new Date('2026-12-14T20:00:00Z');
  assert.deepEqual(buildSeasonTimeline(pub, at), buildSeasonTimeline(schedule, at));
  assert.equal(publicSchedule(null), null);
  const tracker = readFileSync(new URL('../src/components/fyc/FycSeasonTracker.astro', import.meta.url), 'utf8');
  assert.match(tracker, /data-tracker-schedule set:html=\{JSON\.stringify\(publicSchedule\(schedule\)\)\}/);
});

console.log(`awards-schedule: ${n} passed`);
