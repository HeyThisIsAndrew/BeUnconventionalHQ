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
 * A Short has ONE place on the hub: its own Shorts row (the owner,
 * 2027-01-02). It never leads the hero, the Cover Story, Inside Awards
 * Season, a film or the archive: a vertical video in a wide frame reads as a
 * mistake, and the newest piece is often a Short.
 *
 * `tagAliases` are the owner's other spellings of the season tag, matched
 * the same exact way. The page shows live coverage only (2026-12-11, the
 * owner's call): there is no mock content.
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
import { fycLogoScale } from './fyc-logo.ts';
import { parseVideoId } from './platforms/youtube.ts';
import { getDisplayTagSlots } from './tags.ts';

/**
 * One title in a season's dataset (2026-12-11): a film for the Oscars, a show
 * for the Emmys. The Film Collection is the UNION of these and every title
 * the season's coverage names, deduplicated by `key`, so a title is listed
 * whether its HQ coverage is a year old, a single piece, or none at all (then
 * it is listed with no coverage links; nothing is made up for it). Owner-
 * authored: never add one the owner has not named.
 */
export interface FycTitle {
  key: string;
  title: string;
  kind?: 'film' | 'show';
  /** A company key from `companies`; null or absent files under fycStudioKey(). */
  studioKey?: string | null;
  /** A studio outside the 12 companies, by name (and logo, if one ships). */
  brandName?: string;
  brandLogo?: string;
  /** Award category ids the title is associated with, for the archive filter. */
  categories?: string[];
  /** The film's key art, set by the owner. Beats any coverage image. */
  image?: string;
  /** Optional poster or still image URL on a film record; beats coverage art. */
  poster?: string;
  still?: string;
  /** The owner's own film-level description (one short paragraph). The Film
   *  Collection shows it under the title; nothing is ever generated. */
  synopsis?: string;
  /**
   * How coverage is recognised as being about this title (the pipeline
   * brief, 2026-12-16). `aliases` are matched EXACTLY against an item's own
   * tags, compacted ("Michael movie", "Michael FYC screening"), never as a
   * substring, so a one-word title like "Michael" never claims a piece just
   * for mentioning the name. `match` is a regex source, for multi-word titles
   * only, tested against the headline and tags.
   */
  aliases?: string[];
  match?: string;
  /** false keeps a season film off /titles: a page there is the owner's call. */
  titlePage?: boolean;
  /**
   * Every company with a verified distribution role, by company key, for
   * the record. `studioKey` is the ONE the site displays (the owner's call
   * where there are several); this list keeps the others factual without
   * making them compete for the logo.
   */
  distributors?: string[];
}

export interface FycSeason {
  slug: string;
  title: string;
  tag: string;
  /**
   * Other spellings of the season's tag the OWNER has used on his own
   * coverage ("FYC 2026", "Oscars 99"). Matched exactly, like `tag`, never by
   * substring, and each must name the season's year, so an alias can never
   * claim another season's coverage.
   */
  tagAliases?: string[];
  /** The season's title dataset; see FycTitle. */
  titles?: FycTitle[];
  /** 'film' (default) or 'show': the noun the page counts titles in. */
  titleKind?: 'film' | 'show';
  startDate: string | null;
  endDate: string | null;
  endLabel?: string;
  award?: string;
  awardName?: string;
  isActive?: boolean;
  heroMark?: string;
  /** The line under the monogram on the homepage slide and the /featured card
   *  ("FOR YOUR CONSIDERATION · OSCARS"). Falls back to the hero's subline. */
  monogramSubline?: string;
  credentialBadge?: string;
  coverStoryId?: string;
  heroDeck?: string;
  /** The share card (og:image), a path under /public, 1200x630, carrying the
   *  season's own mark. Falls back to the plain studio wall, which has none. */
  ogImage?: string;
  /** The share card's real pixel size and description (og:image:width /
      height / alt). scripts/fyc.test.mjs reads the file and checks them. */
  ogImageWidth?: number;
  ogImageHeight?: number;
  ogImageAlt?: string;
  eventHref?: string;
  /** The hero button to `eventHref` ("View Oscars"); generic when unset. */
  eventLabel?: string;
  /** The closing band's button ("View the Oscars Event Page"). */
  eventBridgeLabel?: string;
  intro?: string;
  note?: string;
  picks?: string[];
  /** "2026–2027 Season": the awards season, never a date range. */
  seasonLabel?: string;
  /** "Oscars 2026–27": the season's name where the full title will not fit
   *  (a /feed row, a card, a sentence). The hub page keeps `title`. */
  shortTitle?: string;
  /** "The Road to the Oscars". */
  eyebrow?: string;
  /** The ceremony as a night ("Oscar Night"): the season timeline's last
   *  phase and its title ("The Road to Oscar Night"). */
  ceremonyNight?: string;
  /** The season timeline's title; "The Road to <ceremonyNight>" when unset. */
  timelineTitle?: string;
  eligibility?: { label: string; start: string; end: string; note?: string };
  schedule?: AwardsSchedule;
  categoriesVerified?: boolean;
  categoriesNote?: string;
  categories?: AwardCategory[];
  spotlightOrder?: string[];
  awards?: AwardEntry[];
  newsletter?: FycNewsletterConfig;
  /** This season's own brands-row lineup (an Emmys season lists networks);
   *  falls back to the config's. Resolved only by seasonLineup(). */
  companies?: FycCompany[];
  distributors?: FycCompany[];
  otherGroup?: FycOtherGroup;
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
 * ("OSCARS 2026", "2026–2027 SEASON", "The Road to the Oscars") and the
 * Academy dates (the season's `schedule`) cannot drift between them.
 */
export interface FycSeasonInfo {
  credentialYear: string;
  seasonLabel: string;
  eyebrow: string;
  awardName: string;
  heroSubline: string;
  /** The season's mark ("FYC/26"), year-less 'FYC' when unset. */
  heroMark: string;
  monogramSubline: string;
  heroDeck: string;
  /** "January 21, 2027", or 'TBD'. From the schedule's `nominations`. */
  nominationsWhen: string;
  /** "March 14, 2027", or ''. From the schedule's `ceremony`. */
  ceremonyWhen: string;
  /** "Oscar Night": the timeline's ceremony phase. */
  ceremonyNight: string;
  /** "The Road to Oscar Night": the season timeline's title. */
  timelineTitle: string;
  ledger: Ledger;
}

/* The hero deck under the FYC mark. `{awardName}` is the season's own
   awardName ("99th Academy Awards"), so a season's copy never hardcodes the
   ceremony or its edition. A season's `heroDeck` may use the same token. */
export const FYC_HERO_DECK =
  'Independent coverage of the films, performances and filmmakers shaping the road to the {awardName}.';

export function seasonInfo(season: FycSeason, now: Date | number = Date.now()): FycSeasonInfo {
  const awardName = season.awardName || season.award || season.endLabel || 'Academy Awards';
  const nominations = milestone(season.schedule, 'nominations');
  const ceremony = milestone(season.schedule, 'ceremony');
  const deck = (season.heroDeck || season.intro || FYC_HERO_DECK).replaceAll('{awardName}', awardName);
  return {
    credentialYear: (season.credentialBadge || season.title).toUpperCase(),
    seasonLabel: season.seasonLabel || '',
    eyebrow: season.eyebrow || '',
    awardName,
    heroSubline: `FOR YOUR CONSIDERATION · ${awardName.toUpperCase()}`,
    heroMark: season.heroMark || 'FYC',
    monogramSubline: season.monogramSubline || `FOR YOUR CONSIDERATION · ${awardName.toUpperCase()}`,
    heroDeck: deck,
    nominationsWhen: nominations ? formatMilestoneDates(nominations) : 'TBD',
    ceremonyWhen: ceremony ? formatMilestoneDates(ceremony) : '',
    ceremonyNight: season.ceremonyNight || 'Ceremony Night',
    timelineTitle: season.timelineTitle || `The Road to ${season.ceremonyNight || 'Ceremony Night'}`,
    ledger: buildLedger(season.schedule, awardName, now),
  };
}

export interface FycSubsidiary {
  /** The studio's own name, shown on the piece ("Pixar Animation Studios"). */
  label: string;
  /** Its own mark, if one ships; never the parent's (a Pixar film is not
   *  badged with the Disney castle). */
  logo?: string | null;
  tags: string[];
}

export interface FycCompany {
  key: string;
  label: string;
  logo?: string | null;
  tags: string[];
  hubs?: string[];
  /**
   * Labels a company owns (Disney: Pixar, 20th Century, Searchlight). A piece
   * tagged with one files under this company in the brands row and keeps the
   * subsidiary's own name everywhere it is attributed. Exact tags, like
   * `tags`; a tag belongs to ONE entry in the whole lineup.
   */
  subsidiaries?: FycSubsidiary[];
}

/** The brands row's one tile for every studio outside the primary lineup. */
export interface FycOtherGroup {
  label: string;
}

export interface FycConfig {
  seasons: FycSeason[];
  /**
   * The brands row: the curated PRIMARY lineup, in its order (the owner's
   * amendment, 2026-12-13). Never extended automatically: a distributor that
   * shows up in coverage does not earn a tile of its own.
   */
  companies: FycCompany[];
  /** The one tile for everything outside `companies` ("Independent & Other"). */
  otherGroup?: FycOtherGroup;
  /**
   * Studios outside the lineup (Ketchup Entertainment, MUBI, GKIDS). They
   * only NAME a piece's studio, for attribution and for the Season Archive's
   * granular Studio filter; in the brands row every one of them, and any
   * studio not listed at all, sits under `otherGroup`. Same exact-tag
   * matching as `companies`, used only when a piece names no lineup company.
   * Its `key` must be the slug of its `label` (fycStudioKey files a piece
   * under that slug).
   */
  distributors?: FycCompany[];
}

/** The key of the "Independent & Other" tile, on every page and season. */
export const FYC_OTHER_GROUP_KEY = 'independent-other';
export const FYC_OTHER_GROUP_LABEL = 'Independent & Other';

export interface FycLineup {
  companies: FycCompany[];
  distributors: FycCompany[];
  otherGroup: FycOtherGroup;
  /** The creator's FYC playlist ids (see fycPlaylistIds). */
  playlists?: string[];
}

/**
 * The studio lineup a season uses: its own `companies` / `otherGroup` /
 * `distributors` when it carries them (an Emmys season lists networks), else
 * the config's. One resolver, so the page, the badge and the newsletter can
 * never file the same piece under different lineups.
 */
export function seasonLineup(config: Pick<FycConfig, 'companies' | 'distributors' | 'otherGroup'> & { playlists?: FycPlaylist[] }, season?: Partial<Pick<FycSeason, 'companies' | 'distributors' | 'otherGroup'>> | null): FycLineup {
  return {
    companies: (season?.companies ?? config.companies ?? []) as FycCompany[],
    distributors: (season?.distributors ?? config.distributors ?? []) as FycCompany[],
    otherGroup: { label: FYC_OTHER_GROUP_LABEL, ...(config.otherGroup ?? {}), ...(season?.otherGroup ?? {}) },
    playlists: fycPlaylistIds(config.playlists),
  };
}

/**
 * The creator's FYC playlist(s) on YouTube (fyc.json `playlists`, by stable
 * id, never by display name). Membership is synced onto each video as the
 * FACTUAL `playlists` field (scripts/sync-youtube.mjs) and counts as the
 * owner's deliberate selection, like a pick, for the season whose window
 * holds the video's publish date. The playlist runs across seasons, so it
 * never claims a video for a season it was not published in.
 */
export interface FycPlaylist { id: string; label?: string; verifiedOn?: string }
export function fycPlaylistIds(list: FycPlaylist[] | undefined): string[] {
  return (list ?? []).map((p) => String(p?.id ?? '').trim()).filter(Boolean);
}

/** True when `ymd` falls inside the season's own dates (inclusive). */
export function ymdInSeason(ymd: string, season: Pick<FycSeason, 'startDate' | 'endDate'>): boolean {
  const start = String(season.startDate ?? '');
  const end = String(season.endDate ?? '');
  if (!YMD.test(ymd) || !YMD.test(start) || !YMD.test(end)) return false;
  return ymd >= start && ymd <= end;
}

export type SeasonState = 'tbd' | 'upcoming' | 'active' | 'ended';

export interface FycItem {
  id: string;
  title: string;
  href: string;
  external: boolean;
  kind: 'article' | 'video';
  /** A vertical Short: shown in the Shorts row and nowhere else. */
  isShort?: boolean;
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
  /** How filmKey was decided; 'headline' means no data claimed it (review). */
  filmResolvedBy?: FilmResolution;
  /** How `company` was decided; 'none' files it under Independent & Other. */
  companyResolvedBy?: CompanyResolution;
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

export interface SeasonForEvent { title: string; awardName: string; href: string; state: 'active' | 'ended' }

/**
 * The season whose ceremony is `/events/<eventSlug>` (EVENTS-004, audit
 * 2026-12-16): ANY dated season, active or ended, so the event keeps its link
 * to the season it closed. It used to read activeSeason() alone and vanished
 * the day after the ceremony. A season with no dates (Emmys 2027) or one that
 * has not started yet is never linked.
 */
export function seasonForEvent(
  seasons: FycSeason[],
  eventSlug: string | null | undefined,
  today: string = toYMD(),
): SeasonForEvent | null {
  if (!eventSlug) return null;
  const hit = datedSeasons(seasons)
    .filter((s) => s.eventHref === `/events/${eventSlug}`)
    .map((s) => ({ s, state: seasonState(s, today) }))
    .find(({ state }) => state === 'active' || state === 'ended');
  if (!hit) return null;
  return {
    title: String((hit.s as any).title ?? ''),
    awardName: String((hit.s as any).awardName ?? ''),
    href: `/fyc/${hit.s.slug}`,
    state: hit.state as 'active' | 'ended',
  };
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

/* LEGACY recognition, kept so coverage the season's `titles` data does not
   list yet keeps its film. New titles go in fyc.json `titles` (with exact
   aliases), which is checked first: a data edit, never a code change. */
const KNOWN_FILMS: Array<{ key: string; title: string; match: RegExp }> = [
  { key: 'hexed', title: 'Hexed', match: /\bhexed\b/i },
  { key: 'dune-part-three', title: 'Dune: Part Three', match: /dune:\s*part\s*three|dune\s*part\s*three/i },
  { key: 'coyote-vs-acme', title: 'Coyote vs. Acme', match: /coyote\s*vs\.?\s*acme/i },
  { key: 'the-last-house', title: 'The Last House', match: /\blast\s*house\b/i },
  { key: 'resident-evil', title: 'Resident Evil', match: /resident\s*evil/i },
];

/** How a piece's film was decided, for diagnostics (scripts/fyc-classify.mjs). */
export type FilmResolution = 'override' | 'title-data' | 'legacy-list' | 'headline';

/**
 * The season title a piece is about, from the season's `titles` data:
 * an editor's `fycFilm` key first, then the one title the HEADLINE names, then
 * an exact alias tag, then a `match` pattern anywhere in the tags. Null when
 * nothing in the data claims it. The headline outranks the tags because tags
 * name what a piece mentions: a vlog about The Odyssey is also tagged
 * "Dune Part Three", and was filed under Dune.
 */
export function titleFor(
  headline: string,
  tags: unknown[] = [],
  titles: FycTitle[] = [],
  overrideKey?: string,
): FycTitle | null {
  const list = (titles ?? []).filter((t) => t?.key && t?.title);
  if (overrideKey) {
    const hit = list.find((t) => t.key === overrideKey);
    if (hit) return hit;
  }
  const naming = (text: string) => list.filter((t) => {
    if (!t.match) return false;
    try { return new RegExp(t.match, 'i').test(text); } catch { return false; }
  });
  const byHeadline = naming(headline);
  if (byHeadline.length === 1) return byHeadline[0];
  const own = new Set((tags ?? []).map(compactTag).filter(Boolean));
  const byAlias = list.filter((t) => (t.aliases ?? []).some((a) => own.has(compactTag(a))));
  if (byAlias.length === 1) return byAlias[0];
  if (byAlias.length > 1) return null; // two titles claimed: a comparison, not one film
  const byPattern = naming([headline, ...(tags ?? []).map(String)].join(' '));
  return byPattern.length === 1 ? byPattern[0] : null;
}

export function inferFilmInfo(
  title: string,
  tags: unknown[] = [],
  overrideKey?: string,
  overrideTitle?: string,
  titles: FycTitle[] = [],
): { filmKey: string; filmTitle: string; filmResolvedBy?: FilmResolution } {
  if (overrideKey && overrideTitle) {
    return { filmKey: overrideKey, filmTitle: overrideTitle, filmResolvedBy: 'override' };
  }
  const fromData = titleFor(title, tags, titles, overrideKey);
  if (fromData) {
    return { filmKey: fromData.key, filmTitle: fromData.title, filmResolvedBy: overrideKey === fromData.key ? 'override' : 'title-data' };
  }
  const hay = [title, ...(tags ?? []).map(String)].join(' ');
  for (const f of KNOWN_FILMS) {
    if (f.match.test(hay)) return { filmKey: f.key, filmTitle: f.title, filmResolvedBy: 'legacy-list' };
  }
  /* Last resort, and flagged as such: the headline's first clause. A piece
     landing here should get an alias in fyc.json `titles` or an editor's
     `fycFilm`; scripts/fyc-classify.mjs lists every one. */
  const head = title.split(/[|:]/)[0].split(/,\s+/)[0].trim() || title.trim();
  const slug = head.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'feature';
  return { filmKey: slug, filmTitle: head, filmResolvedBy: 'headline' };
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
  const byHub = (c: FycCompany) => (c.hubs ?? []).some((h) => hubSet.has(h));
  const hits = (companies ?? []).filter((c) =>
    (c.tags ?? []).some((t) => own.has(compactTag(t))) ||
    byHub(c) ||
    (c.subsidiaries ?? []).some((s) => (s.tags ?? []).some((t) => own.has(compactTag(t)))));
  if (hits.length === 1) return hits[0];
  /* Several named, exactly one of them is the item's own hub association
     (the brief's precedence step 3, "a reliable existing studio or hub
     association"): a piece naming Universal and Lionsgate but filed under
     the Universal hub is Universal's. A genuine comparison (Dune vs. Doomsday) carries no
     single hub, so it stays neutral. */
  const hubbed = hits.filter(byHub);
  return hubbed.length === 1 ? hubbed[0] : null;
}

/**
 * THE attribution precedence for an FYC piece (the pipeline brief,
 * 2026-12-16), one place for the hub, the badge and the newsletter:
 *   1. the editor's explicit outlet (`fycOutlet`);
 *   2. the season title's verified primary studio (`titles[].studioKey`);
 *   3. companyFor(): one company named, or one hub among several;
 *   4. null, which files the piece under Independent & Other and lists it
 *      for review (scripts/fyc-classify.mjs).
 */
export type CompanyResolution = 'override' | 'title-data' | 'metadata' | 'none';
export function resolveFycCompany(
  input: { explicitOutlet?: string; title?: FycTitle | null; tags: unknown[]; hubs?: unknown[] },
  companies: FycCompany[],
): { company: FycCompany | null; companyResolvedBy: CompanyResolution } {
  const byKey = new Map((companies ?? []).map((c) => [c.key, c]));
  const explicit = input.explicitOutlet ? byKey.get(input.explicitOutlet) : undefined;
  if (explicit) return { company: explicit, companyResolvedBy: 'override' };
  const fromTitle = input.title?.studioKey ? byKey.get(input.title.studioKey) : undefined;
  if (fromTitle) return { company: fromTitle, companyResolvedBy: 'title-data' };
  const meta = companyFor(input.tags, input.hubs ?? [], companies);
  return meta ? { company: meta, companyResolvedBy: 'metadata' } : { company: null, companyResolvedBy: 'none' };
}

/**
 * The one subsidiary of `company` a piece's tags name (Pixar under Disney),
 * or null. Two named is ambiguous and null: the piece then carries the
 * parent's name, which is true of both.
 */
export function subsidiaryFor(tags: unknown[], company: FycCompany | null | undefined): FycSubsidiary | null {
  if (!company?.subsidiaries?.length) return null;
  const own = new Set((tags ?? []).map(compactTag).filter(Boolean));
  const hits = company.subsidiaries.filter((s) => (s.tags ?? []).some((t) => own.has(compactTag(t))));
  return hits.length === 1 ? hits[0] : null;
}

/**
 * The brands-row key a piece (or a film dossier) filters under: its lineup
 * company, else the "Independent & Other" group. `company` is only ever set
 * from the season's lineup, so anything outside it, named distributor or
 * not, lands in the group automatically.
 */
export function fycNavKey(item: { company?: { key: string } | null } | null | undefined): string {
  return item?.company?.key || FYC_OTHER_GROUP_KEY;
}

/**
 * The distributor (from fyc.json `distributors`) a piece names when it names
 * none of the 12 outlets. Exact compact-tag matching, like companyFor(), and
 * exactly one hit or nothing: a wrong studio mark is worse than none. No
 * studio is hardcoded here (the brief, 2026-12-13): a new one is a data edit.
 */
export function distributorFor(tags: unknown[], distributors: FycCompany[] | undefined): FycCompany | null {
  const own = new Set((tags ?? []).map(compactTag).filter(Boolean));
  const hits = (distributors ?? []).filter((d) => (d.tags ?? []).some((t) => own.has(compactTag(t))));
  return hits.length === 1 ? hits[0] : null;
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
  /** fyc.json `distributors`: studios outside the brands row. */
  distributors?: FycCompany[];
  /** fyc.json `playlists` ids: membership is the owner's selection. */
  playlists?: string[];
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
  /* Read STATICALLY. Vite replaces `import.meta.env.X` at build time, and the
     Astro 7 dev runner throws on any other access ("Dynamic access of
     import.meta.env is not supported"), which put an error overlay over every
     dev page that rendered /fyc, the local CMS included. Under plain node
     (the test suites) import.meta.env is undefined, so the read throws and
     the process.env checks below decide. */
  let metaMock: unknown;
  let metaDev: unknown;
  try {
    metaMock = import.meta.env.PUBLIC_FYC_ALLOW_MOCK;
    metaDev = import.meta.env.DEV;
  } catch {
    /* not under Vite */
  }
  if (metaMock === 'true') return true;
  if (typeof process !== 'undefined' && process.env?.PUBLIC_FYC_ALLOW_MOCK === 'true') return true;
  if (metaDev === true) return true;
  if (metaMock === 'false') return false;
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

/** The season's tag and its aliases, compacted (hub-coverage's compactTag). */
export function seasonTagSet(season: Pick<FycSeason, 'tag' | 'tagAliases'>): Set<string> {
  return new Set([season.tag, ...(season.tagAliases ?? [])].map(compactTag).filter(Boolean));
}

/**
 * Who a piece is attributed to, exactly: a subsidiary by its own name (and
 * its own mark, never the parent's), else the lineup company, else a named
 * distributor ("Ketchup Entertainment"). Never the group's label: "Independent
 * & Other" is a navigation tile, not a studio (the amendment, 2026-12-13).
 */
function attribution(tags: unknown[], company: FycCompany | null, distributors: FycCompany[] | undefined): { brandLogo?: string; brandName?: string } {
  const sub = subsidiaryFor(tags, company);
  if (sub) return { brandName: sub.label, ...(sub.logo ? { brandLogo: sub.logo } : {}) };
  const extra = company ? null : distributorFor(tags, distributors);
  return {
    brandLogo: company?.logo || extra?.logo || undefined,
    brandName: company?.label || extra?.label || undefined,
  };
}

export function collectSeasonCoverage(season: FycSeason, input: CoverageInput): FycItem[] {
  const allowMock = input.allowMock ?? isMockEnabled();
  const picks = new Set((season.picks ?? []).map((p) => String(p).trim()).filter(Boolean));
  const items: FycItem[] = [];
  const seen = new Set<string>();
  const seasonTags = seasonTagSet(season);
  const playlistIds = new Set((input.playlists ?? []).map(String));
  const hasSeasonTag = (tags: unknown[]) => (tags ?? []).some((t) => seasonTags.has(compactTag(t)));

  for (const a of input.articles ?? []) {
    const isMock = Boolean(a?.isMock || a?.editorial?.isMock);
    if (isMock && !allowMock) continue;
    const ids = [a?.slug, a?.guid].filter(Boolean).map(String);
    const tags = [...(a?.tags ?? [])];
    const explicitSeason = compactTag(a?.fycSeason || a?.editorial?.fycSeason || '');
    const seasonMatch = Boolean(explicitSeason) && (explicitSeason === compactTag(season.slug) || explicitSeason === compactTag(season.tag));
    const pickedHere = ids.some((id) => picks.has(id));
    /* Precedence (2026-12-17): the owner's pick for THIS season, then an
       explicit season, then tags. An item an editor assigned to another
       season never joins this one through a tag or the playlist, so an
       Oscars piece cannot reappear under a later Emmys season. */
    if (explicitSeason && !seasonMatch && !pickedHere) continue;
    if (!seasonMatch && !hasSeasonTag(tags) && !pickedHere) continue;
    if (!a?.title || !a?.link) continue;
    const id = `article:${a.slug || a.guid}`;
    if (seen.has(id)) continue;
    seen.add(id);
    /* TYPE comes from the site's one resolver (getDisplayTagSlots), so a
       piece reads the same on /fyc as on its card, in Intel and in search.
       FYC used to read Substack's contentType first, which made The Invite
       ANALYSIS here and REVIEW everywhere else. */
    const explicitFormat = String(a?.fycFormat || a?.editorial?.fycFormat || '').trim();
    const type = explicitFormat || String(getDisplayTagSlots(a).type || '').trim();
    const ymd = isoToYmd(a.isoDate);
    const explicitOutlet = String(a?.fycOutlet || a?.editorial?.fycOutlet || '').trim();
    const filmOverride = String(a?.fycFilm || a?.editorial?.fycFilm || '').trim() || undefined;
    const seasonTitle = titleFor(a.title, tags, season.titles, filmOverride);
    const { company, companyResolvedBy } = resolveFycCompany({ explicitOutlet, title: seasonTitle, tags }, input.companies);
    const { brandLogo, brandName } = attribution(tags, company, input.distributors);
    const typeLabel = type ? type.toUpperCase() : 'ARTICLE';
    const film = inferFilmInfo(a.title, tags, undefined, undefined, season.titles);
    if (filmOverride && seasonTitle) Object.assign(film, { filmKey: seasonTitle.key, filmTitle: seasonTitle.title, filmResolvedBy: 'override' });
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
      companyResolvedBy,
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
    /* In the creator's FYC playlist AND published inside this season: the
       same deliberate selection as a pick, Shorts included. Outside every
       season window it claims nothing (scripts/fyc-classify.mjs lists it). */
    const listed = (v?.playlists ?? []).some((id: string) => playlistIds.has(String(id)))
      && ymdInSeason(isoToYmd(v.publishedAt), season);
    /* Same precedence as articles: a pick, then an explicit season (which
       excludes every other season), then playlist membership in-window and
       tags. Membership marks eligibility only; it never names a studio,
       film or format (those come from the editorial fields or the tags). */
    if (explicitSeason && !seasonMatch && !picked) continue;
    if (!picked && !listed && !seasonMatch && (short || !hasSeasonTag(tags))) continue;
    if (!v?.title || !v?.link) continue;
    const id = `video:${yt || v.link}`;
    if (seen.has(id)) continue;
    seen.add(id);
    const coverage = String(v?.fycFormat || v?.editorial?.fycFormat || v.coverageType || '').trim().toUpperCase();
    const ymd = isoToYmd(v.publishedAt);
    const explicitOutlet = String(v?.fycOutlet || v?.editorial?.fycOutlet || '').trim();
    const filmOverride = String(v?.fycFilm || v?.editorial?.fycFilm || '').trim() || undefined;
    const seasonTitle = titleFor(v.title, tags, season.titles, filmOverride);
    const { company, companyResolvedBy } = resolveFycCompany({ explicitOutlet, title: seasonTitle, tags, hubs: v.hubs ?? [] }, input.companies);
    const { brandLogo, brandName } = attribution(tags, company, input.distributors);
    /* A video with no FYC format of its own takes the category the site's
       cards already give it (getDisplayTagSlots, e.g. REACTION), never a bare
       "VIDEO": the play mark and runtime already say it is a video (the
       owner, 2026-12-12). VIDEO stays only as the floor when there is none. */
    const siteType = short ? '' : String(getDisplayTagSlots(v).type || '').trim().toUpperCase();
    const explicitFormat = String(v?.fycFormat || v?.editorial?.fycFormat || '').trim().toUpperCase();
    const typeLabel = short ? coverage || 'SHORT' : explicitFormat || siteType || 'VIDEO';
    const film = inferFilmInfo(v.title, tags, undefined, undefined, season.titles);
    if (filmOverride && seasonTitle) Object.assign(film, { filmKey: seasonTitle.key, filmTitle: seasonTitle.title, filmResolvedBy: 'override' });
    const durSec = typeof v.durationSeconds === 'number' ? v.durationSeconds : undefined;
    const durLabel = formatDuration(durSec);
    items.push({
      id,
      title: v.title,
      href: v.link,
      external: /^https?:\/\//.test(v.link),
      kind: 'video',
      ...(short ? { isShort: true } : {}),
      ...(yt ? { youtubeId: yt } : {}),
      typeLabel,
      ymd,
      dateLabel: formatYmd(ymd),
      company,
      outletLabel: company?.label ?? 'HQ VIDEO',
      ...(brandLogo ? { brandLogo } : {}),
      ...(brandName ? { brandName } : {}),
      ...film,
      companyResolvedBy,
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

/*
 * ─── THE FYC BADGE (2026-12-11, the owner's call) ───────────────────────
 * "During award season, content that is visible on the FYC page needs to
 * have a FYC badge." Membership is NOT a second rule: it is the hub's own
 * collectSeasonCoverage() output turned into keys, so a piece is badged on a
 * card exactly when the hub shows it, and a tag or pick added for the hub
 * badges it everywhere in the same build. Outside an active season there is
 * no key set at all (src/lib/fyc-badge.ts), so the badge cannot outlive it.
 *
 * Cards across the site carry three shapes of the same piece (an article
 * record, a feed item with a resolved `link`, a video with or without a
 * `youtubeId`), so a card is matched on any of: its YouTube id, its article
 * slug or guid, or its link.
 */
function normalizeHref(href: unknown): string {
  const s = typeof href === 'string' ? href.trim() : '';
  if (!s) return '';
  return s.replace(/^https?:\/\/(www\.)?beunconventionalhq\.com/i, '').replace(/[?#].*$/, '').replace(/\/+$/, '');
}

export function fycCoverageKeys(items: Pick<FycItem, 'id' | 'href' | 'kind' | 'youtubeId'>[]): Set<string> {
  const keys = new Set<string>();
  for (const item of items ?? []) {
    if (item.kind === 'video') {
      // Videos key on their id only: a YouTube link's identity IS its query
      // string, which normalizeHref() drops.
      const yt = item.youtubeId || parseVideoId(item.href);
      if (yt) keys.add(`video:${yt}`);
      continue;
    }
    if (item.id?.startsWith('article:')) keys.add(item.id);
    const href = normalizeHref(item.href);
    if (href) keys.add(`href:${href}`);
  }
  return keys;
}

export function isFycCoverage(keys: Set<string> | null | undefined, item: any): boolean {
  if (!keys || keys.size === 0 || !item) return false;
  const link = typeof item.link === 'string' ? item.link : typeof item.href === 'string' ? item.href : '';
  const yt = item.youtubeId || item.videoId || parseVideoId(link);
  if (yt && keys.has(`video:${yt}`)) return true;
  for (const id of [item.slug, item.guid]) {
    if (id && keys.has(`article:${id}`)) return true;
  }
  // A YouTube link never matches by href (its id is the query string).
  if (parseVideoId(link)) return false;
  const href = normalizeHref(link);
  return Boolean(href) && keys.has(`href:${href}`);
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

export interface FycStripStudio extends FycCompany {
  count: number;
  /** The "Independent & Other" tile rather than a lineup company. */
  group: boolean;
}

/**
 * The brands row (the owner's amendment, 2026-12-13): the curated lineup in
 * its order, each with its count (zero included: a company with no coverage
 * yet is shown but never filters), then ONE "Independent & Other" tile for
 * every piece outside the lineup, Ketchup Entertainment and any distributor
 * not configured at all. No studio ever gets a tile of its own by showing up
 * in coverage. Counted by fycNavKey(), the key every section's
 * `data-fyc-nav` carries, so a tile can never promise pieces the page would
 * not show.
 */
export function fycStripStudios(items: Pick<FycItem, 'company'>[], companies: FycCompany[], otherGroup: FycOtherGroup = { label: FYC_OTHER_GROUP_LABEL }): FycStripStudio[] {
  const counts = new Map<string, number>();
  for (const item of items ?? []) {
    const key = fycNavKey(item);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return [
    ...(companies ?? []).map((c) => ({ ...c, count: counts.get(c.key) ?? 0, group: false })),
    { key: FYC_OTHER_GROUP_KEY, label: otherGroup.label, logo: null, tags: [], count: counts.get(FYC_OTHER_GROUP_KEY) ?? 0, group: true },
  ];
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
  /** Where `image` came from: the title's own entry, its newest article's
   *  cover, or its newest video's thumbnail when no article cover exists. */
  imageSource?: 'title' | 'article' | 'video' | '';
  /** The owner's film-level description from the season's `titles` entry. */
  synopsis?: string;
  /** Every piece of HQ coverage on the title, newest first. May be empty. */
  items: FycItem[];
  newestYmd: string;
  articleCount: number;
  videoCount: number;
  /** Award category ids from the season's `titles` entry. */
  categories: string[];
}

/** The season's pieces, and its Shorts. Order is kept. */
export function splitShorts(items: FycItem[]): { longForm: FycItem[]; shorts: FycItem[] } {
  const all = items ?? [];
  return { longForm: all.filter((i) => !i.isShort), shorts: all.filter((i) => i.isShort) };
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
  /** EVERY title in the season, A to Z by title. Never reordered. */
  filmCollection: FycFilmDossier[];
  /** Which title the Film Collection's flagship opens on. */
  filmLeadIndex: number;
  seasonArchive: FycItem[];
  /** The Shorts row, newest first. No other section ever holds one. */
  shorts: FycItem[];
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
  companies: FycCompany[] = [],
): FycEditorialEdition {
  const { longForm: ordered, shorts } = splitShorts(sortNewestFirst(items));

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

  // IV. Behind the Film (Q&As, panels, studio visits, exhibition reporting).
  // Up to BEHIND_MAX pieces (the owner, 2026-12-14: "it could have 5"):
  // the behind-the-scenes pieces first, then the season's other coverage,
  // newest first, so the section is never short while coverage exists. The
  // Cover Story's own piece is left out (it leads its own section).
  const BEHIND_MAX = 5;
  const behindOwn = ordered.filter((i) => i.isBehindTheFilm);
  const behindFill = ordered.filter((i) => !i.isBehindTheFilm && i.id !== coverStory?.id);
  const behindCandidates = [...behindOwn, ...behindFill].slice(0, BEHIND_MAX);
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

  // V. The Film Collection: the COMPLETE title set (2026-12-11). Every title
  // the season's dataset names, plus every title its coverage names, one
  // dossier per title however old or thin its coverage. No recency, count or
  // date cutoff exists here or anywhere downstream of it.
  const filmCollection = buildFilmCollection(ordered, season, companies);
  const leadPick = otherFilmFirst(
    [...filmCollection].filter((d) => d.items.length > 0).sort((a, b) => b.items.length - a.items.length || b.newestYmd.localeCompare(a.newestYmd)),
    (d) => d.filmKey,
  )[0];
  const filmLeadIndex = Math.max(0, leadPick ? filmCollection.indexOf(leadPick) : 0);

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
    filmLeadIndex,
    seasonArchive: ordered,
    shorts,
  };
}

const titleSortKey = (t: string) => t.toLowerCase().replace(/^(the|a|an)\s+/, '').replace(/[^a-z0-9]+/g, ' ').trim();

/** Bounded responsive page sizes for FYC Film / Series Collections. */
export const FYC_COLLECTION_PAGE_SIZE = {
  desktop: 6,
  tablet: 4,
  mobile: 3,
} as const;

/** Page size for the on-page filtered Season Archive ledger. */
export const FYC_ARCHIVE_PAGE_SIZE = 12;

/** Return the responsive Film / Series Collection page size for a viewport width. */
export function fycCollectionPageSizeForWidth(width: number): number {
  if (!Number.isFinite(width) || width >= 1024) return FYC_COLLECTION_PAGE_SIZE.desktop;
  if (width >= 640) return FYC_COLLECTION_PAGE_SIZE.tablet;
  return FYC_COLLECTION_PAGE_SIZE.mobile;
}

/** Initial A-Z jump bucket for a title, ignoring leading articles ("The", "A", "An"). */
export function fycTitleInitial(title: string): string {
  const key = titleSortKey(String(title || ''));
  const first = key.charAt(0).toUpperCase();
  return /^[A-Z]$/.test(first) ? first : '#';
}

export interface FycPageSlice<T> {
  items: T[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
  start: number;
  end: number;
}

/** Pure, clamped pagination helper shared by FYC collections and archives. */
export function paginateFycList<T>(items: T[], requestedPage: number, requestedPageSize: number): FycPageSlice<T> {
  const list = Array.isArray(items) ? items : [];
  const total = list.length;
  const pageSize = Math.max(1, Math.floor(Number.isFinite(requestedPageSize) ? requestedPageSize : total || 1));
  const totalPages = total === 0 ? 1 : Math.ceil(total / pageSize);
  const rawPage = Math.floor(Number.isFinite(requestedPage) ? requestedPage : 1);
  const page = Math.min(Math.max(1, rawPage), totalPages);
  if (total === 0) {
    return { items: [], page: 1, pageSize, total: 0, totalPages: 1, start: 0, end: 0 };
  }
  const startIdx = (page - 1) * pageSize;
  const endIdx = Math.min(total, startIdx + pageSize);
  return {
    items: list.slice(startIdx, endIdx),
    page,
    pageSize,
    total,
    totalPages,
    start: startIdx + 1,
    end: endIdx,
  };
}

/** A to Z by title, ignoring a leading article; the key breaks ties. */
export const byTitle = (a: Pick<FycFilmDossier, 'filmTitle' | 'filmKey'>, b: Pick<FycFilmDossier, 'filmTitle' | 'filmKey'>) =>
  titleSortKey(a.filmTitle).localeCompare(titleSortKey(b.filmTitle)) || a.filmKey.localeCompare(b.filmKey);

/**
 * One dossier per title: the season's `titles` dataset UNIONED with every
 * title the coverage names, deduplicated by key (and by normalised title, so
 * a dataset entry and the coverage that names it always merge). All of a
 * title's coverage is aggregated under it. A dataset title with no coverage
 * is kept, with no items. Ordered A to Z, a stable base order the page's
 * rotation never changes.
 */
export function buildFilmCollection(
  items: FycItem[],
  season?: Pick<FycSeason, 'titles'>,
  companies: FycCompany[] = [],
): FycFilmDossier[] {
  const ordered = sortNewestFirst(splitShorts(items).longForm);
  const map = new Map<string, FycFilmDossier>();
  const keyByTitle = new Map<string, string>();
  const companyByKey = new Map(companies.map((c) => [c.key, c]));
  const blank = (filmKey: string, filmTitle: string): FycFilmDossier => ({
    filmKey,
    filmTitle,
    company: null,
    companyKey: FYC_NO_STUDIO_KEY,
    outletLabel: 'OTHER STUDIOS',
    items: [],
    newestYmd: '',
    articleCount: 0,
    videoCount: 0,
    categories: [],
  });
  for (const t of season?.titles ?? []) {
    if (!t?.key || !t?.title) continue;
    const d = blank(t.key, t.title);
    const company = t.studioKey ? companyByKey.get(t.studioKey) ?? null : null;
    if (company) {
      d.company = company;
      d.companyKey = company.key;
      d.outletLabel = company.label;
      d.brandName = company.label;
      if (company.logo) d.brandLogo = company.logo;
    } else if (t.brandName) {
      d.companyKey = fycStudioKey({ brandName: t.brandName });
      d.outletLabel = t.brandName;
      d.brandName = t.brandName;
      if (t.brandLogo) d.brandLogo = t.brandLogo;
    }
    const titleArt = t.image || t.poster || t.still;
    if (titleArt) {
      d.image = titleArt;
      d.imageSource = 'title';
    }
    if (t.synopsis?.trim()) d.synopsis = t.synopsis.trim();
    d.categories = [...(t.categories ?? [])];
    map.set(t.key, d);
    keyByTitle.set(titleSortKey(t.title), t.key);
  }
  for (const item of ordered) {
    const rawKey = item.filmKey || item.id;
    const title = item.filmTitle || item.title;
    const key = map.has(rawKey) ? rawKey : keyByTitle.get(titleSortKey(title)) ?? rawKey;
    let d = map.get(key);
    if (!d) {
      d = blank(key, title);
      map.set(key, d);
      keyByTitle.set(titleSortKey(title), key);
    }
    /* The studio comes from the dataset when it names one, else from the
       newest piece that carries one. */
    if (!d.company && !d.brandName && (item.company || item.brandName)) {
      d.company = item.company;
      d.companyKey = fycStudioKey(item);
      d.outletLabel = item.brandName || item.company?.label || item.outletLabel;
      d.brandName = item.brandName || item.company?.label || undefined;
      d.brandLogo = item.brandLogo || item.company?.logo || undefined;
    }
    d.items.push(item);
    if (item.kind === 'video') d.videoCount++;
    else d.articleCount++;
    if (item.ymd > d.newestYmd) d.newestYmd = item.ymd;
  }
  return [...map.values()]
    .map((d) => {
      if (d.image) return d;
      const newest = [...d.items].sort((a, b) => (b.ymd || '').localeCompare(a.ymd || ''));
      const articleImg = newest.find((i) => i.kind === 'article' && i.image)?.image;
      if (articleImg) return { ...d, image: articleImg, imageSource: 'article' as const };
      const videoImg = fycFilmArtwork(d.items);
      return videoImg ? { ...d, image: videoImg, imageSource: 'video' as const } : { ...d, imageSource: '' as const };
    })
    .sort(byTitle);
}

/** Reusable alias for TV/series awards seasons that group shows through the same dossier pipeline. */
export const buildTitleCollection = buildFilmCollection;

/**
 * The picture a film is shown with when its `titles` entry sets no `image`,
 * `poster`, or `still`: the COVER of its newest article first, falling back
 * to the YouTube thumbnail of its newest video when no article cover exists.
 * Never a body image picked by position.
 */
export function fycFilmArtwork(items: Pick<FycItem, 'kind' | 'image' | 'ymd' | 'youtubeId'>[]): string {
  const newest = [...items].sort((a, b) => (b.ymd || '').localeCompare(a.ymd || ''));
  const articleImg = newest.find((i) => i.kind === 'article' && i.image)?.image;
  if (articleImg) return articleImg;
  const video = newest.find((i) => i.kind === 'video' && (i.image || i.youtubeId));
  if (!video) return '';
  return video.image || (video.youtubeId ? `https://i.ytimg.com/vi/${video.youtubeId}/hqdefault.jpg` : '');
}

/* ── Coverage taxonomy (2026-12-11) ──────────────────────────────────────
   Two separate axes, never mixed in one label:
     FORMAT          Article | Video          (what it is: item.kind)
     COVERAGE TYPE   Review | Q&A | News | Analysis | Interview | ...
   The stored label mixed them ("VIDEO REVIEW", "VIDEO", "Q&A"), so the
   archive's Type filter had a VIDEO option that matched only the one piece
   labelled plain "VIDEO", and returned nothing for the video reviews and Q&As.
   A stored label that names only a format ("VIDEO", "ARTICLE", "SHORT") has
   NO coverage type: none is guessed from the title. */
const FORMAT_WORDS = /\b(video|article|short|vlog)\b/gi;

export type FycFormat = 'article' | 'video';

export function fycFormat(item: Pick<FycItem, 'kind'>): FycFormat {
  return item.kind === 'video' ? 'video' : 'article';
}

export function fycFormatLabel(item: Pick<FycItem, 'kind'>): string {
  return fycFormat(item) === 'video' ? 'Video' : 'Article';
}

/** "Review", "Q&A", "News", ... or '' when the label only names a format. */
export function fycCoverageType(item: Pick<FycItem, 'typeLabel'>): string {
  const rest = String(item.typeLabel || '').replace(FORMAT_WORDS, ' ').replace(/\s+/g, ' ').trim();
  return rest ? fycDisplayLabel(rest) : '';
}

/** The filter value of a coverage type ("q-a" for Q&A). */
export function fycCoverageTypeKey(item: Pick<FycItem, 'typeLabel'>): string {
  return fycCoverageType(item).toLowerCase().replace(/&/g, '-').replace(/[^a-z0-9-]+/g, '-').replace(/^-|-$/g, '');
}

/**
 * The coverage type as the site's cards print it (ContentCard's type slot,
 * the Intel kicker): the piece's own stored label, "REVIEW" or "NEWS" for an
 * article, "VIDEO REVIEW", "Q&A" or plain "VIDEO" for a video. Never a
 * format and a type joined with a dot ("VIDEO · REVIEW"), which put a second
 * separator inside a pipe-separated line. A piece with no label falls back to
 * its format. Display only; the archive filters keep their own two axes.
 */
export function fycTypeLabel(item: Pick<FycItem, 'kind' | 'typeLabel'>): string {
  const stored = String(item.typeLabel || '').replace(/\s+/g, ' ').trim().toUpperCase();
  if (fycFormat(item) !== 'video') return stored || 'ARTICLE';
  /* A video prints its category alone ("REVIEW", "REACTION"), never the
     word VIDEO in front of it: the play mark and the running time already
     say it is one (owner, 2026-12-12, which replaced that morning's "VIDEO
     REVIEW"). VIDEO is printed only when a video has no category at all. */
  return stored.replace(/^VIDEO\s+/, '') || 'VIDEO';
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
  /** Optical size multiplier (src/lib/fyc-logo.ts). */
  scale: number;
}

/** Key for a piece with no studio at all (no outlet, no named distributor). */
export const FYC_NO_STUDIO_KEY = 'other-independent';

/**
 * The studio a piece filters under, everywhere on the page (brands row,
 * archive Studio select, every section's `data-fyc-company`). One of the 12
 * outlets when it has one; otherwise its named distributor, slugged
 * ("ketchup-entertainment"), so Coyote vs. Acme files under Ketchup
 * Entertainment and not under a vague "Other / Independent".
 */
export function fycStudioKey(item: { company?: { key: string } | null; brandName?: string } | null | undefined): string {
  if (item?.company?.key) return item.company.key;
  const slug = (item?.brandName ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  return slug || FYC_NO_STUDIO_KEY;
}

export function fycStudioMark(item: Pick<FycItem, 'brandLogo' | 'brandName' | 'company' | 'outletLabel'> | null | undefined): FycStudioMark | null {
  if (!item) return null;
  /* A subsidiary keeps its own name and never borrows the parent's mark. */
  const ownName = !item.brandName || item.brandName === item.company?.label;
  const src = item.brandLogo || (ownName ? item.company?.logo : '') || '';
  if (!src) return null;
  return {
    src,
    alt: item.brandName || item.company?.label || item.outletLabel || '',
    mono: !src.toLowerCase().endsWith('.svg'),
    scale: fycLogoScale(src),
  };
}

/**
 * The metadata line (FYC-024), in the order the site's Intel and "The HQ Is
 * Watching" cards read: STUDIO | TYPE | DATE for an article, STUDIO | TYPE |
 * DATE | DURATION for a video ("DISNEY | REVIEW | DEC 1, 2026",
 * "SONY PICTURES | VIDEO REVIEW | AUG 4, 2026 | 07:50"). The studio slot is the LOGO when the
 * item has one (rendered before the text by FycMeta.astro), and its NAME only
 * when it has none, so the studio is never said twice. A video with no known
 * duration falls back to its date. No byline: site previews carry none.
 * `extra` appends trailing parts.
 */
export interface FycMeta {
  parts: string[];
  mark: FycStudioMark | null;
  /** Optional screen-reader words read before each part ("Latest coverage"),
   *  in place of a visible prefix. Aligned with `parts`. */
  sr?: string[];
}

/**
 * A film's own line in the Film Collection: its studio (the logo, else the
 * name) and the date of its newest HQ coverage, nothing else. No "Latest
 * Coverage" prefix and no counts (the owner's review, 2026-12-12): the date's
 * meaning is given to screen readers only. A film with no dated coverage
 * shows the studio alone, and never an empty part.
 */
export function fycFilmMeta(d: Pick<FycFilmDossier, 'brandLogo' | 'brandName' | 'company' | 'outletLabel' | 'newestYmd'>): FycMeta {
  const mark = fycStudioMark(d);
  const parts: string[] = [];
  const sr: string[] = [];
  if (!mark) {
    const studio = d.brandName || d.company?.label || d.outletLabel;
    if (studio) {
      parts.push(studio.toUpperCase());
      sr.push('');
    }
  }
  if (d.newestYmd) {
    parts.push(formatShortYmd(d.newestYmd).toUpperCase());
    sr.push('Latest coverage ');
  }
  return { parts, mark, sr };
}

/**
 * One coverage row's line: TYPE | RUNTIME for a video, TYPE | DATE for an
 * article ("VIDEO REVIEW | 05:59", "NEWS | NOV 2, 2026"). The film's studio is
 * already on the film's own line, so it is not repeated here. A video with no
 * known runtime falls back to its date; a missing date leaves the type alone.
 */
export function fycCoverageMeta(item: FycItem): FycMeta {
  const parts = [fycTypeLabel(item)];
  const sr = [''];
  /* Owner brief P2 (2026-12-17): every card shows its publish date, so a
     video carries its date AND its runtime ("REACTION | DEC 2, 2026 | 02:47"),
     where it used to carry the runtime in place of the date. */
  if (item.ymd) {
    parts.push(formatShortYmd(item.ymd).toUpperCase());
    sr.push('Published ');
  }
  if (item.kind === 'video' && item.durationLabel) {
    parts.push(item.durationLabel);
    sr.push('Runtime ');
  }
  return { parts, mark: null, sr };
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
  parts.push(fycTypeLabel(item));
  const date = item.ymd ? formatShortYmd(item.ymd) : item.dateLabel;
  /* The date always (owner brief P2), then a video's runtime. */
  if (date) parts.push(date);
  if (item.kind === 'video' && opts.withDuration !== false && item.durationLabel) parts.push(item.durationLabel);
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
 * The line under a film in the Film Collection. It must describe the FILM,
 * so it comes only from film-level copy the owner wrote:
 *   1. `synopsis` on the film's entry in the season's `titles` dataset;
 *   2. the owner's own `summary` on an awards entry for the film (passed in;
 *      awards.ts: "the owner's own words; never generated").
 * Nothing else. It used to fall back to the newest article's standfirst,
 * which put a news piece about AMC's Dune popcorn buckets under Dune: Part
 * Three and an opinion line ("This may be my favorite Disney movie...")
 * under Hexed (the owner's review, 2026-12-12). A coverage piece's excerpt
 * describes that piece, not the film. With no film-level copy the film shows
 * NO line, `source` is '', and the film is listed for the owner in
 * scripts/fyc-editorial-review.md. The owner's words are never cut mid-way
 * except at the 45-word cap (clipWords); the stored text is never modified.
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
  d: Pick<FycFilmDossier, 'synopsis'>,
  awardsSummary = '',
): { text: string; source: 'title' | 'awards' | '' } {
  if (d.synopsis?.trim()) return { text: clipWords(d.synopsis), source: 'title' };
  if (awardsSummary.trim()) return { text: clipWords(awardsSummary), source: 'awards' };
  return { text: '', source: '' };
}

/**
 * Title Case for a stored UPPERCASE label ("VIDEO REVIEW" -> "Video Review")
 * that keeps the industry's acronyms whole (FYC-064). The owner's rule
 * (2026-12-11): every word of a category, type or filter label is
 * capitalised. Display only: the stored label is untouched.
 */
export const FYC_ACRONYMS = ['Q&A', 'FYC', 'HQ', 'VFX', 'DGA', 'WGA', 'PGA', 'SAG-AFTRA', 'SAG', 'BAFTA', 'AMPAS', 'TV', 'TV+', 'AMA', 'MGM', 'MUBI', 'NEON', 'A24'] as const;
const ACRONYM_SET = new Set<string>(FYC_ACRONYMS);
const MINOR_WORDS = new Set(['a', 'an', 'and', 'as', 'at', 'by', 'for', 'in', 'of', 'on', 'or', 'the', 'to', 'vs', 'vs.']);

export function fycDisplayLabel(label: string): string {
  const words = label.trim().split(/\s+/).filter(Boolean);
  return words
    .map((w, i) => {
      const up = w.toUpperCase();
      if (ACRONYM_SET.has(up)) return up;
      const lower = w.toLowerCase();
      if (i > 0 && i < words.length - 1 && MINOR_WORDS.has(lower)) return lower;
      return lower.replace(/(^|[-/+])([a-z])/g, (_m, p: string, c: string) => p + c.toUpperCase());
    })
    .join(' ');
}

/* ─── THE FYC BADGE AS A LINK (2026-12-13, the owner) ─────────────────────

   "Every FYC title and brand must be linkable to the FYC page everywhere it
   appears." A piece carries the badge when it is on the active season's hub
   (its coverage keys), OR when it is tagged with the exact name of a film
   the hub's Film Collection lists: the Dune: Part Three final trailer is
   Dune: Part Three coverage whether or not it carries the season's tag. An
   EXACT tag, compared with spaces and punctuation closed up, never a
   substring: "The Invite" matches a piece tagged "The Invite", not one
   that merely mentions an invitation.

   Each badge knows its film and its studio, so it deep-links: the badge to
   the film (`?film=`), the studio name to the hub filtered to that studio
   (`?studio=`). The studio NAME is the hub's own attribution, so a title is
   called the same thing on a tile, an article and the hub (The Invite is
   A24 everywhere, Hexed is Walt Disney Studios everywhere). */

export interface FycBadgeInfo {
  /** The season hub, e.g. /fyc/oscars-2026. */
  hubHref: string;
  /** The badge's destination: the hub, at this piece's film. */
  href: string;
  /** The hub filtered to this piece's studio, or the hub when it has none. */
  studioHref: string;
  studioKey: string;
  /** The hub's name for the studio (A24, WALT DISNEY STUDIOS), or ''. */
  studioLabel: string;
  /**
   * True when the studio was DECIDED for this piece (an editor's fycOutlet or
   * the season title's verified primary studio), not inferred from tags.
   * A decided studio beats the house rule for a piece whose tags name two
   * distributors of the same film (Lionsgate and Universal, say); an
   * inferred one never does, so a real comparison stays neutral.
   */
  studioDecided?: boolean;
  filmKey: string;
  filmTitle: string;
}

/**
 * Whether the FYC studio replaces a card's brand slot. The ONE rule for
 * every surface (cards, feed hero, homepage hero, rails): never over an
 * editor's forced brand; over the house rule only when decided.
 */
export function fycStudioWins(
  fyc: Pick<FycBadgeInfo, 'studioLabel' | 'studioDecided'> | null | undefined,
  slots: { house?: boolean; forced?: boolean },
): boolean {
  if (!fyc?.studioLabel || slots.forced) return false;
  return !slots.house || Boolean(fyc.studioDecided);
}

export interface FycBadgeIndex {
  hubHref: string;
  keys: Set<string>;
  byKey: Map<string, Omit<FycBadgeInfo, 'hubHref' | 'href' | 'studioHref'>>;
  byTitle: Map<string, Omit<FycBadgeInfo, 'hubHref' | 'href' | 'studioHref'>>;
}

const compactTitle = (s: unknown) => String(s ?? '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '');

export function buildFycBadgeIndex(hubHref: string, items: FycItem[], films: FycFilmDossier[]): FycBadgeIndex {
  const byKey: FycBadgeIndex['byKey'] = new Map();
  const byTitle: FycBadgeIndex['byTitle'] = new Map();
  const filmOf = new Map<string, FycFilmDossier>();
  for (const d of films) for (const it of d.items) filmOf.set(it.id, d);
  for (const d of films) {
    const t = compactTitle(d.filmTitle);
    if (t.length < 4 || byTitle.has(t)) continue;
    byTitle.set(t, {
      studioKey: d.companyKey,
      studioLabel: d.brandName || d.company?.label || '',
      filmKey: d.filmKey,
      filmTitle: d.filmTitle,
    });
  }
  for (const it of items) {
    const d = filmOf.get(it.id);
    const info = {
      studioKey: fycStudioKey(it),
      studioLabel: it.brandName || it.company?.label || '',
      ...(it.companyResolvedBy === 'override' || it.companyResolvedBy === 'title-data' ? { studioDecided: true } : {}),
      filmKey: d?.filmKey || it.filmKey || '',
      filmTitle: d?.filmTitle || it.filmTitle || '',
    };
    for (const key of fycCoverageKeys([it])) if (!byKey.has(key)) byKey.set(key, info);
  }
  return { hubHref, keys: new Set(byKey.keys()), byKey, byTitle };
}

function badgeHrefs(hubHref: string, info: Omit<FycBadgeInfo, 'hubHref' | 'href' | 'studioHref'>): FycBadgeInfo {
  const studioHref = info.studioKey && info.studioKey !== FYC_NO_STUDIO_KEY
    ? `${hubHref}?studio=${encodeURIComponent(info.studioKey)}`
    : hubHref;
  const href = info.filmKey ? `${hubHref}?film=${encodeURIComponent(info.filmKey)}` : studioHref;
  return { hubHref, href, studioHref, ...info };
}

/** The badge for any card shape (article, feed item, video), or null. */
export function fycBadgeFor(index: FycBadgeIndex | null | undefined, item: any): FycBadgeInfo | null {
  if (!index || !item) return null;
  const link = typeof item.link === 'string' ? item.link : typeof item.href === 'string' ? item.href : typeof item.url === 'string' ? item.url : '';
  const yt = item.youtubeId || item.videoId || parseVideoId(link);
  const candidates: string[] = [];
  if (yt) candidates.push(`video:${yt}`);
  for (const id of [item.slug, item.guid]) if (id) candidates.push(`article:${id}`);
  if (!parseVideoId(link)) {
    const href = normalizeHref(link);
    if (href) candidates.push(`href:${href}`);
  }
  for (const key of candidates) {
    const hit = index.byKey.get(key);
    if (hit) return badgeHrefs(index.hubHref, hit);
  }
  /* FYC-001 (production audit 2026-12-16): ONLY the hub's own membership
     (byKey). A tag naming a film title used to badge pieces the hub does not
     list (a Hexed Short badged as Dune: Part Three / Warner Bros., seven
     unpicked Shorts, a trailer counted 10 vs the hub's 9). The badge must
     mean "this is on the hub", so a title match no longer counts. byTitle is
     still built for callers that need a film by name. */
  return null;
}
