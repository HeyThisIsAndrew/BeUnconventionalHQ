/**
 * Local Instagram preparation, drawn for real in Chrome
 * (scripts/instagram-prepare.mjs, scripts/instagram-image.mjs). Needs the
 * build for one check only: that the stories offered are the feed's own.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { MIN_HEADLINE, openRenderer } from './instagram-image.mjs';
import { INSTAGRAM_CARD_SIZES as SIZES } from '../src/lib/instagram-card.ts';
import { loadStore, prepareStory, storiesFrom } from './instagram-prepare.mjs';

const ROOT = new URL('../', import.meta.url);

/** Grey art with a different colour along each edge, so a crop cannot hide. */
async function edged(width, height) {
  const t = 24;
  const bar = (w, h, background) => sharp({ create: { width: w, height: h, channels: 3, background } }).png().toBuffer();
  return sharp({ create: { width, height, channels: 3, background: '#808080' } }).composite([
    { input: await bar(width, t, '#00ff00'), left: 0, top: 0 },
    { input: await bar(width, t, '#0000ff'), left: 0, top: height - t },
    { input: await bar(t, height, '#ffff00'), left: 0, top: 0 },
    { input: await bar(t, height, '#00ffff'), left: width - t, top: 0 },
  ]).png().toBuffer();
}

/** How many pixels of the JPEG are (nearly) this pure colour. */
async function count(jpeg, [r, g, b]) {
  const { data, info } = await sharp(jpeg).raw().toBuffer({ resolveWithObject: true });
  let n = 0;
  for (let i = 0; i < data.length; i += info.channels) {
    if (Math.abs(data[i] - r) < 24 && Math.abs(data[i + 1] - g) < 24 && Math.abs(data[i + 2] - b) < 24) n++;
  }
  return n;
}

test('the stories offered are exactly what /dispatch.json serves', () => {
  const feed = JSON.parse(readFileSync(new URL('dist/client/dispatch.json', ROOT), 'utf8')).items;
  const keys = ['guid', 'kind', 'title', 'link', 'summary', 'pubDate', 'categories', 'imageUrl', 'workTitle', 'hashtags', 'noSocial'];
  const pick = (item) => Object.fromEntries(keys.map((k) => [k, item[k]]));
  assert.deepEqual(storiesFrom(loadStore()).map((s) => pick(s.item)), feed.map(pick));
});

test('every shape of art is whole at both sizes, with short, split and long headlines', async (t) => {
  const renderer = await openRenderer();
  t.after(() => renderer.close());
  const long = 'Infinity Vision: Why Marvel and Disney\u2019s Premium Label Backfired on Avengers: Doomsday and What Every Studio Should Learn';
  for (const ratio of Object.keys(SIZES)) {
    for (const [width, height, kind, title] of [
      [1600, 900, 'video', 'Dune: The Experience | Every Room in Los Angeles'],
      [1600, 900, 'article', long],
      [2048, 759, 'article', 'Dune: Part Three'],
      [900, 900, 'video', long],
      [600, 1100, 'article', 'Michael Review | I Wish I Had Seen This in IMAX'],
    ]) {
      const what = `${ratio} ${width}x${height}`;
      const { jpeg, layout } = await renderer.render({ kind, title, categories: ['Review', 'Film'] }, await edged(width, height), ratio);
      const meta = await sharp(jpeg).metadata();
      assert.deepEqual([meta.format, meta.width, meta.height], ['jpeg', SIZES[ratio].width, SIZES[ratio].height], what);
      assert.equal(layout.side, ratio === '5:4' && width / height < 1.5, what);
      assert.equal(layout.fit, 'contain');
      assert.ok(layout.art.width <= layout.frame.width + 0.01 && layout.art.height <= layout.frame.height + 0.01, what);
      assert.ok(Math.abs(layout.art.width / layout.art.height - width / height) < 0.005, `${what}: stretched`);
      assert.ok(layout.size >= MIN_HEADLINE, what);
      for (const edge of [[0, 255, 0], [0, 0, 255], [255, 255, 0], [0, 255, 255]]) {
        assert.ok(await count(jpeg, edge) > 500, `${what}: an edge of the picture is missing (${edge})`);
      }
    }
  }
});

