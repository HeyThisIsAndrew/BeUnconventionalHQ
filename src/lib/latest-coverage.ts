/**
 * ─── ONE ANSWER TO "WHEN WAS THIS LAST UPDATED" ─────────────────────────────
 *
 * The newest date across EVERYTHING a hub or title holds: articles, videos and
 * Shorts. Each surface used to read the first item of whatever list it had in
 * hand, and those lists disagree: the hub's was long-form only, so DC said
 * "Updated Nov 6" over a Short from Nov 9, and Lanterns carried one date In
 * Focus and another on /titles.
 *
 * Returns a YYYY-MM-DD string (hard rule 1), so the callers compare and format
 * a calendar day. A bare calendar date is used as written; an instant becomes
 * its day where the HQ publishes from (Los Angeles), the same day the piece
 * shows on its own page.
 */
import { parseEventDate, parseEventDateToLocal, toYMD } from './events.ts';
import { PUBLISH_TIME_ZONE } from './publish-timezone.js';

export interface DatedItem {
  isoDate?: string | null;
  publishedAt?: string | null;
  date?: string | null;
}

/** One item's publish day as YYYY-MM-DD, or '' when it has no usable date. */
export function coverageDay(item: DatedItem | null | undefined): string {
  const raw = String(item?.isoDate ?? item?.publishedAt ?? item?.date ?? '').trim();
  if (!raw) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return parseEventDate(raw) ? raw : '';
  const instant = new Date(raw);
  return Number.isNaN(instant.getTime()) ? '' : toYMD(instant, PUBLISH_TIME_ZONE);
}

/** The newest publish day in a list of any order and any mix of kinds, or ''. */
export function getLatestCoverageDate(items: ReadonlyArray<DatedItem | null | undefined>): string {
  let latest = '';
  for (const item of items) {
    const day = coverageDay(item);
    if (day > latest) latest = day;
  }
  return latest;
}

/** "Nov 9, 2026" (or "November 9, 2026") from a YYYY-MM-DD day. */
export function formatCoverageDay(day: string, month: 'short' | 'long' = 'short'): string {
  if (!parseEventDate(day)) return '';
  return parseEventDateToLocal(day).toLocaleDateString('en-US', { month, day: 'numeric', year: 'numeric' });
}
