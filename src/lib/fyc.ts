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

export interface FycSeason {
  slug: string;
  title: string;
  tag: string;
  startDate: string | null;
  endDate: string | null;
  endLabel?: string;
  intro?: string;
  picks?: string[];
}

export interface FycCompany {
  key: string;
  label: string;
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
  typeLabel: string;
  /** YYYY-MM-DD in Los Angeles time, or '' when the item has no date. */
  ymd: string;
  dateLabel: string;
  company: FycCompany | null;
  /** 0 for the owner's own reviews and interviews, 1 for everything else. */
  priority: number;
}

export interface FycGroup {
  company: FycCompany | null;
  items: FycItem[];
}

const YMD = /^\d{4}-\d{2}-\d{2}$/;
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** True when a season has real, ordered dates. TBD seasons never render. */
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

const OWN_KINDS = new Set(['REVIEW', 'INTERVIEW']);

function titleCase(value: string): string {
  return value.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());
}

export interface CoverageInput {
  /** Articles shaped by getArticleFeedItems(): `link` already resolved. */
  articles: any[];
  /** Long-form videos from getVideosUnified(). */
  videos: any[];
  /** Shorts from getShortsUnified(); only picked ones are used. */
  shorts?: any[];
  companies: FycCompany[];
}

export function collectSeasonCoverage(season: FycSeason, input: CoverageInput): FycItem[] {
  const picks = new Set((season.picks ?? []).map((p) => String(p).trim()).filter(Boolean));
  const items: FycItem[] = [];
  const seen = new Set<string>();

  for (const a of input.articles ?? []) {
    const ids = [a?.slug, a?.guid].filter(Boolean).map(String);
    const tags = [...(a?.tags ?? [])];
    if (!hasTag(tags, season.tag) && !ids.some((id) => picks.has(id))) continue;
    if (!a?.title || !a?.link) continue;
    const id = `article:${a.slug || a.guid}`;
    if (seen.has(id)) continue;
    seen.add(id);
    const type = String(a.contentType ?? '').trim();
    const ymd = isoToYmd(a.isoDate);
    items.push({
      id, title: a.title, href: a.link, external: Boolean(a.isExternal), kind: 'article',
      typeLabel: type || 'Article',
      ymd, dateLabel: formatYmd(ymd),
      company: companyFor(tags, [], input.companies),
      priority: OWN_KINDS.has(type.toUpperCase()) ? 0 : 1,
    });
  }

  const videoLike = [
    ...(input.videos ?? []).map((v) => ({ v, short: false })),
    ...(input.shorts ?? []).map((v) => ({ v, short: true })),
  ];
  for (const { v, short } of videoLike) {
    const yt = v?.youtubeId ? String(v.youtubeId) : '';
    const tags = [...(v?.youtubeTags ?? [])];
    const picked = Boolean(yt) && (picks.has(yt) || picks.has(`youtube-${yt}`));
    if (!picked && (short || !hasTag(tags, season.tag))) continue;
    if (!v?.title || !v?.link) continue;
    const id = `video:${yt || v.link}`;
    if (seen.has(id)) continue;
    seen.add(id);
    const coverage = String(v.coverageType ?? '').trim().toUpperCase();
    const ymd = isoToYmd(v.publishedAt);
    items.push({
      id, title: v.title, href: v.link, external: /^https?:\/\//.test(v.link), kind: 'video',
      typeLabel: coverage ? titleCase(coverage) : short ? 'Short' : 'Video',
      ymd, dateLabel: formatYmd(ymd),
      company: companyFor(tags, v.hubs ?? [], input.companies),
      priority: OWN_KINDS.has(coverage) ? 0 : 1,
    });
  }
  return items;
}

const byPriorityThenNewest = (a: FycItem, b: FycItem) =>
  a.priority - b.priority || b.ymd.localeCompare(a.ymd) || a.title.localeCompare(b.title);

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
