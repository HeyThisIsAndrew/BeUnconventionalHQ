import fycConfig from '../data/fyc.json';
import videosSnapshot from '../data/videos.json';
import { getPublishedArticles, articleHref } from './articles';
import { getVideoPageMap } from './video-pages';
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

const MIN_PIECES = 3;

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
    { slug: 'deadpool-and-wolverine', title: 'Deadpool & Wolverine', kind: 'film', match: /\bdeadpool\b/i, aliases: ['deadpool', 'deadpool and wolverine', 'deadpool & wolverine'] },
    { slug: 'grand-theft-auto-vi', title: 'Grand Theft Auto VI', kind: 'game', match: /\bgta\s*(6|vi)\b|grand\s*theft\s*auto\s*(6|vi)/i, aliases: ['gta vi', 'gta 6', 'grand theft auto vi'] },
  ];

  for (const def of extraTitles) {
    if (seen.has(def.slug)) continue;
    seen.add(def.slug);
    defs.push(def);
  }

  return defs;
}

const CATALOG = buildCatalog();

function matchesDefinition(
  def: TitleDefinition,
  item: { title?: string; tags?: string[]; youtubeTags?: string[]; editorial?: { fycFilm?: string } },
): boolean {
  if (item.editorial?.fycFilm && item.editorial.fycFilm === def.slug) return true;
  if (def.match && item.title && def.match.test(item.title)) return true;

  // Editorial tags are deliberate; YouTube tags often carry broad cross-promo
  // keywords. Never let a tag-only match pull an item whose own headline
  // directly names a different title in the catalog.
  const titleMatchesOther = Boolean(
    item.title &&
      CATALOG.some((other) => other.slug !== def.slug && other.match && other.match.test(item.title!)),
  );
  if (titleMatchesOther) return false;

  const allTags = [...(item.tags ?? []), ...(item.youtubeTags ?? [])].map((t) =>
    String(t).toLowerCase().trim(),
  );
  if (def.aliases?.some((alias) => allTags.includes(alias.toLowerCase()))) return true;
  if (def.match && allTags.some((t) => def.match!.test(t))) return true;
  return false;
}

let cachedPages: TitlePageEntry[] | null = null;

export function getTitlePages(): TitlePageEntry[] {
  if (cachedPages) return cachedPages;

  const articles = getPublishedArticles();
  const videos = (Array.isArray(videosSnapshot) ? videosSnapshot : []).filter(
    (d: any) => d && (d._type === 'video' || d._type === 'short') && d.youtubeId,
  );
  const videoPageMap = getVideoPageMap();
  const brands = getFeaturedBrandsLocal();
  const events = getEventsLocal();

  const pages: TitlePageEntry[] = [];

  for (const def of CATALOG) {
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

export function findTitleForItem(item: {
  title?: string;
  tags?: string[];
  youtubeTags?: string[];
  editorial?: { fycFilm?: string };
}): TitlePageEntry | null {
  const pages = getTitlePages();
  const defsBySlug = new Map(CATALOG.map((d) => [d.slug, d]));
  // Prefer a direct title match over a tag-only match.
  for (const page of pages) {
    const def = defsBySlug.get(page.slug);
    if (def?.match && item.title && def.match.test(item.title)) return page;
  }
  for (const page of pages) {
    const def = defsBySlug.get(page.slug);
    if (def && matchesDefinition(def, item)) return page;
  }
  return null;
}
