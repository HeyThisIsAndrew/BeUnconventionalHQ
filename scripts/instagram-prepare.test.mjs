/**
 * Local Instagram preparation (scripts/instagram-prepare.mjs): the rules, no
 * browser and no network. The drawing is scripts/e2e-instagram-prepare.test.mjs.
 *
 *   1. The size recommended, the ONE selected, and what an override draws.
 *   2. Only a story HQ's own social feed would carry can be prepared.
 *   3. The caption is the real engine's, written with every door shut.
 *   4. Nothing live imports any of it.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { captionFor, findStory, loadStore, prepareStory, ratioPlan, storiesFrom } from './instagram-prepare.mjs';
import { isSideBySide, postHeadline } from './instagram-post-image.mjs';

const wide = { width: 1600, height: 900 };
const square = { width: 800, height: 800 };
const tall = { width: 800, height: 1200 };

test('articles are recommended 3:4, a video 4:3 only when its art is wider than tall', () => {
  for (const [kind, art, recommended] of [
    ['article', wide, '3:4'], ['article', square, '3:4'], ['article', tall, '3:4'],
    ['video', wide, '4:3'], ['video', square, '3:4'], ['video', tall, '3:4'],
  ]) {
    const plan = ratioPlan(kind, art);
    assert.deepEqual(plan, { recommended, selected: recommended, render: ['3:4', '4:3'] }, `${kind} ${art.width}x${art.height}`);
    assert.deepEqual(ratioPlan(kind, art, 'both'), plan, 'both is the default, and the way back to it');
    assert.deepEqual(ratioPlan(kind, art, 'auto'), { recommended, selected: recommended, render: [recommended] });
    for (const ratio of ['3:4', '4:3']) {
      assert.deepEqual(ratioPlan(kind, art, ratio), { recommended, selected: ratio, render: [ratio] });
    }
  }
  for (const bad of ['1:1', '4:5', '', 'toString']) assert.throws(() => ratioPlan('video', wide, bad), /Choose --ratio/);
});

test('art sits beside the headline only on a landscape canvas, and only when it is not wide', () => {
  for (const art of [wide, square, tall]) assert.equal(isSideBySide('3:4', art), false);
  assert.equal(isSideBySide('4:3', wide), false);
  assert.equal(isSideBySide('4:3', square), true);
  assert.equal(isSideBySide('4:3', tall), true);
});

test('a headline splits only at a spaced bar, and an empty one stops', () => {
  assert.deepEqual(postHeadline('  A|B:   Coffee & Code '), { main: 'A|B: Coffee & Code', sub: '' });
  assert.deepEqual(postHeadline('Dune | Part 1 | Tools'), { main: 'Dune', sub: 'Part 1 | Tools' });
  for (const title of ['', '   ', undefined]) assert.throws(() => postHeadline(title), /no headline/);
});

/* A made-up store: one of everything the feed takes or leaves out. */
const NOW = Date.parse('2027-01-02T00:00:00Z');
const day = '2027-01-01T00:00:00Z';
const video = (youtubeId, extra = {}) => ({
  _type: 'video', _id: youtubeId, youtubeId, title: `Video ${youtubeId}`, publishedAt: day,
  contentStatus: 'published', thumbnail: `https://i.ytimg.com/vi/${youtubeId}/maxresdefault.jpg`, youtubeTags: [], ...extra,
});
const article = (slug, extra = {}) => ({
  slug, title: `Article ${slug}`, isoDate: day, hasBody: true, excerpt: 'A standfirst.', tags: [], category: 'Film', ...extra,
});
const store = {
  articles: [article('good-read'), article('no-body', { hasBody: false }), article('tomorrow', { isoDate: '2027-01-09T00:00:00Z' })],
  docs: [
    video('aaaaaaaaaaa'), video('bbbbbbbbbbb', { isShort: true }), video('ccccccccccc', { isLive: true }),
    video('ddddddddddd', { contentStatus: 'review' }), video('eeeeeeeeeee', { youtubeTags: ['Channel Vlog'] }),
  ],
  renditions: {},
  pictures: {},
};

