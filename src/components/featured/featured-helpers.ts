import { PUBLISH_TIME_ZONE } from '../../lib/publish-timezone.js';
import { parseEventDate, parseEventDateToLocal } from '../../lib/events';
import { editorialPreview } from '../../lib/editorial-text';
import { parseVideoId } from '../../lib/platforms/youtube';
import { getCardImageSources } from '../../lib/card-images';
import { getDisplayTagSlots } from '../../lib/tags';
import { coverageTimestamp, getHubMatchTags, matchArticlesByTags, matchVideosByTags } from '../../lib/hub-coverage';
import { TITLE_CATALOG, matchesDefinition } from '../../lib/title-pages';
import { formatCoverageDay, getLatestCoverageDate } from '../../lib/latest-coverage';
import { getTitleArt, type ResolvedTitleArt } from '../titles/title-hub-helpers';

export type HubItem = Record<string, any> & { contentType: 'article' | 'video' };

export function itemKey(item: any): string {
  if (!item) return '';
  if (item.contentType === 'video') {
    const id = item.youtubeId || parseVideoId(item.link || '') || item.slug || item.link || item.title || '';
    return `video:${String(id).trim().toLowerCase()}`;
  }
  const slug = typeof item.slug === 'string' ? item.slug : item.slug?.current;
  const id = slug || item.guid || item.link || item.title || '';
  return `article:${String(id).trim().toLowerCase()}`;
}

export function getItemRawDate(item: any): string {
  return String(item?.isoDate ?? item?.publishedAt ?? item?.date ?? '').trim();
}

/*
  parseEventDate() reads the first ten characters, so it also accepts a full
  timestamp and returns its UTC day. An article published at 4:52pm in Los
  Angeles was dated tomorrow on every hub. Only a bare calendar date
  (YYYY-MM-DD, hard rule 1) takes that path; an instant is shown in the
  publish time zone, as it is on the article itself.
*/
const isCalendarDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && Boolean(parseEventDate(s));

export function formatHubDate(raw: unknown, style: 'short' | 'long' = 'short'): string {
  const s = String(raw ?? '').trim();
  if (!s) return '';
  const options: Intl.DateTimeFormatOptions =
    style === 'long'
      ? { month: 'long', day: 'numeric', year: 'numeric' }
      : { month: 'short', day: 'numeric', year: 'numeric' };

  if (isCalendarDate(s)) {
    const local = parseEventDateToLocal(s);
    if (Number.isNaN(local.getTime())) return '';
    return local.toLocaleDateString('en-US', options);
  }
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-US', { ...options, timeZone: PUBLISH_TIME_ZONE });
}

export function formatShortMonthDay(raw: unknown): string {
  const s = String(raw ?? '').trim();
  if (!s) return '';
  if (isCalendarDate(s)) {
    const local = parseEventDateToLocal(s);
    if (Number.isNaN(local.getTime())) return '';
    return local.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  }
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: PUBLISH_TIME_ZONE });
}

