import fycConfig from '../data/fyc.json';
import videosSnapshot from '../data/videos.json';
import titleOverridesRaw from '../data/title-overrides.json';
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
  /** Explicitly configured title-specific hub slugs (never generic franchise hubs). */
  titleHubs?: string[];
  /** Optional one-line editorial intro. Leave undefined until written. */
  intro?: string;
}

export interface TitlePiece {
  id: string;
  /** Kept as 'article' | 'video' for backwards compatibility with existing templates. */
  kind: 'article' | 'video';
  /** Granular content type so Title Hubs can split long-form videos and Shorts cleanly. */
  contentType: 'article' | 'video' | 'short';
  isShort: boolean;
  title: string;
  description?: string;
  thumbnail?: string;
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
  description?: string;
  excerpt?: string;
  tags?: string[];
  youtubeTags?: string[];
  hubs?: string[];
  series?: string;
  editorial?: {
    fycFilm?: string;
    titles?: string[];
    excludeTitles?: string[];
    verifiedTitles?: string[];
    excerpt?: string;
  };
}

const MIN_PIECES = 3;

const overrideTitles = ((titleOverridesRaw as any)?.titles ?? {}) as Record<
  string,
  {
    titleHubs?: string[];
    include?: Array<string | { id: string; reason?: string }>;
    exclude?: Array<string | { id: string; reason?: string }>;
  }
>;

function extractOverrideIds(list: Array<string | { id: string; reason?: string }> | undefined): string[] {
  if (!Array.isArray(list)) return [];
  return list
    .map((entry) => (typeof entry === 'string' ? entry : entry?.id))
    .filter((id): id is string => typeof id === 'string' && id.trim().length > 0);
}

/**
 * Curated explicit exclusions keyed by title slug -> Set of stable item keys
 * (`article:<slug>` or `video:<youtubeId>`). Prevents broad industry or
 * multi-topic commentary from polluting single-title hubs.
 * Merged with persistent overrides in src/data/title-overrides.json.
 */
export const TITLE_EXCLUSIONS: Record<string, ReadonlySet<string>> = {
  clayface: new Set([
    'article:the-suicide-squad-how-james-gunns',
    ...extractOverrideIds(overrideTitles.clayface?.exclude),
  ]),
  'grand-theft-auto-vi': new Set([
    'article:the-game-awards-2026-tickets-on-sale',
    'article:the-wrong-war-why-the-fight-for-physical',
    ...extractOverrideIds(overrideTitles['grand-theft-auto-vi']?.exclude),
  ]),
  ...Object.fromEntries(
    Object.entries(overrideTitles)
      .filter(([slug]) => slug !== 'clayface' && slug !== 'grand-theft-auto-vi')
      .map(([slug, cfg]) => [slug, new Set(extractOverrideIds(cfg?.exclude))])
      .filter(([, set]) => (set as Set<string>).size > 0),
  ),
};

/**
 * Curated explicit inclusions keyed by title slug -> Set of stable item keys.
 * Merged with persistent overrides in src/data/title-overrides.json.
 */
export const TITLE_INCLUSIONS: Record<string, ReadonlySet<string>> = Object.fromEntries(
  Object.entries(overrideTitles)
    .map(([slug, cfg]) => [slug, new Set(extractOverrideIds(cfg?.include))])
    .filter(([, set]) => (set as Set<string>).size > 0),
);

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
        titleHubs: overrideTitles[t.key]?.titleHubs ?? [],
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
      new Set([...(def.titleHubs ?? []), ...(overrideTitles[def.slug]?.titleHubs ?? [])]),
    );
    defs.push({ ...def, titleHubs: mergedHubs });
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

