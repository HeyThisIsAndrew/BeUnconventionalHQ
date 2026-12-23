/**
 * The branded Instagram card (owner, 2026-12): one 1080x1350 JPEG per story,
 * built by scripts/sync-instagram-images.mjs (design: scripts/instagram-image.mjs)
 * and committed with its manifest, src/data/instagram-images.json.
 *
 * Shared by the sync and /dispatch.json so the two agree on WHICH card is
 * current: a card is keyed by a signature of everything drawn on it (the
 * headline, the section, the picture and the design version). The card names
 * only its section (Film, TV, Games, Events), never a kind (Review, News)
 * (owner, 2026-12-22): an editorial once went out stamped ANNOUNCEMENT, and a
 * word that is not there cannot be wrong. When a
 * headline is edited, the old card's signature no longer matches, so the feed
 * stops offering it and Instagram falls back to the plain 16:9 picture until
 * the next sync draws the new one. A card that says the wrong thing is never
 * posted.
 *
 * Plain node imports this (no Astro, no JSON imports).
 */

export const INSTAGRAM_CARD_WIDTH = 1080;
export const INSTAGRAM_CARD_HEIGHT = 1350;
export const INSTAGRAM_CARD_PUBLIC_PATH = '/dispatch/instagram';
/** Bump when the design changes, so every card is drawn again. */
export const INSTAGRAM_CARD_DESIGN = 3;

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

/**
 * The signature of a card. `pictureSrc` is the story's composed newsletter
 * picture (its path in public/), which is what the card is drawn from.
 */
export function cardSignature(story: { title: unknown; categories?: readonly unknown[] }, pictureSrc: string): string {
  return hash16(JSON.stringify([INSTAGRAM_CARD_DESIGN, String(story.title ?? ''), sectionOf(story.categories), pictureSrc]));
}

/**
 * The card's absolute URL for /dispatch.json, or null when there is no
 * current card (never built, or the story changed since): the Worker then
 * posts the plain picture.
 */
export function instagramCardUrl(
  story: { guid: string; title: unknown; categories?: readonly unknown[] },
  pictureSrc: string | null | undefined,
  manifest: InstagramCardManifest,
  siteUrl: string,
): string | null {
  if (!pictureSrc) return null;
  const card = manifest[story.guid];
  if (!card?.src || card.width !== INSTAGRAM_CARD_WIDTH || card.height !== INSTAGRAM_CARD_HEIGHT) return null;
  if (card.sig !== cardSignature(story, pictureSrc)) return null;
  return new URL(card.src, siteUrl).toString();
}
