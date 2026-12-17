// Offline guard for src/lib/article-dates.ts (owner brief P2, 2026-12-17).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { toPublishZoneIso, formatPublishDate, visibleUpdateDate } from '../src/lib/article-dates.ts';

test('metadata names the same day as the byline (Los Angeles time)', () => {
  // The State of DC Studios Under Skydance: 03:03Z on the 15th is the 14th in LA.
  assert.equal(toPublishZoneIso('2026-12-15T03:03:55.783Z'), '2026-12-14T19:03:55-08:00');
  assert.equal(formatPublishDate('2026-12-15T03:03:55.783Z'), 'December 14, 2026');
  // Daylight time keeps its own offset.
  assert.equal(toPublishZoneIso('2026-10-28T02:47:02.493Z'), '2026-10-27T19:47:02-07:00');
  assert.equal(Date.parse(toPublishZoneIso('2026-10-28T02:47:02.493Z')), Date.parse('2026-10-28T02:47:02Z'));
});

test('"Updated" shows only for a real edit a day or more later', () => {
  const godzilla = { isoDate: '2026-10-30T03:20:00Z', lastUpdated: '2026-11-11T22:49:00Z' };
  const sameDay = { isoDate: '2026-12-15T03:03:00Z', lastUpdated: '2026-12-15T04:01:00Z' };
  const bulk = [1, 2, 3].map((i) => ({ isoDate: `2026-08-0${i}T00:00:00Z`, lastUpdated: '2026-09-24T16:20:11Z' }));
  const all = [godzilla, sameDay, ...bulk];
  assert.equal(visibleUpdateDate(godzilla, all), godzilla.lastUpdated);
  assert.equal(visibleUpdateDate(sameDay, all), null);
  assert.equal(visibleUpdateDate(bulk[0], all), null, 'a sync-wide restamp is not an edit');
  assert.equal(visibleUpdateDate({ isoDate: '2026-01-01T00:00:00Z' }, all), null);
});

test('a card date is short, Los Angeles time, and never parses a bare date', async () => {
  const { cardDate } = await import('../src/lib/article-dates.ts');
  assert.deepEqual(cardDate({ isoDate: '2026-12-15T03:03:55.783Z' }), { label: 'Dec 14, 2026', datetime: '2026-12-14T19:03:55-08:00' });
  assert.equal(cardDate({ publishedAt: '2026-07-10T01:31:16Z' }).label, 'Jul 9, 2026');
  assert.deepEqual(cardDate({ date: 'September 4, 2026' }), { label: 'Sep 4, 2026', datetime: '2026-09-04' });
  assert.equal(cardDate({}), null);
});
