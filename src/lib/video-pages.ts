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

const rawEntries = videoPagesRaw as Record<string, unknown>;
const allVideoDocs = (Array.isArray(videosSnapshot) ? videosSnapshot : []).filter(
  (doc: any) => doc && (doc._type === 'video' || doc._type === 'short') && doc.youtubeId,
);

function findVideoDoc(youtubeId: string): any | undefined {
  return allVideoDocs.find((doc: any) => doc.youtubeId === youtubeId);
}

export function getVideoPages(): VideoPageEntry[] {
  const articles = getPublishedArticles();
  const bySlug = new Map(articles.map((a) => [a.slug, a]));
  const pages: VideoPageEntry[] = [];

  for (const [key, value] of Object.entries(rawEntries)) {
    if (key.startsWith('_') || !value || typeof value !== 'object') continue;
    const cfg = value as Partial<VideoPageConfig>;
    const summary = Array.isArray(cfg.summary)
      ? cfg.summary.map((p) => String(p).trim()).filter(Boolean)
      : [];
    if (!cfg.slug || summary.length === 0) continue;

    const doc = findVideoDoc(key);
    if (!doc) continue;

    const explicitRelated = (cfg.relatedArticles ?? [])
      .map((slug) => bySlug.get(slug))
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
      slug: String(cfg.slug).trim(),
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
