/**
 * THE HQ DISPATCH archive (NEWS-008): issues filed by ISO year and week, with
 * ids that never change. Data: src/data/dispatch-archive.json. Tests:
 * scripts/dispatch-archive.test.mjs.
 *
 *  - An issue's id IS its week ('2027-W01'), derived from when it was sent
 *    (Los Angeles), so it is stable: a skipped week is a gap, nothing is
 *    renumbered, and a resend of the same week is flagged, never given the
 *    next number.
 *  - PUBLIC means status 'sent' only. Drafts, test sends and aborted issues
 *    can be recorded for the owner's bookkeeping, but nothing here ever lists
 *    them as distributed (the brief: never expose an unsent draft or a test
 *    as a published issue).
 *  - There is no public archive page yet; this is the model one would read.
 *
 * Pure: no JSON imports.
 */
import { issueWeek } from './issue-week.ts';

export type DispatchIssueStatus = 'sent' | 'draft' | 'test' | 'aborted';

export interface DispatchIssueRecord {
  /** '2027-W01'. Must match the week of sentAt. */
  id: string;
  kitBroadcastId?: string | number | null;
  status: DispatchIssueStatus;
  /** ISO timestamp of the send (required for 'sent'). */
  sentAt?: string | null;
  subject?: string;
}

export interface DispatchIssue extends DispatchIssueRecord {
  year: number;
  week: number;
  /** '2027 | WEEK 01' */
  label: string;
}

const TZ = 'America/Los_Angeles';

/** Problems with the records, for the test suite and the owner. */
export function archiveProblems(records: DispatchIssueRecord[], timeZone = TZ): string[] {
  const problems: string[] = [];
  const seen = new Map<string, number>();
  for (const r of records) {
    if (!/^\d{4}-W\d{2}$/.test(r.id)) problems.push(`${r.id}: id must look like 2027-W01`);
    if (!['sent', 'draft', 'test', 'aborted'].includes(r.status)) problems.push(`${r.id}: unknown status "${r.status}"`);
    if (r.status === 'sent') {
      const t = r.sentAt ? Date.parse(r.sentAt) : NaN;
      if (!Number.isFinite(t)) problems.push(`${r.id}: a sent issue needs sentAt`);
      else if (issueWeek(t, timeZone).weekId !== r.id) problems.push(`${r.id}: sentAt ${r.sentAt} falls in ${issueWeek(t, timeZone).weekId}`);
      seen.set(r.id, (seen.get(r.id) ?? 0) + 1);
    }
  }
  for (const [id, n] of seen) if (n > 1) problems.push(`${id}: ${n} sent issues in one week`);
  return problems;
}

/** The public archive: sent issues only, newest first, grouped by ISO year. */
export function publicArchive(records: DispatchIssueRecord[], timeZone = TZ): { year: number; issues: DispatchIssue[] }[] {
  const issues: DispatchIssue[] = records
    .filter((r) => r.status === 'sent' && r.sentAt && Number.isFinite(Date.parse(r.sentAt)))
    .map((r) => {
      const w = issueWeek(Date.parse(r.sentAt as string), timeZone);
      return { ...r, id: w.weekId, year: w.year, week: w.week, label: w.label };
    })
    .sort((a, b) => b.id.localeCompare(a.id));
  const years = new Map<number, DispatchIssue[]>();
  for (const i of issues) years.set(i.year, [...(years.get(i.year) ?? []), i]);
  return [...years.entries()].sort((a, b) => b[0] - a[0]).map(([year, list]) => ({ year, issues: list }));
}
