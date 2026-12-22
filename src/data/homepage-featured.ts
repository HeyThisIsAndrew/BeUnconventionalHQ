/**
 * The homepage's Featured section: WHAT it features, and where it links.
 *
 * The editor chooses a series or a mixed selection in Local CMS > Homepage
 * Featured. This setting is independent of the Feed's collection flags and
 * automatic fallback, so selecting a mix cannot silently promote a series.
 * Series mode supplies its logo and accent; mixed mode uses the site styling.
 *
 * The hero chooses first (owner, 2026-12-21): its stories arrive here as
 * `excludeKeys`, and Featured fills from what remains. Intel then skips the
 * hero's articles; Watching independently keeps the latest videos.
 * Items are feed records, the shape FeaturedHighlights renders.
 */
import { getAllFeedItems } from '../lib/feed-items';
import { accentFor, seriesSlug, selectCollections } from '../lib/feed-rails';
import { featuredKey, pickHomeFeatured, readHomeFeaturedSettings } from '../lib/homepage-featured-selection';
export { featuredKey };
import { resolveEntity, hexToRgbTriple } from '../lib/entity-resolver';
import { getFeaturedBrandsLocal, getEventsLocal, urlFor } from '../lib/local-content';
import { rowArt } from '../lib/row-art';
import localContent from './videos.json';
import { promotionContext } from './promotion-context';
import { isActivePin, isPromotable, isSunsetSeries, pickHubRotation, type PromotionConfig } from '../lib/promotion';
import { matchesHub } from '../lib/hub-match';
import { isOnFycHub } from '../lib/fyc-badge';
import { HOME_FEATURED_LIMIT, videosFirst } from '../lib/homepage-featured-selection';

const promotion: PromotionConfig = promotionContext().cfg;
const slugOf = (doc: any): string => (typeof doc?.slug === 'string' ? doc.slug : doc?.slug?.current ?? '');

/**
 * Nothing featured: the newest story from each current hub, rotating by
 * build day (src/lib/promotion.ts). Never awards-season coverage (FYC has its
 * own hub, highlight slide and /featured card), never an excluded hub
 * (Harry Potter until the owner flips it), never a sunset series, never a
 * short. An owner's pin (`featured`) still leads, as in the mixed mode.
 */
async function hubRotation(all: any[], excludeKeys: ReadonlySet<string> = new Set()): Promise<HomeFeatured | null> {
  const cfg = promotion.homeFeatured ?? {};
  const fyc = new Set<any>();
  if (cfg.excludeFyc !== false) {
    for (const item of all) if (await isOnFycHub(item)) fyc.add(item);
  }
  const excludedHubs = cfg.excludeHubs ?? [];
  const isExcluded = (item: any) =>
    excludeKeys.has(featuredKey(item))
    || fyc.has(item) || !isPromotable(item, promotionContext()) || item?.isShort === true || item?.isLive === true
    || excludedHubs.some((slug) => matchesHub(item, slug));
  /* An owner's pin, while its pinUntil (if any) holds. Pins are the owner's
     alone (hard rule 13): this reads them and never creates one. */
  const isPinned = (item: any) =>
    (item?.featured === true || (item?.type === 'article' && item?.editorial?.featured === true))
    && isActivePin(item, promotionContext());
  const pinned = all.filter((i) => isPinned(i) && !isExcluded(i));
  const hubs = getFeaturedBrandsLocal()
    .map((doc: any) => ({ slug: slugOf(doc), title: String(doc?.title ?? '') }))
    .filter((h) => h.slug);
  const rotation = pickHubRotation(all, hubs, {
    matchesHub,
    isExcluded: (item) => isExcluded(item) || pinned.includes(item),
    excludeHubs: excludedHubs,
    limit: HOME_FEATURED_LIMIT - Math.min(pinned.length, HOME_FEATURED_LIMIT),
    maxAgeDays: cfg.maxAgeDays,
    /* The lead card is the shelf's one player, so the day's picks always
       hold a video when there is one to hold. */
    mustInclude: (item) => item?.type === 'video' || Boolean(item?.youtubeId),
  }).map((p) => p.item);
  /* Pins lead as the owner set them; the rotation puts its videos first, as
     the series shelf always did (videosFirst), so the lead card is the
     shelf's player and not an article. */
  const items = [...pinned.slice(0, HOME_FEATURED_LIMIT), ...videosFirst(rotation)].slice(0, HOME_FEATURED_LIMIT);
  if (!items.length) return null;
  return {
    kind: 'site',
    title: null,
    logo: null,
    eyebrow: 'Featured on the HQ',
    /* The header's link reads "Explore on the feed". */
    href: '/feed',
    accentHex: null,
    accentRgb: null,
    total: items.length,
    items,
  };
}

