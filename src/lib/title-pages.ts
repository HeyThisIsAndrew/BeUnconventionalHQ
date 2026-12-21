import fycConfig from '../data/fyc.json';
import videosSnapshot from '../data/videos.json';
import { getPublishedArticles, articleHref } from './articles';
import { getVideoPageMap, isEligibleVideo } from './video-pages';
import { resolveEntity } from './entity-resolver';
import { getFeaturedBrandsLocal, getEventsLocal } from './local-content';

export type TitleKind = 'film' | 'tv' | 'game';

export interface TitleDefinition {
  slug: string;
  title: string;
  kind: TitleKind;
  match?: RegExp;
  aliases?: string[];
  /** Optional one-line editorial intro. Leave undefined until written. */
  intro?: string;
}

export interface TitlePiece {
  id: string;
  kind: 'article' | 'video';
  title: string;
  isoDate: string;
  href: string;
  youtubeId?: string;
  hasVideoPage?: boolean;
  hubTitle?: string;
  hubUrl?: string;
}

export interface TitlePageEntry {
  slug: string;
  title: string;
  kind: TitleKind;
  intro?: string;
  pieces: TitlePiece[];
}

export interface TitleMatchCandidate {
  id?: string;
  slug?: string;
  youtubeId?: string;
  title?: string;
  tags?: string[];
  youtubeTags?: string[];
  editorial?: { fycFilm?: string; titles?: string[]; excludeTitles?: string[] };
}

const MIN_PIECES = 3;

/**
 * Curated explicit exclusions keyed by title slug -> Set of stable item keys
 * (`article:<slug>` or `video:<youtubeId>`). Prevents broad industry or
 * multi-topic commentary from polluting single-title hubs.
 */
export const TITLE_EXCLUSIONS: Record<string, ReadonlySet<string>> = {
  clayface: new Set(['article:the-suicide-squad-how-james-gunns']),
  'grand-theft-auto-vi': new Set([
    'article:the-game-awards-2026-tickets-on-sale',
    'article:the-wrong-war-why-the-fight-for-physical',
  ]),
};

/**
 * Curated explicit inclusions keyed by title slug -> Set of stable item keys.
 */
export const TITLE_INCLUSIONS: Record<string, ReadonlySet<string>> = {};

function buildCatalog(): TitleDefinition[] {
  const seen = new Set<string>();
  const defs: TitleDefinition[] = [];

  // 1. FYC season titles from src/data/fyc.json
  for (const season of (fycConfig as any).seasons ?? []) {
    for (const t of season.titles ?? []) {
      if (!t?.key || !t?.title || seen.has(t.key)) continue;
      seen.add(t.key);
      defs.push({
        slug: t.key,
        title: t.title,
        kind: (t.kind === 'tv' || t.kind === 'game' ? t.kind : 'film') as TitleKind,
        match: t.match ? new RegExp(t.match, 'i') : undefined,
        aliases: Array.isArray(t.aliases) ? t.aliases : [],
      });
    }
  }

  // 2. Recurring films, shows, and games covered across BUHQ articles and videos
  const extraTitles: TitleDefinition[] = [
    { slug: 'lanterns', title: 'Lanterns', kind: 'tv', match: /\blanterns\b/i, aliases: ['lanterns'] },
    { slug: 'godzilla-minus-zero', title: 'Godzilla Minus Zero', kind: 'film', match: /godzilla\s*minus\s*zero/i, aliases: ['godzilla minus zero'] },
    { slug: 'clayface', title: 'Clayface', kind: 'film', match: /\bclayface\b/i, aliases: ['clayface'] },
    { slug: 'avengers-doomsday', title: 'Avengers: Doomsday', kind: 'film', match: /avengers:?\s*doomsday/i, aliases: ['avengers doomsday'] },
    { slug: 'spider-man-brand-new-day', title: 'Spider-Man: Brand New Day', kind: 'film', match: /brand\s*new\s*day/i, aliases: ['spider-man brand new day', 'spider-man: brand new day'] },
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
    defs.push(def);
  }

  return defs;
}

