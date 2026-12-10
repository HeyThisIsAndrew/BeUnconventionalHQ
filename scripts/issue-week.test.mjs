// Offline tests for src/lib/issue-week.ts (THE HQ DISPATCH's "2027 | WEEK 01").
// Run: node scripts/issue-week.test.mjs
import assert from 'node:assert/strict';
import { isoWeekOf, isoWeeksInYear, isoWeekStart, issueWeek, zonedYmd } from '../src/lib/issue-week.ts';

let n = 0;
const t = (name, fn) => { try { fn(); } catch (e) { e.message = `${name}: ${e.message}`; throw e; } n++; };

t('the first issue: Monday January 4, 2027 is 2027 | WEEK 01, running to January 10', () => {
  const w = issueWeek('2027-01-04');
  assert.equal(w.label, '2027 | WEEK 01');
  assert.equal(w.weekId, '2027-W01');
  assert.equal(w.start, '2027-01-04');
  assert.equal(w.end, '2027-01-10');
  assert.equal(issueWeek('2027-01-10').label, '2027 | WEEK 01');
});

t('2026 has 53 ISO weeks: December 28, 2026 to January 3, 2027 is 2026 | WEEK 53', () => {
  assert.equal(isoWeeksInYear(2026), 53);
  for (const d of ['2026-12-28', '2026-12-31', '2027-01-01', '2027-01-03']) {
    assert.equal(issueWeek(d).label, '2026 | WEEK 53', d);
  }
});

t('the ISO week-year, not the calendar year, labels a week that crosses New Year', () => {
  assert.deepEqual(isoWeekOf('2027-12-31'), { year: 2027, week: 52 });
  assert.equal(issueWeek('2028-01-02').label, '2027 | WEEK 52'); // Sunday
  assert.equal(issueWeek('2028-01-03').label, '2028 | WEEK 01'); // Monday
  assert.deepEqual(isoWeekOf('2024-12-30'), { year: 2025, week: 1 }); // a Monday in December that is next year's week 1
});

t('52- and 53-week years, leap years', () => {
  assert.equal(isoWeeksInYear(2027), 52);
  assert.equal(isoWeeksInYear(2020), 53); // leap year starting Wednesday
  assert.equal(isoWeeksInYear(2032), 53); // leap year starting Thursday
  assert.equal(isoWeeksInYear(2028), 52); // leap year starting Saturday
  assert.equal(issueWeek('2028-02-29').label, '2028 | WEEK 09');
});

t('Monday starts the week', () => {
  assert.equal(issueWeek('2027-01-17').week, 2); // Sunday stays in week 2
  assert.equal(issueWeek('2027-01-18').week, 3); // Monday starts week 3
  assert.equal(isoWeekStart(2027, 3), '2027-01-18');
});

t('an instant is read in Los Angeles: Monday 07:30 UTC is still Sunday there', () => {
  assert.equal(zonedYmd(Date.parse('2027-01-04T07:30:00Z')), '2027-01-03');
  assert.equal(issueWeek(Date.parse('2027-01-04T07:30:00Z')).label, '2026 | WEEK 53');
  assert.equal(issueWeek(Date.parse('2027-01-04T08:30:00Z')).label, '2027 | WEEK 01');
  // Thursday 16:00 UTC, the Kit Worker's cron, in PDT and PST.
  assert.equal(issueWeek(Date.parse('2027-01-07T16:00:00Z')).label, '2027 | WEEK 01');
  assert.equal(issueWeek(Date.parse('2027-07-08T16:00:00Z')).label, '2027 | WEEK 27');
});

t('it labels weeks, not sends: a skipped week leaves a gap, nothing is renumbered', () => {
  const sent = ['2027-01-07', '2027-01-14', '2027-01-28'].map((d) => issueWeek(d).week);
  assert.deepEqual(sent, [1, 2, 4]);
});

t('rescheduling moves the label with the publication date', () => {
  assert.equal(issueWeek('2027-01-10').label, '2027 | WEEK 01');
  assert.equal(issueWeek('2027-01-11').label, '2027 | WEEK 02');
});

t('every day of a long run maps to a Monday-start week of 7 days', () => {
  let day = Date.UTC(2026, 0, 1);
  for (let i = 0; i < 365 * 6; i++, day += 86400000) {
    const d = new Date(day).toISOString().slice(0, 10);
    const w = issueWeek(d);
    assert.ok(w.start <= d && d <= w.end, d);
    assert.ok(w.week >= 1 && w.week <= isoWeeksInYear(w.year), d);
  }
});

t('a malformed date throws instead of guessing', () => {
  assert.throws(() => isoWeekOf('2027-1-4'));
});

console.log(`issue-week: ${n} passed`);
