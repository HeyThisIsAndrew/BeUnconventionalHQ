import fycConfig from '../../data/fyc.json';
import videosSnapshot from '../../data/videos.json';
import { localArticleImage } from '../../lib/article-images';
import { getCardImageSources, type CardImageSources } from '../../lib/card-images';
import { TITLE_CATALOG, getTitlePages, type TitleDefinition, type TitleKind, type TitlePageEntry, type TitlePiece } from '../../lib/title-pages';
import { mayStandFor, pickArtPiece, type RegistryArt, type TitleArtKind } from '../../lib/title-art';
import { getFeaturedBrandsLocal, getEventsLocal, urlFor, getImageDimensions, isSanityImageRef } from '../../lib/local-content';
import { isExcludedFromHub } from '../../lib/hub-coverage';
import { getLatestCoverageDate } from '../../lib/latest-coverage';
import titleRegistry from '../../data/title-registry.json';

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
  logo: { src: string; width: number; height: number } | null;
}

export interface TitleCounts {
  total: number;
  articles: number;
  videos: number;
  shorts: number;
  longForm: number;
}

export interface VerifiedTitleMeta {
  studioLabel: string | null;
  distributorLabels: string[];
  line: string;
}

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
  if (kind === 'tv') return 'TV';
  if (kind === 'game') return 'Game';
  return 'Film';
}

/** What a piece IS: its editorial format when it has one (a review reads
 *  REVIEW, as it does on every card), otherwise its medium. */
