/**
 * THE HQ DISPATCH archive (src/lib/dispatch-archive.ts).
 * Run: node scripts/dispatch-archive.test.mjs
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import { archiveProblems, publicArchive } from '../src/lib/dispatch-archive.ts';

const sent = (id, sentAt, extra = {}) => ({ id, status: 'sent', sentAt, kitBroadcastId: 1, subject: 's', ...extra });

test('public archive lists sent issues only, never drafts, tests or aborted sends', () => {
  const years = publicArchive([
    sent('2027-W01', '2027-01-07T15:00:00-08:00'),
    { id: '2027-W02', status: 'draft' },
    { id: '2027-W02', status: 'test', sentAt: '2027-01-12T10:00:00-08:00' },
    { id: '2027-W03', status: 'aborted', sentAt: '2027-01-21T10:00:00-08:00' },
  ]);
  assert.equal(years.length, 1);
  assert.deepEqual(years[0].issues.map((i) => i.id), ['2027-W01']);
  assert.equal(years[0].issues[0].label, '2027 | WEEK 01');
});

test('grouped by ISO year, newest first; ISO year is not the calendar year', () => {
  const years = publicArchive([
    sent('2026-W53', '2027-01-02T09:00:00-08:00'),
    sent('2027-W02', '2027-01-14T09:00:00-08:00'),
    sent('2027-W01', '2027-01-07T09:00:00-08:00'),
  ]);
  assert.deepEqual(years.map((y) => y.year), [2027, 2026]);
  assert.deepEqual(years[0].issues.map((i) => i.id), ['2027-W02', '2027-W01']);
  assert.equal(years[1].issues[0].label, '2026 | WEEK 53');
});

test('week is read in Los Angeles: Sunday night LA is still the old week', () => {
  // 2027-01-11T05:00Z is Sunday 2027-01-10 21:00 in LA, the end of W01.
  const [y] = publicArchive([sent('2027-W01', '2027-01-11T05:00:00Z')]);
  assert.equal(y.issues[0].id, '2027-W01');
  assert.deepEqual(archiveProblems([sent('2027-W01', '2027-01-11T05:00:00Z')]), []);
});

test('problems: wrong week, missing sentAt, two sends in one week, bad ids', () => {
  assert.match(archiveProblems([sent('2027-W02', '2027-01-07T09:00:00-08:00')]).join(), /falls in 2027-W01/);
  assert.match(archiveProblems([{ id: '2027-W01', status: 'sent' }]).join(), /needs sentAt/);
  assert.match(archiveProblems([sent('2027-W01', '2027-01-05T09:00:00-08:00'), sent('2027-W01', '2027-01-08T09:00:00-08:00')]).join(), /2 sent issues/);
  assert.match(archiveProblems([sent('Issue 1', '2027-01-05T09:00:00-08:00')]).join(), /must look like/);
});

test('src/data/dispatch-archive.json is valid (empty until the first send)', () => {
  const data = JSON.parse(fs.readFileSync(new URL('../src/data/dispatch-archive.json', import.meta.url), 'utf8'));
  assert.ok(Array.isArray(data.issues));
  assert.deepEqual(archiveProblems(data.issues), []);
});
