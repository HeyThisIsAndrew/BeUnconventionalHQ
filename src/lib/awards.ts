/**
 * The awards MODEL behind /fyc (FYC-049 to FYC-052): which coverage the
 * owner has associated with which award category, and with what status.
 * Data: `categories` and `awards` on a season in src/data/fyc.json.
 * Tests: scripts/fyc-awards.test.mjs. Runbook: scripts/fyc.md.
 *
 *  season ─┬─ schedule (src/lib/awards-schedule.ts)
 *          ├─ categories[]  { id, officialName, label, group, personFirst }
 *          └─ awards[]      one ENTRY = one film (or one person for one film)
 *                           in one category, with ONE status, its sources,
 *                           and the coverage pieces (ids) that support it.
 *  A film in three categories is three entries; a person in two films is two.
 *  Nothing here knows which ceremony it is: a future season brings its own
 *  categories, so a renamed or added category is a data edit.
 *
 * STATUS NEVER GUESSES. Six distinct statuses, never interchangeable, and
 * none of them is derived from genre, studio, date, tags, popularity, scores,
 * coverage volume or time passing:
 *  - hq-spotlight         editorial emphasis only. Claims nothing.
 *  - editorial-contender  the OWNER's own contender analysis. Needs `analysis`
 *                         (the id of his piece making the case).
 *  - verified-campaign    a studio is campaigning. Needs a source.
 *  - shortlisted / nominated / winner   official Academy results. Need a
 *                         source, and are only ever set from the published
 *                         result, never because its date has passed.
 * An entry renders only when `approved` is true; the branch preview also shows
 * proposed entries, badged PROPOSED, so the owner can review them in place.
 * An entry that breaks a rule above never renders and is listed by
 * awardsReview(), which is the consolidated editorial review list.
 *
 * Pure: no JSON imports.
 */

export type AwardStatus =
  | 'hq-spotlight'
  | 'editorial-contender'
  | 'verified-campaign'
  | 'shortlisted'
  | 'nominated'
  | 'winner';

export const AWARD_STATUS: Record<AwardStatus, { label: string; rank: number; official: boolean; needsSource: boolean }> = {
  'hq-spotlight': { label: 'HQ Spotlight', rank: 1, official: false, needsSource: false },
  'editorial-contender': { label: 'Editorial Contender', rank: 2, official: false, needsSource: false },
  'verified-campaign': { label: 'FYC Campaign', rank: 3, official: false, needsSource: true },
  shortlisted: { label: 'Shortlisted', rank: 4, official: true, needsSource: true },
  nominated: { label: 'Nominee', rank: 5, official: true, needsSource: true },
  winner: { label: 'Winner', rank: 6, official: true, needsSource: true },
};

export interface AwardCategory {
  id: string;
  officialName: string;
  label: string;
  group: 'major' | 'spotlight';
  personFirst?: boolean;
}

export interface AwardSource {
  label: string;
  url: string;
}

export interface AwardEntry {
  id: string;
  categoryId: string;
  filmKey: string;
  filmTitle: string;
  studioKey?: string | null;
  director?: string;
  /** The honoured person, for a person-first category (Directing, acting). */
  person?: string;
  /** Character or credit, shown under the person. */
  role?: string;
  status: AwardStatus;
  approved: boolean;
  /** Article slugs, YouTube ids or FYC item ids. */
  coverage?: string[];
  /** For editorial-contender: the owner's own piece making the case. */
  analysis?: string;
  sources?: AwardSource[];
  /**
   * The HQ's prediction for an official nominee: 1 is the HQ's pick to win.
   * Only the owner sets it; an unranked nominee simply has none.
   */
  predictionRank?: number;
  /** Optional words for the rank ("Will win", "Could win"); owner-written. */
  predictionLabel?: string;
  /** The owner's own words; never generated. */
  summary?: string;
  note?: string;
  proposedBy?: string;
  /** The date the OWNER approved the entry (YYYY-MM-DD). Required with approved. */
  approvedOn?: string;
}

/** The slice of an FYC item this file needs (src/lib/fyc.ts FycItem). */
export interface AwardCoverageItem {
  id: string;
  youtubeId?: string;
  filmKey?: string;
  title: string;
}

