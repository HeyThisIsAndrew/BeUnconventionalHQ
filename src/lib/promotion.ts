/**
 * What the site promotes, decided from src/data/promotion.json (read by the
 * callers; this module stays store-free so plain `node` can test it).
 *
 * Nothing here removes content. A sunset series keeps its hub, its search
 * results and its own pages; it is only no longer PUSHED: kept off the
 * homepage's promotional slots and sorted last in the Feed rails. The Feed's
 * featured-series row (banner plus shelf) is switched off rather than deleted,
 * so the same design takes the next featured show with one config change.
 */
import { inSeries, selectCollections, sortTime } from './feed-rails.ts';

export interface PromotionConfig {
  sunsetSeries?: string[];
  feedFeaturedRow?: { enabled?: boolean };
  homeFeatured?: { excludeHubs?: string[]; excludeFyc?: boolean; maxAgeDays?: number };
}

const compact = (s: unknown) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '');

/** True when the item belongs to a series the site no longer promotes. */
export function isSunset(item: any, cfg: PromotionConfig): boolean {
  return (cfg.sunsetSeries ?? []).some((name) => inSeries(item, name));
}

/** True when a series NAME is sunset (the CMS's homepage setting, a collection). */
export function isSunsetSeries(name: string | null | undefined, cfg: PromotionConfig): boolean {
  const wanted = compact(name);
  return !!wanted && (cfg.sunsetSeries ?? []).some((s) => compact(s) === wanted);
}

export function withoutSunset<T>(items: T[], cfg: PromotionConfig): T[] {
  return items.filter((i) => !isSunset(i, cfg));
}

/** Stable: everything else first, in its own order, then the sunset series. */
export function sunsetLast<T>(items: T[], cfg: PromotionConfig): T[] {
  return [...items.filter((i) => !isSunset(i, cfg)), ...items.filter((i) => isSunset(i, cfg))];
}

/**
 * The Feed's featured-series collections (and the homepage highlight bar's
 * series slide), or none at all when the row is switched off. A sunset series
 * never takes the row, flagged or not, and never wins the fallback.
 */
export function featuredCollections(items: any[], cfg: PromotionConfig): Array<{ name: string; reason: string }> {
  if (cfg.feedFeaturedRow?.enabled === false) return [];
  return selectCollections(withoutSunset(items, cfg)).filter((c) => !isSunsetSeries(c.name, cfg));
}

export interface HubRef {
  slug: string;
  title: string;
}

export interface HubRotationOptions {
  /** Does this item belong to this hub? (The Feed's own matcher.) */
  matchesHub: (item: any, slug: string) => boolean;
  /** Items that may never be picked (FYC coverage, shorts, sunset series). */
  isExcluded?: (item: any) => boolean;
  excludeHubs?: string[];
  /** The build's "today". */
  now?: Date;
  limit?: number;
  /** A hub counts as current when its newest story is this recent. */
  maxAgeDays?: number;
}

export interface HubRotationPick {
  item: any;
  /** The hub that put it here, or null for a fill-in. */
  hub: HubRef | null;
}

/**
 * The homepage Featured section when nothing is featured: one story per
 * current hub (its newest), in an order that rotates by build day so the
 * section is not the same four tiles all season. Deterministic for a given
 * day, so a build is reproducible. Never empty while anything is eligible:
 * short of hubs, it fills with the newest eligible stories.
 */
export function pickHubRotation(items: any[], hubs: HubRef[], opts: HubRotationOptions): HubRotationPick[] {
  const limit = opts.limit ?? 4;
  const now = (opts.now ?? new Date()).getTime();
  const maxAge = (opts.maxAgeDays ?? 120) * 86_400_000;
  const excludedHubs = new Set(opts.excludeHubs ?? []);
  const eligible = [...items]
    .filter((i) => i && !(opts.isExcluded?.(i)))
    /* An excluded hub's stories are out of the fill-in too, not only its lead. */
    .filter((i) => ![...excludedHubs].some((slug) => opts.matchesHub(i, slug)))
    .sort((a, b) => sortTime(b) - sortTime(a));

  const leads: HubRotationPick[] = [];
  for (const hub of hubs) {
    if (!hub?.slug || excludedHubs.has(hub.slug)) continue;
    const newest = eligible.find((i) => opts.matchesHub(i, hub.slug));
    if (newest && now - sortTime(newest) <= maxAge) leads.push({ item: newest, hub });
  }
  leads.sort((a, b) => sortTime(b.item) - sortTime(a.item) || a.hub!.slug.localeCompare(b.hub!.slug));

  const day = Math.floor(now / 86_400_000);
  const offset = leads.length ? day % leads.length : 0;
  const rotated = [...leads.slice(offset), ...leads.slice(0, offset)];

  const picked: HubRotationPick[] = [];
  const seen = new Set<any>();
  for (const pick of rotated) {
    if (picked.length >= limit) break;
    if (seen.has(pick.item)) continue;
    seen.add(pick.item);
    picked.push(pick);
  }
  for (const item of eligible) {
    if (picked.length >= limit) break;
    if (seen.has(item)) continue;
    seen.add(item);
    picked.push({ item, hub: null });
  }
  return picked;
}
