import videoPagesRaw from '../data/video-pages.json';
import videosSnapshot from '../data/videos.json';
import { getPublishedArticles, type ArticleRecord } from './articles';

export interface VideoPageConfig {
  slug: string;
  title?: string;
  summary: string[];
  relatedArticles?: string[];
}

export interface VideoPageEntry {
  youtubeId: string;
  slug: string;
  title: string;
  originalTitle: string;
  publishedAt: string;
  thumbnailUrl: string;
  durationSeconds?: number;
  summary: string[];
  relatedArticles: ArticleRecord[];
  hubs: string[];
  youtubeTags: string[];
}

const ELIGIBLE_TYPES = new Set(['video', 'short']);

/**
 * Shared publication eligibility filter for videos.json records.
 * Strictly enforces effective type (respecting manualTypeOverride),
 * publication contentStatus (requiring 'published', excluding 'needs-review',
 * 'retired', and drafts), and excludes mock, hidden, draft, retired, and
 * non-public videos.
 */
export function isEligibleVideo(doc: any): boolean {
  if (!doc) return false;
  const effectiveType = String(doc.manualTypeOverride || doc._type || '').trim();
  if (!ELIGIBLE_TYPES.has(effectiveType)) return false;
  if (!doc.youtubeId || !String(doc.title || '').trim()) return false;
  if (doc.isMock || doc.hidden || doc.draft || doc.retired) return false;
  if (doc.contentStatus !== 'published') return false;
  if (doc.status && doc.status !== 'published') return false;
  if (doc.privacyStatus && doc.privacyStatus !== 'public') return false;
  return true;
}

const rawEntries = videoPagesRaw as Record<string, unknown>;
const allVideoDocs = (Array.isArray(videosSnapshot) ? videosSnapshot : []).filter(isEligibleVideo);

function findVideoDoc(youtubeId: string): any | undefined {
  return allVideoDocs.find((doc: any) => doc.youtubeId === youtubeId);
}

export function validateVideoPages(
  entries: Record<string, unknown> = rawEntries,
  videos: any[] = allVideoDocs,
  articles: ArticleRecord[] = getPublishedArticles(),
): string[] {
  const errors: string[] = [];
  const seenSlugs = new Set<string>();
  const videoById = new Map(videos.map((v) => [String(v.youtubeId), v]));
  const articleSlugs = new Set(articles.map((a) => a.slug));

  for (const [key, value] of Object.entries(entries)) {
    if (key.startsWith('_')) continue;
    if (!value || typeof value !== 'object') {
      errors.push(`${key}: config entry must be an object`);
      continue;
    }
    const cfg = value as Partial<VideoPageConfig>;
    const slug = typeof cfg.slug === 'string' ? cfg.slug.trim() : '';
    if (!slug) {
      errors.push(`${key}: missing slug`);
    } else if (seenSlugs.has(slug)) {
      errors.push(`${key}: duplicate slug "${slug}"`);
    } else {
      seenSlugs.add(slug);
    }

    const summary = Array.isArray(cfg.summary)
      ? cfg.summary.map((p) => String(p).trim()).filter(Boolean)
      : [];
    if (summary.length === 0) {
      errors.push(`${key}: empty summary`);
    }

    const doc = videoById.get(key);
    if (!doc) {
      errors.push(`${key}: YouTube record not found or ineligible`);
    } else {
      const ts = Date.parse(String(doc.publishedAt || ''));
      if (Number.isNaN(ts)) {
        errors.push(`${key}: invalid publishedAt date`);
      }
      if (!String(doc.thumbnailUrl || '').trim()) {
        errors.push(`${key}: missing thumbnailUrl`);
      }
    }

    for (const rel of cfg.relatedArticles ?? []) {
      if (!articleSlugs.has(rel)) {
        errors.push(`${key}: related article "${rel}" not found`);
      }
    }
  }

  return errors;
}

export function getVideoPages(): VideoPageEntry[] {
  const articles = getPublishedArticles();
  const bySlug = new Map(articles.map((a) => [a.slug, a]));
  const pages: VideoPageEntry[] = [];
  const seenSlugs = new Set<string>();

  for (const [key, value] of Object.entries(rawEntries)) {
    if (key.startsWith('_') || !value || typeof value !== 'object') continue;
    const cfg = value as Partial<VideoPageConfig>;
    const slug = typeof cfg.slug === 'string' ? cfg.slug.trim() : '';
    const summary = Array.isArray(cfg.summary)
      ? cfg.summary.map((p) => String(p).trim()).filter(Boolean)
      : [];
    if (!slug || seenSlugs.has(slug) || summary.length === 0) continue;

    const doc = findVideoDoc(key);
    if (!doc) continue;
    if (Number.isNaN(Date.parse(String(doc.publishedAt || '')))) continue;

    seenSlugs.add(slug);

    const explicitRelated = (cfg.relatedArticles ?? [])
      .map((s) => bySlug.get(s))
      .filter((a): a is ArticleRecord => Boolean(a));

    const fallbackRelated =
      explicitRelated.length > 0
        ? explicitRelated
        : articles
            .filter((a) => {
              const tags = new Set((a.tags ?? []).map((t) => t.toLowerCase()));
              return (doc.youtubeTags ?? []).some((t: string) => tags.has(String(t).toLowerCase()));
            })
            .slice(0, 3);

    pages.push({
      youtubeId: key,
      slug,
      title: String(cfg.title || doc.title || '').trim(),
      originalTitle: String(doc.title || '').trim(),
      publishedAt: String(doc.publishedAt || ''),
      thumbnailUrl: String(doc.thumbnailUrl || ''),
      durationSeconds: typeof doc.durationSeconds === 'number' ? doc.durationSeconds : undefined,
      summary,
      relatedArticles: fallbackRelated,
      hubs: Array.isArray(doc.hubs) ? doc.hubs : [],
      youtubeTags: Array.isArray(doc.youtubeTags) ? doc.youtubeTags : [],
    });
  }

  return pages.sort(
    (a, b) => new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime(),
  );
}

export function getVideoPageMap(): Record<string, string> {
  const map: Record<string, string> = {};
  for (const page of getVideoPages()) {
    map[page.youtubeId] = `/videos/${page.slug}`;
  }
  return map;
}

export function getVideoPageHref(youtubeId: string): string | null {
  return getVideoPageMap()[youtubeId] ?? null;
}

export function isoDuration(seconds?: number): string | undefined {
  if (!seconds || seconds <= 0) return undefined;
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  let out = 'PT';
  if (h > 0) out += `${h}H`;
  if (m > 0) out += `${m}M`;
  if (s > 0 || (h === 0 && m === 0)) out += `${s}S`;
  return out;
}
