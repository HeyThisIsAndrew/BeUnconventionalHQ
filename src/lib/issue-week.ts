/**
 * THE HQ DISPATCH's annual issue numbering (NEWS-006/007): "2027 | WEEK 01".
 * ONE utility, used by the Kit Worker (dispatch-kit-worker/kit-draft.mjs),
 * the preview scripts and the issue archive (src/lib/dispatch-archive.ts).
 * Tests: scripts/issue-week.test.mjs.
 *
 *  - ISO 8601 weeks: Monday starts the week, and week 1 is the week holding
 *    the year's first Thursday. The YEAR in the label is the ISO WEEK-YEAR,
 *    so Monday December 28, 2026 is "2026 | WEEK 53" and Monday January 4,
 *    2027 is "2027 | WEEK 01". A year has 52 or 53 weeks.
 *  - The date is the issue's PUBLICATION date (scheduled send, else the
 *    draft's planned date), read as a calendar day in America/Los_Angeles.
 *    Rescheduling into another week changes the label; the issue's internal
 *    id never changes (dispatch-archive.ts).
 *  - It numbers WEEKS, not sends: a skipped week is simply absent, and two
 *    issues in one week share a label (the archive flags that).
 *
 * Calendar arithmetic runs on Date.UTC day numbers only, never on a parsed
 * 'YYYY-MM-DD' (hard rule 1). Pure: plain node and the Worker can import it.
 */

const YMD = /^(\d{4})-(\d{2})-(\d{2})$/;
const DAY = 86400000;

export interface IssueWeek {
  /** Stable for the WEEK: '2027-W01'. */
  weekId: string;
  year: number;
  week: number;
  /** '2027 | WEEK 01' */
  label: string;
  /** The Monday and Sunday, YYYY-MM-DD. */
  start: string;
  end: string;
}

/** YYYY-MM-DD for an instant, as a calendar day in `timeZone`. */
export function zonedYmd(now: Date | number = Date.now(), timeZone = 'America/Los_Angeles'): string {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' })
    .formatToParts(typeof now === 'number' ? new Date(now) : now);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
  return `${get('year')}-${get('month')}-${get('day')}`;
}

const dayNumber = (ymd: string): number => {
  const m = YMD.exec(ymd);
  if (!m) throw new Error(`issue-week: not a YYYY-MM-DD date: ${ymd}`);
  return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / DAY;
};

const ymdOf = (day: number): string => {
  const d = new Date(day * DAY);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
};

/** 1 = Monday ... 7 = Sunday. */
const isoWeekday = (day: number): number => ((new Date(day * DAY).getUTCDay() + 6) % 7) + 1;

/** ISO week-year and week of a calendar day. */
export function isoWeekOf(ymd: string): { year: number; week: number } {
  const day = dayNumber(ymd);
  const thursday = day + 4 - isoWeekday(day);
  const year = new Date(thursday * DAY).getUTCFullYear();
  const jan1 = Date.UTC(year, 0, 1) / DAY;
  return { year, week: Math.floor((thursday - jan1) / 7) + 1 };
}

/** 52 or 53. */
export function isoWeeksInYear(year: number): number {
  return isoWeekOf(`${year}-12-28`).week;
}

/** Monday of ISO week `week` of week-year `year`. */
export function isoWeekStart(year: number, week: number): string {
  const jan4 = Date.UTC(year, 0, 4) / DAY;
  const week1Monday = jan4 - (isoWeekday(jan4) - 1);
  return ymdOf(week1Monday + (week - 1) * 7);
}

export function issueWeekLabel(year: number, week: number): string {
  return `${year} | WEEK ${String(week).padStart(2, '0')}`;
}

/** The issue week for a publication date (YYYY-MM-DD, or an instant read in `timeZone`). */
export function issueWeek(when: string | Date | number, timeZone = 'America/Los_Angeles'): IssueWeek {
  const ymd = typeof when === 'string' && YMD.test(when) ? when : zonedYmd(when as Date | number, timeZone);
  const { year, week } = isoWeekOf(ymd);
  const start = isoWeekStart(year, week);
  return {
    weekId: `${year}-W${String(week).padStart(2, '0')}`,
    year,
    week,
    label: issueWeekLabel(year, week),
    start,
    end: ymdOf(dayNumber(start) + 6),
  };
}
