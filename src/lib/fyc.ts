/**
 * FYC (For Your Consideration) season hub. Config: src/data/fyc.json.
 * Runbook: scripts/fyc.md. Tests: scripts/fyc.test.mjs.
 *
 * Pure: no JSON imports, so plain `node` can test it. Pages pass the
 * config and the content in.
 *
 * ─── WHAT COUNTS AS COVERAGE ─────────────────────────────────────────────
 * An article or long-form video whose OWN tags carry the season's exact tag
 * ("FYC Oscars 2026", compared the hub-coverage way: case, spaces and
 * punctuation ignored, never a substring), or whose id the owner listed in
 * `picks`. Shorts get in only by `picks`: the hub is for prestige, not
 * volume. Nothing is inferred from a title, a date or a description.
 *
 * When a season has zero tagged/picked items yet and `mockCoverage` is
 * defined in config, `resolveMockCoverage()` provides clearly badged MOCK
 * cards for layout and filtering preview without ever treating them as real
 * published coverage.
 *
 * ─── COMPANY BADGES NEVER GUESS ──────────────────────────────────────────
 * A company badge needs the item's own tags (or, for a video, its hub
 * slugs, which the YouTube sync derives from those same tags) to name
 * EXACTLY ONE company in the config. None, or two different companies,
 * means no badge, and the item goes under "More coverage".
 *
 * ─── DATES ───────────────────────────────────────────────────────────────
 * Season dates are YYYY-MM-DD strings compared as strings (hard rule 1),
 * both ends inclusive, "today" taken in Los Angeles time like every other
 * date window on the site (src/lib/events.ts).
 */
import { compactTag } from './hub-coverage.ts';
import { toYMD } from './events.ts';
import { editorialPreview } from './editorial-text.ts';
import { clipPreview } from './homepage-feed.ts';
import { buildLedger, formatMilestoneDates, milestone, type AwardsSchedule, type Ledger } from './awards-schedule.ts';
import type { AwardCategory, AwardEntry } from './awards.ts';

export interface FycMockEntry {
  id: string;
  companyKey: string | null;
  outletLabel: string;
  brandLogo?: string;
  brandName?: string;
  filmKey?: string;
  filmTitle?: string;
  format: string;
  articleSlug?: string;
  youtubeId?: string;
  titleOverride?: string;
  dateOverride?: string;
  title?: string;
  deck?: string;
  dateLabel?: string;
}

export interface FycSeason {
  slug: string;
  title: string;
  tag: string;
  startDate: string | null;
  endDate: string | null;
  endLabel?: string;
  award?: string;
  awardName?: string;
  isActive?: boolean;
  heroMark?: string;
  credentialBadge?: string;
  coverStoryId?: string;
  heroDeck?: string;
  eventHref?: string;
  intro?: string;
  note?: string;
  picks?: string[];
  mockCoverage?: FycMockEntry[];
  /** "2026–2027 Season": the awards season, never a date range. */
  seasonLabel?: string;
  /** "The Road to the Oscars". */
  eyebrow?: string;
  eligibility?: { label: string; start: string; end: string; note?: string };
  schedule?: AwardsSchedule;
  categoriesVerified?: boolean;
  categoriesNote?: string;
  categories?: AwardCategory[];
  spotlightOrder?: string[];
  awards?: AwardEntry[];
  newsletter?: FycNewsletterConfig;
}

export interface FycNewsletterConfig {
  mode?: 'auto' | 'on' | 'off';
  activeFrom?: string;
  activeTo?: string;
  maxStories?: number;
  picks?: string[];
  exclude?: string[];
  featuredCategories?: string[];
}

/**
 * FYC-057: the season's words and dates, worked out ONCE. The /fyc hero and
 * bottom band, the homepage FYC slide, the /featured FYC row, the credential
 * badge and THE HQ DISPATCH's FYC module all read this, so the terminology
 * ("OSCARS 2027", "2026–2027 SEASON", "The Road to the Oscars") and the
 * Academy dates (the season's `schedule`) cannot drift between them.
 */
export interface FycSeasonInfo {
  credentialYear: string;
  seasonLabel: string;
  eyebrow: string;
  awardName: string;
  heroSubline: string;
  heroDeck: string;
  /** "January 21, 2027", or 'TBD'. From the schedule's `nominations`. */
  nominationsWhen: string;
  /** "March 14, 2027", or ''. From the schedule's `ceremony`. */
  ceremonyWhen: string;
  ledger: Ledger;
}

export function seasonInfo(season: FycSeason, now: Date | number = Date.now()): FycSeasonInfo {
  const awardName = season.awardName || season.award || season.endLabel || 'Academy Awards';
  const nominations = milestone(season.schedule, 'nominations');
  const ceremony = milestone(season.schedule, 'ceremony');
  const deck = season.heroDeck || season.intro || '';
  return {
    credentialYear: (season.credentialBadge || season.title).toUpperCase(),
    seasonLabel: season.seasonLabel || '',
    eyebrow: season.eyebrow || '',
    awardName,
    heroSubline: `FOR YOUR CONSIDERATION · ${awardName.toUpperCase()}`,
    heroDeck: deck,
    nominationsWhen: nominations ? formatMilestoneDates(nominations) : 'TBD',
    ceremonyWhen: ceremony ? formatMilestoneDates(ceremony) : '',
    ledger: buildLedger(season.schedule, awardName, now),
  };
}

export interface FycCompany {
  key: string;
  label: string;
  logo?: string | null;
  tags: string[];
  hubs?: string[];
}

export interface FycConfig {
  seasons: FycSeason[];
  companies: FycCompany[];
}

export type SeasonState = 'tbd' | 'upcoming' | 'active' | 'ended';

export interface FycItem {
  id: string;
  title: string;
  href: string;
  external: boolean;
  kind: 'article' | 'video';
  youtubeId?: string;
  typeLabel: string;
  /** YYYY-MM-DD in Los Angeles time, or '' when the item has no date. */
  ymd: string;
  dateLabel: string;
  company: FycCompany | null;
  outletLabel: string;
  brandLogo?: string;
  brandName?: string;
  filmKey?: string;
  filmTitle?: string;
  image?: string;
  bodyImages?: string[];
  deck?: string;
  paragraphs?: string[];
  durationSeconds?: number;
  durationLabel?: string;
  tags?: string[];
  author?: string;
  isBehindTheFilm?: boolean;
  /** 0 for the owner's own reviews and interviews, 1 for everything else. */
  priority: number;
  isMock?: boolean;
  isPlaceholder?: boolean;
}

