/**
 * The movie, show or game a story is about: the first hashtag the social
 * Worker adds on Instagram, and the post's topic on Threads (owner's request,
 * 2026-12: "an optional hashtag for the movie or show name ... no brand
 * hashtags like #Marvel"). Up to two more specific ones follow on Instagram
 * (owner, 2027-01: "better hashtags"): extraHashtags().
 *
 * ─── A TITLE THE SITE KNOWS COMES FIRST ──────────────────────────────────
 * A title page, an FYC season title or a series hub (`known`) named in the
 * headline is the work, tagged or not. The tag was what got forgotten: the
 * Michael review carried none, and The Odyssey's article went out as #FYC.
 * A one-word name ("Michael") has to stand alone, as in "Michael Review |",
 * or be a tag too, so a headline about some other Michael is not the film.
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
    'dcu', 'mcu', 'fyc', 'for your consideration', 'imax hq', 'awards season', 'film and tv', 'box office', 'collectibles', 'binge', 'interview', 'panel',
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

/** Real places and things a story's tags name that say nothing about the story. */
const TOO_BROAD = new Set([
  'los angeles', 'new york', 'san diego', 'las vegas', 'hollywood', 'los angeles california', 'pop culture', 'nerd culture',
  'geek culture', 'video game', 'prime video', 'must watch', 'must see', 'science fiction', 'content creator',
  'spoiler free', 'no spoilers', 'behind the scenes', 'film festival', 'movie theater', 'movie theaters', 'film review', 'academy awards',
]);

/** Companies his tags name that are neither a Featured hub nor in fyc.json. */
const COMPANIES = ['Skydance', 'DC Studios', 'Warner Bros Discovery', 'Legendary', 'Toho', 'Rockstar Games', 'Ubisoft', 'Bungie', 'Fever'];

/** A tag with one of these in it is a format or a search phrase, not a name. */
const NOT_A_NAME = /\b(movies?|films?|shows?|series|review|trailer|vlog|walkthrough|premiere|screening|season|episode|event|events|talking|best|district|downtown|oscars?|costumes?|news)\b/;
/** A headline that opens on one of these opens on a sentence, not on a title. */
const SENTENCE = new Set(['i', 'my', 'we', 'you', 'it', 'its', 'why', 'how', 'what', 'who', 'when', 'where', 'is', 'are', 'was', 'this', 'everything', 'every', 'vlog', 'ranking', 'top', 'best', 'state']);

/** A tag with its trailing format words removed, in the tag's own spelling. */
function stripDescriptors(tag: string): string {
  const original = tag.split(/\s+/);
  let keep = original.length;
  while (keep > 1 && DESCRIPTORS.has(phrase(original[keep - 1]))) keep--;
  return original.slice(0, keep).join(' ');
}

/** A title the site has a page for, and the other ways a headline writes it. */
export interface KnownTitle {
  title: string;
  aliases?: readonly string[];
}

/** What the finder is told about the site: what is a work, and what never is. */
export interface WorkContext {
  brands?: readonly unknown[];
  events?: readonly unknown[];
  known?: readonly KnownTitle[];
  /** Every story's headline and standfirst, to see who the HQ names beside a title. */
  coverage?: readonly string[];
}

/**
 * That context from the site's own stores, shared by /dispatch.json and the
 * local preview so the two can never disagree about a hashtag.
 */
export function workContext({ hubs, events, fyc, registry, siteName, stories = [] }: {
  hubs: readonly any[]; events: readonly any[]; fyc: any; registry: any; siteName: string; stories?: readonly any[];
}): WorkContext {
  const companies = [...(fyc?.companies ?? []), ...(fyc?.distributors ?? [])];
  /* A hub with an episode guide IS a show (Harry Potter), not a brand. */
  const shows = hubs.filter((h) => h?.episodeGuide);
  return {
    brands: [
      ...hubs.filter((h) => !h?.episodeGuide).map((h) => h.title),
      ...companies.flatMap((c: any) => [c.label, ...(c.tags ?? [])]),
      ...COMPANIES, siteName, 'be unconventional',
    ].filter(Boolean),
    events: events.map((e) => e.title).filter(Boolean),
    known: [
      ...Object.values(registry?.titles ?? {}).map((t: any) => ({ title: t.displayTitle, aliases: t.aliases })),
      ...(fyc?.seasons ?? []).flatMap((s: any) => s.titles ?? []),
      ...shows.map((h) => ({ title: h.title })),
    ].filter((t: any) => t.title),
    coverage: stories.map((s) => `${s.title ?? ''} / ${s.excerpt ?? ''}`),
  };
}

const tagsOf = (tags: unknown): string[] => (Array.isArray(tags) ? tags.map((t) => stripDescriptors(String(t ?? '').trim())) : []);