export function pieceBadge(piece: TitlePiece): string {
  if (piece.isShort || piece.contentType === 'short') return 'Short';
  if (piece.coverageType) return piece.coverageType;
  return piece.kind === 'video' ? 'Video' : 'Article';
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

/**
 * The piece a title opens on: its newest article or long-form video, and a
 * Short only when the title has nothing longer.
 */
export function getLeadPiece(pieces: readonly TitlePiece[]): TitlePiece | null {
  return pieces.find((p) => !p.isShort && p.contentType !== 'short') ?? pieces[0] ?? null;
}

export interface ResolvedTitleArt extends CardImageSources {
  kind: TitleArtKind;
  credit: string;
  focus?: 'left' | 'right';
}

/** A studio's own upload. `date` is when it was posted, with its offset. */
export interface TitleTrailer {
  id: string;
  title: string;
  source: string;
  date: string;
  seconds: number;
  note: string;
}

interface RegistryEntry {
  art?: RegistryArt;
  /** Which side a 4:3 phone tile keeps, for art whose lettering a centre crop cuts. */
  artFocus?: 'left' | 'right';
  logo?: RegistryArt;
  releaseDate?: string;
  /** The year it came or comes out, for a title with no exact `releaseDate` here. */
  releaseYear?: number;
  /** How its logo arrives (styles/modules/logo-glitch.css). */
  logoEffect?: 'glitch';
  trailers?: TitleTrailer[];
  /** The owner's own words on the film, under the trailers. */
  about?: string;
  /** Official character stills under `about`: `-1600.webp` with an 800 beside it. `focus` keeps the face in a narrow panel. */
  stills?: { src: string; name: string; focus: string }[];
  /** The studio's own site for the film. */
  officialSite?: string;
  seoTitle?: string;
  seoDescription?: string;
  shareImage?: string;
}

const registryEntry = (slug: string) =>
  (titleRegistry as unknown as { titles: Record<string, RegistryEntry> }).titles[slug];

/** The registry's optional extras for a title the HQ is pushing. */
export function getTitleExtras(slug: string) {
  const { releaseDate = '', logoEffect, trailers = [], about = '', stills = [], officialSite = '', seoTitle = '', seoDescription = '', shareImage = '' } = registryEntry(slug) ?? {};
  return { releaseDate, logoEffect, trailers, about, stills, officialSite, seoTitle, seoDescription, shareImage };
}

const ART_WIDTHS = [480, 760, 1200, 1600];
function artSources(raw: string): CardImageSources {
  /* A committed file: /assets/titles/<name>-1600.webp, with one per width beside it;
     1920 is for the title page's own stage at 2x. */
  if (raw.startsWith('/assets/titles/')) {
    const at = (w: number) => raw.replace(/-\d+\.webp$/, `-${w}.webp`);
    return { src: at(760), srcset: [...ART_WIDTHS, 1920].map((w) => `${at(w)} ${w}w`).join(', ') };
  }
  if (isSanityImageRef(raw)) {
    const at = (w: number) => urlFor(raw).width(w).auto('format').url();
    return { src: at(760), srcset: ART_WIDTHS.map((w) => `${at(w)} ${w}w`).join(', ') };
  }
  return getTitleThumbSources({ thumbnail: raw });
}

/**
 * The picture that stands for a title, by the rule in src/lib/title-art.ts:
 * the registry's own `art`, else a piece about this title alone, else null
 * and the caller sets the name in type.
 */
export function getTitleArt(slug: string): ResolvedTitleArt | null {
  const entry = registryEntry(slug);
  const own = entry?.art;
  const focus = entry?.artFocus;
  if (own?.src) return { ...artSources(own.src), kind: own.kind, credit: own.credit, focus };
  const def = TITLE_CATALOG.find((d) => d.slug === slug);
  const page = getTitlePages().find((p) => p.slug === slug);
  const piece = def && page ? pickArtPiece(page.pieces, def, TITLE_CATALOG) : null;
  return piece ? { ...getTitleThumbSources(piece), kind: 'article-art', credit: '', focus } : null;
}

/** The year a title came or comes out, from its date or its `releaseYear`; '' when neither is known. */
export function getTitleYear(slug: string): string {
  const { releaseDate, releaseYear } = registryEntry(slug) ?? {};
  return releaseDate ? releaseDate.slice(0, 4) : releaseYear ? String(releaseYear) : '';
}

/** Every title, the one whose coverage moved last first, with its art. */
export function getTitlesByLatest() {
  return [...getTitlePages()]
    .sort((a, b) => a.title.localeCompare(b.title))
    .map((entry) => ({ entry, art: getTitleArt(entry.slug), day: getLatestCoverageDate(entry.pieces) }))
    .filter((p) => p.day)
    .sort((a, b) => b.day.localeCompare(a.day));
}

/** The wall of title art (/titles and the homepage banner): whole rows of three, nine at most. */
export function getTitleWall() {
  const wall = getTitlesByLatest().flatMap(({ entry, art }) => (art ? [{ entry, art }] : [])).slice(0, 9);
  return wall.slice(0, wall.length - (wall.length % 3));
}

/** The title's official wordmark, sized for `height` CSS px at 2x, or null. */
export function getTitleLogo(slug: string, height: number): { src: string; width: number; height: number } | null {
  const raw = registryEntry(slug)?.logo?.src;
  if (!raw) return null;
  /* A committed logo carries its size in its name, as a Sanity ref does. */
  const local = raw.match(/^\/assets\/titles\/.+-(\d+)x(\d+)\.webp$/);
  if (local) return { src: raw, width: Math.round(height * (Number(local[1]) / Number(local[2]))), height };
  const ratio = getImageDimensions(raw)?.aspectRatio ?? 3;
  return { src: urlFor(raw).height(height * 2).auto('format').url(), width: Math.round(height * ratio), height };
}

/** Whether this piece's own picture may open the title's stage. */
export function pieceMayStandFor(piece: TitlePiece, slug: string): boolean {
  const def = TITLE_CATALOG.find((d) => d.slug === slug);
  return Boolean(def && mayStandFor(piece, def, TITLE_CATALOG));
}

/**
 * Automatically derive related parent franchise/studio hubs and event links
 * from matched pieces, video hub tags, and explicit titleHubs configuration.
 */
/** A hub or event's own logo, sized for a logo tile. */
export function getHubLogo(doc: any): { src: string; width: number; height: number } | null {
  const logo = doc?.logo;
  if (!logo) return null;
  const ratio = getImageDimensions(logo)?.aspectRatio || 3;
  return { src: urlFor(logo).height(176).auto('format').url(), width: Math.round(88 * ratio), height: 88 };
}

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
      else brandHits.set(href, { link: { title: String(b.title), href, kind: 'brand', logo: getHubLogo(b) }, count: weight });
    } else if (eventsBySlug.has(slug)) {
      const e = eventsBySlug.get(slug);
      const href = `/events/${slug}`;
      const existing = eventHits.get(href);
      if (existing) existing.count += weight;
      else eventHits.set(href, { link: { title: String(e.title), href, kind: 'event', logo: getHubLogo(e) }, count: weight });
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
        /* A hub that names this video in `excludeCoverage` is not related to
           it, whatever its tags say: the Odyssey vlog mentions Doomsday. */
        const hub = brandsBySlug.get(hubSlug) ?? eventsBySlug.get(hubSlug);
        if (isExcludedFromHub({ youtubeId: piece.youtubeId }, hub)) continue;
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
 * The same picture for the stage, which spans more than half the window. A
 * committed article rendition stops at 1440, sized for the reading column, so
 * on a large screen an article leading its title went soft. The CDN's wider
 * files join the ladder, and only a screen that needs one fetches it. A
 * rendition that stops short of 1440 has stopped at its original.
 */
export function getTitleStageSources(piece: Pick<TitlePiece, 'thumbnail' | 'youtubeId'>): CardImageSources {
  const own = getTitleThumbSources(piece);
  if (!own.src.startsWith('/article-images/') || !/ 1440w$/.test(own.srcset)) return own;
  const wider = getCardImageSources(piece.thumbnail)
    .srcset.split(', ')
    .filter((c) => Number(c.match(/ (\d+)w$/)?.[1]) > 1440);
  return { src: own.src, srcset: [own.srcset, ...wider].join(', ') };
}

/**
 * Resolve responsive, optimized image sources for any title hub piece.
 * Prefers committed local article renditions (src/data/article-images.json)
 * and falls back to getCardImageSources() so raw Substack S3 or Sanity
 * originals never ship unresized into title stages or thumbnails.
 */
export function getTitleThumbSources(piece: Pick<TitlePiece, 'thumbnail' | 'youtubeId'>): CardImageSources {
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
