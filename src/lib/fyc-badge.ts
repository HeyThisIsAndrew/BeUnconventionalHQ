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
import { activeSeason, collectSeasonCoverage, fycCoverageKeys, isFycCoverage, seasonLineup, type FycConfig, type FycSeason } from './fyc.ts';
import { getArticleFeedItems } from './articles.ts';
import { getVideosUnified, getShortsUnified } from './videos-source';

export interface FycBadgeSeason {
  /** The hub page this season's badge points readers to. */
  href: string;
  keys: Set<string>;
}

let cached: Promise<FycBadgeSeason | null> | null = null;

async function load(): Promise<FycBadgeSeason | null> {
  const season = activeSeason(fycConfig.seasons as FycSeason[]);
  if (!season) return null;
  const videos = (await getVideosUnified()).filter((v: any) => !v.isShort && !v.isLive);
  const shorts = await getShortsUnified();
  const items = collectSeasonCoverage(season, {
    articles: getArticleFeedItems(),
    videos,
    shorts,
    ...seasonLineup(fycConfig as FycConfig, season),
    allowMock: false,
  });
  const keys = fycCoverageKeys(items);
  return keys.size ? { href: `/fyc/${season.slug}`, keys } : null;
}

export function getFycBadgeSeason(): Promise<FycBadgeSeason | null> {
  cached ??= load();
  return cached;
}

/** True when `item` (any card shape: article, feed item, video) is on the active season's hub. */
export async function isOnFycHub(item: unknown): Promise<boolean> {
  const season = await getFycBadgeSeason();
  return isFycCoverage(season?.keys, item);
}
