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
import { toYMD, REFERENCE_TZ, type EventStatus } from './events.ts';

/**
 * How long a story deserves a promotional slot (CONTENT-001/002, production
 * audit 2026-12-16). Retiring a story from a slot never unpublishes it: its
 * URL, hub, Feed rails, search and sitemap entries are untouched.
 *
 *   evergreen       promotes on recency like everything else (the default)
 *   timely          the same; named so an editor can say it on purpose
 *   event-bound     retires when `boundEventSlug`'s event has ended
 *   campaign-promo  retires after `promoteUntil`, else `campaignPromoDays`
 *                   after it was published
 *   retired         never promoted again, by hand
 */
export type PromotionLifecycle = 'evergreen' | 'timely' | 'event-bound' | 'campaign-promo' | 'retired';

export interface PromotionItemMeta {
  lifecycle?: PromotionLifecycle;
  boundEventSlug?: string;
  /** Last day (YYYY-MM-DD, Los Angeles) the story may hold a slot. */
  promoteUntil?: string;
  /** Last day an OWNER'S pin holds. Never set by an agent (hard rule 13). */
  pinUntil?: string;
  note?: string;
}

export interface PromotionConfig {
  sunsetSeries?: string[];
  feedFeaturedRow?: { enabled?: boolean };
  homeFeatured?: { excludeHubs?: string[]; excludeFyc?: boolean; maxAgeDays?: number };
  /** Story ids ("article:<guid>", "video:<youtubeId>") kept out of the hero's
      LATEST pick, so they go to their category tile (owner's call per story). */
  skipLatest?: string[];
  /** Per-story promotion metadata, keyed like skipLatest. */
  items?: Record<string, PromotionItemMeta>;
  /** Days a campaign-promo with no promoteUntil keeps a slot. Default 21. */
  campaignPromoDays?: number;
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

/** The one key a story is known by in promotion.json and the CMS. */
export function promotionKey(item: any): string {
  if (!item) return '';
  if (item.youtubeId) return `video:${item.youtubeId}`;
  if (item.type === 'video' && item.id) return `video:${item.id}`;
  const guid = item.guid ?? item.slug;
  return guid ? `article:${guid}` : '';
}

/** Per-story metadata: promotion.json first, then the item's own editorial. */
export function promotionMeta(item: any, cfg: PromotionConfig): PromotionItemMeta {
  const own = (item?.editorial?.promotion ?? {}) as PromotionItemMeta;
  const listed = cfg.items?.[promotionKey(item)] ?? {};
  return { ...own, ...listed };
}

export interface PromotionContext {
  cfg: PromotionConfig;
  /** Today's date in Los Angeles, YYYY-MM-DD. */
  today?: string;
  /** The status of an event by slug, or undefined when there is no such event. */
  eventStatus?: (slug: string) => EventStatus | undefined;
}

export type PromotionReason =
  | 'eligible'
  | 'pinned'
  | 'needs-review'
  | 'retired-manual'
  | 'sunset-series'
  | 'promote-until-passed'
  | 'bound-event-ended'
  | 'campaign-expired';

/** True while an owner's pin holds. Agents never create pins (hard rule 13). */
export function isActivePin(item: any, ctx: PromotionContext): boolean {
  const pinned = item?.featured === true || item?.editorial?.featured === true;
  if (!pinned) return false;
  const until = promotionMeta(item, ctx.cfg).pinUntil;
  const today = ctx.today ?? toYMD(new Date(), REFERENCE_TZ);
  return !until || today <= until;
}

/**
 * May this story hold a PROMOTIONAL slot today (homepage hero, Featured,
 * Intel shelf, Field Dispatches)? Precedence, first match wins:
 *   needs-review > retired by hand > owner's active pin > sunset series >
 *   promoteUntil passed > bound event ended or cancelled > campaign expired.
 * The answer is about promotion only. Nothing here hides a story anywhere else.
 */
export function resolvePromotionEligibility(item: any, ctx: PromotionContext): { eligible: boolean; reason: PromotionReason } {
  const today = ctx.today ?? toYMD(new Date(), REFERENCE_TZ);
  const meta = promotionMeta(item, ctx.cfg);
  if (item?.requiresReview === true || item?.contentStatus === 'needs-review') return { eligible: false, reason: 'needs-review' };
  if (meta.lifecycle === 'retired') return { eligible: false, reason: 'retired-manual' };
  if (isActivePin(item, { ...ctx, today })) return { eligible: true, reason: 'pinned' };
  if (isSunset(item, ctx.cfg)) return { eligible: false, reason: 'sunset-series' };
  if (meta.promoteUntil && today > meta.promoteUntil.slice(0, 10)) return { eligible: false, reason: 'promote-until-passed' };
  if (meta.boundEventSlug) {
    const status = ctx.eventStatus?.(meta.boundEventSlug);
    if (status === 'completed' || status === 'cancelled') return { eligible: false, reason: 'bound-event-ended' };
  }
  if (meta.lifecycle === 'campaign-promo' && !meta.promoteUntil) {
    const published = sortTime(item);
    const days = ctx.cfg.campaignPromoDays ?? 21;
    if (published && today > toYMD(new Date(published + days * 86_400_000), REFERENCE_TZ)) {
      return { eligible: false, reason: 'campaign-expired' };
    }
  }
  return { eligible: true, reason: 'eligible' };
}

export function isPromotable(item: any, ctx: PromotionContext): boolean {
  return resolvePromotionEligibility(item, ctx).eligible;
}

/** The day number of a Los Angeles calendar day: rotations turn at LA midnight. */
export function laDayOrdinal(now: Date = new Date()): number {
  const [y, m, d] = toYMD(now, REFERENCE_TZ).split('-').map(Number);
  return Math.floor(Date.UTC(y, m - 1, d) / 86_400_000);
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
  /** At least one pick must satisfy this when any eligible item does (the
      homepage shelf: its lead is its one player, so it needs a video). On a
      day whose rotated hub leads are all articles, the newest eligible match
      takes the last slot. */
  mustInclude?: (item: any) => boolean;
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

  /* The day turns at midnight in Los Angeles, not at 16:00 PST (UTC). */
  const day = laDayOrdinal(new Date(now));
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
  /* The rotation moves by day, so some days every hub's newest story is an
     article and the shelf had no video to lead with (CI, 2026-12-15). Prefer
     a hub-tagged match, else any eligible one; never past maxAgeDays. */
  const must = opts.mustInclude;
  if (must && limit > 0 && !picked.some((p) => must(p.item))) {
    const fresh = (i: any) => now - sortTime(i) <= maxAge;
    const onHub = (i: any) => hubs.some((h) => h?.slug && !excludedHubs.has(h.slug) && opts.matchesHub(i, h.slug));
    const match = eligible.find((i) => must(i) && fresh(i) && onHub(i))
      ?? eligible.find((i) => must(i) && fresh(i));
    if (match) {
      if (picked.length >= limit) picked.pop();
      const hub = hubs.find((h) => h?.slug && opts.matchesHub(match, h.slug)) ?? null;
      picked.push({ item: match, hub });
    }
  }
  return picked;
}