export interface FycGroup {
  company: FycCompany | null;
  items: FycItem[];
}

const YMD = /^\d{4}-\d{2}-\d{2}$/;
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const SHORT_MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

/** True when a season has real, ordered dates. TBD seasons never render. */
/*
  THE FYC ARTWORK (2026-12, owner's pick): Gemini's variation-B field of the
  12 real studio marks on 45-degree rows (no AI art), turned in perspective.
  Season-neutral, so a new season swaps only its copy. How it is lit and
  turned: src/styles/modules/fyc-wall.css. Re-bake: scripts/fyc.md.
  - FYC_FIELD: the flat, transparent marks; /fyc turns them live. They COVER
    a plane taller than the hero, so `sizes` is the drawn width of the whole
    file (from the hero's height), not the width of the box.
  - FYC_HOME_ART / FYC_FEATURED_ART: the lit wall baked for each placement,
    no lettering, because each sets its own FYC/26 over it.
*/
const fycSrcset = (name: string, widths: number[]) =>
  widths.map((w) => `/assets/fyc/${name}-${w}.webp ${w}w`).join(', ');
export const FYC_FIELD = {
  src: '/assets/fyc/fyc-field-1950.webp',
  srcset: fycSrcset('fyc-field', [1950, 2900, 3900]),
  sizes: '1950px',
  phone: { srcset: fycSrcset('fyc-field-phone', [1000, 1500, 2000]), sizes: '1000px' },
  ultra: { srcset: fycSrcset('fyc-field-ultra', [3500, 5200, 7000]), sizes: '3500px' },
};
export const FYC_HOME_ART = {
  src: '/assets/fyc/fyc-home-1920.webp',
  srcset: fycSrcset('fyc-home', [780, 1200, 1920, 2880, 3840]),
};
export const FYC_FEATURED_ART = {
  src: '/assets/fyc/fyc-featured-1200.webp',
  srcset: fycSrcset('fyc-featured', [480, 800, 1200, 2000, 2800]),
};

export function isDated(season: FycSeason): boolean {
  return Boolean(
    season && typeof season.startDate === 'string' && typeof season.endDate === 'string' &&
    YMD.test(season.startDate) && YMD.test(season.endDate) && season.endDate >= season.startDate,
  );
}

export function seasonState(season: FycSeason, today: string = toYMD()): SeasonState {
  if (!isDated(season)) return 'tbd';
  if (today < (season.startDate as string)) return 'upcoming';
  if (today > (season.endDate as string)) return 'ended';
  return 'active';
}

/** The season running today, or null. The first one wins if two overlap. */
export function activeSeason(seasons: FycSeason[], today: string = toYMD()): FycSeason | null {
  return (seasons ?? []).find((s) => seasonState(s, today) === 'active') ?? null;
}

/** Seasons that have ended, newest first: the archive. */
export function endedSeasons(seasons: FycSeason[], today: string = toYMD()): FycSeason[] {
  return (seasons ?? [])
    .filter((s) => seasonState(s, today) === 'ended')
    .sort((a, b) => String(b.endDate).localeCompare(String(a.endDate)));
}

/** Seasons that get a page: every season with real dates. */
export function datedSeasons(seasons: FycSeason[]): FycSeason[] {
  return (seasons ?? []).filter(isDated);
}

/** "2027-03-14" → "March 14, 2027", without ever parsing it as a Date. */
export function formatYmd(ymd: string | null | undefined): string {
  if (!ymd || !YMD.test(ymd)) return '';
  const [y, m, d] = ymd.split('-').map(Number);
  return `${MONTHS[m - 1]} ${d}, ${y}`;
}

/** "2027-03-14" → "MAR 14, 2027", without ever parsing it as a Date. */
export function formatShortYmd(ymd: string | null | undefined): string {
  if (!ymd || !YMD.test(ymd)) return '';
  const [y, m, d] = ymd.split('-').map(Number);
  return `${SHORT_MONTHS[m - 1]} ${d}, ${y}`;
}

/** An ISO instant ("2026-12-03T21:34:15Z") as YYYY-MM-DD in Los Angeles. */
function isoToYmd(value: unknown): string {
  if (typeof value !== 'string' || !value) return '';
  if (YMD.test(value)) return value;
  const time = Date.parse(value);
  return Number.isFinite(time) ? toYMD(new Date(time)) : '';
}

function hasTag(tags: unknown[], wanted: string): boolean {
  const target = compactTag(wanted);
  return Boolean(target) && (tags ?? []).some((t) => compactTag(t) === target);
}

function cleanDeck(text: unknown): string {
  if (typeof text !== 'string') return '';
  return text.replace(/[—–]/g, ' - ').replace(/\s+/g, ' ').trim();
}

export function formatDuration(seconds: unknown): string {
  const n = typeof seconds === 'number' ? seconds : Number(seconds);
  if (!Number.isFinite(n) || n <= 0) return '';
  const total = Math.round(n);
  const hrs = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  const pad = (v: number) => String(v).padStart(2, '0');
  return hrs > 0 ? `${hrs}:${pad(mins)}:${pad(secs)}` : `${pad(mins)}:${pad(secs)}`;
}

const GENERIC_EDITORIAL_TAGS = new Set([
  'be unconventional hq', 'be unconventional', 'film & tv', 'movie', 'film',
  'movies', 'review', 'movie review', 'news', 'video', 'panel', 'event', 'photos',
]);