/** Every known title the headline names, in the order it names them, the longer first at one spot. */
function knownIn(title: unknown, tags: readonly string[], known: readonly KnownTitle[]): string[] {
  const head = ` ${phrase(title)} `;
  const tagged = new Set(tags.map(phrase));
  const isTagged = (entry: KnownTitle) => [entry.title, ...(entry.aliases ?? [])].some((n) => tagged.has(phrase(n)));
  /* Where the headline pauses ("Michael Review | ...", "Hexed: How ..."). */
  const standsAlone = (name: string) => String(title ?? '').split(/[|:+]|\s[-–]\s/).some((part) => phrase(stripDescriptors(part.trim())) === name);
  const found: { title: string; at: number; end: number }[] = [];
  for (const entry of known) {
    for (const name of [entry.title, ...(entry.aliases ?? [])]) {
      const p = phrase(name);
      const at = p ? head.indexOf(` ${p} `) : -1;
      if (at < 0 || (!p.includes(' ') && !isTagged(entry) && !standsAlone(p))) continue;
      found.push({ title: entry.title, at, end: at + p.length });
    }
  }
  found.sort((a, b) => a.at - b.at || b.end - a.end);
  const kept = found.filter((f, i) => !found.slice(0, i).some((g) => f.at <= g.end));
  return [...new Set(kept.map((f) => f.title))];
}

function blocker({ brands = [], events = [] }: WorkContext): (p: string) => boolean {
  const brandPhrases = brands.map(phrase).filter(Boolean);
  const eventPhrases = events.map(phrase).filter(Boolean);
  return (p) =>
    GENERIC.has(p) ||
    brandPhrases.some((b) => b === p || b.startsWith(`${p} `) || p.startsWith(`${b} `)) ||
    eventPhrases.some((e) => e === p || p.startsWith(`${e} `));
}

/**
 * Up to two more specific names for Instagram: another title the headline
 * names, then one of the story's OWN tags that the HQ's words back up: its
 * headline or summary says it, or another story about the same title does
 * ("Christopher Nolan" on The Odyssey). Two words or more, so never "IMAX" or
 * "Horror", and never a brand, a company, an event or a place.
 */
export function extraHashtags(
  { title, summary, tags }: { title: unknown; summary?: unknown; tags?: unknown },
  context: WorkContext = {},
  max = 2,
): string[] {
  const main = workTitleOf(title, tags, context);
  const own = tagsOf(tags);
  const isBlocked = blocker(context);
  /* "Christopher Nolan's Epic" says Christopher Nolan. */
  const spoken = (text: unknown) => ` ${phrase(text)} ${phrase(String(text ?? '').replace(/['’]s\b/g, ''))} `;
  const about = main ? (context.coverage ?? []).map(spoken).filter((t) => t.includes(` ${phrase(main)} `)) : [];
  const said = [spoken(title), spoken(summary), ...about].join('/');
  const out: string[] = [];
  const isNew = (name: string) => [main, ...out].every((n) => !` ${phrase(n)} `.includes(` ${phrase(name)} `) && !` ${phrase(name)} `.includes(` ${phrase(n) || '-'} `));
  for (const name of knownIn(title, own, context.known ?? [])) if (isNew(name)) out.push(name);
  for (const tag of own) {
    const p = phrase(tag);
    const size = p.split(' ').length;
    if (size < 2 || size > 4 || /\d/.test(p) || NOT_A_NAME.test(p) || TOO_BROAD.has(p) || isBlocked(p) || !said.includes(` ${p} `) || !isNew(tag)) continue;
    out.push(tag);
  }
  return out.slice(0, max);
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
 *   known    titles the site has a page for; one the headline names wins.
 */
export function workTitleOf(
  title: unknown,
  tags: unknown,
  context: WorkContext = {},
): string | null {
  const head = ` ${phrase(title)} `;
  if (!head.trim()) return null;
  const own = tagsOf(tags);
  const [named] = knownIn(title, own, context.known ?? []);
  if (named) return named;
  const isBlocked = blocker(context);

  let best: { tag: string; at: number; size: number } | null = null;
  for (const tag of own) {
    const p = phrase(tag);
    if (p.length < 3 || isBlocked(p)) continue;
    const at = head.indexOf(` ${p} `);
    if (at < 0) continue;
    const size = p.split(' ').length;
    if (!best || at < best.at || (at === best.at && size > best.size)) best = { tag, at, size };
  }
  /* "Dune throne" in the headline and the film in the tags: the film. But a tag
     that is the START of a title ("Spider-Man") already says the wider thing. */
  if (best) {
    const found = phrase(best.tag);
    const [first] = found.split(' ');
    const film = (context.known ?? []).find((k) => {
      const p = phrase(k.title);
      return p.startsWith(`${first} `) && !p.startsWith(found) && !found.startsWith(p) && own.some((t) => phrase(t) === p);
    });
    return film?.title ?? best.tag;
  }
  return leadTitle(title, isBlocked);
}

/**
 * The title a headline opens on when nobody tagged it: "The Odyssey | ..." or
 * "The Accountant 2 - Movie Review | ...". Five words at most, and never one
 * that reads as a sentence.
 */
function leadTitle(title: unknown, isBlocked: (p: string) => boolean): string | null {
  const text = String(title ?? '');
  const review = /^(.+?)\s+(?:[-–]\s+)?(?:movie\s+|tv\s+)?review\b/i.exec(text)?.[1];
  const lead = (review ?? (/\s\|\s/.test(text) ? text.split(/\s\|\s/)[0] : '')).replace(/\(\d{4}\)/g, '').trim();
  const name = stripDescriptors(lead).replace(/[\s:,–-]+$/, '');
  const parts = words(name);
  if (!parts.length || parts.length > 5 || parts.join('').length < 3 || parts.some((w) => SENTENCE.has(w)) || isBlocked(parts.join(' '))) return null;
  return name;
}
