/**
 * "This event has passed" for an article written BEFORE its event ended
 * (owner brief P10, 2026-12-17: the Game Awards tickets piece still read as
 * on sale a week after the show).
 *
 * Everything comes from data the site already has, nothing is written for
 * the author: the article's own linked event (findEventForArticle), that
 * event's status (getEventStatus) and its stored YYYY-MM-DD dates (hard rule
 * 1: compared as strings, never through `new Date("YYYY-MM-DD")`). A piece
 * published after the event, a recap say, gets no note.
 */
import { getEventStatus, formatEventDateRange } from './events.ts';
import { toPublishZoneIso } from './article-dates.ts';

export interface EventPassedNote {
  eventName: string;
  dates: string;
  href: string;
}

export function eventPassedNote(
  articleIsoDate: string | null | undefined,
  event: any,
  now: Date = new Date(),
): EventPassedNote | null {
  if (!event || !articleIsoDate) return null;
  const slug = event?.slug?.current;
  const start = typeof event.startDate === 'string' ? event.startDate.slice(0, 10) : '';
  if (!slug || !start) return null;
  if (getEventStatus(event, now) !== 'completed') return null;
  const end = typeof event.endDate === 'string' && event.endDate ? event.endDate.slice(0, 10) : start;
  const published = toPublishZoneIso(articleIsoDate).slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(published) || published > end) return null;
  return {
    eventName: String(event.title || event.name || '').trim(),
    dates: formatEventDateRange(start, end === start ? null : end),
    href: `/events/${slug}`,
  };
}