export function formatDuration(seconds: unknown): string {
  const n = Number(seconds);
  if (!Number.isFinite(n) || n <= 0) return '';
  const total = Math.floor(n);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function cleanShortTitle(raw: unknown): string {
  const text = String(raw ?? '')
    .replace(/\s*#[a-z0-9_]+/gi, '')
    .replace(/\s+/g, ' ')
    .replace(/\s*[|\-:/]+\s*$/, '')
    .trim();
  return text || String(raw ?? '').trim();
}

export function getPlayableVideoId(item: any): string | null {
  if (!item || item.contentType !== 'video') return null;
  const raw = item.youtubeId || parseVideoId(item.link || '');
  return raw ? String(raw).trim() : null;
}

export function getItemCompanionHref(item: any, videoPageMap: Record<string, string>): string | null {
  const ytId = getPlayableVideoId(item);
  if (!ytId) return null;
  return videoPageMap[ytId] ?? null;
}

export function getItemPrimaryHref(item: any, videoPageMap: Record<string, string>): string {
  if (item?.contentType === 'video') {
    return getItemCompanionHref(item, videoPageMap) || String(item.link || '#');
  }
  return String(item?.link || '#');
}

export function getItemFormatLabel(item: any): string {
  if (item?.contentType === 'video') return 'VIDEO';
  return 'ARTICLE';
}

export function getItemTypePlate(item: any): string {
  /* The one place a label is decided, so a review reads REVIEW here as on
     every other card. Reading only `coverageType` left articles, which have
     no such field, as ARTICLE. */
  const type = getDisplayTagSlots(item).type;
  if (type) return type;
  return item?.contentType === 'video' ? 'VIDEO' : 'ARTICLE';
}

export function getItemExcerpt(item: any, max = 210): string {
  return editorialPreview(item, max);
}

export function getItemMedia(item: any) {
  const raw = String(item?.image ?? item?.thumbnail ?? item?.thumbnailUrl ?? '').trim();
  if (!raw) return { raw: '', src: '', srcset: '' };
  const sources = getCardImageSources(raw);
  return {
    raw,
    src: sources.src || raw,
    srcset: sources.srcset || '',
  };
}

export function getShortThumbSources(raw: unknown) {
  const url = String(raw ?? '').trim();
  if (!url) return { src: '', srcset: '' };
  const sources = getCardImageSources(url);
  return {
    src: sources.src || url,
    srcset: sources.srcset || '',
  };
}

export function titleKindLabel(kind: string): string {
  if (kind === 'tv') return 'TV Series';
  if (kind === 'game') return 'Game';
  return 'Film';
}

function toMatchCandidate(item: any) {
  const slug = typeof item?.slug === 'string' ? item.slug : item?.slug?.current;
  const ytId = getPlayableVideoId(item) || undefined;
  return {
    id: itemKey(item),
    slug: slug || undefined,
    youtubeId: ytId,
    title: typeof item?.title === 'string' ? item.title : undefined,
    description: typeof item?.description === 'string' ? item.description : undefined,
    excerpt: typeof item?.excerpt === 'string' ? item.excerpt : undefined,
    tags: Array.isArray(item?.tags) ? item.tags : undefined,
    youtubeTags: Array.isArray(item?.youtubeTags) ? item.youtubeTags : undefined,
    hubs: Array.isArray(item?.hubs) ? item.hubs : undefined,
    series: typeof item?.series === 'string' ? item.series : undefined,
    editorial: item?.editorial,
  };
}

export interface TitleCluster {
  slug: string;
  title: string;
  kind: 'film' | 'tv' | 'game';
  count: number;
  latestMs: number;
  latestDate: string;
  items: HubItem[];
  /** The Shorts about this title, newest first (never counted as stories). */
  shorts: any[];
  lead: HubItem;
  /** What may stand for the title (src/lib/title-art.ts), or null for type. */
  art: ResolvedTitleArt | null;
}

/**
 * A hub's titles, each with the hub's stories about it. `shorts` is the hub's
 * Shorts: they date a title and can fill In Focus, but never make a cluster.
 */
export function matchTitleClusters(items: HubItem[], minClusterCount: number, shorts: any[] = []): TitleCluster[] {
  if (!Array.isArray(items) || items.length === 0) return [];
  const clusters: TitleCluster[] = [];
  const byNewest = (a: any, b: any) => coverageTimestamp(b) - coverageTimestamp(a);

  for (const def of TITLE_CATALOG) {
    const matched = items.filter((item) => matchesDefinition(def, toMatchCandidate(item)));
    if (matched.length < minClusterCount) continue;

    const sorted = [...matched].sort(byNewest);
    const ownShorts = shorts
      .map((s) => ({ ...s, contentType: 'video' }))
      .filter((s) => matchesDefinition(def, toMatchCandidate(s)))
      .sort(byNewest);

    clusters.push({
      slug: def.slug,
      title: def.title,
      kind: def.kind,
      count: sorted.length,
      latestMs: coverageTimestamp(sorted[0]),
      latestDate: formatCoverageDay(getLatestCoverageDate([...sorted, ...ownShorts])),
      items: sorted,
      shorts: ownShorts,
      lead: sorted[0],
      art: getTitleArt(def.slug),
    });
  }

  return clusters.sort(
    (a, b) => b.count - a.count || b.latestMs - a.latestMs || a.slug.localeCompare(b.slug),
  );
}

/**
 * Deterministic In Focus selector:
 * - Hub must have >= 6 total long-form items
 * - Winning title cluster must have >= 3 matching items
 */
export function pickInFocusCluster(items: HubItem[], shorts: any[] = []): TitleCluster | null {
  if (!Array.isArray(items) || items.length < 6) return null;
  return matchTitleClusters(items, 3, shorts)[0] ?? null;
}

/** One story as a spread draws it (src/components/tiles/Spread*.astro). */
export interface SpreadItem {
  key: string;
  title: string;
  /** REVIEW, VIDEO, SHORT ...: the label at the art's top left. */
  format: string;
  date: string;
  /** The line on the big tile: date, category, running time. */
  meta: string;
  excerpt: string;
  src: string;
  srcset: string;
  /** The row's own link: the piece on this site, or on YouTube. */
  href: string;
  videoId: string;
  pageHref: string;
  watchHref: string;
}

export function toSpreadItem(item: any, videoPageMap: Record<string, string>): SpreadItem {
  const videoId = getPlayableVideoId(item) || '';
  const media = getItemMedia(item);
  const date = formatHubDate(getItemRawDate(item), 'short');
  const pageHref = getItemCompanionHref(item, videoPageMap) || '';
  const watchHref = videoId
    ? `https://www.youtube.com/${item.isShort ? 'shorts/' : 'watch?v='}${encodeURIComponent(videoId)}`
    : '';
  const category = item.category && item.category !== 'General' ? String(item.category) : '';
  const duration = videoId ? formatDuration(item.durationSeconds) : '';
  return {
    key: itemKey(item),
    title: item.isShort ? cleanShortTitle(item.title) : String(item.title ?? ''),
    format: item.isShort ? 'SHORT' : getItemTypePlate(item),
    date,
    meta: [date, category, duration].filter(Boolean).join(' | '),
    excerpt: getItemExcerpt(item, 170),
    src: media.src,
    srcset: media.srcset,
    href: videoId ? pageHref || watchHref : String(item.link || '#'),
    videoId,
    pageHref,
    watchHref,
  };
}

export interface ConnectedHub {
  slug: string;
  title: string;
  sharedCount: number;
  totalCount: number;
}

export function buildConnectedHubs(params: {
  hubSlug: string;
  items: HubItem[];
  allBrands: any[];
  hubCounts: Map<string, number>;
  limit?: number;
}): ConnectedHub[] {
  const { hubSlug, items, allBrands, hubCounts, limit = 4 } = params;
  if (!items.length || !Array.isArray(allBrands)) return [];

  const connected: ConnectedHub[] = [];
  for (const peer of allBrands) {
    const peerSlug = String(peer?.slug?.current ?? '').trim();
    if (!peerSlug || peerSlug === hubSlug) continue;

    const peerTags = getHubMatchTags(peer);
    let sharedCount = 0;

    for (const item of items) {
      if (item.contentType === 'video') {
        const directHub = Array.isArray(item.hubs) && item.hubs.includes(peerSlug);
        const tagHit = !directHub && peerTags.length > 0 && matchVideosByTags([item], peerTags).length > 0;
        if (directHub || tagHit) sharedCount += 1;
      } else {
        if (peerTags.length > 0 && matchArticlesByTags([item], peerTags).length > 0) {
          sharedCount += 1;
        }
      }
    }

    if (sharedCount <= 0) continue;
    connected.push({
      slug: peerSlug,
      title: String(peer.title || peerSlug),
      sharedCount,
      totalCount: hubCounts.get(peerSlug) ?? sharedCount,
    });
  }

  return connected
    .sort((a, b) => b.sharedCount - a.sharedCount || b.totalCount - a.totalCount || a.slug.localeCompare(b.slug))
    .slice(0, limit);
}

export function sanitizeVisitorText(value: string): string {
  return value.replace(/\s*\u2014\s*/g, ': ');
}
