/*
  ─── A HUB'S EPISODE GUIDE ─────────────────────────────────────────────────

  A series hub (a `featuredBrand` document) may carry `episodeGuide`: the air
  date of each episode, and nothing the owner has not supplied. Titles are
  optional and render as "Episode N" until someone adds them: an episode
  guide is a schedule, and an invented title in it reads as a fact.

  Dates are `YYYY-MM-DD` strings throughout (CLAUDE.md hard rule 1): the
  weekday comes from `parseEventDateToLocal()`, never `new Date("YYYY-MM-DD")`.
  The summary line is derived from the dates, so correcting a date in the
  data corrects the sentence too.
*/
import { parseEventDate, parseEventDateToLocal, formatEventDateRange } from './events.ts';

export interface EpisodeEntry {
  number: number;
  airDate: string;
  title?: string;
}

export interface EpisodeGuideData {
  episodes?: EpisodeEntry[];
}

export interface EpisodeGuideDay {
  airDate: string;
  /** "Fri, Dec 25, 2026" */
  label: string;
  premiere: boolean;
  episodes: { number: number; title: string }[];
}

export interface EpisodeGuideView {
  summary: string;
  days: EpisodeGuideDay[];
  count: number;
}

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const NUMBER_WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];

const words = (n: number) => NUMBER_WORDS[n] ?? String(n);
const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const weekdayOf = (ymd: string) => parseEventDateToLocal(ymd).getDay();
const dayNumber = (ymd: string) => {
  const p = parseEventDate(ymd)!;
  return Math.round(Date.UTC(p.year, p.month - 1, p.day) / 86_400_000);
};

/**
 * The guide for a hub, or null when it has none. Episodes with a malformed
 * date are dropped rather than shown as "Date TBD": a schedule row with no
 * date is not a schedule row.
 */
export function buildEpisodeGuide(doc: { episodeGuide?: EpisodeGuideData | null } | null | undefined): EpisodeGuideView | null {
  const raw = Array.isArray(doc?.episodeGuide?.episodes) ? doc!.episodeGuide!.episodes! : [];
  const episodes = raw
    .filter((e) => Number.isInteger(e?.number) && parseEventDate(e?.airDate))
    .slice()
    .sort((a, b) => a.airDate.localeCompare(b.airDate) || a.number - b.number);
  if (episodes.length === 0) return null;

  const days: EpisodeGuideDay[] = [];
  for (const e of episodes) {
    let day = days.find((d) => d.airDate === e.airDate);
    if (!day) {
      const w = WEEKDAYS[weekdayOf(e.airDate)].slice(0, 3);
      day = { airDate: e.airDate, label: `${w}, ${formatEventDateRange(e.airDate)}`, premiere: days.length === 0, episodes: [] };
      days.push(day);
    }
    day.episodes.push({ number: e.number, title: (e.title ?? '').trim() || `Episode ${e.number}` });
  }

  const first = days[0];
  const last = days[days.length - 1];
  const premiereDay = `${WEEKDAYS[weekdayOf(first.airDate)]}, ${formatEventDateRange(first.airDate)}`;
  const parts = [
    first.episodes.length > 1
      ? `Premieres ${premiereDay} with ${words(first.episodes.length)} episodes.`
      : `Premieres ${premiereDay}.`,
  ];
  const rest = days.slice(1);
  if (rest.length > 0) {
    // "Weekly on Sundays" only when it is true: one weekday, seven days apart.
    const weekly = rest.every((d, i) =>
      weekdayOf(d.airDate) === weekdayOf(rest[0].airDate) &&
      (i === 0 || dayNumber(d.airDate) - dayNumber(rest[i - 1].airDate) === 7));
    const through = formatEventDateRange(last.airDate);
    parts.push(weekly && rest.length > 1
      ? `${capital(words(episodes.length))} episodes in all, then weekly on ${WEEKDAYS[weekdayOf(rest[0].airDate)]}s through ${through}.`
      : `${capital(words(episodes.length))} episodes in all, through ${through}.`);
  }
  return { summary: parts.join(' '), days, count: episodes.length };
}