export interface HomeFeatured {
  kind: 'collection' | 'site';
  /** The collection's name ("Lanterns"); null for the site fallback. */
  title: string | null;
  /** The show's own logo (src/assets/rows/<slug>-logo.*), shown instead of a
      typeset title. The feed's rule: only when its key art exists too. */
  logo: ImageMetadata | null;
  eyebrow: string;
  /** Where "Explore on the feed" goes. */
  href: string;
  /** Brand/IP accent, or null to keep the site's red. */
  accentHex: string | null;
  accentRgb: string | null;
  /** Whole collection size, including stories beyond the four displayed. */
  total: number;
  items: any[];
}

export async function getHomeFeatured(excludeKeys: ReadonlySet<string> = new Set()): Promise<HomeFeatured | null> {
  let all: any[] = [];
  try {
    all = await getAllFeedItems();
  } catch (err) {
    console.error('[homepage-featured] feed items unavailable:', err);
    return null;
  }
  const settings = readHomeFeaturedSettings(localContent);
  /* A sunset series (promotion.json) is not featured even while the CMS
     setting still names it: the section rotates across the current hubs
     instead. Nothing is deleted; the series stays on its hub and in search. */
  if (settings.mode !== 'series' || !settings.series || isSunsetSeries(settings.series, promotion)) {
    return hubRotation(all, excludeKeys);
  }
  /* A series featured by the CMS setting still only shows stories that may be
     promoted today (an expired campaign or an ended event's preview drops out),
     filling from what remains after the hero carousel claims first. */
  const selection = pickHomeFeatured(
    all.filter((i) => !excludeKeys.has(featuredKey(i)) && isPromotable(i, promotionContext())),
    settings,
  );
  if (!selection) return null;
  const { members, items } = selection;
  if (selection.kind === 'collection' && selection.title) {
    const hub = members.reduce<ReturnType<typeof resolveEntity>>(
      (found, i) => found ?? resolveEntity(i, { brands: getFeaturedBrandsLocal(), events: getEventsLocal(), urlFor }),
      null,
    );
    /* The feed's own three rungs, minus the last: where it falls back to the
       site red, this leaves the accent null and the section keeps its red. */
    const rawHub = (hub as any)?.color;
    const hubHex = typeof rawHub === 'string' ? rawHub : rawHub?.hex ?? null;
    const usableHub = hubHex && hubHex.toLowerCase() !== '#ffffff' ? hubHex : null;
    const accentHex = accentFor(members) || usableHub || null;
    const slug = seriesSlug(selection.title);
    return {
      kind: 'collection',
      title: selection.title,
      logo: rowArt(`${slug}-key-art`) ? rowArt(`${slug}-logo`) : null,
      eyebrow: hub ? `Featured series • ${hub.title}` : 'Featured series',
      href: selectCollections(all).some((collection) => seriesSlug(collection.name) === slug)
        ? `/feed#${slug}` : '/feed',
      accentHex,
      accentRgb: accentHex ? hexToRgbTriple(accentHex) : null,
      total: members.length,
      items,
    };
  }

  /* No selected collection: keep the site's featured-content fallback. */
  return {
    kind: 'site',
    title: null,
    logo: null,
    eyebrow: 'Featured on the HQ',
    href: '/feed',
    accentHex: null,
    accentRgb: null,
    total: items.length,
    items,
  };
}