function decodeEntities(raw: string): string {
  return raw
    .replace(/&amp;/g, '&')
    .replace(/&#39;|&apos;|&#x27;/g, "'")
    .replace(/&rsquo;|&lsquo;/g, "'")
    .replace(/&ldquo;|&rdquo;|&quot;/g, '"')
    .replace(/&mdash;|&ndash;|[—–]/g, ' - ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&hellip;/g, '...')
    .replace(/\s+/g, ' ')
    .trim();
}

export function extractArticleParagraphs(bodyHtml: unknown, max: number = 2): string[] {
  if (typeof bodyHtml !== 'string' || !bodyHtml) return [];
  const cleaned = bodyHtml.replace(/<figure[\s\S]*?<\/figure>/gi, '');
  const out: string[] = [];
  const matches = cleaned.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi);
  for (const m of matches) {
    const plain = decodeEntities(m[1].replace(/<[^>]+>/g, ' '));
    if (plain.length >= 45) {
      out.push(plain);
      if (out.length >= max) break;
    }
  }
  return out;
}

export function extractArticleImages(bodyHtml: unknown): string[] {
  if (typeof bodyHtml !== 'string' || !bodyHtml) return [];
  const out: string[] = [];
  const matches = bodyHtml.matchAll(/<img\b[^>]+src="([^"]+)"/gi);
  for (const m of matches) {
    const url = m[1];
    if (typeof url === 'string' && /^https?:\/\//i.test(url) && !out.includes(url)) {
      out.push(url);
    }
  }
  return out;
}

function cleanDisplayTags(tags: unknown[], fallback: string[] = []): string[] {
  const out: string[] = [];
  for (const t of tags ?? []) {
    if (typeof t !== 'string') continue;
    const clean = t.trim();
    if (!clean || GENERIC_EDITORIAL_TAGS.has(clean.toLowerCase())) continue;
    if (!out.some((x) => x.toLowerCase() === clean.toLowerCase())) out.push(clean);
    if (out.length >= 3) break;
  }
  if (out.length === 0) {
    for (const f of fallback) {
      if (f && !out.includes(f)) out.push(f);
    }
  }
  return out.slice(0, 3);
}

const KNOWN_FILMS: Array<{ key: string; title: string; match: RegExp }> = [
  { key: 'hexed', title: 'Hexed', match: /\bhexed\b/i },
  { key: 'dune-part-three', title: 'Dune: Part Three', match: /dune:\s*part\s*three|dune\s*part\s*three/i },
  { key: 'coyote-vs-acme', title: 'Coyote vs. Acme', match: /coyote\s*vs\.?\s*acme/i },
  { key: 'the-last-house', title: 'The Last House', match: /\blast\s*house\b/i },
  { key: 'resident-evil', title: 'Resident Evil', match: /resident\s*evil/i },
];

export function inferFilmInfo(
  title: string,
  tags: unknown[] = [],
  overrideKey?: string,
  overrideTitle?: string,
): { filmKey: string; filmTitle: string } {
  if (overrideKey && overrideTitle) {
    return { filmKey: overrideKey, filmTitle: overrideTitle };
  }
  const hay = [title, ...(tags ?? []).map(String)].join(' ');
  for (const f of KNOWN_FILMS) {
    if (f.match.test(hay)) return { filmKey: f.key, filmTitle: f.title };
  }
  const head = title.split(/[|:]/)[0].split(/,\s+/)[0].trim() || title.trim();
  const slug = head.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'feature';
  return { filmKey: slug, filmTitle: head };
}

function isBehindItem(typeLabel: string, title: string, tags: unknown[] = []): boolean {
  if (/q&a|interview|panel|premiere|screening/i.test(typeLabel)) return true;
  const hay = [title, ...(tags ?? []).map(String)].join(' ');
  return /q&a|inside walt|the grove|panel|screening|premiere|viral theater marketing/i.test(hay);
}

/**
 * The one company an item's own metadata names, or null. Matching is exact
 * on the compact tag; two different companies named is ambiguous and also
 * null, because a wrong studio badge is worse than none.
 */
export function companyFor(tags: unknown[], hubs: unknown[], companies: FycCompany[]): FycCompany | null {
  const own = new Set((tags ?? []).map(compactTag).filter(Boolean));
  const hubSet = new Set((hubs ?? []).filter((h): h is string => typeof h === 'string'));
  const hits = (companies ?? []).filter((c) =>
    (c.tags ?? []).some((t) => own.has(compactTag(t))) || (c.hubs ?? []).some((h) => hubSet.has(h)));
  return hits.length === 1 ? hits[0] : null;
}

/**
 * Resolves known independent distributors outside the 12-outlet filter bar so
 * their official logo can sit in the bottom-right card pill without adding a
 * 13th outlet chip to the strip.
 */
function extraDistributorBrand(
  tags: unknown[],
  outletLabel?: string,
): { brandLogo: string; brandName: string } | null {
  const hasKetchupTag = (tags ?? []).some((t) => compactTag(t) === 'ketchupentertainment');
  const hasKetchupLabel =
    typeof outletLabel === 'string' && /ketchup\s*entertainment/i.test(outletLabel);
  if (hasKetchupTag || hasKetchupLabel) {
    return {
      brandLogo: '/logos/fyc/ketchup-entertainment.png',
      brandName: 'Ketchup Entertainment',
    };
  }
  return null;
}

const OWN_KINDS = new Set(['REVIEW', 'INTERVIEW']);

export interface CoverageInput {
  /** Articles shaped by getArticleFeedItems(): `link` already resolved. */
  articles: any[];
  /** Long-form videos from getVideosUnified(). */
  videos: any[];
  /** Shorts from getShortsUnified(); only picked ones are used. */
  shorts?: any[];
  companies: FycCompany[];
  /** Controls whether `isMock` tagged CMS items can be surfaced. Defaults to `isMockEnabled()`. */
  allowMock?: boolean;
}

/**
 * Preview/dev gate for `isMock` items so placeholder/mock cards never render on
 * production builds unless `PUBLIC_FYC_ALLOW_MOCK=true`, Vite DEV, or a
 * non-main CI preview branch (`WORKERS_CI_BRANCH` / `CF_PAGES_BRANCH` / `GITHUB_REF_NAME`) is set.
 */
