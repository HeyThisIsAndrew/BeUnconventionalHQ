/**
 * The branded Instagram card (owner, 2026-12; this design 2027-01): one JPEG
 * per story, built by scripts/sync-instagram-images.mjs (design:
 * scripts/instagram-image.mjs) and committed with its manifest,
 * src/data/instagram-images.json.
 *
 * An article is 1080x1350 (4:5) and a video, whose picture is always wide, is
 * 1350x1080 (5:4). Those are the nearest shapes to the approved 3:4 and 4:3
 * layouts that are sure to be POSTED: Meta's publishing API documents a range
 * of 4:5 to 1.91:1, and 3:4 is outside it (owner: "as long as it actually
 * gets posted").
 *
 * Shared by the sync and /dispatch.json so the two agree on WHICH card is
 * current: a card is keyed by a signature of everything drawn on it (article
 * or video, the headline, the section, the picture and the design version).
 * The card names only its section (Film, TV, Games, Events), never a kind
 * (Review, News) (owner, 2026-12-22): an editorial once went out stamped
 * ANNOUNCEMENT, and a word that is not there cannot be wrong. When a headline
 * is edited, the old card's signature no longer matches, so the feed stops
 * offering it and Instagram falls back to the plain 16:9 picture until the
 * next sync draws the new one. A card that says the wrong thing is never
 * posted.
 *
 * Plain node imports this (no Astro, no JSON imports).
 */

export type CardRatio = '4:5' | '5:4';
export const INSTAGRAM_CARD_SIZES: Record<CardRatio, { width: number; height: number }> = {
  '4:5': { width: 1080, height: 1350 },
  '5:4': { width: 1350, height: 1080 },
};
export const INSTAGRAM_CARD_PUBLIC_PATH = '/dispatch/instagram';
/** Bump when the design changes, so every card is drawn again. */
export const INSTAGRAM_CARD_DESIGN = 5;

/** What a card is drawn from: the story, as /dispatch.json describes it. */
export interface CardStory {
  kind: string;
  title: unknown;
  categories?: readonly unknown[];
}

/** The shape a story is posted in. A YouTube thumbnail is always wide. */
export function cardRatio(kind: string): CardRatio {
  return kind === 'video' ? '5:4' : '4:5';
}

/**
 * The picture a card is drawn from, as its path in public/, or null. First the
 * article's own rendition (the original's shape, whole), else the composed
 * newsletter picture (also whole, fitted into 16:9). Both are named after
 * their source, so a replaced picture is a new path and a new signature.
 */
export function cardArtSrc(
  imageSource: string | null | undefined,
  { renditions, pictures }: {
    renditions: Record<string, { src?: string; srcset?: string }>;
    pictures: Record<string, { src?: string }>;
  },
): string | null {
  if (!imageSource) return null;
  const rendition = renditions[imageSource];
  const widest = rendition?.srcset?.split(', ').at(-1)?.split(' ')[0] ?? rendition?.src;
  return [widest, pictures[imageSource]?.src].find((src) => src?.startsWith('/')) ?? null;
}

export interface InstagramCard {
  src: string;
  width: number;
  height: number;
  sig: string;
}
export type InstagramCardManifest = Record<string, InstagramCard>;

/**
 * The one word on the card: FILM, TV, GAMES or EVENTS, from the story's own
 * category, or '' for a story in none of them. Never what KIND of piece it is.
 */
export function sectionOf(categories: readonly unknown[] | undefined): string {
  const words = (categories ?? []).map((c) => String(c ?? '').trim().toUpperCase());
  return words.find((w) => ['FILM', 'TV', 'GAMES', 'EVENTS'].includes(w)) ?? '';
}

/** The headline, split at the site's " | " into the title and its subtitle. */
export function headlineOf(title: unknown): { main: string; sub: string } {
  const [main = '', ...rest] = String(title ?? '').split(/\s+\|\s+/);
  return { main: main.trim(), sub: rest.join(' | ').trim() };
}

/** FNV-1a, twice with different seeds: 16 hex characters, no node:crypto. */
function hash16(text: string): string {
  const run = (seed: number) => {
    let h = seed >>> 0;
    for (let i = 0; i < text.length; i++) {
      h ^= text.charCodeAt(i);
      h = Math.imul(h, 0x01000193) >>> 0;
    }
    return h.toString(16).padStart(8, '0');
  };
  return run(0x811c9dc5) + run(0x01000193);
}

/** The signature of a card. `artSrc` is the picture it is drawn from (cardArtSrc). */
export function cardSignature(story: CardStory, artSrc: string): string {
  return hash16(JSON.stringify([INSTAGRAM_CARD_DESIGN, story.kind, String(story.title ?? ''), sectionOf(story.categories), artSrc]));
}

/**
 * The card's absolute URL for /dispatch.json, or null when there is no
 * current card (never built, or the story changed since): the Worker then
 * posts the plain picture.
 */
export function instagramCardUrl(
  story: CardStory & { guid: string },
  artSrc: string | null | undefined,
  manifest: InstagramCardManifest,
  siteUrl: string,
): string | null {
  if (!artSrc) return null;
  const card = manifest[story.guid];
  const size = INSTAGRAM_CARD_SIZES[cardRatio(story.kind)];
  if (!card?.src || card.width !== size.width || card.height !== size.height) return null;
  if (card.sig !== cardSignature(story, artSrc)) return null;
  return new URL(card.src, siteUrl).toString();
}