export interface ResolvedAwardEntry<T extends AwardCoverageItem = AwardCoverageItem> extends AwardEntry {
  category: AwardCategory;
  statusLabel: string;
  official: boolean;
  proposed: boolean;
  coverageItems: T[];
}

export interface AwardGroup<T extends AwardCoverageItem = AwardCoverageItem> {
  category: AwardCategory;
  entries: ResolvedAwardEntry<T>[];
}

export interface AwardsSeasonInput {
  categories?: AwardCategory[];
  awards?: AwardEntry[];
  spotlightOrder?: string[];
}

/** True when `ref` names `item` (its id, its article slug, or its YouTube id). */
export function refMatches(ref: string, item: AwardCoverageItem): boolean {
  const r = String(ref || '').trim();
  if (!r) return false;
  return item.id === r || item.id === `article:${r}` || item.id === `video:${r}` || item.youtubeId === r;
}

/** Everything wrong with an entry. Empty means it may render. */
export function entryProblems(entry: AwardEntry, categories: AwardCategory[], items?: AwardCoverageItem[]): string[] {
  const problems: string[] = [];
  const category = categories.find((c) => c.id === entry.categoryId);
  if (!category) problems.push(`Unknown category "${entry.categoryId}".`);
  if (!AWARD_STATUS[entry.status]) problems.push(`Unknown status "${entry.status}".`);
  if (!entry.filmKey || !entry.filmTitle) problems.push('No film.');
  if (category?.personFirst && !entry.person) problems.push(`${category.officialName} honours a person; no person given.`);
  const meta = AWARD_STATUS[entry.status];
  if (meta?.needsSource && !(entry.sources ?? []).some((s) => s && s.url)) {
    problems.push(`"${meta.label}" needs a source link.`);
  }
  if (entry.status === 'editorial-contender' && !entry.analysis) {
    problems.push('"Editorial Contender" needs `analysis`: the owner\'s own piece making the case.');
  }
  if (items) {
    const missing = (entry.coverage ?? []).filter((ref) => !items.some((i) => refMatches(ref, i)));
    if (missing.length) problems.push(`Coverage not found on this build: ${missing.join(', ')}.`);
  }
  return problems;
}

/**
 * Categories in display order with their renderable entries. `includeProposed`
 * is the branch preview only (isMockEnabled()); production passes false.
 */
export function resolveAwards<T extends AwardCoverageItem>(
  season: AwardsSeasonInput,
  items: T[],
  opts: { includeProposed?: boolean } = {},
): { major: AwardGroup<T>[]; spotlight: AwardGroup<T>[]; all: ResolvedAwardEntry<T>[] } {
  const categories = season.categories ?? [];
  const all: ResolvedAwardEntry<T>[] = [];
  for (const entry of season.awards ?? []) {
    if (!entry?.approved && !opts.includeProposed) continue;
    const category = categories.find((c) => c.id === entry.categoryId);
    if (!category) continue;
    if (entryProblems(entry, categories).length) continue;
    const meta = AWARD_STATUS[entry.status];
    all.push({
      ...entry,
      category,
      statusLabel: meta.label,
      official: meta.official,
      proposed: !entry.approved,
      coverageItems: (entry.coverage ?? [])
        .map((ref) => items.find((i) => refMatches(ref, i)))
        .filter((i): i is T => Boolean(i)),
    });
  }
  const byRank = (a: ResolvedAwardEntry<T>, b: ResolvedAwardEntry<T>) =>
    AWARD_STATUS[b.status].rank - AWARD_STATUS[a.status].rank ||
    (a.person || a.filmTitle).localeCompare(b.person || b.filmTitle);
  const group = (c: AwardCategory): AwardGroup<T> => ({
    category: c,
    entries: all.filter((e) => e.categoryId === c.id).sort(byRank),
  });
  const major = categories.filter((c) => c.group === 'major').map(group);
  /* Spotlights: populated ones only, in the editor's order first, then the
     official category order. An empty spotlight is never rendered. */
  const order = season.spotlightOrder ?? [];
  const spotlight = categories
    .filter((c) => c.group === 'spotlight')
    .map(group)
    .filter((g) => g.entries.length > 0)
    .sort((a, b) => {
      const ia = order.indexOf(a.category.id);
      const ib = order.indexOf(b.category.id);
      return (ia < 0 ? 1e3 : ia) - (ib < 0 ? 1e3 : ib) || categories.indexOf(a.category) - categories.indexOf(b.category);
    });
  return { major, spotlight, all };
}

