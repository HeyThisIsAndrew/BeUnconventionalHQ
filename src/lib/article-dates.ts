/**
 * Article dates as a reader and a crawler see them (owner brief P2, 2026-12-17).
 *
 * Every date is shown in PUBLISH_TIME_ZONE (Los Angeles). The metadata used to
 * carry the stored UTC instant ("2026-12-15T03:03Z"), which is correct but
 * reads as the next day beside a byline that says December 14: reviewers
 * reported three articles as "one day off". `toPublishZoneIso()` writes the
 * same instant with the Los Angeles offset, so the two agree on the day.
 */
import { PUBLISH_TIME_ZONE } from './publish-timezone.js';

const DAY_MS = 24 * 60 * 60 * 1000;

function zoneParts(d: Date): Record<string, string> {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: PUBLISH_TIME_ZONE,
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(d);
  return Object.fromEntries(parts.map((p) => [p.type, p.value]));
}

/** The same instant, written in Los Angeles time with its offset. */
export function toPublishZoneIso(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  const p = zoneParts(d);
  const wall = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second);
  const offsetMin = Math.round((wall - Math.floor(d.getTime() / 1000) * 1000) / 60000);
  const sign = offsetMin < 0 ? '-' : '+';
  const abs = Math.abs(offsetMin);
  const off = `${sign}${String(Math.floor(abs / 60)).padStart(2, '0')}:${String(abs % 60).padStart(2, '0')}`;
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:${p.second}${off}`;
}

/** "December 14, 2026" in Los Angeles time. */
export function formatPublishDate(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-US', { timeZone: PUBLISH_TIME_ZONE, month: 'long', day: 'numeric', year: 'numeric' });
}

type Dated = { isoDate?: string; lastUpdated?: string | null };

/**
 * The date to print as "Updated <date>", or null.
 *
 * Shown only when the modification is at least one day after publication.
 * `lastUpdated` is stamped by the article SYNC whenever a record's content
 * changes, so it also moves when the site's own record format changes: on
 * 2026-09-24 one re-sync stamped twelve articles in the same minute, though
 * no author edited them. Printing "Updated" there would tell readers about an
 * edit that never happened, so a timestamp shared (to the minute) by three or
 * more articles is treated as a sync, not an update. dateModified in JSON-LD
 * is untouched by this; it is only the visible line.
 */
export function visibleUpdateDate(article: Dated, all: Dated[]): string | null {
  const pub = Date.parse(article.isoDate ?? '');
  const mod = Date.parse(article.lastUpdated ?? '');
  if (Number.isNaN(pub) || Number.isNaN(mod) || mod - pub < DAY_MS) return null;
  const minute = String(article.lastUpdated).slice(0, 16);
  const sharing = all.filter((a) => String(a.lastUpdated ?? '').slice(0, 16) === minute).length;
  if (sharing >= 3) return null;
  return article.lastUpdated as string;
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/**
 * A card's publish date (owner brief P2: "the publish date on every card"),
 * short form "Dec 14, 2026" in Los Angeles time, plus a machine value for
 * <time datetime>. Reads the instant (`publishedAt` on a video, `isoDate` on
 * an article); falls back to the stored long-form `date` string, parsed as
 * text, never through new Date() (hard rule 1). Null when there is no date.
 */
export function cardDate(item: { publishedAt?: string; isoDate?: string; date?: string } | null | undefined):
  { label: string; datetime: string } | null {
  if (!item) return null;
  const instant = item.publishedAt || item.isoDate;
  if (instant && !Number.isNaN(Date.parse(instant))) {
    const label = new Date(instant).toLocaleDateString('en-US', { timeZone: PUBLISH_TIME_ZONE, month: 'short', day: 'numeric', year: 'numeric' });
    return { label, datetime: toPublishZoneIso(instant) };
  }
  const m = String(item.date ?? '').match(/^([A-Za-z]+)\s+(\d{1,2}),\s*(\d{4})$/);
  if (m) {
    const idx = MONTHS.findIndex((n) => n.toLowerCase() === m[1].toLowerCase());
    if (idx >= 0) {
      return {
        label: `${MONTHS[idx].slice(0, 3)} ${Number(m[2])}, ${m[3]}`,
        datetime: `${m[3]}-${String(idx + 1).padStart(2, '0')}-${m[2].padStart(2, '0')}`,
      };
    }
  }
  return null;
}

const LONG_MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/**
 * "2026-12-17" -> "December 17, 2026". Read off the string's own parts, never
 * through `new Date("YYYY-MM-DD")`, which is UTC midnight and prints the day
 * before west of Greenwich (hard rule 1). Anything else comes back as given.
 */
export function formatYmdLong(ymd: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(ymd ?? '').trim());
  if (!m) return String(ymd ?? '');
  const month = LONG_MONTHS[Number(m[2]) - 1];
  return month ? `${month} ${Number(m[3])}, ${m[1]}` : String(ymd);
}
