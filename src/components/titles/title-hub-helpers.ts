import fycConfig from '../../data/fyc.json';
import videosSnapshot from '../../data/videos.json';
import { getFeaturedBrandsLocal, getEventsLocal } from '../../lib/local-content';
import { localArticleImage } from '../../lib/article-images';
import { getCardImageSources, type CardImageSources } from '../../lib/card-images';
import type { TitleDefinition, TitleKind, TitlePageEntry, TitlePiece } from '../../lib/title-pages';

export interface VideoExtraMeta {
  durationSeconds?: number;
  viewCount?: number;
  hubs: string[];
  thumbnailUrl?: string;
}

export interface RelatedHubLink {
  title: string;
  href: string;
  kind: 'brand' | 'event';
}

export interface TitleCounts {
  total: number;
  articles: number;
  videos: number;
  shorts: number;
  longForm: number;
}

export interface LeadMediaSpec {
  tier: 1 | 2 | 3 | 4;
  src: string | null;
  alt: string;
  isVideo: boolean;
  href?: string;
  youtubeId?: string;
  hasVideoPage?: boolean;
  playLabel?: string;
}

export interface VerifiedTitleMeta {
  studioLabel: string | null;
  distributorLabels: string[];
  line: string;
}

const YOUTUBE_LOW_RES_RE = /i\.ytimg\.com\/vi\/[^/]+\/(?:default|mqdefault|hqdefault|sddefault)\.jpg/i;
const YOUTUBE_ANY_THUMB_RE = /i\.ytimg\.com\/vi\/[^/]+\//i;

let cachedVideoMetaMap: Map<string, VideoExtraMeta> | null = null;

export function getVideoMetaMap(): Map<string, VideoExtraMeta> {
  if (cachedVideoMetaMap) return cachedVideoMetaMap;
  const map = new Map<string, VideoExtraMeta>();
  const rows = Array.isArray(videosSnapshot) ? videosSnapshot : [];
  for (const row of rows as any[]) {
    const id = typeof row?.youtubeId === 'string' ? row.youtubeId.trim() : '';
    if (!id) continue;
    map.set(id, {
      durationSeconds: typeof row.durationSeconds === 'number' && row.durationSeconds > 0 ? row.durationSeconds : undefined,
      viewCount: typeof row.viewCount === 'number' && row.viewCount > 0 ? row.viewCount : undefined,
      hubs: Array.isArray(row.hubs) ? row.hubs.filter((h: unknown): h is string => typeof h === 'string' && h.trim().length > 0) : [],
      thumbnailUrl: typeof row.thumbnailUrl === 'string' && row.thumbnailUrl.trim() ? row.thumbnailUrl.trim() : undefined,
    });
  }
  cachedVideoMetaMap = map;
  return map;
}