function cleanDescription(raw?: string): string {
  if (!raw) return '';
  let text = String(raw).split(/━━━━━━━━━━━━/)[0];
  text = text.replace(/\r\n/g, '\n');
  const kept: string[] = [];
  let inBoilerplateSection = false;
  for (const rawLine of text.split('\n')) {
    const line = rawLine.trim();
    if (!line) continue;
    if (/^(?:production notes|the be unconventional hq setup|chapters|camera gear|editing tools|favorite services|disclaimer)\b:?/i.test(line)) {
      inBoilerplateSection = true;
      continue;
    }
    if (/^(?:source:|full video on the channel|watch the official|subscribe\b|follow for\b|hit subscribe\b|hit that like\b|check out the full\b|be unconventional hq site:|personal account:|shot on iphone)/i.test(line)) {
      continue;
    }
    if (inBoilerplateSection) {
      if (/^(?:@|#|\d+:\d+|🎙|📷|💡|⚬|mic:|camera:|studio lighting:|to match the tone|we've tuned the environment)/i.test(line)) {
        continue;
      }
      if (/^(?:let me know|subscribe|watch|catch|head over)/i.test(line)) continue;
      inBoilerplateSection = false;
    }
    if (/^(?:#[\p{L}\p{N}_]+\s*)+$/u.test(line)) continue;
    if (/^(?:@[\w.]+\s*)+$/.test(line)) continue;
    if (/^https?:\/\/\S+$/i.test(line)) continue;
    if (/^\d+:\d+\s/.test(line)) continue;
    if (/^[⚬🎙📷💡]\s/.test(line)) continue;
    kept.push(line.replace(/#[\p{L}\p{N}_]+/gu, '').replace(/\s+/g, ' ').trim());
  }
  return kept.filter(Boolean).join(' ').trim();
}

const COMMERCIAL_RE = /\b(?:aviation\s+(?:american\s+)?gin|mint\s+mobile|jack[\s-]in[\s-]the[\s-]box|grab a drink with|popcorn bucket|limited edition collectible)\b/i;

function isIncidentalMatch(cleaned: string, match: RegExp): boolean {
  const m = match.exec(cleaned);
  if (!m) return true;
  const start = Math.max(0, m.index - 48);
  const before = cleaned.slice(start, m.index);
  return /(?:like|after seeing|supposed to go see|right after watching|at my|coming up for|coverage coming up for|re-release screening|from|such as|including|between|missed out on|if you're seeing|catch the full)\s+$/i.test(before)
    || /\b(?:from\s+superman\s+and|superman\s+and\s+supergirl|rivals?\s+matt\s+reeves)\b/i.test(cleaned.slice(Math.max(0, m.index - 40), m.index + m[0].length + 40));
}

function hasStrongDescriptionMatch(def: TitleDefinition, item: TitleMatchCandidate): boolean {
  if (!def.match || !item.description) return false;
  const cleaned = cleanDescription(item.description);
  if (!cleaned || COMMERCIAL_RE.test(cleaned)) return false;

  const globalRe = new RegExp(def.match.source, def.match.flags.includes('g') ? def.match.flags : `${def.match.flags}g`);
  const matches = Array.from(cleaned.matchAll(globalRe));
  if (matches.length === 0) return false;

  // Reject broad multi-franchise / DCU roundups or coming-up plugs.
  const firstHit = matches[0];
  const openingLead = cleaned.slice(0, 180);
  const inOpeningLead = (firstHit.index ?? Infinity) < openingLead.length;

  // Multiple non-incidental mentions count as strong evidence.
  const nonIncidentalCount = matches.filter((m) => {
    const start = Math.max(0, (m.index ?? 0) - 48);
    const before = cleaned.slice(start, m.index ?? 0);
    return !/(?:like|after seeing|supposed to go see|right after watching|coming up for|at my|if you're seeing)\s+$/i.test(before);
  }).length;

  if (nonIncidentalCount >= 2) return true;
  if (!inOpeningLead) return false;
  if (isIncidentalMatch(cleaned, def.match)) return false;

  // Reject roundup lines listing 3+ titles with release dates (e.g. Age of Spider-Man).
  if (/\b(?:three major|all dropping across|early release\s*\(|global streaming\s*\(|in theaters:)\b/i.test(cleaned)) {
    return false;
  }

  return true;
}

/**
 * Deterministic title matching precedence:
 * 1. Explicit editorial exclusion or inclusion (title-overrides.json or item.editorial)
 * 2. Verified existing FYC film assignment (item.editorial.fycFilm)
 * 3. Explicitly configured title-specific hub relationships (NOT generic franchise hubs)
 * 4. Exact normalized full title or specific approved alias in the headline
 * 5. Curated article editorial `tags` only (NEVER raw `youtubeTags`), and never
 *    when the headline itself names a different catalog title.
 * 6. Strong contextual evidence from cleaned descriptions (boilerplate stripped,
 *    never when headline names another catalog title).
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

  // 3. Explicitly configured title-specific hub relationships
  if (
    def.titleHubs?.length &&
    Array.isArray(item.hubs) &&
    item.hubs.some((h) => def.titleHubs!.includes(h))
  ) {
    return true;
  }

  // 4. Headline match against specific title pattern
  if (def.match && item.title && def.match.test(item.title)) return true;

  const titleMatchesOther = Boolean(
    item.title &&
      TITLE_CATALOG.some((other) => other.slug !== def.slug && other.match && other.match.test(item.title!)),
  );
  if (titleMatchesOther) return false;

  // 5. Curated editorial tags ONLY (never raw YouTube tags)
  const editorialTags = (item.tags ?? []).map((t) => String(t).toLowerCase().trim()).filter(Boolean);
  if (editorialTags.length > 0) {
    const normalizedAliases = new Set([
      def.title.toLowerCase(),
      ...(def.aliases ?? []).map((a) => a.toLowerCase()),
    ]);
    if (editorialTags.some((tag) => normalizedAliases.has(tag))) return true;
  }

  // 6. Strong contextual evidence from cleaned description
  return hasStrongDescriptionMatch(def, item);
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
        contentType: 'article',
        isShort: false,
        title: article.title,
        description: article.editorial?.excerpt || article.excerpt || undefined,
        thumbnail: article.image || undefined,
        isoDate: article.isoDate,
        href: articleHref(article),
        hubTitle: entity?.title,
        hubUrl: entity?.url,
      });
    }

    for (const video of videos) {
      const ytId = String(video.youtubeId || '');
      if (!ytId) continue;
      const candidate: TitleMatchCandidate = {
        id: `video:${ytId}`,
        youtubeId: ytId,
        title: typeof video.title === 'string' ? video.title : undefined,
        description: typeof video.description === 'string' ? video.description : undefined,
        tags: Array.isArray((video as any).tags) ? (video as any).tags : undefined,
        youtubeTags: Array.isArray(video.youtubeTags) ? video.youtubeTags : undefined,
        hubs: Array.isArray(video.hubs) ? video.hubs : undefined,
        series: typeof (video as any).series === 'string' ? (video as any).series : undefined,
        editorial: (video as any).editorial,
      };
      if (!matchesDefinition(def, candidate)) continue;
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
  // Prefer a direct headline match over a curated-tag or description match.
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