test('only what HQ would post can be prepared: no Short, stream, draft, vlog, stub or future story', async () => {
  const stories = storiesFrom(store, NOW);
  assert.deepEqual(stories.filter((s) => !s.refused).map((s) => s.id).sort(), ['aaaaaaaaaaa', 'good-read']);
  for (const id of ['good-read', 'aaaaaaaaaaa']) assert.equal(findStory(stories, id).id, id);
  assert.equal(findStory(stories, 'https://beunconventionalhq.com/intel/good-read').id, 'good-read', 'the full link works too');
  for (const id of ['bbbbbbbbbbb', 'ccccccccccc', 'ddddddddddd', 'no-body', 'nonsense']) {
    assert.throws(() => findStory(stories, id), /not in HQ's social feed/, id);
  }
  assert.throws(() => findStory(stories, 'eeeeeeeeeee'), /channel original/);
  assert.throws(() => findStory(stories, 'tomorrow'), /not published yet/);
  await assert.rejects(prepareStory(findStory(stories, 'good-read'), {}), /--art FILE/, 'no certain picture: ask, never guess');
});

test('a picture is used only when the copy on disk is certain to be the whole original', () => {
  const real = loadStore();
  const composed = Object.values(real.pictures)[0].src;
  const withImage = (image) => storiesFrom({
    ...store, articles: [article('a', { image })], docs: [], pictures: { [image]: { src: composed } },
  }, NOW)[0].art;
  assert.ok(withImage('https://cdn.test/x_1920x1080.jpeg')?.endsWith(composed), '16:9 fills its 16:9 frame: nothing was added');
  assert.equal(withImage('https://cdn.test/x_1086x1609.png'), undefined, 'tall art has blurred sides baked into that copy');
  assert.equal(withImage('https://cdn.test/unknown.jpeg'), undefined);
  for (const story of storiesFrom(real)) if (story.art) assert.ok(existsSync(story.art), story.id);
});

test('the caption is the live engine\'s own wording for that story, from an approved template', async () => {
  const templates = JSON.parse(readFileSync(new URL('../social-blast-worker/templates.json', import.meta.url), 'utf8'));
  const byId = new Map(Object.values(templates.templates).flat().map((t) => [t.id, t]));
  const old = { ...findStory(storiesFrom(store, NOW), 'good-read').item, pubDate: '2026-01-01T00:00:00.000Z' };
  const caption = await captionFor(old, NOW);
  assert.ok(caption.text.includes(old.title));
  assert.equal(byId.get(caption.template)?.approved, true);
  await assert.rejects(captionFor({ ...old, noSocial: true }, NOW), /channel original/);
});

test('drafts can never land where the site would ship them', async () => {
  const story = { ...findStory(storiesFrom(store, NOW), 'good-read'), art: 'x.jpg' };
  for (const dir of ['public/dispatch/instagram', 'src/data', 'dist']) {
    await assert.rejects(prepareStory(story, { out: new URL(`../${dir}`, import.meta.url).pathname }), /Keep drafts out/, dir);
  }
  assert.match(readFileSync(new URL('../.gitignore', import.meta.url), 'utf8'), /^\/instagram-drafts\/$/m);
});

test('nothing live knows these files exist: not the site, the Workers, the syncs or a workflow', () => {
  const root = new URL('../', import.meta.url);
  const files = ['src', 'social-blast-worker', 'dispatch-kit-worker', '.github/workflows'].flatMap((dir) =>
    readdirSync(new URL(`${dir}/`, root), { recursive: true }).map((f) => `${dir}/${f}`));
  const code = [...files, 'scripts/instagram-image.mjs', 'scripts/sync-instagram-images.mjs', 'scripts/sync-dispatch-images.mjs', 'scripts/sync-all.mjs', 'astro.config.mjs']
    .filter((f) => /\.(mjs|js|ts|tsx|astro|ya?ml)$/.test(f) && !f.includes('node_modules'));
  assert.ok(code.length > 100);
  for (const file of code) {
    assert.doesNotMatch(readFileSync(new URL(file, root), 'utf8'), /instagram-(prepare|post-image|drafts)|preview:instagram/, file);
  }
});