export function isMockEnabled(override?: Record<string, unknown>): boolean {
  const isPreviewBranch = (branch: unknown): boolean => {
    const clean = typeof branch === 'string' ? branch.trim() : '';
    return Boolean(clean) && clean !== 'main' && clean !== 'master';
  };
  if (override && 'PUBLIC_FYC_ALLOW_MOCK' in override) {
    return override.PUBLIC_FYC_ALLOW_MOCK === true || override.PUBLIC_FYC_ALLOW_MOCK === 'true';
  }
  if (override) {
    const branch = override.WORKERS_CI_BRANCH ?? override.CF_PAGES_BRANCH ?? override.GITHUB_REF_NAME;
    if (branch !== undefined) return isPreviewBranch(branch);
  }
  const metaEnv = (import.meta as { env?: Record<string, unknown> })?.env;
  if (metaEnv?.PUBLIC_FYC_ALLOW_MOCK === 'true') return true;
  if (typeof process !== 'undefined' && process.env?.PUBLIC_FYC_ALLOW_MOCK === 'true') return true;
  if (metaEnv?.DEV === true) return true;
  if (metaEnv?.PUBLIC_FYC_ALLOW_MOCK === 'false') return false;
  if (typeof process !== 'undefined' && process.env?.PUBLIC_FYC_ALLOW_MOCK === 'false') return false;
  if (typeof process !== 'undefined') {
    const ciBranch =
      process.env?.WORKERS_CI_BRANCH ||
      process.env?.CF_PAGES_BRANCH ||
      process.env?.GITHUB_REF_NAME;
    if (isPreviewBranch(ciBranch)) return true;
  }
  return false;
}

export function collectSeasonCoverage(season: FycSeason, input: CoverageInput): FycItem[] {
  const allowMock = input.allowMock ?? isMockEnabled();
  const picks = new Set((season.picks ?? []).map((p) => String(p).trim()).filter(Boolean));
  const companyByKey = new Map<string, FycCompany>((input.companies ?? []).map((c) => [c.key, c]));
  const items: FycItem[] = [];
  const seen = new Set<string>();

  for (const a of input.articles ?? []) {
    const isMock = Boolean(a?.isMock || a?.editorial?.isMock);
    if (isMock && !allowMock) continue;
    const ids = [a?.slug, a?.guid].filter(Boolean).map(String);
    const tags = [...(a?.tags ?? [])];
    const explicitSeason = compactTag(a?.fycSeason || a?.editorial?.fycSeason || '');
    const seasonMatch = Boolean(explicitSeason) && (explicitSeason === compactTag(season.slug) || explicitSeason === compactTag(season.tag));
    if (!seasonMatch && !hasTag(tags, season.tag) && !ids.some((id) => picks.has(id))) continue;
    if (!a?.title || !a?.link) continue;
    const id = `article:${a.slug || a.guid}`;
    if (seen.has(id)) continue;
    seen.add(id);
    const type = String(a?.fycFormat || a?.editorial?.fycFormat || a.contentType || '').trim();
    const ymd = isoToYmd(a.isoDate);
    const explicitOutlet = String(a?.fycOutlet || a?.editorial?.fycOutlet || '').trim();
    const company = (explicitOutlet ? companyByKey.get(explicitOutlet) : null) ?? companyFor(tags, [], input.companies);
    const extraBrand = company ? null : extraDistributorBrand(tags);
    const brandLogo = company?.logo || extraBrand?.brandLogo || undefined;
    const brandName = company?.label || extraBrand?.brandName || undefined;
    const typeLabel = type ? type.toUpperCase() : 'ARTICLE';
    const film = inferFilmInfo(a.title, tags);
    const bodyImages = extractArticleImages(a.bodyHtml);
    const paragraphs = extractArticleParagraphs(a.bodyHtml, 2);
    const deck = cleanDeck(a.excerpt || a.description || paragraphs[0] || a.preview?.[0] || '');
    items.push({
      id,
      title: a.title,
      href: a.link,
      external: Boolean(a.isExternal),
      kind: 'article',
      typeLabel,
      ymd,
      dateLabel: formatYmd(ymd),
      company,
      outletLabel: company?.label ?? 'HQ COVERAGE',
      ...(brandLogo ? { brandLogo } : {}),
      ...(brandName ? { brandName } : {}),
      ...film,
      image: typeof a.image === 'string' ? a.image : undefined,
      ...(bodyImages.length ? { bodyImages } : {}),
      deck,
      ...(paragraphs.length ? { paragraphs } : {}),
      tags: cleanDisplayTags(tags, [brandName || 'HQ Coverage', film.filmTitle, typeLabel]),
      author: typeof a.author === 'string' && a.author.trim() ? a.author.trim() : 'Andrew Baxter',
      isBehindTheFilm: isBehindItem(typeLabel, a.title, tags),
      priority: OWN_KINDS.has(type.toUpperCase()) ? 0 : 1,
      ...(isMock ? { isMock: true } : {}),
    });
  }

  const videoLike = [
    ...(input.videos ?? []).map((v) => ({ v, short: false })),
    ...(input.shorts ?? []).map((v) => ({ v, short: true })),
  ];
  for (const { v, short } of videoLike) {
    const isMock = Boolean(v?.isMock || v?.editorial?.isMock);
    if (isMock && !allowMock) continue;
    const yt = v?.youtubeId ? String(v.youtubeId) : '';
    const tags = [...(v?.youtubeTags ?? [])];
    const explicitSeason = compactTag(v?.fycSeason || v?.editorial?.fycSeason || '');
    const seasonMatch = Boolean(explicitSeason) && (explicitSeason === compactTag(season.slug) || explicitSeason === compactTag(season.tag));
    const picked = Boolean(yt) && (picks.has(yt) || picks.has(`youtube-${yt}`));
    if (!picked && !seasonMatch && (short || !hasTag(tags, season.tag))) continue;
    if (!v?.title || !v?.link) continue;
    const id = `video:${yt || v.link}`;
    if (seen.has(id)) continue;
    seen.add(id);
    const coverage = String(v?.fycFormat || v?.editorial?.fycFormat || v.coverageType || '').trim().toUpperCase();
    const ymd = isoToYmd(v.publishedAt);
    const explicitOutlet = String(v?.fycOutlet || v?.editorial?.fycOutlet || '').trim();
    const company = (explicitOutlet ? companyByKey.get(explicitOutlet) : null) ?? companyFor(tags, v.hubs ?? [], input.companies);
    const extraBrand = company ? null : extraDistributorBrand(tags);
    const brandLogo = company?.logo || extraBrand?.brandLogo || undefined;
    const brandName = company?.label || extraBrand?.brandName || undefined;
    const typeLabel = coverage ? coverage : short ? 'SHORT' : 'VIDEO';
    const film = inferFilmInfo(v.title, tags);
    const durSec = typeof v.durationSeconds === 'number' ? v.durationSeconds : undefined;
    const durLabel = formatDuration(durSec);
    items.push({
      id,
      title: v.title,
      href: v.link,
      external: /^https?:\/\//.test(v.link),
      kind: 'video',
      ...(yt ? { youtubeId: yt } : {}),
      typeLabel,
      ymd,
      dateLabel: formatYmd(ymd),
      company,
      outletLabel: company?.label ?? 'HQ VIDEO',
      ...(brandLogo ? { brandLogo } : {}),
      ...(brandName ? { brandName } : {}),
      ...film,
      image: typeof v.thumbnailUrl === 'string' ? v.thumbnailUrl : typeof v.thumbnail === 'string' ? v.thumbnail : undefined,
      deck: cleanDeck(editorialPreview(v)),
      ...(durSec ? { durationSeconds: durSec } : {}),
      ...(durLabel ? { durationLabel: durLabel } : {}),
      tags: cleanDisplayTags(tags, [brandName || 'HQ Video', film.filmTitle, typeLabel]),
      author: 'Andrew Baxter',
      isBehindTheFilm: isBehindItem(typeLabel, v.title, tags),
      priority: OWN_KINDS.has(coverage) ? 0 : 1,
      ...(isMock ? { isMock: true } : {}),
    });
  }
  return items;
}

