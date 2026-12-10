/**
 * The awards-season SCHEDULE: one list of milestones per season, read by the
 * /fyc hero ledger (built AND re-read in the browser, so a cached page never
 * says voting is open after it closed), the homepage/featured FYC strings and
 * THE HQ DISPATCH's FYC module (the Kit Worker imports this file too).
 * Data: `schedule` on a season in src/data/fyc.json. Runbook: scripts/fyc.md.
 * Tests: scripts/awards-schedule.test.mjs.
 *
 * Rules:
 *  - Dates are YYYY-MM-DD strings and times are HH:MM wall-clock in the
 *    schedule's own time zone (America/Los_Angeles for the Academy). "Now" is
 *    converted INTO that zone once (Intl), then everything compares as
 *    'YYYY-MM-DDTHH:MM' strings (hard rule 1: never new Date('YYYY-MM-DD')).
 *  - A milestone without times covers its whole day(s).
 *  - CURRENT STAGE is the most specific milestone open right now (a voting
 *    window beats the year-long eligibility period). Between milestones it is
 *    the last one that FINISHED, in its past tense ("Preliminary voting
 *    closed"), so a stage is never shown as active after it ends. The
 *    eligibility period is only the stage when nothing more specific exists.
 *  - Official STATUS (shortlisted, nominated, won) never comes from this file
 *    or from a date passing: see src/lib/awards.ts.
 *
 * Pure: no JSON imports, so plain node (and the Worker) can use it.
 */

export type MilestoneKind = 'period' | 'deadline' | 'voting' | 'announcement' | 'ceremony';

export interface AwardsMilestone {
  key: string;
  kind: MilestoneKind;
  /** While it is ahead or open: "Preliminary voting", "Shortlists". */
  label: string;
  /** Once it is over: "Preliminary voting closed", "Shortlists announced". */
  doneLabel?: string;
  start: string;
  end?: string;
  startTime?: string;
  endTime?: string;
  note?: string;
  sources?: string[];
}

export interface AwardsScheduleSource {
  id: string;
  label: string;
  url: string;
  /** 'official' only once someone has read the Academy's own page. */
  kind: 'official' | 'secondary';
}

export interface AwardsSchedule {
  timeZone: string;
  /** False until the owner has checked every date against oscars.org. */
  verified: boolean;
  verificationNote?: string;
  sources?: AwardsScheduleSource[];
  milestones: AwardsMilestone[];
}

export interface LedgerCell {
  label: string;
  value: string;
  when: string;
  key: string;
  state: 'open' | 'done' | 'ahead' | 'none';
}

export interface Ledger {
  current: LedgerCell;
  next: LedgerCell;
  ceremony: LedgerCell;
}

const YMD = /^\d{4}-\d{2}-\d{2}$/;
const HM = /^\d{2}:\d{2}$/;
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** 'YYYY-MM-DDTHH:MM' for an instant, as a wall clock in `timeZone`. */
export function zonedStamp(now: Date | number = Date.now(), timeZone = 'America/Los_Angeles'): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(typeof now === 'number' ? new Date(now) : now);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '00';
  return `${get('year')}-${get('month')}-${get('day')}T${get('hour')}:${get('minute')}`;
}

/** The milestone's [from, to] as wall-clock stamps, both inclusive. */
export function milestoneSpan(m: AwardsMilestone): { from: string; to: string } {
  const startTime = m.startTime && HM.test(m.startTime) ? m.startTime : '00:00';
  const end = m.end && YMD.test(m.end) ? m.end : m.start;
  const endTime = m.endTime && HM.test(m.endTime) ? m.endTime : '23:59';
  return { from: `${m.start}T${startTime}`, to: `${end}T${endTime}` };
}

const minutesOf = (stamp: string): number => {
  const [d, t] = stamp.split('T');
  const [y, mo, da] = d.split('-').map(Number);
  const [h, mi] = t.split(':').map(Number);
  return Date.UTC(y, mo - 1, da, h, mi) / 60000;
};

const valid = (m: AwardsMilestone) => Boolean(m && m.key && m.label && YMD.test(m.start));

function longDate(ymd: string): { y: number; m: number; d: number } {
  const [y, m, d] = ymd.split('-').map(Number);
  return { y, m, d };
}

/** "December 7–11, 2026", "December 15, 2026", "December 28, 2026 – January 3, 2027". */
export function formatMilestoneDates(m: Pick<AwardsMilestone, 'start' | 'end'>): string {
  const a = longDate(m.start);
  if (!m.end || m.end === m.start) return `${MONTHS[a.m - 1]} ${a.d}, ${a.y}`;
  const b = longDate(m.end);
  if (a.y !== b.y) return `${MONTHS[a.m - 1]} ${a.d}, ${a.y} – ${MONTHS[b.m - 1]} ${b.d}, ${b.y}`;
  if (a.m !== b.m) return `${MONTHS[a.m - 1]} ${a.d} – ${MONTHS[b.m - 1]} ${b.d}, ${a.y}`;
  return `${MONTHS[a.m - 1]} ${a.d}–${b.d}, ${a.y}`;
}

