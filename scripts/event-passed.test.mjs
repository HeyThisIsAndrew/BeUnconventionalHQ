// Owner brief P10: an article written before its event ended says so once
// the event is over. node scripts/event-passed.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { eventPassedNote } from '../src/lib/event-passed.ts';

const tga = { title: 'The Game Awards', slug: { current: 'the-game-awards-2026' }, startDate: '2026-12-10', endDate: '2026-12-10', venue: { city: 'Los Angeles' } };
const after = new Date('2026-12-17T20:00:00Z');

test('a piece published before a finished event gets a dated note to the event page', () => {
  const n = eventPassedNote('2026-11-20T17:00:00Z', tga, after);
  assert.deepEqual(n, { eventName: 'The Game Awards', dates: 'Dec 10, 2026', href: '/events/the-game-awards-2026' });
});

test('no note while the event is still ahead or under way', () => {
  assert.equal(eventPassedNote('2026-11-20T17:00:00Z', tga, new Date('2026-12-01T12:00:00Z')), null);
});

test('no note on a piece published after the event (a recap), or with no event', () => {
  assert.equal(eventPassedNote('2026-12-12T17:00:00Z', tga, after), null);
  assert.equal(eventPassedNote('2026-11-20T17:00:00Z', null, after), null);
});

test('the publish day is read in Los Angeles time, not UTC', () => {
  // 02:00 UTC on Dec 11 is still Dec 10 in Los Angeles: published ON the day.
  assert.ok(eventPassedNote('2026-12-11T02:00:00Z', tga, after));
});
