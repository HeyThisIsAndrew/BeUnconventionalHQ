import fycConfig from '../data/fyc.json';
import videosSnapshot from '../data/videos.json';
import titleOverridesRaw from '../data/title-overrides.json';
import { getPublishedArticles, articleHref } from './articles';
import { getVideoPageMap, isEligibleVideo } from './video-pages';
import { resolveEntity } from './entity-resolver';
import { getFeaturedBrandsLocal, getEventsLocal } from './local-content';
import { getDisplayTagSlots } from './tags';
import {
  cleanDescription,
  evaluateTitleAssociation,
  normalizeOverrideStore,
  buildReviewQueue,
  type AssociationEvidence,
  type TitleDefinition,
  type TitleKind,
  type TitleMatchCandidate,
} from './title-matching';

export type { AssociationEvidence, TitleDefinition, TitleKind, TitleMatchCandidate };

export interface TitlePiece {
  id: string;
  /** Kept as 'article' | 'video' for backwards compatibility with existing templates. */
  kind: 'article' | 'video';
  /** Granular content type so Title Hubs can split long-form videos and Shorts cleanly. */
  contentType: 'article' | 'video' | 'short';
  isShort: boolean;
  /** Editorial format (REVIEW, ANALYSIS, ...) from getDisplayTagSlots(), so a
      piece reads the same here as on every card. '' when unclassified. */
  coverageType: string;
  title: string;
  description?: string;
  thumbnail?: string;
  isoDate: string;
  href: string;
  youtubeId?: string;
  hasVideoPage?: boolean;
  hubTitle?: string;
  hubUrl?: string;
  evidence?: AssociationEvidence;
}

export interface TitlePageEntry {
  slug: string;
  title: string;
  kind: TitleKind;
  intro?: string;
  pieces: TitlePiece[];
}

const MIN_PIECES = 3;

const normalizedOverrides = normalizeOverrideStore(titleOverridesRaw as any);

/**
 * Curated explicit exclusions keyed by title slug -> Set of stable item keys
 * (`article:<slug>` or `video:<youtubeId>`). Prevents broad industry or
 * multi-topic commentary from polluting single-title hubs.
 * Backed by persistent overrides in src/data/title-overrides.json.
 */
export const TITLE_EXCLUSIONS: Record<string, ReadonlySet<string>> = {
  clayface: new Set([
    'article:the-suicide-squad-how-james-gunns',
    ...(normalizedOverrides.clayface?.exclude ?? []),
  ]),
  'grand-theft-auto-vi': new Set([
    'article:the-game-awards-2026-tickets-on-sale',
    'article:the-wrong-war-why-the-fight-for-physical',
    ...(normalizedOverrides['grand-theft-auto-vi']?.exclude ?? []),
  ]),
  ...Object.fromEntries(
    Object.entries(normalizedOverrides)
      .filter(([slug]) => slug !== 'clayface' && slug !== 'grand-theft-auto-vi' && normalizedOverrides[slug].exclude.size > 0)
      .map(([slug, cfg]) => [slug, cfg.exclude]),
  ),
};

/**
 * Curated explicit inclusions keyed by title slug -> Set of stable item keys.
 * Backed by persistent overrides in src/data/title-overrides.json.
 */
export const TITLE_INCLUSIONS: Record<string, ReadonlySet<string>> = Object.fromEntries(
  Object.entries(normalizedOverrides)
    .filter(([, cfg]) => cfg.include.size > 0)
    .map(([slug, cfg]) => [slug, cfg.include]),
);

