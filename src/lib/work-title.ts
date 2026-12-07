/**
 * The movie, show or game a story is about, for the ONE optional hashtag the
 * social Worker adds on Instagram and Threads (owner's request, 2026-12:
 * "an optional hashtag for the movie or show name ... no brand hashtags
 * like #Marvel"; TikTok was in that list, and is now posted by hand).
 *
 * ─── CONSERVATIVE BY DESIGN ──────────────────────────────────────────────
 * A story's tags mix the work ("Godzilla Minus Zero") with studios, people,
 * places and filler ("Marvel", "James Gunn", "IMAX", "Movies"). Guessing
 * wrong puts a stranger's hashtag on the post, so a tag only qualifies when
 * the HEADLINE says it too, and it is not a brand (a Featured hub), an event,
 * our own name or a generic word. Among those, the one nearest the start of
 * the headline wins (the subject leads: "The Suicide Squad + How James
 * Gunn's ..." picks the film, not the director), then the longer one
 * ("Avengers: Doomsday" over "Avengers"). Nothing qualifies, no hashtag.
 *
 * Plain node imports this (scripts/work-title.test.mjs): no Astro, no JSON.
 */

/** Lowercase words, punctuation dropped, apostrophes closed up. */
export function words(text: unknown): string[] {
  return String(text ?? '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/&/g, ' and ')
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
}

const phrase = (text: unknown) => words(text).join(' ');

/** Never a work title on their own. Compared as whole normalised phrases. */
const GENERIC = new Set(
  [
    'film', 'films', 'movie', 'movies', 'tv', 'television', 'show', 'shows', 'series', 'streaming',
    'review', 'reviews', 'movie review', 'tv review', 'analysis', 'news', 'trailer', 'trailers',
    'reaction', 'commentary', 'first impression', 'first impressions', 'video', 'videos',
    'game', 'games', 'gaming', 'gamers', 'video games', 'event', 'events', 'premiere',
    'movie premiere', 'red carpet', 'red carpet premiere', 'season', 'episode', 'finale', 'imax',
    'dcu', 'mcu', 'film and tv', 'box office', 'collectibles', 'binge', 'interview', 'panel',
  ],
);

/**
 * Words a YouTube tag tacks onto the work ("Hexed review", "Avengers
 * Doomsday trailer", "Godzilla Minus Zero LA premiere"). Stripped from the
 * END of a tag, so the hashtag is the work and not the video's format.
 */
const DESCRIPTORS = new Set([
  'review', 'reviews', 'trailer', 'trailers', 'teaser', 'reaction', 'reactions', 'early', 'first',
  'impression', 'impressions', 'premiere', 'la', 'red', 'carpet', 'breakdown', 'recap', 'explained',
  'ending', 'episode', 'season', 'finale', 'news', 'interview', 'interviews', 'analysis', 'spoilers',
  'spoiler', 'theory', 'theories', 'clip', 'official', 'final',
]);

/** A tag with its trailing format words removed, in the tag's own spelling. */
function stripDescriptors(tag: string): string {
  const original = tag.split(/\s+/);
  let keep = original.length;
  while (keep > 1 && DESCRIPTORS.has(phrase(original[keep - 1]))) keep--;
  return original.slice(0, keep).join(' ');
}

/**
 * The work title for a story, or null.
 *   title    the story's headline
 *   tags     its Substack tags (articles) or YouTube tags (videos)
 *   brands   every Featured hub's title (Marvel Comics, Netflix, A24...) and
 *            the site's own name. A tag equal to one or the START of one
 *            ("Marvel" of "Marvel Comics", "DC" of "DC Comics") is out.
 *   events   every event's title. A tag equal to one, or one plus more words
 *            ("The Game Awards 2026"), is out. NOT the start of one: "Avengers
 *            Doomsday" is a film even though an event is "Avengers: Doomsday
 *            Premiere".
 */
export function workTitleOf(
  title: unknown,
  tags: unknown,
  { brands = [], events = [] }: { brands?: readonly unknown[]; events?: readonly unknown[] } = {},
): string | null {
  const head = ` ${phrase(title)} `;
  if (!head.trim()) return null;
  const brandPhrases = brands.map(phrase).filter(Boolean);
  const eventPhrases = events.map(phrase).filter(Boolean);
  const isBlocked = (p: string) =>
    GENERIC.has(p) ||
    brandPhrases.some((b) => b === p || b.startsWith(`${p} `) || p.startsWith(`${b} `)) ||
    eventPhrases.some((e) => e === p || p.startsWith(`${e} `));

  let best: { tag: string; at: number; size: number } | null = null;
  for (const raw of Array.isArray(tags) ? tags : []) {
    const tag = stripDescriptors(String(raw ?? '').trim());
    const p = phrase(tag);
    if (p.length < 3 || isBlocked(p)) continue;
    const at = head.indexOf(` ${p} `);
    if (at < 0) continue;
    const size = p.split(' ').length;
    if (!best || at < best.at || (at === best.at && size > best.size)) best = { tag, at, size };
  }
  return best?.tag ?? null;
}
