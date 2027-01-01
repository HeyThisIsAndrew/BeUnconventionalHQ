/*
  ─── PREPARE ONE STORY'S INSTAGRAM IMAGE, LOCALLY ───────────────────────────

  Draws a story as 1080x1440 (3:4) and 1440x1080 (4:3), marks exactly ONE of
  them for review, and writes it with its caption to instagram-drafts/ (which
  git ignores). It is a preview for the owner's eyes:

    * it never posts, approves, queues, uploads or contacts anything. The
      social engine runs in memory with no platform live and every network
      door shut, only to write the caption it would write;
    * it never touches the live 1080x1350 cards, their manifest, the feed or
      the newsletter. Nothing live imports this file
      (scripts/instagram-prepare.test.mjs).

  Stories are the ones /dispatch.json lists, by the same selection, minus what
  the social Worker itself refuses (a channel original) and anything dated in
  the future. An older story can be prepared: this is a layout preview, and
  the Worker's 72 hour limit still decides what could ever be posted.

  Usage:
    npm run preview:instagram                                     # list
    npm run preview:instagram -- --story <slug or YouTube id>     # both sizes
    npm run preview:instagram -- --story <id> --ratio 4:3         # override
    npm run preview:instagram -- --story <id>                     # reset
  Also: --ratio auto, --art FILE, --title "Headline | Subtitle", --out DIR.
*/
import { existsSync, readFileSync } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import sharp from 'sharp';
import { currentEntries } from './sync-dispatch-images.mjs';
import { SIZES, openPostRenderer } from './instagram-post-image.mjs';
import { dispatchImageUrl, dispatchJsonItem } from '../src/lib/dispatch-feed.ts';
import { workTitleOf } from '../src/lib/work-title.ts';
import { site } from '../src/data/site.js';
import { runBlast } from '../social-blast-worker/blast.mjs';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
export const DRAFTS_DIR = path.join(ROOT, 'instagram-drafts');
const readJson = (file) => JSON.parse(readFileSync(path.join(ROOT, file), 'utf8'));

export const loadStore = () => ({
  articles: readJson('src/data/articles.json'),
  docs: readJson('src/data/videos.json'),
  renditions: readJson('src/data/article-images.json'),
  pictures: readJson('src/data/dispatch-images.json'),
});

/** An article's slug or a video's YouTube id: what --story takes. */
const idOf = (link) => new URL(link).searchParams.get('v') ?? new URL(link).pathname.split('/').pop();

/**
 * The story's whole picture, already on disk, or undefined when none is
 * certain to be whole. The composed newsletter picture is 16:9 with the art
 * fitted inside, so it only IS the art when the art was 16:9: a YouTube
 * thumbnail always is, and an upload says its size in its file name.
 */
function localArt(entry, { renditions, pictures }) {
  const source = entry.imageSource;
  if (!source) return undefined;
  const onDisk = (src) => {
    const file = src?.startsWith('/') ? path.join(ROOT, 'public', src) : undefined;
    return file && existsSync(file) ? file : undefined;
  };
  const rendition = renditions[source];
  const widest = onDisk(rendition?.srcset?.split(', ').at(-1)?.split(' ')[0]) ?? onDisk(rendition?.src);
  if (widest) return widest;
  const size = /_(\d+)x(\d+)\.\w+$/.exec(source);
  const is16x9 = entry.kind === 'video' || (size && Math.abs(size[1] / size[2] - 16 / 9) < 0.003);
  return is16x9 ? onDisk(pictures[source]?.src) : undefined;
}

/** Every story in HQ's social feed, as { id, item, art, refused }. */
export function storiesFrom(store, now = Date.now()) {
  const titles = (type) => store.docs.filter((d) => d._type === type).map((d) => d.title).filter(Boolean);
  const notAWork = {
    brands: [...titles('featuredBrand'), site.name, 'be unconventional'],
    events: titles('event'),
  };
  return currentEntries(store.articles, store.docs).map((entry) => {
    const item = {
      ...dispatchJsonItem(entry, dispatchImageUrl(entry, store.pictures, site.url)),
      workTitle: workTitleOf(entry.title, entry.tags, notAWork),
    };
    const refused = item.noSocial ? 'it is a channel original ("channel vlog" or "channel update"), which never goes to social'
      : entry.pubDate.getTime() > now ? 'it is not published yet'
        : undefined;
    return { id: idOf(entry.link), item, art: localArt(entry, store), refused };
  });
}

export function findStory(stories, wanted) {
  const story = stories.find((s) => s.id === wanted || s.item.guid === wanted);
  if (!story) {
    throw new Error(`"${wanted}" is not in HQ's social feed (its newest articles and long-form videos; never Shorts or live streams). Run npm run preview:instagram for the list.`);
  }
  if (story.refused) throw new Error(`"${story.item.title}" cannot be prepared: ${story.refused}.`);
  return story;
}