function buildCatalog(): TitleDefinition[] {
  const seen = new Set<string>();
  const defs: TitleDefinition[] = [];

  // 1. FYC season titles from src/data/fyc.json
  for (const season of (fycConfig as any).seasons ?? []) {
    for (const t of season.titles ?? []) {
      if (!t?.key || !t?.title || t.titlePage === false || seen.has(t.key)) continue;
      seen.add(t.key);
      defs.push({
        slug: t.key,
        title: t.title,
        kind: (t.kind === 'tv' || t.kind === 'game' ? t.kind : 'film') as TitleKind,
        match: t.match ? new RegExp(t.match, 'i') : undefined,
        aliases: Array.isArray(t.aliases) ? t.aliases : [],
        titleHubs: Array.from(normalizedOverrides[t.key]?.titleHubs ?? []),
      });
    }
  }

  // 2. Recurring films, shows, and games covered across BUHQ articles and videos
  const extraTitles: TitleDefinition[] = [
    { slug: 'lanterns', title: 'Lanterns', kind: 'tv', match: /\blanterns\b/i, aliases: ['lanterns'] },
    { slug: 'godzilla-minus-zero', title: 'Godzilla Minus Zero', kind: 'film', match: /godzilla\s*minus\s*zero/i, aliases: ['godzilla minus zero'] },
    { slug: 'clayface', title: 'Clayface', kind: 'film', match: /\bclayface\b/i, aliases: ['clayface'] },
    {
      slug: 'avengers-doomsday',
      title: 'Avengers: Doomsday',
      kind: 'film',
      match: /avengers:?\s*doomsday/i,
      aliases: ['avengers doomsday'],
      titleHubs: ['avengers-doomsday-premiere'],
    },
    { slug: 'spider-man-brand-new-day', title: 'Spider-Man: Brand New Day', kind: 'film', match: /brand\s*new\s*day/i, aliases: ['spider-man brand new day', 'spider-man: brand new day'] },
    { slug: 'spider-man-beyond-the-spider-verse', title: 'Spider-Man: Beyond the Spider-Verse', kind: 'film', match: /beyond\s*the\s*spider-?\s*verse/i, aliases: ['spider-man beyond the spider-verse', 'beyond the spider-verse'], intro: "There are so many questions I have. Will Miles be able to save his dad? How are they going to end this trilogy? And just how epic is this film going to be, especially since it is the first animated feature built and designed from the ground up for IMAX's expanded 1.43:1 format? Which is incredible. Spider-Man: Beyond the Spider-Verse releases in theaters June 18, 2027, and I can't wait to see it in IMAX." },
    { slug: 'spider-noir', title: 'Spider-Noir', kind: 'tv', match: /spider-?noir/i, aliases: ['spider-noir', 'spider noir'] },
    { slug: 'mortal-kombat-2', title: 'Mortal Kombat II', kind: 'film', match: /mortal\s*kombat\s*(2|ii)\b/i, aliases: ['mortal kombat 2', 'mortal kombat ii'] },
    { slug: 'resident-evil', title: 'Resident Evil', kind: 'film', match: /resident\s*evil/i, aliases: ['resident evil'] },
    { slug: 'superman', title: 'Superman', kind: 'film', match: /\bsuperman\b/i, aliases: ['superman'] },
    {
      slug: 'deadpool-and-wolverine',
      title: 'Deadpool & Wolverine',
      kind: 'film',
      match: /deadpool\s*(?:&|and|\+)\s*wolverine/i,
      aliases: ['deadpool and wolverine', 'deadpool & wolverine'],
    },
    {
      slug: 'grand-theft-auto-vi',
      title: 'Grand Theft Auto VI',
      kind: 'game',
      match: /\bgta\s*(6|vi)\b|grand\s*theft\s*auto\s*(6|vi)/i,
      aliases: ['gta vi', 'gta 6', 'grand theft auto vi'],
    },
  ];

  for (const def of extraTitles) {
    if (seen.has(def.slug)) continue;
    seen.add(def.slug);
    const mergedHubs = Array.from(
      new Set([...(def.titleHubs ?? []), ...(normalizedOverrides[def.slug]?.titleHubs ?? [])]),
    );
    defs.push({ ...def, titleHubs: mergedHubs });
  }

  return defs;
}

export const TITLE_CATALOG = buildCatalog();

function toVideoCandidate(video: any): TitleMatchCandidate {
  const ytId = String(video.youtubeId || '');
  return {
    id: `video:${ytId}`,
    youtubeId: ytId,
    title: typeof video.title === 'string' ? video.title : undefined,
    description: typeof video.description === 'string' ? video.description : undefined,
    tags: Array.isArray(video.tags) ? video.tags : undefined,
    youtubeTags: Array.isArray(video.youtubeTags) ? video.youtubeTags : undefined,
    hubs: Array.isArray(video.hubs) ? video.hubs : undefined,
    series: typeof video.series === 'string' ? video.series : undefined,
    editorial: video.editorial,
  };
}

/**
 * Explainable association lookup backed by the 9-tier deterministic engine
 * in src/lib/title-matching.ts.
 */
export function getAssociationEvidence(
  def: TitleDefinition,
  item: TitleMatchCandidate,
): AssociationEvidence {
  return evaluateTitleAssociation(def, item, TITLE_CATALOG, normalizedOverrides);
}

