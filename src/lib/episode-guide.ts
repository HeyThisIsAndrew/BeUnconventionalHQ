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

  Reviews attach themselves (owner, 2027-01: a review a week). A piece of the
  hub's own coverage belongs to an episode when its headline says so
  ("Episode 3", "Ep. 3", "Episodes 1 & 2"), or one of its tags is exactly
  that. `review` on an episode (a YouTube id or an article slug) is the
  owner's word and wins: use it when the headline names no episode. Nothing
  published before the episode aired is ever its review.
*/
import { parseEventDate, parseEventDateToLocal, formatEventDateRange, toYMD } from './events.ts';
import { classifyStory } from './story-type.ts';

export interface EpisodeEntry {
  number: number;
  airDate: string;
  title?: string;
  /** The review's YouTube id or article slug, when its headline names no episode. */
  review?: string;
}

export interface EpisodeGuideData {
  episodes?: EpisodeEntry[];
}

export interface EpisodeGuideDay {
  airDate: string;
  /** "Fri, Dec 25, 2026" */
  label: string;
  /** "Fri, Dec 25" */
  shortLabel: string;
  premiere: boolean;
  /** Against the day passed in: aired, the next one, or later. */
  state: 'aired' | 'next' | 'upcoming';
  episodes: { number: number; title: string; hasTitle: boolean }[];
  /** The coverage item that reviews this release, if there is one. */
  review: Record<string, any> | null;
}

export interface EpisodeGuideView {
  summary: string;
  days: EpisodeGuideDay[];
  count: number;
  aired: number;
}

const EPISODE_RE = /\bep(?:isode)?s?\.?\s*#?(\d{1,2})(?:\s*(-|–|to|through|&|and|,|\+)\s*(?:ep(?:isode)?s?\.?\s*)?(\d{1,2})\b)?(?!\d)/gi;

/** The episode numbers a headline names: "Episodes 1 & 2" is [1, 2], "Episodes 3-5" is [3, 4, 5]. */
export function episodesNamedIn(text: unknown): number[] {
  const found = new Set<number>();
  for (const [, from, joiner, to] of String(text ?? '').matchAll(EPISODE_RE)) {
    const a = Number(from);
    const b = to === undefined ? a : Number(to);
    const isRange = /^(-|–|to|through)$/i.test(joiner ?? '');
    if (isRange && b > a) for (let n = a; n <= b; n++) found.add(n);
    else { found.add(a); found.add(b); }
  }
  return [...found].sort((x, y) => x - y);
}

const publishedOn = (item: any): string => {
  const raw = item?.isoDate ?? item?.publishedAt ?? item?.pubDate ?? item?.date;
  if (/^\d{4}-\d{2}-\d{2}$/.test(String(raw))) return raw; // a calendar date is already the answer (hard rule 1)
  const at = new Date(raw ?? NaN);
  return Number.isNaN(at.getTime()) ? '' : toYMD(at);
};
const isNamed = (item: any, ref: string): boolean =>
  item?.youtubeId === ref || item?.slug === ref || item?.slug?.current === ref;

/** The one piece of `coverage` that reviews these episodes, or null. */
function reviewFor(entries: EpisodeEntry[], coverage: readonly any[]): Record<string, any> | null {
  for (const { review } of entries) {
    const chosen = review && coverage.find((item) => isNamed(item, review));
    if (chosen) return chosen;
  }
  const numbers = entries.map((e) => e.number);
  const names = (item: any) => {
    const inTitle = episodesNamedIn(item?.title);
    if (inTitle.length) return inTitle;
    const tags = [...(item?.youtubeTags ?? []), ...(item?.tags ?? [])].filter((t) => /^ep(isode)?s?\.?\s*[\d\s&,+-]+$/i.test(String(t).trim()));
    return tags.flatMap(episodesNamedIn);
  };
  return coverage
    .filter((item) => publishedOn(item) >= entries[0].airDate && names(item).some((n) => numbers.includes(n)))
    /* A review beats a reaction or a recap; then the first one published. */
    .sort((a, b) => Number(classifyStory(b).type === 'REVIEW') - Number(classifyStory(a).type === 'REVIEW')
      || publishedOn(a).localeCompare(publishedOn(b)))[0] ?? null;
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
export function buildEpisodeGuide(
  doc: { episodeGuide?: EpisodeGuideData | null } | null | undefined,
  { coverage = [], today = toYMD() }: { coverage?: readonly any[]; today?: string } = {},
): EpisodeGuideView | null {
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
      day = {
        airDate: e.airDate,
        label: `${w}, ${formatEventDateRange(e.airDate)}`,
        shortLabel: `${w}, ${formatEventDateRange(e.airDate).replace(/, \d{4}$/, '')}`,
        premiere: days.length === 0,
        state: e.airDate <= today ? 'aired' : days.some((d) => d.state === 'next') ? 'upcoming' : 'next',
        episodes: [],
        review: reviewFor(episodes.filter((x) => x.airDate === e.airDate), coverage),
      };
      days.push(day);
    }
    day.episodes.push({ number: e.number, title: (e.title ?? '').trim() || `Episode ${e.number}`, hasTitle: !!e.title?.trim() });
  }

  const first = days[0];
  const last = days[days.length - 1];
  const premiereDay = `${WEEKDAYS[weekdayOf(first.airDate)]}, ${formatEventDateRange(first.airDate)}`;
  const opens = first.state === 'aired' ? 'Premiered' : 'Premieres';
  const parts = [
    first.episodes.length > 1
      ? `${opens} ${premiereDay} with ${words(first.episodes.length)} episodes.`
      : `${opens} ${premiereDay}.`,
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
  return { summary: parts.join(' '), days, count: episodes.length, aired: episodes.filter((e) => e.airDate <= today).length };
}
