// Offline tests for src/lib/awards-schedule.ts (the /fyc ledger and the
// newsletter's next milestone). Run: node scripts/awards-schedule.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  zonedStamp, milestoneSpan, scheduleState, buildLedger, formatMilestoneDates, nextMilestoneLine,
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

console.log(`awards-schedule: ${n} passed`);
