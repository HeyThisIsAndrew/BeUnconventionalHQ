/**
 * Versioned YouTube thumbnails (src/lib/thumbnail-version.ts). Every cache
 * keeps a thumbnail for a year, so a re-uploaded thumbnail must be a NEW URL:
 * the sync stores i.ytimg.com's ETag (the upload time) as thumbnailVersion,
 * and every address the site writes carries it.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import {
  parseThumbnailEtag, versionedThumbnail, thumbnailVersionOf, fetchThumbnailVersion, fetchThumbnailVersions,
} from '../src/lib/thumbnail-version.ts';
import { mapSanityVideo } from '../src/lib/videos.ts';
import { getCardImageSources, youtubeFallbackSrc } from '../src/lib/card-images.ts';
import { firstPartyHeroSrcset } from '../src/lib/homepage-feed.ts';
import { heroArtUpstream, heroArtFallback, parseHeroArtParams } from '../src/lib/hero-art.ts';
import { planVideoSync } from './sync-youtube.mjs';

const ID = 'yVA4_YMuFgI';
const MAXRES = `https://i.ytimg.com/vi/${ID}/maxresdefault.jpg`;

test('the ETag is the version: digits only, quoted or weak', () => {
  assert.equal(parseThumbnailEtag('"1797019776"'), '1797019776');
  assert.equal(parseThumbnailEtag('W/"1797019776"'), '1797019776');
  assert.equal(parseThumbnailEtag('"abc"'), '');
  assert.equal(parseThumbnailEtag(null), '');
});

test('versionedThumbnail: YouTube\'s own ?v=<hex>, i.ytimg.com only', () => {
  // 1797019776 is 0x6b1c5880. A DECIMAL v= is a 404 on i.ytimg.com (measured).
  assert.equal(versionedThumbnail(MAXRES, '1797019776'), `${MAXRES}?v=6b1c5880`);
  // YouTube itself sometimes hands back a ?v=<hex>; ours replaces it.
  assert.equal(versionedThumbnail(`${MAXRES}?v=6b053603`, '1797019776'), `${MAXRES}?v=6b1c5880`);
  assert.equal(versionedThumbnail(MAXRES, ''), MAXRES, 'no version, no change');
  assert.equal(versionedThumbnail(MAXRES, 'x1'), MAXRES);
  assert.equal(versionedThumbnail('https://example.com/a.jpg', '1'), 'https://example.com/a.jpg');
  assert.equal(thumbnailVersionOf(`${MAXRES}?v=6b1c5880`), '6b1c5880');
});

test('a mapped video carries its version into every card URL, the fallback included', () => {
  const v = mapSanityVideo({ youtubeId: ID, title: 'T', thumbnailUrl: MAXRES, thumbnailVersion: '1797019776' });
  assert.equal(v.thumbnail, `${MAXRES}?v=6b1c5880`);
  const { src, srcset } = getCardImageSources(v.thumbnail);
  assert.equal(src, `https://i.ytimg.com/vi/${ID}/hqdefault.jpg?v=6b1c5880`, 'the safe floor is versioned too');
  for (const candidate of srcset.split(', ')) assert.match(candidate, /6b1c5880/, candidate);
  // The recovery still finds the risky rendition and steps down, version kept.
  const wsrv = srcset.split(', ')[0].split(' ')[0];
  assert.equal(youtubeFallbackSrc(wsrv), `https://i.ytimg.com/vi/${ID}/hqdefault.jpg?v=6b1c5880`);
  // No version stored: exactly the URL it always was.
  assert.equal(mapSanityVideo({ youtubeId: ID, title: 'T', thumbnailUrl: MAXRES }).thumbnail, MAXRES);
});

test('the homepage hero art moves the version into its own path, and the route asks wsrv for it', () => {
  const { srcset } = getCardImageSources(`${MAXRES}?v=6b1c5880`);
  const hero = firstPartyHeroSrcset(srcset);
  assert.match(hero, /\/img\/yt\/yVA4_YMuFgI\/240-6b1c5880\.webp 240w/);
  assert.match(hero, /\/img\/yt\/yVA4_YMuFgI\/800-6b1c5880\.webp 800w/);
  const parsed = parseHeroArtParams(ID, '800-6b1c5880.webp');
  assert.equal(heroArtUpstream(parsed.id, parsed.width, parsed.version),
    `https://wsrv.nl/?url=i.ytimg.com%2Fvi%2F${ID}%2Fmaxresdefault.jpg%3Fv%3D6b1c5880&w=800&output=webp&q=85&we`);
  assert.equal(heroArtFallback(ID, '6b1c5880'), `https://i.ytimg.com/vi_webp/${ID}/maxresdefault.webp?v=6b1c5880`);
  // Unversioned: byte-for-byte the old paths, so nothing else moves.
  assert.match(firstPartyHeroSrcset(getCardImageSources(MAXRES).srcset), /\/img\/yt\/yVA4_YMuFgI\/800\.webp 800w/);
});

test('fetchThumbnailVersion: maxres first, hqdefault when maxres is missing, "" when neither answers', async () => {
  const seen = [];
  const fake = (table) => async (url, init) => {
    seen.push([init?.method, url]);
    const etag = table[url.split('/').pop()];
    return { ok: Boolean(etag), headers: { get: (h) => (h === 'etag' ? etag ?? null : null) } };
  };
  assert.equal(await fetchThumbnailVersion(ID, fake({ 'maxresdefault.jpg': '"42"' })), '42');
  assert.equal(seen[0][0], 'HEAD', 'a HEAD, never the image body');
  assert.equal(await fetchThumbnailVersion(ID, fake({ 'hqdefault.jpg': '"43"' })), '43');
  assert.equal(await fetchThumbnailVersion(ID, fake({})), '');
  assert.equal(await fetchThumbnailVersion(ID, async () => { throw new Error('offline'); }), '');
  const many = await fetchThumbnailVersions(['a', 'b', 'c'], async (url) => ({
    ok: !url.includes('/b/'), headers: { get: () => '"7"' },
  }));
  assert.deepEqual([...many], [['a', '7'], ['c', '7']], 'one that could not be read is absent');
});

test('the sync keeps the stored version when this run could not read one', () => {
  const video = { id: ID, title: 'T', tags: [], thumbnail: MAXRES };
  const match = { topicIds: [], hubIds: [], requiresReview: true };
  assert.equal(planVideoSync({ ...video, thumbnailVersion: '99' }, match, { thumbnailVersion: '1' }).thumbnailVersion, '99');
  assert.equal(planVideoSync(video, match, { thumbnailVersion: '1' }).thumbnailVersion, '1', 'a failed HEAD never flips the URL');
  assert.equal(planVideoSync(video, match, undefined).thumbnailVersion, '');
});

test('the store carries versions (the sync is reading them)', () => {
  const store = JSON.parse(readFileSync(new URL('../src/data/videos.json', import.meta.url), 'utf8'));
  const youtube = store.filter((d) => d.youtubeId && ['video', 'short', 'live'].includes(d._type));
  const versioned = youtube.filter((d) => /^\d+$/.test(d.thumbnailVersion ?? ''));
  assert.ok(versioned.length >= youtube.length * 0.9, `${versioned.length}/${youtube.length} versioned`);
});

test('every versioned address the site writes is one i.ytimg.com accepts: lowercase hex, never decimal', () => {
  const store = JSON.parse(readFileSync(new URL('../src/data/videos.json', import.meta.url), 'utf8'));
  for (const doc of store.filter((d) => d.thumbnailVersion)) {
    const v = mapSanityVideo(doc);
    if (!v) continue;
    const hex = thumbnailVersionOf(v.thumbnail);
    assert.match(hex, /^[0-9a-f]{1,8}$/, `${doc.youtubeId}: ${v.thumbnail}`);
    assert.equal(parseInt(hex, 16), Number(doc.thumbnailVersion));
  }
});
