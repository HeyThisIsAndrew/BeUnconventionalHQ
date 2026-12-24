/**
 * A title's own running series, "Road to Beyond the Spider-Verse" (Andrew,
 * 2026-12-23): a title-registry.json entry with a `series` puts one small tag
 * on every piece its title page lists, linking back to that page, and one
 * slide in the homepage's switching banner.
 *
 * Membership is the title page's own list, never a second matcher, so a tag
 * can never point at a page that does not carry the piece. The tag is a hub
 * badge (src/lib/hub-badges.ts), so every surface already draws it.
 */
import titleRegistry from '../data/title-registry.json';
import { getTitlePages } from './title-pages';
import { isTitlesEnabled } from './titles-flag';

export interface TitleSeries {
  slug: string;
  href: string;
  /** "Road to Beyond the Spider-Verse". */
  name: string;
  /** The same name for a tile's corner: "Spider-Verse". */
  badge: string;
  /** The film's own name, for the banner slide's logo. */
  title: string;
}

type Registry = { titles: Record<string, { series?: { name: string; badge: string } }> };

let cached: { series: TitleSeries; ids: Set<string> }[] | null = null;

function load() {
  if (!isTitlesEnabled()) return [];
  const registry = (titleRegistry as unknown as Registry).titles;
  return getTitlePages().flatMap((page) => {
    const own = registry[page.slug]?.series;
    if (!own) return [];
    const series = { slug: page.slug, href: `/titles/${page.slug}`, name: own.name, badge: own.badge, title: page.title };
    return [{ series, ids: new Set(page.pieces.map((piece) => piece.id)) }];
  });
}
const all = () => (cached ??= load());

export const getTitleSeries = (): TitleSeries[] => all().map(({ series }) => series);

/** The piece's id on a title page, from any card shape (article, feed item, video). */
export function pieceId(item: any): string {
  const video = item?.youtubeId || item?.videoId;
  if (video) return `video:${video}`;
  const slug = item?.slug || String(item?.link ?? item?.url ?? '').match(/\/intel\/([^/?#]+)/)?.[1];
  return typeof slug === 'string' && slug ? `article:${slug}` : '';
}

export function titleSeriesFor(item: unknown): TitleSeries[] {
  const id = pieceId(item);
  return id ? all().filter(({ ids }) => ids.has(id)).map(({ series }) => series) : [];
}