export function matchesDefinition(def: TitleDefinition, item: TitleMatchCandidate): boolean {
  return getAssociationEvidence(def, item).decision === 'include';
}

export function getTitleReviewSuggestions(): AssociationEvidence[] {
  const articles = getPublishedArticles();
  const videos = (Array.isArray(videosSnapshot) ? videosSnapshot : [])
    .filter(isEligibleVideo)
    .map(toVideoCandidate);
  return buildReviewQueue([...articles, ...videos], TITLE_CATALOG, normalizedOverrides);
}

let cachedPages: TitlePageEntry[] | null = null;

export function getTitlePages(): TitlePageEntry[] {
  if (cachedPages) return cachedPages;

  const articles = getPublishedArticles();
  const videos = (Array.isArray(videosSnapshot) ? videosSnapshot : []).filter(isEligibleVideo);
  const videoPageMap = getVideoPageMap();
  const brands = getFeaturedBrandsLocal();
  const events = getEventsLocal();

  const pages: TitlePageEntry[] = [];

  for (const def of TITLE_CATALOG) {
    const pieces: TitlePiece[] = [];
    const seenIds = new Set<string>();

    for (const article of articles) {
      const evidence = getAssociationEvidence(def, article);
      if (evidence.decision !== 'include') continue;
      const id = `article:${article.slug}`;
      if (seenIds.has(id)) continue;
      seenIds.add(id);
      const entity = resolveEntity(article, { brands, events });
      pieces.push({
        id,
        kind: 'article',
        contentType: 'article',
        isShort: false,
        coverageType: getDisplayTagSlots(article).type,
        title: article.title,
        description: article.editorial?.excerpt || article.excerpt || undefined,
        thumbnail: article.image || undefined,
        isoDate: article.isoDate,
        href: articleHref(article),
        hubTitle: entity?.title,
        hubUrl: entity?.url,
        evidence,
      });
    }

    for (const video of videos) {
      const ytId = String(video.youtubeId || '');
      if (!ytId) continue;
      const evidence = getAssociationEvidence(def, toVideoCandidate(video));
      if (evidence.decision !== 'include') continue;
      const id = `video:${ytId}`;
      if (seenIds.has(id)) continue;
      seenIds.add(id);
      const pageHref = videoPageMap[ytId];
      const entity = resolveEntity(video, { brands, events });
      const effectiveType = video.manualTypeOverride || video._type || 'video';
      const isShort = video.manualTypeOverride
        ? video.manualTypeOverride === 'short'
        : effectiveType === 'short' || Boolean(video.isShort);
      pieces.push({
        id,
        kind: 'video',
        contentType: isShort ? 'short' : 'video',
        isShort,
        coverageType: getDisplayTagSlots(video).type,
        title: String(video.title || ''),
        description: video.editorial?.excerpt || cleanDescription(video.description) || undefined,
        thumbnail:
          String(video.thumbnailUrl || '').trim() ||
          `https://i.ytimg.com/vi/${encodeURIComponent(ytId)}/mqdefault.jpg`,
        isoDate: video.publishedAt || '',
        href: pageHref || `https://www.youtube.com/watch?v=${encodeURIComponent(ytId)}`,
        youtubeId: ytId,
        hasVideoPage: Boolean(pageHref),
        hubTitle: entity?.title,
        hubUrl: entity?.url,
        evidence,
      });
    }

    if (pieces.length < MIN_PIECES) continue;

    pieces.sort((a, b) => new Date(b.isoDate).getTime() - new Date(a.isoDate).getTime());
    pages.push({
      slug: def.slug,
      title: def.title,
      kind: def.kind,
      intro: def.intro,
      pieces,
    });
  }

  cachedPages = pages.sort((a, b) => b.pieces.length - a.pieces.length);
  return cachedPages;
}

export function findTitleForItem(item: TitleMatchCandidate): TitlePageEntry | null {
  const pages = getTitlePages();
  const defsBySlug = new Map(TITLE_CATALOG.map((d) => [d.slug, d]));
  // Prefer a direct headline/override/FYC match over tag or description evidence.
  let best: { page: TitlePageEntry; tier: number } | null = null;
  for (const page of pages) {
    const def = defsBySlug.get(page.slug);
    if (!def) continue;
    const ev = getAssociationEvidence(def, item);
    if (ev.decision !== 'include') continue;
    if (!best || ev.tier < best.tier) {
      best = { page, tier: ev.tier };
    }
  }
  return best?.page ?? null;
}
