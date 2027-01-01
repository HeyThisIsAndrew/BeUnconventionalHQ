/*
  ─── BUILD THE INSTAGRAM CARDS, ONCE, AHEAD OF TIME ─────────────────────────

  For every story /dispatch.json lists, draw its branded Instagram card (an
  article 1080x1350, a video 1350x1080) (scripts/instagram-image.mjs), write it to public/dispatch/instagram/,
  and record it in src/data/instagram-images.json, keyed by the story's guid
  (its link) with the signature of what is drawn on it
  (src/lib/instagram-card.ts). The social Worker posts the card on Instagram;
  /dispatch.json only offers a card whose signature still matches the story,
  so an edited headline is never posted on a stale card.

  The card is drawn from the whole picture already on disk (cardArtSrc): the
  article's rendition (public/article-images/), else the composed newsletter
  picture (public/dispatch/images/). Their syncs must run first. So this needs
  no network, only Chrome.

  Unlike the newsletter images, old cards ARE pruned: Instagram copies the
  picture when it posts, so nothing points at a card after that, and a card
  for a story that has left the feed can never be posted.

  NEVER-BREAK CONTRACT, as the other syncs:
    * dry-run by default; --execute to write anything;
    * a card that cannot be drawn is SKIPPED: Instagram posts the plain
      picture for that story;
    * a run that changes nothing writes nothing.

  Chrome: puppeteer's own, or CHROME_PATH (GitHub's runners have
  /usr/bin/google-chrome). Containers and CI need PUPPETEER_NO_SANDBOX=1.

  Usage:
    npm run sync:dispatch-cards                         # preview
    npm run sync:dispatch-cards -- --execute            # write
    npm run sync:dispatch-cards -- --execute --refresh  # redraw all
*/
import fs from 'node:fs/promises';
import { currentEntries } from './sync-dispatch-images.mjs';
import { openRenderer } from './instagram-image.mjs';
import {
  INSTAGRAM_CARD_PUBLIC_PATH,
  INSTAGRAM_CARD_SIZES,
  cardArtSrc,
  cardRatio,
  cardSignature,
} from '../src/lib/instagram-card.ts';

const ROOT = new URL('../', import.meta.url);
const ARTICLES_PATH = new URL('src/data/articles.json', ROOT);
const VIDEOS_PATH = new URL('src/data/videos.json', ROOT);
const PICTURES_PATH = new URL('src/data/dispatch-images.json', ROOT);
const RENDITIONS_PATH = new URL('src/data/article-images.json', ROOT);
const MANIFEST_PATH = new URL('src/data/instagram-images.json', ROOT);
const CARD_DIR = new URL(`public${INSTAGRAM_CARD_PUBLIC_PATH}/`, ROOT);

const isExecute = process.argv.includes('--execute');
const forceRefresh = process.argv.includes('--refresh');

const readJson = async (url, fallback) => {
  try {
    return JSON.parse(await fs.readFile(url, 'utf8')) ?? fallback;
  } catch {
    return fallback;
  }
};
const exists = (url) => fs.access(url).then(() => true, () => false);

/**
 * What the feed needs: [{ guid, story, artSrc, sig }] for every story with a
 * picture. Exported for the tests.
 */
export function plannedCards(entries, manifests) {
  const out = [];
  for (const entry of entries) {
    const artSrc = cardArtSrc(entry.imageSource, manifests);
    if (!artSrc) continue;
    const story = { kind: entry.kind, title: entry.title, categories: entry.categories };
    out.push({ guid: entry.link, story, artSrc, sig: cardSignature(story, artSrc) });
  }
  return out;
}

async function run() {
  const articles = await readJson(ARTICLES_PATH, []);
  const videos = await readJson(VIDEOS_PATH, []);
  const pictures = await readJson(PICTURES_PATH, {});
  const renditions = await readJson(RENDITIONS_PATH, {});
  const manifest = await readJson(MANIFEST_PATH, {});
  const before = JSON.stringify(manifest);

  const entries = currentEntries(Array.isArray(articles) ? articles : [], Array.isArray(videos) ? videos : []);
  const planned = plannedCards(entries, { renditions, pictures });
  const todo = [];
  for (const card of planned) {
    const current = manifest[card.guid];
    const fresh = current?.sig === card.sig && current.src && (await exists(new URL(`public${current.src}`, ROOT)));
    if (forceRefresh || !fresh) todo.push(card);
  }
  const keep = new Set(planned.map((c) => c.guid));
  const gone = Object.keys(manifest).filter((guid) => !keep.has(guid));

  console.log(`[instagram-images] ${entries.length} stories in the feed, ${planned.length} with a picture.`);
  if (!isExecute) {
    console.log(`[instagram-images] [dry-run] ${todo.length} would be drawn, ${gone.length} retired:`);
    for (const card of todo) console.log(`   ${card.story.title.slice(0, 100)}`);
    console.log('[instagram-images] [dry-run] Pass --execute to write.');
    return;
  }

  await fs.mkdir(CARD_DIR, { recursive: true });
  let drawn = 0;
  let skipped = 0;
  if (todo.length) {
    const renderer = await openRenderer();
    try {
      for (const card of todo) {
        try {
          const ratio = cardRatio(card.story.kind);
          const art = await fs.readFile(new URL(`public${card.artSrc}`, ROOT));
          const { jpeg } = await renderer.render(card.story, art, ratio);
          const filename = `${card.sig}.jpg`;
          await fs.writeFile(new URL(filename, CARD_DIR), jpeg);
          manifest[card.guid] = {
            src: `${INSTAGRAM_CARD_PUBLIC_PATH}/${filename}`,
            ...INSTAGRAM_CARD_SIZES[ratio],
            sig: card.sig,
          };
          drawn++;
          console.log(`[instagram-images]   ✓ ${(jpeg.length / 1024).toFixed(0)} KB  ${card.story.title.slice(0, 80)}`);
        } catch (err) {
          skipped++;
          console.warn(`[instagram-images]   ! skipped (${err.message}) ${card.story.title.slice(0, 80)}`);
        }
      }
    } finally {
      await renderer.close();
    }
  }
  for (const guid of gone) delete manifest[guid];

  // Prune card files nothing in the manifest names (stale or retired).
  const named = new Set(Object.values(manifest).map((c) => c.src.split('/').pop()));
  let pruned = 0;
  for (const file of await fs.readdir(CARD_DIR)) {
    if (file.endsWith('.jpg') && !named.has(file)) {
      await fs.unlink(new URL(file, CARD_DIR));
      pruned++;
    }
  }

  const sorted = Object.fromEntries(Object.keys(manifest).sort().map((k) => [k, manifest[k]]));
  if (before === JSON.stringify(sorted)) {
    console.log('[instagram-images] No change. Manifest left untouched.');
  } else {
    await fs.writeFile(MANIFEST_PATH, `${JSON.stringify(sorted, null, 2)}\n`);
    console.log('[instagram-images] ✓ Wrote src/data/instagram-images.json');
  }
  console.log(`[instagram-images] ${drawn} drawn, ${planned.length - todo.length} already current, ${skipped} skipped, ${pruned} files pruned.`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  run().catch((err) => {
    console.error(`[instagram-images] Failed: ${err.message}`);
    process.exit(1);
  });
}