export const TITLE_CATALOG = buildCatalog();

function itemKey(item: TitleMatchCandidate): string | null {
  if (item.id) return item.id;
  if (item.slug) return `article:${item.slug}`;
  if (item.youtubeId) return `video:${item.youtubeId}`;
  return null;
}

/**
 * Deterministic title matching precedence:
 * 1. Explicit editorial exclusion or inclusion (curated override or item.editorial)
 * 2. Verified existing FYC film assignment (item.editorial.fycFilm)
 * 3. Exact normalized full title or specific approved alias in the headline
 * 4. Curated article editorial `tags` only (NEVER raw `youtubeTags`), and never
 *    when the headline itself names a different catalog title.
 */
export function matchesDefinition(def: TitleDefinition, item: TitleMatchCandidate): boolean {
  const key = itemKey(item);

  // 1. Explicit exclusion / inclusion
  if (item.editorial?.excludeTitles?.includes(def.slug)) return false;
  if (key && TITLE_EXCLUSIONS[def.slug]?.has(key)) return false;
  if (item.editorial?.titles?.includes(def.slug)) return true;
  if (key && TITLE_INCLUSIONS[def.slug]?.has(key)) return true;

  // 2. Verified FYC film assignment
  if (item.editorial?.fycFilm && item.editorial.fycFilm === def.slug) return true;

  // 3. Headline match against specific title pattern
  if (def.match && item.title && def.match.test(item.title)) return true;

  // 4. Curated editorial tags ONLY (never raw YouTube tags)
  const editorialTags = (item.tags ?? []).map((t) => String(t).toLowerCase().trim()).filter(Boolean);
  if (editorialTags.length === 0) return false;

  const titleMatchesOther = Boolean(
    item.title &&
      TITLE_CATALOG.some((other) => other.slug !== def.slug && other.match && other.match.test(item.title!)),
  );
  if (titleMatchesOther) return false;

  const normalizedAliases = new Set([
    def.title.toLowerCase(),
    ...(def.aliases ?? []).map((a) => a.toLowerCase()),
  ]);
  return editorialTags.some((tag) => normalizedAliases.has(tag));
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
      if (!matchesDefinition(def, article)) continue;
      const id = `article:${article.slug}`;
      if (seenIds.has(id)) continue;
      seenIds.add(id);
      const entity = resolveEntity(article, { brands, events });
      pieces.push({
        id,
        kind: 'article',
        title: article.title,
        isoDate: article.isoDate,
        href: articleHref(article),
        hubTitle: entity?.title,
        hubUrl: entity?.url,
      });
    }

    for (const video of videos) {
      if (!matchesDefinition(def, video)) continue;
      const ytId = String(video.youtubeId || '');
      if (!ytId) continue;
      const id = `video:${ytId}`;
      if (seenIds.has(id)) continue;
      seenIds.add(id);
      const pageHref = videoPageMap[ytId];
      const entity = resolveEntity(video, { brands, events });
      pieces.push({
        id,
        kind: 'video',
        title: String(video.title || ''),
        isoDate: video.publishedAt || '',
        href: pageHref || `https://www.youtube.com/watch?v=${encodeURIComponent(ytId)}`,
        youtubeId: ytId,
        hasVideoPage: Boolean(pageHref),
        hubTitle: entity?.title,
        hubUrl: entity?.url,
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
  // Prefer a direct headline match over a curated-tag match.
  for (const page of pages) {
    const def = defsBySlug.get(page.slug);
    if (def?.match && item.title && def.match.test(item.title) && matchesDefinition(def, item)) {
      return page;
    }
  }
  for (const page of pages) {
    const def = defsBySlug.get(page.slug);
    if (def && matchesDefinition(def, item)) return page;
  }
  return null;
}