/**
 * Hydrates config-driven `mockCoverage` entries against real articles when
 * `articleSlug` is supplied, keeping every item clearly marked `isMock: true`.
 */
export function resolveMockCoverage(
  season: FycSeason,
  input: Pick<CoverageInput, 'articles' | 'companies'> & { videos?: any[]; allowMock?: boolean },
): FycItem[] {
  if ((input.allowMock ?? isMockEnabled()) === false) return [];
  const entries = season.mockCoverage ?? [];
  if (!entries.length) return [];

  const bySlug = new Map<string, any>();
  for (const a of input.articles ?? []) {
    if (a?.slug) bySlug.set(String(a.slug), a);
  }
  const byVideo = new Map<string, any>();
  for (const v of input.videos ?? []) {
    if (v?.youtubeId) byVideo.set(String(v.youtubeId), v);
  }
  const companyByKey = new Map<string, FycCompany>(
    (input.companies ?? []).map((c) => [c.key, c]),
  );

  const out: FycItem[] = [];
  for (const entry of entries) {
    const company = entry.companyKey ? (companyByKey.get(entry.companyKey) ?? null) : null;
    const video = entry.youtubeId ? byVideo.get(entry.youtubeId) : null;
    const extraBrand = company
      ? null
      : entry.brandLogo
        ? { brandLogo: entry.brandLogo, brandName: entry.brandName || entry.outletLabel }
        : extraDistributorBrand(video?.youtubeTags ?? [], entry.outletLabel);
    const resolvedBrandLogo = company?.logo || extraBrand?.brandLogo || undefined;
    const resolvedBrandName = company?.label || extraBrand?.brandName || undefined;
    if (video) {
      const ymd = entry.dateOverride || isoToYmd(video.publishedAt);
      const thumb =
        typeof video.thumbnailUrl === 'string'
          ? video.thumbnailUrl
          : typeof video.thumbnail === 'string'
            ? video.thumbnail
            : typeof video.image === 'string'
              ? video.image
              : undefined;
      const typeLabel = (entry.format || video.coverageType || 'VIDEO').toUpperCase();
      const film = inferFilmInfo(entry.titleOverride || video.title, video.youtubeTags ?? [], entry.filmKey, entry.filmTitle);
      const durSec = typeof video.durationSeconds === 'number' ? video.durationSeconds : undefined;
      const durLabel = formatDuration(durSec);
      const rawDescParas = typeof video.description === 'string'
        ? video.description
            .split(/\n\n+/)
            .map((p: string) => cleanDeck(p))
            .filter((p: string) => p.length >= 45 && !/^Chapters|Production Notes|The BE Unconventional|Disclaimer:/i.test(p))
        : [];
      const deck = cleanDeck(entry.deck || rawDescParas[0] || editorialPreview(video));
      out.push({
        id: entry.id || `mock:video:${video.youtubeId}`,
        title: entry.titleOverride || video.title,
        href: video.link || `https://www.youtube.com/watch?v=${encodeURIComponent(video.youtubeId)}`,
        external: true,
        kind: 'video',
        youtubeId: String(video.youtubeId),
        typeLabel,
        ymd,
        dateLabel: formatYmd(ymd),
        company,
        outletLabel: entry.outletLabel || company?.label || 'HQ COVERAGE',
        ...(resolvedBrandLogo ? { brandLogo: resolvedBrandLogo } : {}),
        ...(resolvedBrandName ? { brandName: resolvedBrandName } : {}),
        ...film,
        image: thumb,
        deck,
        ...(rawDescParas.length ? { paragraphs: rawDescParas.slice(0, 2) } : {}),
        ...(durSec ? { durationSeconds: durSec } : {}),
        ...(durLabel ? { durationLabel: durLabel } : {}),
        tags: cleanDisplayTags(video.youtubeTags ?? [], [resolvedBrandName || 'HQ Video', film.filmTitle, typeLabel]),
        author: 'Andrew Baxter',
        isBehindTheFilm: isBehindItem(typeLabel, entry.titleOverride || video.title, video.youtubeTags ?? []),
        priority: 0,
        isMock: true,
        isPlaceholder: false,
      });
      continue;
    }

    const article = entry.articleSlug ? bySlug.get(entry.articleSlug) : null;
    if (article) {
      const ymd = entry.dateOverride || isoToYmd(article.isoDate);
      const articleExtraBrand =
        resolvedBrandLogo
          ? { brandLogo: resolvedBrandLogo, brandName: resolvedBrandName }
          : extraDistributorBrand(article.tags ?? [], entry.outletLabel);
      const typeLabel = (entry.format || article.contentType || 'ARTICLE').toUpperCase();
      const film = inferFilmInfo(entry.titleOverride || article.title, article.tags ?? [], entry.filmKey, entry.filmTitle);
      const bodyImages = extractArticleImages(article.bodyHtml);
      const paragraphs = extractArticleParagraphs(article.bodyHtml, 2);
      const finalBrand = articleExtraBrand?.brandName || resolvedBrandName || company?.label;
      out.push({
        id: entry.id || `mock:${article.slug}`,
        title: entry.titleOverride || article.title,
        href: article.link,
        external: Boolean(article.isExternal),
        kind: 'article',
        typeLabel,
        ymd,
        dateLabel: formatYmd(ymd),
        company,
        outletLabel: entry.outletLabel || company?.label || 'HQ COVERAGE',
        ...(articleExtraBrand?.brandLogo ? { brandLogo: articleExtraBrand.brandLogo } : {}),
        ...(articleExtraBrand?.brandName ? { brandName: articleExtraBrand.brandName } : {}),
        ...film,
        image: typeof article.image === 'string' ? article.image : undefined,
        ...(bodyImages.length ? { bodyImages } : {}),
        deck: cleanDeck(entry.deck || editorialPreview(article) || paragraphs[0] || ''),
        ...(paragraphs.length ? { paragraphs } : {}),
        tags: cleanDisplayTags(article.tags ?? [], [finalBrand || 'HQ Coverage', film.filmTitle, typeLabel]),
        author: typeof article.author === 'string' && article.author.trim() ? article.author.trim() : 'Andrew Baxter',
        isBehindTheFilm: isBehindItem(typeLabel, entry.titleOverride || article.title, article.tags ?? []),
        priority: OWN_KINDS.has(String(entry.format || article.contentType || '').toUpperCase()) ? 0 : 1,
        isMock: true,
        isPlaceholder: false,
      });
      continue;
    }

    out.push({
      id: entry.id,
      title: entry.title || `${entry.outletLabel} FYC Coverage [Mock]`,
      href: `/fyc/${season.slug}#fyc-coverage`,
      external: false,
      kind: 'article',
      typeLabel: (entry.format || 'REVIEW').toUpperCase(),
      ymd: '',
      dateLabel: entry.dateLabel || 'MOCK PREVIEW',
      company,
      outletLabel: entry.outletLabel || company?.label || 'HQ COVERAGE',
      ...(resolvedBrandLogo ? { brandLogo: resolvedBrandLogo } : {}),
      ...(resolvedBrandName ? { brandName: resolvedBrandName } : {}),
      deck: cleanDeck(entry.deck || ''),
      priority: 1,
      isMock: true,
      isPlaceholder: true,
    });
  }
  return out.sort(byNewest);
}