export function stripHashtags(raw: string | undefined | null): string {
  return String(raw ?? '')
    .replace(/\s*#[\p{L}\p{N}_]+/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function sanitizeDisplayCopy(raw: string | undefined | null): string {
  const cleaned = String(raw ?? '')
    .replace(/\s*\u2014\s*/g, ', ')
    .replace(/,\s*,+/g, ',')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned;
}

export function formatDuration(seconds?: number): string {
  if (!seconds || seconds <= 0) return '';
  const total = Math.round(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function formatCompactViews(count?: number): string {
  if (!count || count <= 0) return '';
  if (count >= 1_000_000) {
    const val = (count / 1_000_000).toFixed(count >= 10_000_000 ? 0 : 1).replace(/\.0$/, '');
    return `${val}M views`;
  }
  if (count >= 1_000) {
    const val = (count / 1_000).toFixed(count >= 10_000 ? 0 : 1).replace(/\.0$/, '');
    return `${val}K views`;
  }
  return `${count} ${count === 1 ? 'view' : 'views'}`;
}

export function formatKindLabel(kind: TitleKind): string {
  if (kind === 'tv') return 'TV Series';
  if (kind === 'game') return 'Game';
  return 'Film';
}

export function formatKindShort(kind: TitleKind): string {
  if (kind === 'tv') return 'TV';
  if (kind === 'game') return 'Game';
  return 'Film';
}

export function pieceCue(piece: TitlePiece): string {
  if (piece.kind === 'video') {
    return 'Load in stage';
  }
  return 'Select';
}

export function pieceBadge(piece: TitlePiece): string {
  if (piece.isShort || piece.contentType === 'short') return 'Short';
  if (piece.kind === 'video' || piece.contentType === 'video') return 'Video';
  return 'Article';
}

export function countByType(pieces: readonly TitlePiece[]): TitleCounts {
  let articles = 0;
  let videos = 0;
  let shorts = 0;
  for (const piece of pieces) {
    if (piece.isShort || piece.contentType === 'short') shorts += 1;
    else if (piece.kind === 'video' || piece.contentType === 'video') videos += 1;
    else articles += 1;
  }
  return {
    total: pieces.length,
    articles,
    videos,
    shorts,
    longForm: articles + videos,
  };
}

export function formatInventoryParts(counts: TitleCounts): string[] {
  const parts: string[] = [];
  if (counts.articles > 0) parts.push(`${counts.articles} ${counts.articles === 1 ? 'Article' : 'Articles'}`);
  if (counts.videos > 0) parts.push(`${counts.videos} ${counts.videos === 1 ? 'Video' : 'Videos'}`);
  if (counts.shorts > 0) parts.push(`${counts.shorts} ${counts.shorts === 1 ? 'Short' : 'Shorts'}`);
  return parts;
}

/**
 * Only return factual studio / distributor metadata that is explicitly recorded
 * in src/data/fyc.json. Returns null when no verified metadata exists.
 */
export function getVerifiedTitleMeta(slug: string): VerifiedTitleMeta | null {
  const companies = new Map<string, string>();
  for (const c of (fycConfig as any).companies ?? []) {
    if (c?.key && c?.label) companies.set(String(c.key), formatCompanyTitle(String(c.label)));
  }
  for (const d of (fycConfig as any).distributors ?? []) {
    if (d?.key && d?.label) companies.set(String(d.key), String(d.label));
  }

  for (const season of (fycConfig as any).seasons ?? []) {
    for (const t of season?.titles ?? []) {
      if (t?.key !== slug) continue;
      const studioLabel = t.studioKey ? (companies.get(String(t.studioKey)) ?? null) : null;
      const distributorLabels: string[] = Array.isArray(t.distributors)
        ? t.distributors
            .map((k: string) => companies.get(String(k)) ?? null)
            .filter((v: string | null): v is string => Boolean(v))
        : [];
      if (!studioLabel && distributorLabels.length === 0) return null;
      const parts: string[] = [];
      if (studioLabel) parts.push(studioLabel);
      const extraDist = distributorLabels.filter((lbl: string) => lbl !== studioLabel);
      if (extraDist.length > 0) parts.push(`Dist. ${extraDist.join(', ')}`);
      return {
        studioLabel,
        distributorLabels,
        line: parts.join(' / '),
      };
    }
  }
  return null;
}

function formatCompanyTitle(raw: string): string {
  // Convert all-caps FYC labels (e.g. "UNIVERSAL PICTURES") to clean title case when appropriate.
  if (raw === raw.toUpperCase() && raw.length > 4) {
    return raw
      .toLowerCase()
      .replace(/\b\w/g, (ch) => ch.toUpperCase())
      .replace(/\bMgm\b/g, 'MGM')
      .replace(/\bA24\b/g, 'A24');
  }
  return raw;
}

function isUsableArticleCover(url?: string): boolean {
  const trimmed = String(url ?? '').trim();
  if (!trimmed) return false;
  if (YOUTUBE_LOW_RES_RE.test(trimmed)) return false;
  return true;
}

function isHighResEditorialCover(url?: string): boolean {
  const trimmed = String(url ?? '').trim();
  if (!trimmed) return false;
  if (YOUTUBE_ANY_THUMB_RE.test(trimmed)) return false;
  return true;
}

/**
 * 4-tier deterministic lead artwork / video plate fallback ladder (Spec §6.2):
 *   1. Approved curated keyArt on TitleDefinition (if present)
 *   2. Matching lead piece's high-res editorial article cover or video thumbnail
 *      (prevents visual/headline mismatch when lead is a video or article)
 *   3. Newest high-res editorial article cover -> primary long-form video thumbnail
 *   4. Pure typographic #111111 plate with 3px HQ Red left rule
 */
export function selectLeadMedia(
  entry: TitlePageEntry,
  longFormPieces: readonly TitlePiece[],
  shorts: readonly TitlePiece[],
  catalogDef?: TitleDefinition & { keyArt?: string },
): LeadMediaSpec {
  const curatedKeyArt = typeof catalogDef?.keyArt === 'string' && catalogDef.keyArt.trim()
    ? catalogDef.keyArt.trim()
    : null;
  if (curatedKeyArt) {
    return {
      tier: 1,
      src: curatedKeyArt,
      alt: `${entry.title} key art`,
      isVideo: false,
    };
  }

  // Keep Lead Plate and Lead Headline visually coherent when the lead piece has clean art.
  const lead = longFormPieces[0];
  if (lead?.kind === 'article' && isHighResEditorialCover(lead.thumbnail)) {
    return {
      tier: 2,
      src: lead.thumbnail!,
      alt: lead.title,
      isVideo: false,
      href: lead.href,
    };
  }
  if (lead?.kind === 'video' && lead.youtubeId) {
    const src = lead.thumbnail
      ? lead.thumbnail
      : `https://i.ytimg.com/vi/${encodeURIComponent(lead.youtubeId)}/hqdefault.jpg`;
    return {
      tier: 3,
      src,
      alt: lead.title,
      isVideo: true,
      href: lead.href,
      youtubeId: lead.youtubeId,
      hasVideoPage: Boolean(lead.hasVideoPage),
      playLabel: lead.hasVideoPage ? 'Watch & read' : 'Play video',
    };
  }

  const highResArticle = longFormPieces.find(
    (p) => p.kind === 'article' && isHighResEditorialCover(p.thumbnail),
  );
  if (highResArticle?.thumbnail) {
    return {
      tier: 2,
      src: highResArticle.thumbnail,
      alt: highResArticle.title,
      isVideo: false,
      href: highResArticle.href,
    };
  }

  const usableArticle = longFormPieces.find(
    (p) => p.kind === 'article' && isUsableArticleCover(p.thumbnail),
  );
  if (usableArticle?.thumbnail) {
    return {
      tier: 2,
      src: usableArticle.thumbnail,
      alt: usableArticle.title,
      isVideo: false,
      href: usableArticle.href,
    };
  }

  const primaryVideo = longFormPieces.find((p) => p.kind === 'video' && p.youtubeId);
  if (primaryVideo) {
    const src = primaryVideo.thumbnail
      ? primaryVideo.thumbnail
      : `https://i.ytimg.com/vi/${encodeURIComponent(primaryVideo.youtubeId!)}/hqdefault.jpg`;
    return {
      tier: 3,
      src,
      alt: primaryVideo.title,
      isVideo: true,
      href: primaryVideo.href,
      youtubeId: primaryVideo.youtubeId,
      hasVideoPage: Boolean(primaryVideo.hasVideoPage),
      playLabel: primaryVideo.hasVideoPage ? 'Watch & read' : 'Play video',
    };
  }

  const fallbackShort = shorts.find((p) => p.youtubeId);
  if (fallbackShort) {
    const src = fallbackShort.thumbnail
      ? fallbackShort.thumbnail
      : `https://i.ytimg.com/vi/${encodeURIComponent(fallbackShort.youtubeId!)}/hqdefault.jpg`;
    return {
      tier: 3,
      src,
      alt: stripHashtags(fallbackShort.title),
      isVideo: true,
      href: fallbackShort.href,
      youtubeId: fallbackShort.youtubeId,
      hasVideoPage: false,
      playLabel: 'Play clip',
    };
  }

  return {
    tier: 4,
    src: null,
    alt: entry.title,
    isVideo: false,
  };
}

/**
 * Automatically derive related parent franchise/studio hubs and event links
 * from matched pieces, video hub tags, and explicit titleHubs configuration.
 */
export function getTitleRelatedLinks(
  entry: TitlePageEntry,
  catalogDef?: TitleDefinition,
): { brands: RelatedHubLink[]; events: RelatedHubLink[] } {
  const brandsBySlug = new Map<string, any>();
  for (const b of getFeaturedBrandsLocal()) {
    const slug = b?.slug?.current;
    if (slug) brandsBySlug.set(slug, b);
  }
  const eventsBySlug = new Map<string, any>();
  for (const e of getEventsLocal()) {
    const slug = e?.slug?.current;
    if (slug) eventsBySlug.set(slug, e);
  }

  const videoMeta = getVideoMetaMap();
  const brandHits = new Map<string, { link: RelatedHubLink; count: number }>();
  const eventHits = new Map<string, { link: RelatedHubLink; count: number }>();

  const recordSlug = (slug: string, weight = 1) => {
    if (brandsBySlug.has(slug)) {
      const b = brandsBySlug.get(slug);
      const href = `/featured/${slug}`;
      const existing = brandHits.get(href);
      if (existing) existing.count += weight;
      else brandHits.set(href, { link: { title: String(b.title), href, kind: 'brand' }, count: weight });
    } else if (eventsBySlug.has(slug)) {
      const e = eventsBySlug.get(slug);
      const href = `/events/${slug}`;
      const existing = eventHits.get(href);
      if (existing) existing.count += weight;
      else eventHits.set(href, { link: { title: String(e.title), href, kind: 'event' }, count: weight });
    }
  };

  for (const hubSlug of catalogDef?.titleHubs ?? []) {
    recordSlug(hubSlug, 5);
  }

  for (const piece of entry.pieces) {
    if (piece.hubUrl && piece.hubTitle) {
      if (piece.hubUrl.startsWith('/featured/')) {
        const slug = piece.hubUrl.slice('/featured/'.length).replace(/\/$/, '');
        if (brandsBySlug.has(slug)) recordSlug(slug, 2);
      } else if (piece.hubUrl.startsWith('/events/')) {
        const slug = piece.hubUrl.slice('/events/'.length).replace(/\/$/, '');
        if (eventsBySlug.has(slug)) recordSlug(slug, 2);
      }
    }
    if (piece.youtubeId) {
      const meta = videoMeta.get(piece.youtubeId);
      for (const hubSlug of meta?.hubs ?? []) {
        recordSlug(hubSlug, 1);
      }
    }
  }

  const brands = Array.from(brandHits.values())
    .sort((a, b) => b.count - a.count || a.link.title.localeCompare(b.link.title))
    .map((x) => x.link);

  const events = Array.from(eventHits.values())
    .sort((a, b) => b.count - a.count || a.link.title.localeCompare(b.link.title))
    .map((x) => x.link);

  return { brands, events };
}

/**
 * Resolve responsive, optimized image sources for any title hub piece.
 * Prefers committed local article renditions (src/data/article-images.json)
 * and falls back to getCardImageSources() so raw Substack S3 or Sanity
 * originals never ship unresized into title stages or thumbnails.
 */
export function getTitleThumbSources(piece: TitlePiece): CardImageSources {
  const raw = String(piece.thumbnail ?? '').trim();
  if (raw) {
    const local = localArticleImage(raw);
    if (local) return { src: local.src, srcset: local.srcset };
    return getCardImageSources(raw);
  }
  if (piece.youtubeId) {
    return {
      src: `https://i.ytimg.com/vi/${encodeURIComponent(piece.youtubeId)}/mqdefault.jpg`,
      srcset: '',
    };
  }
  return { src: '', srcset: '' };
}

export function normalizeThumbUrl(piece: TitlePiece): string | null {
  const { src } = getTitleThumbSources(piece);
  return src || null;
}

export function isShortRowMeta(isoDate: string): string {
  const d = new Date(isoDate);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-US', {
    timeZone: 'America/Los_Angeles',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}