/** Which size is recommended, which ONE is selected, and which are drawn. */
export function ratioPlan(kind, { width, height }, ratio = 'both') {
  const recommended = kind === 'video' && width > height ? '4:3' : '3:4';
  const selected = ratio === 'both' || ratio === 'auto' ? recommended : ratio;
  if (!Object.hasOwn(SIZES, selected)) throw new Error('Choose --ratio both, auto, 3:4 or 4:3.');
  return { recommended, selected, render: ratio === 'both' ? Object.keys(SIZES) : [selected] };
}

/** The Instagram caption the real engine writes, in memory, with nothing live. */
export async function captionFor(item, now = Date.now()) {
  const memory = new Map([['seeded', { at: 0 }]]);
  const shut = () => { throw new Error('a local preview never contacts anything'); };
  const { entries } = await runBlast({
    env: { SITE_URL: site.url, LIVE_PLATFORMS: '' },
    templates: readJson('social-blast-worker/templates.json'),
    store: {
      get: async (k) => memory.get(k),
      put: async (k, v) => { memory.set(k, v); },
      delete: async (k) => { memory.delete(k); },
    },
    // Dated now, so an older story can be previewed. The store is not changed.
    fetchFeed: async () => ({ items: [{ ...item, pubDate: new Date(now).toISOString() }] }),
    now: () => now,
    publishers: new Proxy({}, { get: shut }),
    fetchImpl: shut,
    getImage: shut,
  });
  const result = entries[0]?.results.instagram;
  if (result?.status !== 'previewed') throw new Error(`No caption: ${entries[0]?.skipped ?? result?.reason ?? 'the engine skipped this story'}.`);
  return { text: result.text, template: result.templateId };
}

const isInside = (dir, parent) => {
  const rel = path.relative(parent, dir);
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
};

export async function prepareStory(story, options = {}) {
  const { item } = story;
  const out = path.resolve(options.out ?? DRAFTS_DIR);
  if (['public', 'src', 'dist'].some((dir) => isInside(out, path.join(ROOT, dir)))) {
    throw new Error('Keep drafts out of public/, src/ and dist/: files there can ship with the site.');
  }
  const art = options.art ?? story.art;
  if (!art) throw new Error(`There is no whole local copy of this story's picture. Give the original with --art FILE.`);
  let shape;
  try {
    // The picture actually used, as it is SEEN: after the camera's EXIF turn.
    shape = (await sharp(art).metadata()).autoOrient;
  } catch (error) {
    throw new Error(`Could not read the picture ${typeof art === 'string' ? art : ''} (${error.message}).`);
  }
  const plan = ratioPlan(item.kind, shape, options.ratio);
  const title = options.title ?? item.title;
  const caption = await captionFor(item);

  // Draw everything before writing anything: a failure leaves the last draft whole.
  const jpegs = {};
  const renderer = await openPostRenderer();
  try {
    for (const ratio of plan.render) {
      jpegs[ratio] = (await renderer.render({ kind: item.kind, title, categories: item.categories }, art, ratio)).jpeg;
    }
  } finally {
    await renderer.close();
  }

  await fs.mkdir(out, { recursive: true });
  const stem = `${item.kind}-${story.id}`.replace(/[^\w-]/g, '-');
  const fileOf = (ratio) => path.join(out, `${stem}-${ratio.replace(':', 'x')}.jpg`);
  for (const ratio of Object.keys(SIZES)) {
    // A size not drawn this time may show an old headline or picture: drop it.
    if (jpegs[ratio]) await fs.writeFile(fileOf(ratio), jpegs[ratio]);
    else await fs.rm(fileOf(ratio), { force: true });
  }
  const draft = {
    status: 'for manual review',
    story: item.guid,
    kind: item.kind,
    title,
    caption: caption.text,
    captionTemplate: caption.template,
    recommended: plan.recommended,
    ratio: plan.selected,
    image: fileOf(plan.selected), // exactly one; the other size is only for comparison
  };
  const draftFile = path.join(out, `${stem}.draft.json`);
  await fs.writeFile(draftFile, `${JSON.stringify(draft, null, 2)}\n`);
  return { draft, draftFile, files: Object.fromEntries(plan.render.map((r) => [r, fileOf(r)])) };
}

async function run() {
  const string = { type: 'string' };
  const { values: options } = parseArgs({ options: { story: string, ratio: string, art: string, title: string, out: string } });
  const stories = storiesFrom(loadStore());
  if (!options.story) {
    if (Object.keys(options).length) throw new Error('Choose a story first with --story.');
    for (const s of stories.filter((x) => !x.refused)) {
      console.log(`--story ${s.id}\n    ${s.item.kind}: ${s.item.title}${s.art ? '' : '  (needs --art FILE)'}`);
    }
    return;
  }
  const { draft, draftFile, files } = await prepareStory(findStory(stories, options.story), options);
  for (const [ratio, file] of Object.entries(files)) console.log(`${ratio}${ratio === draft.ratio ? '  SELECTED' : '  comparison only'}  ${file}`);
  console.log(`Recommended for this ${draft.kind}: ${draft.recommended}. Selected: ${draft.ratio}.`);
  console.log(`Draft for manual review: ${draftFile}\n\n${draft.caption}\n\nNothing was posted, queued or uploaded.`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  run().catch((error) => {
    console.error(`[preview:instagram] ${error.message}`);
    process.exit(1);
  });
}
