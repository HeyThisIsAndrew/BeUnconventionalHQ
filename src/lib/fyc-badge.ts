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
import { activeSeason, seasonForEvent, type SeasonForEvent, buildFilmCollection, buildFycBadgeIndex, collectSeasonCoverage, fycBadgeFor, seasonLineup, type FycBadgeIndex, type FycBadgeInfo, type FycConfig, type FycSeason } from './fyc.ts';
import { getArticleFeedItems } from './articles.ts';
import { toYMD } from './events.ts';
import { getVideosUnified, getShortsUnified } from './videos-source';

export interface FycBadgeSeason {
  /** The hub page this season's badge points readers to. */
  href: string;
  keys: Set<string>;
  /** Film and studio per piece, for the deep links (src/lib/fyc.ts). */
  index: FycBadgeIndex;
  /** The season's full name, e.g. "99th Academy Awards (2026–27 season)". */
  title: string;
  /** The name for tight places (a feed row, a card, a sentence), e.g.
   *  "Oscars 2026–27"; the full title only fits the hub page (2026-12-17:
   *  it stacked five lines deep as a /feed row heading on a phone). */
  shortTitle: string;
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
        shortTitle: String((season as any).shortTitle || (season as any).title || ''),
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
export function fycSeasonForEvent(
  eventSlug: string | null | undefined,
  today: string = toYMD(),
): SeasonForEvent | null {
  return seasonForEvent(fycConfig.seasons as FycSeason[], eventSlug, today);
}

/**
 * The studio's mark for a compact metadata line (the small Intel tiles,
 * 2026-12-14: "use studio logos ... to prevent excessive metadata
 * truncation"). A company or a named distributor with a logo file in
 * public/logos/fyc; null otherwise, and the caller keeps the studio's name.
 */
export function fycStudioLogo(key: string | null | undefined): { src: string; mono: boolean } | null {
  if (!key) return null;
  /* The ACTIVE season's lineup, the same one the badge's studio key came
     from (an Emmys season names networks, not studios). */
  const lineup = seasonLineup(fycConfig as FycConfig, activeSeason(fycConfig.seasons as FycSeason[]));
  const all = [...lineup.companies, ...(lineup.distributors ?? [])] as Array<{ key: string; logo?: string | null }>;
  const src = all.find((c) => c.key === key)?.logo;
  return src ? { src, mono: !src.toLowerCase().endsWith('.svg') } : null;
}
