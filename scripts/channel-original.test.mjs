/**
 * Channel originals never go to social (owner's rule, 2026-12).
 * src/lib/channel-original.ts decides from the video's YouTube tags,
 * /dispatch.json carries `noSocial: true`, and social-blast-worker/blast.mjs
 * records the story as skipped without posting. The Worker half is guarded
 * in scripts/social-blast.test.mjs; this file guards the site half.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { isChannelOriginal, CHANNEL_ORIGINAL_TAGS } from '../src/lib/channel-original.ts';
import { videoEntry, articleEntry, dispatchJsonItem } from '../src/lib/dispatch-feed.ts';

const SITE = 'https://beunconventionalhq.com';
const video = (over = {}) => ({
  title: 'A Video',
  link: 'https://www.youtube.com/watch?v=abcdefghijk',
  youtubeId: 'abcdefghijk',
  publishedAt: '2026-09-12T12:00:00.000Z',
  description: 'What it covers.',
  thumbnail: 'https://i.ytimg.com/vi/abcdefghijk/maxresdefault.jpg',
  category: 'Film',
  ...over,
});

test('the marker tags, in any case or spacing', () => {
  assert.deepEqual([...CHANNEL_ORIGINAL_TAGS], ['channel vlog', 'channel update']);
  for (const tag of ['channel vlog', 'Channel Vlog', 'channel-vlog', 'channelvlog', 'CHANNEL UPDATE']) {
    assert.equal(isChannelOriginal(['film', tag]), true, tag);
  }
});

test('coverage tags are never a marker', () => {
  // 33 coverage videos carry the channel's own name; a film's BTS featurette
  // coverage would carry "behind the scenes".
  for (const tags of [['BE Unconventional HQ'], ['behind the scenes', 'BTS'], ['vlog', 'side quest'], ['channel'], []]) {
    assert.equal(isChannelOriginal(tags), false, tags.join(','));
  }
  assert.equal(isChannelOriginal(undefined), false);
  assert.equal(isChannelOriginal(null), false);
});

test('/dispatch.json marks a channel original noSocial, and only it', () => {
  const original = videoEntry(video({ youtubeTags: ['BE Unconventional HQ', 'side quest', 'channel vlog'] }));
  assert.equal(dispatchJsonItem(original, 'x').noSocial, true);

  const coverage = dispatchJsonItem(videoEntry(video({ youtubeTags: ['BE Unconventional HQ', 'Green Lantern'] })), 'x');
  assert.equal('noSocial' in coverage, false, 'coverage items carry no field at all');
});

test('the first channel original in the store is marked', () => {
  const store = JSON.parse(readFileSync(new URL('../src/data/videos.json', import.meta.url), 'utf8'));
  const doc = store.find((d) => d.youtubeId === 'yVA4_YMuFgI');
  if (!doc) return; // retired from the store; nothing to check
  assert.equal(isChannelOriginal(doc.youtubeTags), true);
  assert.deepEqual(doc.hubs, [], 'a channel original belongs to no brand hub');
});