/** The end date alone, for a stage that has finished. */
export function formatMilestoneEnd(m: Pick<AwardsMilestone, 'start' | 'end'>): string {
  return formatMilestoneDates({ start: m.end || m.start });
}

export interface ScheduleState {
  current: { milestone: AwardsMilestone; phase: 'open' | 'done' } | null;
  next: AwardsMilestone | null;
  ceremony: AwardsMilestone | null;
}

export function scheduleState(schedule: AwardsSchedule | null | undefined, now: Date | number = Date.now()): ScheduleState {
  const list = (schedule?.milestones ?? []).filter(valid);
  const stamp = zonedStamp(now, schedule?.timeZone || 'America/Los_Angeles');
  const spans = list.map((m) => ({ m, ...milestoneSpan(m) }));
  const length = (s: { from: string; to: string }) => minutesOf(s.to) - minutesOf(s.from);

  const open = spans.filter((s) => s.from <= stamp && stamp <= s.to);
  const openSpecific = open.filter((s) => s.m.kind !== 'period').sort((a, b) => length(a) - length(b));
  const finished = spans
    .filter((s) => s.to < stamp && s.m.kind !== 'period')
    .sort((a, b) => (a.to < b.to ? 1 : a.to > b.to ? -1 : 0));
  const openPeriod = open.filter((s) => s.m.kind === 'period').sort((a, b) => length(a) - length(b));

  let current: ScheduleState['current'] = null;
  if (openSpecific[0]) current = { milestone: openSpecific[0].m, phase: 'open' };
  else if (finished[0]) current = { milestone: finished[0].m, phase: 'done' };
  else if (openPeriod[0]) current = { milestone: openPeriod[0].m, phase: 'open' };

  const next =
    spans
      .filter((s) => s.from > stamp && s.m.kind !== 'period')
      .sort((a, b) => (a.from < b.from ? -1 : a.from > b.from ? 1 : 0))[0]?.m ?? null;
  const ceremony = list.find((m) => m.kind === 'ceremony') ?? null;
  return { current, next, ceremony };
}

/**
 * The three hero ledger cells. `ceremonyName` is the season's own
 * ("99th Academy Awards"); nothing here knows which ceremony it is.
 */
export function buildLedger(
  schedule: AwardsSchedule | null | undefined,
  ceremonyName: string,
  now: Date | number = Date.now(),
): Ledger {
  const s = scheduleState(schedule, now);
  const cur = s.current;
  const current: LedgerCell = cur
    ? cur.phase === 'open'
      ? { label: 'Current stage', value: cur.milestone.label, when: formatMilestoneDates(cur.milestone), key: cur.milestone.key, state: 'open' }
      : {
          label: 'Current stage',
          value: cur.milestone.doneLabel || cur.milestone.label,
          when: formatMilestoneEnd(cur.milestone),
          key: cur.milestone.key,
          state: 'done',
        }
    : { label: 'Current stage', value: 'Season ahead', when: '', key: '', state: 'none' };
  const next: LedgerCell = s.next
    ? { label: 'Next milestone', value: s.next.label, when: formatMilestoneDates(s.next), key: s.next.key, state: 'ahead' }
    : { label: 'Next milestone', value: 'Season complete', when: '', key: '', state: 'none' };
  const ceremonyCell: LedgerCell = s.ceremony
    ? {
        label: 'Oscar night',
        value: ceremonyName,
        when: formatMilestoneDates(s.ceremony),
        key: s.ceremony.key,
        state: s.current?.milestone.key === s.ceremony.key && s.current.phase === 'done' ? 'done' : 'ahead',
      }
    : { label: 'Oscar night', value: ceremonyName, when: '', key: '', state: 'none' };
  return { current, next, ceremony: ceremonyCell };
}

/** The next milestone as one line, for the newsletter ("Shortlists: December 15, 2026"). */
export function nextMilestoneLine(schedule: AwardsSchedule | null | undefined, now: Date | number = Date.now()): string {
  const { next } = scheduleState(schedule, now);
  return next ? `${next.label}: ${formatMilestoneDates(next)}` : '';
}

/** A milestone by key, or null. */
export function milestone(schedule: AwardsSchedule | null | undefined, key: string): AwardsMilestone | null {
  return (schedule?.milestones ?? []).find((m) => m.key === key) ?? null;
}