export const byNewest = (a: FycItem, b: FycItem) =>
  b.ymd.localeCompare(a.ymd) || a.title.localeCompare(b.title);

export function sortNewestFirst(items: FycItem[]): FycItem[] {
  return [...(items ?? [])].sort(byNewest);
}

export const byPriorityThenNewest = (a: FycItem, b: FycItem) =>
  a.priority - b.priority || b.ymd.localeCompare(a.ymd) || a.title.localeCompare(b.title);

export function sortCoverageItems(items: FycItem[]): FycItem[] {
  return [...(items ?? [])].sort(byPriorityThenNewest);
}

/**
 * Count items per configured company key so the 12-outlet logo strip can
 * highlight active outlets and fade zero-coverage ones to 25% opacity.
 */
export function countByCompany(items: FycItem[], companies: FycCompany[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const c of companies ?? []) counts.set(c.key, 0);
  for (const item of items ?? []) {
    const key = item.company?.key;
    if (key && counts.has(key)) counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return counts;
}

/**
 * Company groups, each led by the owner's reviews and interviews, then the
 * newest. Groups are ordered by their newest item; items with no company
 * close the page under "More coverage".
 */
export function groupByCompany(items: FycItem[]): FycGroup[] {
  const groups = new Map<string, FycGroup>();
  for (const item of items ?? []) {
    const key = item.company?.key ?? '';
    if (!groups.has(key)) groups.set(key, { company: item.company, items: [] });
    groups.get(key)!.items.push(item);
  }
  const newest = (g: FycGroup) => g.items.reduce((max, i) => (i.ymd > max ? i.ymd : max), '');
  const list = [...groups.values()];
  for (const g of list) g.items.sort(byPriorityThenNewest);
  return list.sort((a, b) => {
    if (!a.company !== !b.company) return a.company ? -1 : 1;
    return newest(b).localeCompare(newest(a)) || String(a.company?.label).localeCompare(String(b.company?.label));
  });
}

/** The companies that have at least one item: the filter chips. */
export function companiesWithCoverage(groups: FycGroup[]): FycCompany[] {
  return (groups ?? []).filter((g) => g.company && g.items.length).map((g) => g.company as FycCompany);
}

/** Where /fyc points: the running season, else the archive. */
export function fycRedirectTarget(seasons: FycSeason[], today: string = toYMD()): string {
  const active = activeSeason(seasons, today);
  return active ? `/fyc/${active.slug}` : '/fyc/archive';
}

export interface FycFilmDossier {
  filmKey: string;
  filmTitle: string;
  company: FycCompany | null;
  companyKey: string;
  outletLabel: string;
  brandLogo?: string;
  brandName?: string;
  image?: string;
  items: FycItem[];
  newestYmd: string;
}

export interface FycEditorialEdition {
  coverStory: FycItem | null;
  coverStill: string;
  coverPullExcerpt: string;
  coverCompanions: FycItem[];
  editorialDesk: FycItem[];
  screeningRoom: FycItem[];
  behindTheFilm: {
    lead: FycItem | null;
    leadStill: string;
    dispatches: Array<{ item: FycItem; still: string }>;
  };
  filmCollection: FycFilmDossier[];
  seasonArchive: FycItem[];
}

/**
 * Organizes the season's published items into the six distinct editorial
 * sections of the FYC digital magazine edition:
 *   I. Cover Story, II. Editorial Desk, III. Screening Room,
 *   IV. Behind the Film, V. Film Collection, VI. Season Archive.
 */
export function buildEditorialEdition(
  items: FycItem[],
  season?: FycSeason,
): FycEditorialEdition {
  const ordered = sortNewestFirst(items);

  // I. Cover Story
  const byFilmCount = new Map<string, number>();
  for (const item of ordered) {
    const fk = item.filmKey || item.id;
    byFilmCount.set(fk, (byFilmCount.get(fk) ?? 0) + 1);
  }
  const coverStory =
    (season?.coverStoryId ? ordered.find((i) => i.id === season.coverStoryId) : undefined) ??
    ordered.find((i) => i.kind === 'article' && (byFilmCount.get(i.filmKey || i.id) ?? 0) > 1) ??
    ordered.find((i) => i.kind === 'article') ??
    ordered[0] ??
    null;

  const coverStill = coverStory?.bodyImages?.[1] || coverStory?.image || '';
  const coverPullExcerpt = coverStory?.paragraphs?.[1] || coverStory?.deck || '';
  const coverCompanions = coverStory
    ? ordered.filter((i) => i.id !== coverStory.id && i.filmKey && i.filmKey === coverStory.filmKey)
    : [];

  /*
    FYC-018: the cover film leads the Cover Story and nowhere else by default.
    Every other section's first slot prefers a different film where one
    exists; with only the cover film to show, it still shows (an empty lead
    is worse than a repeated one). Order is otherwise kept, so this never
    hides coverage, it only changes which piece is up first.
  */
  const coverFilm = coverStory?.filmKey || '';
  const otherFilmFirst = <T>(list: T[], filmOf: (x: T) => string | undefined): T[] => {
    if (!coverFilm) return list;
    const idx = list.findIndex((x) => (filmOf(x) || '') !== coverFilm);
    if (idx <= 0) return list;
    return [list[idx], ...list.slice(0, idx), ...list.slice(idx + 1)];
  };

  // II. Editorial Desk & III. Screening Room
  const editorialDesk = ordered.filter((i) => i.kind === 'article');
  const screeningRoom = otherFilmFirst(
    ordered.filter((i) => i.kind === 'video' && Boolean(i.youtubeId)),
    (i) => i.filmKey,
  );

  // IV. Behind the Film (Q&As, panels, studio visits, exhibition reporting)
  const behindCandidates = ordered.filter((i) => i.isBehindTheFilm);
  const behindPool = otherFilmFirst(behindCandidates, (i) => i.filmKey);
  const behindLead =
    behindPool.find((i) => (i.filmKey || '') !== coverFilm && /q&a|interview|screening/i.test(i.typeLabel)) ??
    behindPool[0] ??
    null;
  const behindDispatches = behindCandidates
    .filter((i) => !behindLead || i.id !== behindLead.id)
    .map((item) => ({
      item,
      still: item.typeLabel === 'NEWS' || /dune/i.test(item.filmKey || '')
        ? item.bodyImages?.[1] || item.image || ''
        : item.image || item.bodyImages?.[0] || '',
    }));

  // V. The Film Collection (consolidated per film, multi-piece dossiers first)
  const dossierMap = new Map<string, FycFilmDossier>();
  for (const item of ordered) {
    const filmKey = item.filmKey || item.id;
    const filmTitle = item.filmTitle || item.title;
    let entry = dossierMap.get(filmKey);
    if (!entry) {
      entry = {
        filmKey,
        filmTitle,
        company: item.company,
        companyKey: item.company?.key ?? 'other-independent',
        outletLabel: item.brandName || item.company?.label || item.outletLabel,
        brandLogo: item.brandLogo || item.company?.logo || undefined,
        brandName: item.brandName || item.company?.label || undefined,
        items: [],
        newestYmd: item.ymd,
      };
      dossierMap.set(filmKey, entry);
    }
    entry.items.push(item);
    if (item.ymd > entry.newestYmd) entry.newestYmd = item.ymd;
  }
  const filmCollectionRanked = [...dossierMap.values()]
    .map((d) => {
      const article = d.items.find((i) => i.kind === 'article');
      const imgs = article?.bodyImages ?? [];
      let pickedStill = article?.image || d.items[0]?.image || '';
      if (d.filmKey === 'hexed' && imgs[3]) pickedStill = imgs[3];
      else if (d.filmKey === 'resident-evil' && imgs[2]) pickedStill = imgs[2];
      else if (d.filmKey === 'the-last-house' && imgs[1]) pickedStill = imgs[1];
      return { ...d, image: pickedStill };
    })
    .sort((a, b) => b.items.length - a.items.length || b.newestYmd.localeCompare(a.newestYmd));
  const filmCollection = otherFilmFirst(filmCollectionRanked, (d) => d.filmKey);

  return {
    coverStory,
    coverStill,
    coverPullExcerpt,
    coverCompanions,
    editorialDesk,
    screeningRoom,
    behindTheFilm: {
      lead: behindLead,
      leadStill: behindLead?.image || '',
      dispatches: behindDispatches,
    },
    filmCollection,
    seasonArchive: ordered,
  };
}

/**
 * The studio mark an item carries: its company's logo, else a known
 * distributor's (Ketchup Entertainment is a PNG and is drawn white with a
 * filter; every company SVG already ships white). Empty when there is none,
 * and then the studio NAME goes into the metadata line instead (FYC-005).
 */
export interface FycStudioMark {
  src: string;
  alt: string;
  mono: boolean;
}

export function fycStudioMark(item: Pick<FycItem, 'brandLogo' | 'brandName' | 'company' | 'outletLabel'> | null | undefined): FycStudioMark | null {
  if (!item) return null;
  const src = item.brandLogo || item.company?.logo || '';
  if (!src) return null;
  return {
    src,
    alt: item.brandName || item.company?.label || item.outletLabel || '',
    mono: !src.toLowerCase().endsWith('.svg'),
  };
}

/**
 * The metadata line (FYC-024), in the order the site's Intel and "The HQ Is
 * Watching" cards read: STUDIO | TYPE | DATE for an article, STUDIO | TYPE |
 * DURATION for a video ("DISNEY | REVIEW | DEC 1, 2026",
 * "SONY PICTURES | VIDEO REVIEW | 07:50"). The studio slot is the LOGO when the
 * item has one (rendered before the text by FycMeta.astro), and its NAME only
 * when it has none, so the studio is never said twice. A video with no known
 * duration falls back to its date. No byline: site previews carry none.
 * `extra` appends trailing parts.
 */
export interface FycMeta {
  parts: string[];
  mark: FycStudioMark | null;
}

export function fycMeta(
  item: FycItem,
  opts: { extra?: string[]; withMark?: boolean; withDuration?: boolean } = {},
): FycMeta {
  const mark = opts.withMark === false ? null : fycStudioMark(item);
  const parts: string[] = [];
  if (!mark) {
    const studio = item.brandName || item.company?.label || item.outletLabel;
    if (studio) parts.push(studio);
  }
  parts.push(item.typeLabel === 'ARTICLE' ? 'Article' : item.typeLabel);
  const date = item.ymd ? formatShortYmd(item.ymd) : item.dateLabel;
  const tail = item.kind === 'video' && opts.withDuration !== false && item.durationLabel ? item.durationLabel : date;
  if (tail) parts.push(tail);
  for (const e of opts.extra ?? []) if (e) parts.push(e);
  return { parts: parts.map((p) => p.toUpperCase()), mark };
}

/**
 * Preview copy for an FYC selection (FYC-023), modelled on Intel's preview:
 * ONE short string, never paragraphs. Source priority: the piece's own
 * standfirst (`deck`: the CMS/Substack excerpt or subtitle for an article,
 * the cleaned short description for a video, see collectSeasonCoverage), then
 * its first body paragraph. Clipped on a word boundary by the homepage's own
 * clipPreview(). The caps are measured to the brief's word targets at the
 * page's ~5.8 characters a word: articles 25 to 45 words (260), videos 20 to
 * 35 (200); the Cover Story gets a little more room (340). CSS line-clamps it
 * as well, so a long word cannot push it past its lines. The stored text is
 * never modified.
 */
export const FYC_PREVIEW_CAPS = { article: 260, video: 200, cover: 340 } as const;

export function fycPreviewText(
  item: Pick<FycItem, 'kind' | 'deck' | 'paragraphs'>,
  cap?: number,
): string {
  const max = cap ?? (item.kind === 'video' ? FYC_PREVIEW_CAPS.video : FYC_PREVIEW_CAPS.article);
  const source = (item.deck || item.paragraphs?.[0] || '')
    .replace(/^[\s•·*\-–]+/, '')
    .replace(/\s+/g, ' ')
    .trim();
  return clipPreview([source], max);
}

/**
 * The line under a film in the Film Collection (FYC-062). It replaced a
 * sentence the page MADE from counts ("HQ coverage spanning one written
 * critique and one video presentation"), which read as machine output.
 * Nothing here is written by the site. Source priority:
 *   1. `synopsis`: the owner's own `summary` on a visible awards entry for
 *      the film (awards.ts: "the owner's own words; never generated");
 *   2. the newest ARTICLE's standfirst (`deck`, its Substack subtitle or
 *      excerpt), since that is copy an editor wrote to sell the piece;
 *   3. the newest VIDEO's standfirst (its curated deck, else the cleaned
 *      first line of its description).
 * A standfirst under 8 words, or one that only repeats a title, is not a
 * description and is skipped. The result is cut to at most 45 words, at a
 * sentence end when one falls between 25 and 45 words, else at a word with
 * an ellipsis; the stored text is never modified. When nothing qualifies the
 * film shows NO line and `source` is '' so the build can flag it for the
 * editor (scripts/fyc-editorial-review.md).
 */
export const FYC_FILM_SUMMARY_WORDS = { min: 25, max: 45 } as const;

export function clipWords(text: string, max: number = FYC_FILM_SUMMARY_WORDS.max, min: number = FYC_FILM_SUMMARY_WORDS.min): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  const words = clean.split(' ').filter(Boolean);
  if (words.length <= max) return clean;
  const head = words.slice(0, max);
  for (let n = max; n >= min; n--) {
    if (/[.!?]["'’”)]?$/.test(head[n - 1] ?? '')) return head.slice(0, n).join(' ');
  }
  return `${head.join(' ').replace(/[\s,;:.!?\-–]+$/, '')}…`;
}

export function fycFilmSummary(
  d: Pick<FycFilmDossier, 'items' | 'filmTitle'>,
  synopsis = '',
): { text: string; source: 'synopsis' | 'article' | 'video' | '' } {
  if (synopsis.trim()) return { text: clipWords(synopsis), source: 'synopsis' };
  const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const usable = (item: FycItem): string => {
    const deck = (item.deck || '').replace(/^[\s•·*\-–]+/, '').replace(/\s+/g, ' ').trim();
    if (deck.split(' ').length < 8) return '';
    if (norm(deck) === norm(item.title) || norm(deck) === norm(d.filmTitle)) return '';
    return deck;
  };
  const newest = [...d.items].sort((a, b) => (b.ymd || '').localeCompare(a.ymd || ''));
  for (const kind of ['article', 'video'] as const) {
    for (const item of newest) {
      if (item.kind !== kind) continue;
      const text = usable(item);
      if (text) return { text: clipWords(text), source: kind };
    }
  }
  return { text: '', source: '' };
}

/**
 * Sentence case for a stored UPPERCASE label ("VIDEO REVIEW" -> "Video
 * review") that keeps the industry's acronyms whole (FYC-064). The archive's
 * Type filter used charAt(0) + toLowerCase(), which printed "Q&a". Display
 * only: the stored label, which is also the filter's value, is untouched.
 */
export const FYC_ACRONYMS = ['Q&A', 'FYC', 'HQ', 'VFX', 'DGA', 'WGA', 'PGA', 'SAG-AFTRA', 'SAG', 'BAFTA', 'AMPAS', 'TV', 'AMA'] as const;
const ACRONYM_SET = new Set<string>(FYC_ACRONYMS);

export function fycDisplayLabel(label: string): string {
  const words = label.trim().split(/\s+/).filter(Boolean);
  return words
    .map((w, i) => {
      const up = w.toUpperCase();
      if (ACRONYM_SET.has(up)) return up;
      const lower = w.toLowerCase();
      return i === 0 ? lower.charAt(0).toUpperCase() + lower.slice(1) : lower;
    })
    .join(' ');
}