/** Statuses that mean the Academy has announced the nominee. */
export const NOMINEE_STATUSES: ReadonlySet<AwardStatus> = new Set<AwardStatus>(['nominated', 'winner']);

/**
 * Nominee order inside a category (2026-12-11): by the HQ's prediction rank,
 * 1 first; then every unranked nominee in a stable A to Z order by the
 * honoured name (the person, else the title). Never by status or coverage.
 */
export function byPrediction<T extends Pick<AwardEntry, 'predictionRank' | 'person' | 'filmTitle' | 'id'>>(a: T, b: T): number {
  const ra = typeof a.predictionRank === 'number' && Number.isFinite(a.predictionRank) ? a.predictionRank : null;
  const rb = typeof b.predictionRank === 'number' && Number.isFinite(b.predictionRank) ? b.predictionRank : null;
  if (ra !== null && rb !== null && ra !== rb) return ra - rb;
  if ((ra === null) !== (rb === null)) return ra === null ? 1 : -1;
  const na = (a.person || a.filmTitle || '').toLowerCase();
  const nb = (b.person || b.filmTitle || '').toLowerCase();
  return na.localeCompare(nb) || a.id.localeCompare(b.id);
}

export interface NomineeGroup<T extends AwardCoverageItem = AwardCoverageItem> extends AwardGroup<T> {
  /** HQ coverage linked to the category: its entries' own coverage, then
   *  every other piece on a nominated title. Empty means show nothing. */
  related: T[];
}

/**
 * The Major Categories once nominations are set. A category is listed only
 * with at least one OFFICIAL nominee (status nominated or winner, which
 * entryProblems already requires a source link for); inside it, only those
 * nominees, in byPrediction order. Empty when nominations are not in: the
 * section is then not rendered at all, whatever the date.
 */
export function nomineeGroups<T extends AwardCoverageItem>(
  major: AwardGroup<T>[],
  items: T[],
): NomineeGroup<T>[] {
  const out: NomineeGroup<T>[] = [];
  for (const g of major) {
    const entries = g.entries.filter((e) => NOMINEE_STATUSES.has(e.status)).sort(byPrediction);
    if (!entries.length) continue;
    const related: T[] = [];
    const seen = new Set<string>();
    const add = (i: T) => {
      if (seen.has(i.id)) return;
      seen.add(i.id);
      related.push(i);
    };
    for (const e of entries) e.coverageItems.forEach(add);
    const films = new Set(entries.map((e) => e.filmKey));
    for (const i of items) if (i.filmKey && films.has(i.filmKey)) add(i);
    out.push({ category: g.category, entries, related });
  }
  return out;
}

/** Item id → the category ids it is associated with (for the archive filter). */
export function categoriesByItem(entries: ResolvedAwardEntry[]): Map<string, string[]> {
  const map = new Map<string, string[]>();
  for (const e of entries) {
    for (const item of e.coverageItems) {
      const list = map.get(item.id) ?? [];
      if (!list.includes(e.categoryId)) list.push(e.categoryId);
      map.set(item.id, list);
    }
  }
  return map;
}

export interface AwardsReviewRow {
  id: string;
  film: string;
  person?: string;
  category: string;
  status: string;
  approved: boolean;
  problems: string[];
  note: string;
}

/** The consolidated editorial review list (FYC-052): every entry, approved or not. */
export function awardsReview(season: AwardsSeasonInput, items?: AwardCoverageItem[]): AwardsReviewRow[] {
  const categories = season.categories ?? [];
  return (season.awards ?? []).map((e) => ({
    id: e.id,
    film: e.filmTitle,
    ...(e.person ? { person: e.person } : {}),
    category: categories.find((c) => c.id === e.categoryId)?.officialName ?? e.categoryId,
    status: AWARD_STATUS[e.status]?.label ?? e.status,
    approved: Boolean(e.approved),
    problems: entryProblems(e, categories, items),
    note: e.note ?? '',
  }));
}
