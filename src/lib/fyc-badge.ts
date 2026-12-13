/**
 * Which pieces carry the FYC badge in this build (2026-12-11, the owner's
 * call: "during award season, content that is visible on the FYC page needs
 * to have a FYC badge").
 *
 * The answer is the hub's own: the ACTIVE season (activeSeason(), by date at
 * build time) run through collectSeasonCoverage() with the exact inputs
 * /fyc/[season] passes it. Outside a season there is no season, so there are
 * no keys and no badges; the next build after the season's end date removes
 * them all without anyone touching data.
 *
 * Memoised at module level: every card on every page asks, and the coverage
 * walk over every article and video runs once per build instead.
 *
 * Kept apart from fyc.ts because this module imports the JSON stores, which
 * plain `node` (the unit tests) refuses without a type attribute. The pure
 * matching lives in fyc.ts (fycCoverageKeys / isFycCoverage) and is tested
 * there.
 */
import fycConfig from '../data/fyc.json';
import { activeSeason, buildFilmCollection, buildFycBadgeIndex, collectSeasonCoverage, fycBadgeFor, seasonLineup, type FycBadgeIndex, type FycBadgeInfo, type FycConfig, type FycSeason } from './fyc.ts';
import { getArticleFeedItems } from './articles.ts';
import { getVideosUnified, getShortsUnified } from './videos-source';

export interface FycBadgeSeason {
  /** The hub page this season's badge points readers to. */
  href: string;
  keys: Set<string>;
  /** Film and studio per piece, for the deep links (src/lib/fyc.ts). */
  index: FycBadgeIndex;
  /** The season's display name, e.g. "FYC Oscars 2027". */
  title: string;
  /** The ceremony, e.g. "99th Academy Awards". */
  awardName: string;
  /** Last day (YYYY-MM-DD, Los Angeles) the season is promoted. */
  endDate: string;
}

let cached: Promise<FycBadgeSeason | null> | null = null;

async function load(): Promise<FycBadgeSeason | null> {
  const season = activeSeason(fycConfig.seasons as FycSeason[]);
  if (!season) return null;
  const videos = (await getVideosUnified()).filter((v: any) => !v.isShort && !v.isLive);
  const shorts = await getShortsUnified();
  const lineup = seasonLineup(fycConfig as FycConfig, season);
  const items = collectSeasonCoverage(season, {
    articles: getArticleFeedItems(),
    videos,
    shorts,
    ...lineup,
    allowMock: false,
  });
  const href = `/fyc/${season.slug}`;
  const index = buildFycBadgeIndex(href, items, buildFilmCollection(items, season, lineup.companies));
  return index.keys.size
    ? {
        href,
        keys: index.keys,
        index,
        title: String((season as any).title ?? ''),
        awardName: String((season as any).awardName ?? ''),
        endDate: String(season.endDate ?? ''),
      }
    : null;
}

export function getFycBadgeSeason(): Promise<FycBadgeSeason | null> {
  cached ??= load();
  return cached;
}

/**
 * The FYC badge for `item` (any card shape: article, feed item, video): on
 * the active season's hub, or tagged with a film the hub lists. Null outside
 * a season. Carries the deep links (film, studio) and the hub's studio name.
 */
export async function fycBadge(item: unknown): Promise<FycBadgeInfo | null> {
  const season = await getFycBadgeSeason();
  return fycBadgeFor(season?.index, item);
}

/** True when `item` carries the FYC badge (see fycBadge). */
export async function isOnFycHub(item: unknown): Promise<boolean> {
  return (await fycBadge(item)) !== null;
}

/**
 * The active season whose ceremony is this event (`eventHref`), for the
 * event page's "Official Awards Hub" card: the hub links to the event
 * ("View Oscars") and the event links back (the linking brief, 2026-12-13).
 * Null outside the season, or for any other event.
 */
export function fycSeasonForEvent(eventSlug: string | null | undefined): { title: string; awardName: string; href: string } | null {
  if (!eventSlug) return null;
  const season = activeSeason(fycConfig.seasons as FycSeason[]);
  if (!season || season.eventHref !== `/events/${eventSlug}`) return null;
  return {
    title: String((season as any).title ?? ''),
    awardName: String((season as any).awardName ?? ''),
    href: `/fyc/${season.slug}`,
  };
}
