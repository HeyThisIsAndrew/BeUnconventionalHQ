/**
 * THE category marks: Direction 1B-2 (LABEL | EMBLEM), approved by the owner
 * (brief, 2026-12-16). The ONE mapping from a category to its mark, for every
 * surface that shows a category's identity (the homepage hero accordion, the
 * press kit). Never map them again inside a component.
 *
 * Four roles, never mixed: the A1 crown is the master brand (src/assets/brand/
 * beu-crown-a1-*.svg, untouched); these are CATEGORY marks; a studio logo
 * names whose story it is (fyc.json, hub logos); the FYC badge is a link to the
 * awards hub. A Latest panel about a Universal film shows the LATEST mark and
 * the Universal chip, never one in place of the other.
 *
 * The SVGs are built, label outlined, by scripts/brand/build-category-marks.mjs
 * from the editable sources in src/assets/brand/categories/. Each carries its
 * own label, so a surface that shows one hides any typed copy of the same
 * word visually and keeps it for screen readers.
 */
import latest from '../assets/brand/category-marks/beu-cat-latest.svg?url';
import film from '../assets/brand/category-marks/beu-cat-film.svg?url';
import tv from '../assets/brand/category-marks/beu-cat-tv.svg?url';
import games from '../assets/brand/category-marks/beu-cat-games.svg?url';
import events from '../assets/brand/category-marks/beu-cat-events.svg?url';

export type CategoryMarkKey = 'latest' | 'film' | 'tv' | 'games' | 'events';

/** Every mark shares one frame (scripts/brand/build-category-marks.mjs VIEW). */
export const CATEGORY_MARK_WIDTH = 218;
export const CATEGORY_MARK_HEIGHT = 55.5;

export const CATEGORY_MARKS: Record<CategoryMarkKey, { src: string; label: string }> = {
  latest: { src: latest, label: 'Latest' },
  film: { src: film, label: 'Film' },
  tv: { src: tv, label: 'TV' },
  games: { src: games, label: 'Games' },
  events: { src: events, label: 'Events' },
};

export function categoryMark(key: string): { src: string; label: string } | null {
  return (CATEGORY_MARKS as Record<string, { src: string; label: string }>)[key] ?? null;
}