test('a headline that cannot be read stops with what to do, and so does a wrong size or kind', async (t) => {
  const renderer = await openRenderer();
  t.after(() => renderer.close());
  const art = await edged(1600, 900);
  const film = { kind: 'article', categories: ['Film'] };
  await assert.rejects(renderer.render({ ...film, title: 'Z'.repeat(160) }, art, '4:5'), /too long to read at 4:5.*--title/, 'one unbreakable word: width');
  await assert.rejects(renderer.render({ ...film, title: 'many words '.repeat(60) }, art, '5:4'), /too long to read at 5:4.*--ratio 4:5/, 'too many lines: height');
  await assert.rejects(renderer.render({ ...film, title: 'Fine' }, art, '1:1'), /Choose 4:5 or 5:4/);
  await assert.rejects(renderer.render({ kind: 'short', title: 'Fine' }, art, '4:5'), /article or a video/);
});

test('one image is selected; an override replaces it, and leaving the override off restores it', async (t) => {
  const out = await mkdtemp(join(tmpdir(), 'hq-instagram-'));
  t.after(() => rm(out, { recursive: true, force: true }));
  const live = () => {
    const hash = createHash('sha256');
    for (const dir of ['public/dispatch/instagram/', 'public/dispatch/images/']) {
      for (const f of readdirSync(new URL(dir, ROOT)).sort()) hash.update(f).update(readFileSync(new URL(dir + f, ROOT)));
    }
    for (const f of ['instagram-images', 'dispatch-images', 'articles', 'videos']) hash.update(readFileSync(new URL(`src/data/${f}.json`, ROOT)));
    return hash.digest('hex');
  };
  const before = live();
  const story = storiesFrom(loadStore()).find((s) => s.item.kind === 'video' && !s.refused && s.art)
    ?? { id: 'x', item: { kind: 'video', guid: 'https://www.youtube.com/watch?v=x', link: 'https://www.youtube.com/watch?v=x', title: 'A test', summary: '', categories: ['Video', 'Film'], pubDate: new Date().toISOString() } };
  const art = await edged(1600, 900);
  const names = async () => (await readdir(out)).map((f) => f.replace(`video-${story.id}`, '')).sort();

  const first = await prepareStory(story, { out, art });
  assert.deepEqual(await names(), ['-4x5.jpg', '-5x4.jpg', '.draft.json']);
  assert.deepEqual([first.draft.recommended, first.draft.ratio], ['5:4', '5:4']);
  assert.equal(typeof first.draft.image, 'string');
  assert.deepEqual(JSON.parse(await readFile(first.draftFile, 'utf8')), first.draft);

  const overridden = await prepareStory(story, { out, art, ratio: '4:5' });
  assert.deepEqual(await names(), ['-4x5.jpg', '.draft.json'], 'the size not drawn is not left behind looking current');
  assert.deepEqual([overridden.draft.recommended, overridden.draft.ratio], ['5:4', '4:5']);
  assert.equal((await sharp(overridden.draft.image).metadata()).width, 1080);

  const reset = await prepareStory(story, { out, art });
  assert.deepEqual(reset.draft, first.draft);

  // A phone photo stored 900x600 but turned by its EXIF flag is SEEN as 600x900.
  const turned = await sharp(await edged(900, 600)).withMetadata({ orientation: 6 }).jpeg().toBuffer();
  const replaced = await prepareStory(story, { out, art: turned, title: 'New words | For the picture' });
  assert.deepEqual([replaced.draft.recommended, replaced.draft.ratio], ['4:5', '4:5'], 'the replacement picture decides');
  assert.equal(replaced.draft.caption, first.draft.caption, '--title changes the picture, never the caption');

  // A failure leaves the last good draft exactly as it was.
  const kept = await readFile(replaced.draftFile, 'utf8');
  await assert.rejects(prepareStory(story, { out, art, title: 'Z'.repeat(200) }), /too long/);
  await assert.rejects(prepareStory(story, { out, art: join(out, 'missing.jpg') }), /Could not read the picture/);
  assert.equal(await readFile(replaced.draftFile, 'utf8'), kept);

  assert.equal(live(), before, 'the live cards, pictures, manifests and stores are untouched');
});
