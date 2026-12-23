/**
 * THE SITE'S ONE SEARCH ENGINE.
 *
 * ─── WHY THIS FILE EXISTS ──────────────────────────────────────────────────
 * Search ran on Fuse.js twice over: once in the command palette and once in
 * `rankEntries()` for the two MCP transports, with the palette alone honouring
 * `pinFor`. Fuse scores CHARACTER similarity, so with `threshold: 0.4` and
 * `ignoreLocation` a two-letter query matched half the index ("dc" found
 * "Marvel Just Announced..."), "Dune review" opened on the Clayface review
 * (the word "review" outweighed "dune"), "DC Studios" returned Disney and
 * Hexed (Walt Disney Animation STUDIOS), and "FYC" listed Grand Theft Auto VI
 * after the hub. Measured against the production index on 2026-12-15.
 *
 * This replaces it with deterministic editorial tiers. Every consumer (the
 * palette, WebMCP, the server MCP and the relevance tests) calls
 * `rankSearch()`, so a reader, an agent and a test typing the same words get
 * the same list.
 *
 *   T1 1000  exact: a hub's or page's own name, an alias, a pinned query,
 *            or a title that IS the query.
 *   T2  600  strong title: the query as a phrase inside the title (a prefix
 *            scores higher, and a hub's highest of all), then every query
 *            word in the title.
 *   T3  400  authoritative association: the item belongs to the hub the
 *            query names (`hubs`, resolved by src/lib/hub-match.ts at build),
 *            carries the query as one whole tag, or is FYC coverage by the
 *            season's own membership rule (src/lib/fyc-badge.ts).
 *   T4  200  supporting metadata: a tag that contains every query word.
 *   T5  100  fuzzy: spelling mistakes, ONLY when nothing scored above. Short
 *            words (under four letters, so FYC, DC, A24) never fuzz.
 *
 * AS YOU TYPE. The palette searches on every keystroke, so most queries it
 * sees are a word the reader has not finished ("Dun", "Marv", "Dune rev").
 * When nothing above scores, the last word is read as the START of a word:
 * a hub's or page's name first (from one letter), then titles (from two
 * letters), then tags. If that finds nothing too, the fuzzy pass also accepts
 * a typo in the unfinished word ("Marvl"). Both run only when the whole-word
 * tiers found nothing, so a finished query ranks exactly as it did.
 *
 * Intent words ("review", "news", "film", "tv", "upcoming") are read as
 * filters on the item's classification, which comes from the site's own
 * resolver (`getDisplayTagSlots`, src/lib/tags.ts) via the index. A query of
 * nothing but intent ("film reviews") lists what matches it; a subject with
 * intent ("Dune review") ranks the subject's matching items first.
 *
 * Pure: no JSON, no Astro, no network. `scripts/search-rank.test.mjs` runs it
 * under plain node against fixed fixtures.
 */
import { getEventStatus, toYMD } from './events.ts';

/** One row of the index. Optional fields are absent on older indexes. */
export interface RankableEntry {
  id: string;
  title: string;
  type: 'video' | 'article' | 'event' | 'hub' | 'page';
  url: string;
  image?: string | null;
  date?: string | null;
  endDate?: string | null;
  status?: 'scheduled' | 'cancelled' | 'postponed' | string;
  tags?: string[];
  hubCategory?: string;
  label?: string;
  pinFor?: string[];
  excludeFromDefault?: boolean;
  /** Editorial format from getDisplayTagSlots().type, e.g. "REVIEW". */
  kind?: string;
  /** Coverage category: film, tv, games, events. */
  category?: string;
  /** Hub and event slugs the item belongs to (hub-match.ts). */
  hubs?: string[];
  /** The hub's / page's own slug, for `hubs` lookups. */
  slug?: string;
  /** Other names a hub or page answers to ("warner brothers"). */
  aliases?: string[];
  /** Verified FYC coverage for the active season (fyc-badge.ts). */
  fyc?: boolean;
  /** A title hub's release, YYYY-MM-DD, when it has a confirmed one. */
  releaseDate?: string;
}

export interface RankedResult<T extends RankableEntry = RankableEntry> {
  item: T;
  score: number;
  tier: 1 | 2 | 3 | 4 | 5;
  intent: boolean;
}

export interface RankOptions {
  type?: string;
  limit?: number;
  now?: Date;
  /** Internal: this call already completed an unfinished intent word. */
  _completed?: boolean;
}

/* ─── NORMALISATION ─────────────────────────────────────────────────────── */

/**
 * Lowercase, accents off, every apostrophe and possessive gone, "&" read as
 * "and", "+" as "plus", anything else that is not a letter or digit a space.
 * "Spider-Man", "spider man" and "SPIDER MAN" all become "spider man";
 * "Gunn’s" and "Gunn's" both become "gunn".
 */
export function normalizeText(value: unknown): string {
  return String(value ?? '')
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/['‘’ʼ`]s\b/g, '')
    .replace(/['‘’ʼ`]/g, '')
    .replace(/&/g, ' and ')
    .replace(/\+/g, ' plus ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** The normalised form with its spaces closed up: "spider man" -> "spiderman". */
export const compactText = (value: unknown) => normalizeText(value).replace(/\s+/g, '');


/* Words that carry no subject on their own. Kept out of the every-word test,
   never out of a phrase match, so "The Invite" still matches its title whole. */
const STOPWORDS = new Set(['the', 'a', 'an', 'of', 'and', 'vs', 'versus', 'v', 'in', 'on', 'for', 'to', 'with', 'about', 'is', 'it', 'my', 'hq']);

/* Words that say "show me things" rather than WHICH things. Dropped from the
   subject entirely, so "Oscars coverage" searches for "oscars". */
const FILLER = new Set(['coverage', 'content', 'stuff', 'latest', 'all']);

/**
 * Whole-query rewrites, applied to the normalised query before anything else.
 * Spelling variants of one name only; a hub's own alternative names live on
 * the hub row (`aliases`) where an editor can see them.
 */
const QUERY_REWRITES: Record<string, string> = {
  'warner brothers': 'warner bros',
  'warner brother': 'warner bros',
  'wb': 'warner bros',
  'dcu': 'dc',
  'dc universe': 'dc',
  'mcu': 'marvel',
  'academy awards': 'oscars',
  'the academy awards': 'oscars',
  'the oscars': 'oscars',
  'oscar': 'oscars',
  'for your consideration': 'fyc',
  'awards season': 'fyc',
  'ps5': 'playstation',
  'ps4': 'playstation',
  'playstation 5': 'playstation',
  'hbo': 'hbo max',
  'max': 'hbo max',
  'apple tv': 'apple tv plus',
  'prime': 'prime video',
  'amazon prime': 'prime video',
};

/* Intent vocabulary. A word here is read as a filter, not as a title word. */
const KIND_WORDS: Record<string, string> = {
  review: 'REVIEW', reviews: 'REVIEW', reviewed: 'REVIEW',
  news: 'NEWS',
  analysis: 'ANALYSIS', analyses: 'ANALYSIS', breakdown: 'ANALYSIS', breakdowns: 'ANALYSIS',
  reaction: 'REACTION', reactions: 'REACTION',
  interview: 'INTERVIEW', interviews: 'INTERVIEW',
  qa: 'Q&A',
  vlog: 'VLOG', vlogs: 'VLOG',
};
const CATEGORY_WORDS: Record<string, string> = {
  film: 'film', films: 'film', movie: 'film', movies: 'film',
  tv: 'tv', television: 'tv', series: 'tv', shows: 'tv',
  games: 'games', gaming: 'games', videogames: 'games',
};

export interface ParsedQuery {
  /** The normalised query, rewrites applied. */
  normalized: string;
  /** What the reader is looking FOR, intent words removed. */
  subject: string;
  subjectTokens: string[];
  kind: string | null;
  category: string | null;
  upcoming: boolean;
}

/**
 * `knownNames`: every hub/page name and title in the index. A query that IS
 * one of them ("Apple TV+", "Film") is a name, never intent: "tv" inside
 * "apple tv plus" is part of a brand, not a request for television.
 */
export function parseQuery(raw: string, knownNames?: Set<string>): ParsedQuery {
  let normalized = normalizeText(raw);
  normalized = QUERY_REWRITES[normalized] ?? normalized;
  /* "q&a" normalises to "q and a"; read it as one word. */
  normalized = normalized.replace(/\bq and a\b/g, 'qa');
  if (knownNames?.has(normalized)) {
    return {
      normalized,
      subject: normalized,
      subjectTokens: normalized.split(' ').filter((w) => w && !STOPWORDS.has(w)),
      kind: null,
      category: null,
      upcoming: false,
    };
  }
  const words = normalized.split(' ').filter((w) => w && !FILLER.has(w));

  let kind: string | null = null;
  let category: string | null = null;
  let upcoming = false;
  const rest: string[] = [];
  for (const w of words) {
    if (!kind && KIND_WORDS[w]) { kind = KIND_WORDS[w]; continue; }
    if (!category && CATEGORY_WORDS[w]) { category = CATEGORY_WORDS[w]; continue; }
    if (w === 'upcoming' || w === 'next') { upcoming = true; continue; }
    rest.push(w);
  }
  /* "events" with "upcoming" is the events intent, not a subject word. */
  if (upcoming) {
    const i = rest.indexOf('events');
    if (i !== -1) rest.splice(i, 1);
  }
  let subject = rest.join(' ');
  subject = QUERY_REWRITES[subject] ?? subject;
  /*
    A query that is ONLY a category word ("tv", "games") is a navigation to
    that category, not a filter: keep the word as the subject so the category
    page (an exact name) can lead.
  */
  if (!subject && !kind && !upcoming && category) {
    subject = words.join(' ');
    category = null;
  }
  return {
    normalized,
    subject,
    subjectTokens: subject.split(' ').filter((w) => w && !STOPWORDS.has(w)),
    kind,
    category,
    upcoming,
  };
}

/* ─── FUZZY (T5) ─────────────────────────────────────────────────────────── */

/** Optimal string alignment distance, capped: returns cap+1 once exceeded. */
function editDistance(a: string, b: string, cap: number): number {
  if (Math.abs(a.length - b.length) > cap) return cap + 1;
  const prev2: number[] = [];
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let rowMin = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, prev2[j - 2] + 1);
      cur.push(v);
      if (v < rowMin) rowMin = v;
    }
    if (rowMin > cap) return cap + 1;
    prev2.splice(0, prev2.length, ...prev);
    prev = cur;
  }
  return prev[b.length];
}

/** How many typos a word of this length may carry. Under four letters: none. */
const typoBudget = (len: number) => (len < 4 ? 0 : len < 8 ? 1 : 2);

/** Each subject word close to a title word (or a title-word pair, joined). */
function fuzzyTitleMatch(queryTokens: string[], titleTokens: string[]): boolean {
  if (!queryTokens.length) return false;
  const candidates = [...titleTokens];
  for (let i = 0; i < titleTokens.length - 1; i++) candidates.push(titleTokens[i] + titleTokens[i + 1]);
  let fuzzed = 0;
  for (const q of queryTokens) {
    if (candidates.includes(q)) continue;
    const budget = typoBudget(q.length);
    if (budget === 0) return false;
    if (!candidates.some((w) => editDistance(q, w, budget) <= budget)) return false;
    fuzzed++;
  }
  return fuzzed > 0;
}

/* ─── AS YOU TYPE ───────────────────────────────────────────────────────── */

/** Words plus each adjacent pair joined, so "spiderm" reaches "spider man". */
function withPairs(words: string[]): string[] {
  const out = [...words];
  for (let i = 0; i < words.length - 1; i++) out.push(words[i] + words[i + 1]);
  return out;
}

/**
 * Every query word but the last is a whole word of `words`, and the last is
 * the start of one (`typo`: the start of one, give or take the typo budget).
 * The last word never completes a stopword: "th" finds "three", not "the".
 */
function prefixMatch(queryTokens: string[], words: string[], minLen: number, typo = false): boolean {
  if (!queryTokens.length || !words.length) return false;
  const last = queryTokens[queryTokens.length - 1];
  /* After a whole word, one letter is enough context ("Spider-M"). */
  if (last.length < (queryTokens.length > 1 ? 1 : minLen)) return false;
  const cands = withPairs(words);
  for (const t of queryTokens.slice(0, -1)) {
    if (!cands.includes(t) && !STOPWORDS.has(t)) return false;
  }
  const targets = withPairs(words.filter((w) => !STOPWORDS.has(w)));
  if (!typo) return targets.some((w) => w.startsWith(last));
  const budget = typoBudget(last.length);
  if (budget === 0) return false;
  return targets.some((w) => {
    for (let len = last.length - budget; len <= last.length + budget; len++) {
      if (len < 1 || len > w.length) continue;
      if (editDistance(last, w.slice(0, len), budget) <= budget) return true;
    }
    return false;
  });
}

/** The shortest intent word ("review", "film", "upcoming") `partial` starts. */
function completeIntentWord(partial: string): string | null {
  if (partial.length < 2) return null;
  const words = [...Object.keys(KIND_WORDS), ...Object.keys(CATEGORY_WORDS), 'upcoming']
    .filter((w) => w !== partial && w.startsWith(partial))
    .sort((a, b) => a.length - b.length || a.localeCompare(b));
  return words[0] ?? null;
}

/** Hubs and pages answer from the first letter; titles from the second. */
const NAME_PREFIX_MIN = 1;
const TITLE_PREFIX_MIN = 2;

function prefixScore(e: RankableEntry, tokens: string[], subject: string): { tier: RankedResult['tier']; score: number } | null {
  /* Its own name before an alias, and the start of a name before a later word:
     "M" is Marvel before Masthead, "Ma" Marvel before HBO Max. */
  const own = e.type === 'hub' || e.type === 'page' ? bareName(e) : '';
  if (own && own.startsWith(subject)) return { tier: 2, score: 600 };
  const names = namesOf(e);
  if (names.some((n) => n.startsWith(subject))) return { tier: 2, score: 590 };
  if (names.some((n) => prefixMatch(tokens, n.split(' '), NAME_PREFIX_MIN))) return { tier: 2, score: 580 };
  const titleNorm = normalizeText(e.type === 'hub' ? bareName(e) : e.title);
  if (prefixMatch(tokens, titleNorm.split(' ').filter(Boolean), TITLE_PREFIX_MIN)) {
    return { tier: 2, score: titleNorm.replace(/^the /, '').startsWith(subject) || titleNorm.startsWith(subject) ? 560 : 540 };
  }
  if ((e.tags ?? []).some((t) => prefixMatch(tokens, normalizeText(t).split(' ').filter(Boolean), TITLE_PREFIX_MIN))) {
    return { tier: 4, score: 180 };
  }
  return null;
}

/* ─── SCORING ───────────────────────────────────────────────────────────── */

/** True when `needle` occurs in `hay` as a run of whole words. */
function hasPhrase(hay: string[], needle: string[]): boolean {
  if (!needle.length || needle.length > hay.length) return false;
  outer: for (let i = 0; i + needle.length <= hay.length; i++) {
    for (let j = 0; j < needle.length; j++) if (hay[i + j] !== needle[j]) continue outer;
    return true;
  }
  return false;
}

/** A hub's or page's bare name: "Marvel Hub" -> "marvel". */
const bareName = (e: RankableEntry) =>
  normalizeText(e.type === 'hub' ? String(e.title).replace(/\s+hub$/i, '') : e.title);

function namesOf(e: RankableEntry): string[] {
  const out = new Set<string>();
  if (e.type === 'hub' || e.type === 'page') out.add(bareName(e));
  for (const a of e.aliases ?? []) out.add(normalizeText(a));
  return [...out].filter(Boolean);
}

const FYC_SUBJECTS = new Set(['fyc', 'fyc season']);
const AWARDS_SUBJECTS = new Set(['oscars', 'awards']);

function matchesIntent(e: RankableEntry, q: ParsedQuery, now: Date): boolean {
  if (q.kind && String(e.kind ?? '').toUpperCase() !== q.kind) return false;
  if (q.category && String(e.category ?? '').toLowerCase() !== q.category) return false;
  if (q.upcoming) {
    if (e.type !== 'event') return false;
    if (!isUpcomingEvent(e, now)) return false;
  }
  return Boolean(q.kind || q.category || q.upcoming);
}

/** An event that has not finished and is not cancelled (src/lib/events.ts). */
export function isUpcomingEvent(e: RankableEntry, now: Date = new Date()): boolean {
  if (e.type !== 'event' || typeof e.date !== 'string') return false;
  const status = getEventStatus({ startDate: e.date, endDate: e.endDate ?? undefined, status: e.status as any }, now);
  return status !== 'completed' && status !== 'cancelled';
}

const timeOf = (e: RankableEntry) => {
  const t = e.date ? Date.parse(e.date) : NaN;
  return Number.isFinite(t) ? t : 0;
};

/** Hub/event slugs whose name the subject is ("dc" -> dc-comics). */
function subjectHubSlugs(entries: RankableEntry[], subject: string): Set<string> {
  const out = new Set<string>();
  if (!subject) return out;
  const c = subject.replace(/\s+/g, '');
  for (const e of entries) {
    if ((e.type !== 'hub' && e.type !== 'event') || !e.slug) continue;
    const names = e.type === 'event' ? [normalizeText(e.title).replace(/^the /, '')] : namesOf(e);
    if (names.some((n) => n === subject || n.replace(/\s+/g, '') === c)) out.add(e.slug);
  }
  return out;
}

/**
 * A hub whose name opens on the query ("Spider-Man" -> Spider-Man: Beyond the
 * Spider-Verse) leads the stories that open on it too. They used to tie, and
 * a tie goes to the newest: a hub has no date, so it lost to every story
 * (owner, 2026-12-23).
 */
const HUB_OPENS_ON_QUERY = 720;

/** Between two title hubs, the film still to come leads the one already out. */
const stillToCome = (e: RankableEntry, now: Date) => (e.releaseDate && e.releaseDate > toYMD(now) ? 1 : 0);

function scoreEntry(e: RankableEntry, q: ParsedQuery, ctx: { hubSlugs: Set<string>; rawLower: string }): { tier: RankedResult['tier']; score: number } | null {
  const subject = q.subject;
  const subjectCompact = subject.replace(/\s+/g, '');
  const subjTokensAll = subject.split(' ').filter(Boolean);
  const titleNorm = normalizeText(e.title);
  const titleTokens = titleNorm.split(' ').filter(Boolean);
  const isFycQuery = FYC_SUBJECTS.has(subject);

  /* T1: the thing itself. */
  if ((e.pinFor ?? []).some((p) => normalizeText(p) === q.normalized || normalizeText(p) === subject || p.toLowerCase() === ctx.rawLower)) {
    return { tier: 1, score: 1100 };
  }
  const names = namesOf(e);
  if (names.some((n) => n === subject || n.replace(/\s+/g, '') === subjectCompact)) return { tier: 1, score: 1050 };
  if (titleNorm === subject || titleNorm.replace(/^the /, '') === subject) return { tier: 1, score: 1000 };

  /* A subject of nothing but small words ("about", "the") is navigation:
     only an exact name answers it, never a title that happens to say it. */
  if (!q.subjectTokens.length) return null;

  /* FYC is membership, not a word: only the season's own coverage counts. */
  if (isFycQuery) {
    if (e.fyc) return { tier: 3, score: 450 };
    if (hasPhrase(titleTokens, subjTokensAll)) return { tier: 2, score: 600 };
    return null;
  }

  /* T2: the title. */
  if (subjTokensAll.length && hasPhrase(titleTokens, subjTokensAll)) {
    const prefix = titleTokens.slice(0, subjTokensAll.length).join(' ') === subjTokensAll.join(' ');
    return { tier: 2, score: prefix ? (e.type === 'hub' ? HUB_OPENS_ON_QUERY : 700) : 650 };
  }
  if (subjectCompact.length >= 5) {
    for (let i = 0; i < titleTokens.length; i++) {
      let run = '';
      for (let j = i; j < titleTokens.length && run.length < subjectCompact.length; j++) run += titleTokens[j];
      if (run === subjectCompact) return { tier: 2, score: i === 0 ? (e.type === 'hub' ? HUB_OPENS_ON_QUERY : 690) : 640 };
    }
  }
  if (q.subjectTokens.length && q.subjectTokens.every((w) => titleTokens.includes(w))) {
    return { tier: 2, score: 600 };
  }

  /* T3: authoritative association. */
  if (ctx.hubSlugs.size && (e.hubs ?? []).some((s) => ctx.hubSlugs.has(s))) return { tier: 3, score: 450 };
  const tagNorms = (e.tags ?? []).map(normalizeText).filter(Boolean);
  if (subject && tagNorms.some((t) => t === subject || t.replace(/\s+/g, '') === subjectCompact)) {
    return { tier: 3, score: 420 };
  }
  if (AWARDS_SUBJECTS.has(subject) && e.fyc) return { tier: 3, score: 400 };

  /* T4: a tag that holds every subject word. */
  if (q.subjectTokens.length && tagNorms.some((t) => hasPhrase(t.split(' '), subjTokensAll))) {
    return { tier: 4, score: 200 };
  }
  return null;
}

/**
 * Rank `entries` for `query`. Only relevant rows come back: a list shorter
 * than the limit is the honest answer, never padded.
 */
export function rankSearch<T extends RankableEntry>(entries: T[], query: string, opts: RankOptions = {}): RankedResult<T>[] {
  const now = opts.now ?? new Date();
  const limit = Math.max(1, Math.min(opts.limit ?? 10, 50));
  const all = dedupeEntries(entries.filter(isValidEntry));
  const known = new Set<string>();
  for (const e of all) {
    for (const n of namesOf(e)) known.add(n);
    known.add(normalizeText(e.title));
  }
  const q = parseQuery(query, known);
  if (!q.normalized) return [];
  const pool = all.filter((e) => !opts.type || e.type === opts.type);
  const ctx = { hubSlugs: subjectHubSlugs(pool, q.subject), rawLower: String(query).trim().toLowerCase() };

  let results: RankedResult<T>[] = [];

  if (!q.subject) {
    /* Intent only: "film reviews", "upcoming events". */
    for (const e of pool) {
      if (e.type === 'hub' || e.type === 'page') {
        const names = namesOf(e);
        if (names.includes(q.normalized)) results.push({ item: e, score: 1050, tier: 1, intent: true });
        continue;
      }
      if (matchesIntent(e, q, now)) results.push({ item: e, score: 300, tier: 3, intent: true });
    }
  } else {
    for (const e of pool) {
      const s = scoreEntry(e, q, ctx);
      if (!s) continue;
      results.push({ item: e, score: s.score, tier: s.tier, intent: matchesIntent(e, q, now) });
    }
    const subjTokens = q.subject.split(' ').filter(Boolean);
    /* "Dune rev" is "Dune review" half typed: complete an unfinished intent
       word and rank that instead, so the intent filter still applies. */
    if (!results.length && subjTokens.length > 1 && !opts._completed) {
      const done = completeIntentWord(subjTokens[subjTokens.length - 1]);
      if (done) {
        const completed = rankSearch(entries, [...subjTokens.slice(0, -1), done].join(' '), { ...opts, _completed: true });
        if (completed.length) return completed;
      }
    }
    /* As you type: the last word is unfinished. Only when no whole word
       matched, and never for a subject of nothing but stopwords ("the"),
       though one letter that is a stopword ("a") still starts a name. */
    const oneLetter = subjTokens.length === 1 && subjTokens[0].length === 1;
    if (!results.length && (q.subjectTokens.length || oneLetter)) {
      for (const e of pool) {
        const s = prefixScore(e, subjTokens, q.subject);
        if (s) results.push({ item: e, score: s.score, tier: s.tier, intent: matchesIntent(e, q, now) });
      }
    }
    /* T5 only when nothing scored: a typo, not a second opinion. The typo may
       sit in a finished word ("Dnue") or in the one being typed ("Marvl"). */
    if (!results.length) {
      for (const e of pool) {
        const titleTokens = normalizeText(e.type === 'hub' ? bareName(e) : e.title).split(' ').filter(Boolean);
        const names = namesOf(e).map((n) => n.split(' '));
        const nameHit = names.some((n) => fuzzyTitleMatch(subjTokens, n) || prefixMatch(subjTokens, n, 4, true));
        if (nameHit || fuzzyTitleMatch(subjTokens, titleTokens) || prefixMatch(subjTokens, titleTokens, 4, true)) {
          results.push({ item: e, score: nameHit ? 150 : 100, tier: 5, intent: matchesIntent(e, q, now) });
        }
      }
    }
    /* With an intent, the intent's items lead; the rest still match the subject. */
    if (q.upcoming) results = results.filter((r) => r.item.type !== 'event' || isUpcomingEvent(r.item, now));
  }

  results.sort((a, b) => {
    if (a.intent !== b.intent) return a.intent ? -1 : 1;
    if (b.score !== a.score) return b.score - a.score;
    if (q.upcoming && a.item.type === 'event' && b.item.type === 'event') {
      return String(a.item.date).localeCompare(String(b.item.date));
    }
    const ahead = stillToCome(b.item, now) - stillToCome(a.item, now);
    if (ahead) return ahead;
    const dt = timeOf(b.item) - timeOf(a.item);
    if (dt) return dt;
    return String(a.item.id).localeCompare(String(b.item.id));
  });
  return results.slice(0, limit);
}

/* ─── INDEX HYGIENE ─────────────────────────────────────────────────────── */

/** A row a reader can act on: a title and a real destination. */
export function isValidEntry(e: RankableEntry | null | undefined): e is RankableEntry {
  if (!e || typeof e !== 'object') return false;
  if (typeof e.title !== 'string' || !e.title.trim()) return false;
  if (typeof e.url !== 'string') return false;
  const url = e.url.trim();
  if (!url || url === '#' || url.startsWith('#') || /^javascript:/i.test(url)) return false;
  if (/\/undefined(\/|$)|\/null(\/|$)/.test(url)) return false;
  return url.startsWith('/') || /^https:\/\//.test(url);
}

/** One row per canonical destination, first occurrence kept. */
export function dedupeEntries<T extends RankableEntry>(entries: T[]): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const e of entries) {
    const key = canonicalKey(e);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(e);
  }
  return out;
}

export function canonicalKey(e: RankableEntry): string {
  const url = String(e.url ?? '').trim().replace(/\/+$/, '').toLowerCase();
  const yt = url.match(/(?:youtube\.com\/watch\?v=|youtu\.be\/)([\w-]{11})/i)?.[1];
  return yt ? `yt:${yt.toLowerCase()}` : `url:${url}`;
}

/* ─── THE EMPTY-QUERY VIEW ──────────────────────────────────────────────── */

export interface DefaultViewOptions {
  size?: number;
  hubs?: number;
  events?: number;
  now?: Date;
}

/**
 * What the palette shows before anything is typed: the soonest upcoming
 * events (never a cancelled or finished one, by getEventStatus), then the
 * newest articles and videos, then one hub per hub category. Shared so an
 * agent's "what's new" and the palette agree.
 */
export function defaultSuggestions<T extends RankableEntry>(entries: T[], opts: DefaultViewOptions = {}): T[] {
  const size = opts.size ?? 10;
  const hubCount = opts.hubs ?? 4;
  const eventCount = opts.events ?? 2;
  const now = opts.now ?? new Date();
  const pool = dedupeEntries(entries.filter(isValidEntry)).filter((e) => !e.excludeFromDefault);
  const out: T[] = [];

  const events = pool
    .filter((e) => isUpcomingEvent(e, now))
    .sort((a, b) => String(a.date ?? '').localeCompare(String(b.date ?? '')))
    .slice(0, eventCount);
  out.push(...events);

  const budget = size - hubCount - events.length;
  const articleCount = Math.ceil(budget / 2);
  const newest = (type: string) => pool.filter((e) => e.type === type).sort((a, b) => timeOf(b) - timeOf(a));
  out.push(...newest('article').slice(0, articleCount));
  out.push(...newest('video').slice(0, budget - articleCount));

  const hubs: T[] = [];
  const seen = new Set<string>();
  for (const h of pool.filter((e) => e.type === 'hub')) {
    const cat = h.hubCategory || 'other';
    if (seen.has(cat)) continue;
    seen.add(cat);
    hubs.push(h);
    if (hubs.length >= hubCount) break;
  }
  for (const h of pool.filter((e) => e.type === 'hub')) {
    if (hubs.length >= hubCount) break;
    if (!hubs.includes(h)) hubs.push(h);
  }
  out.push(...hubs);

  /* Short of a full panel: backfill with more content, never a past event. */
  for (const e of pool) {
    if (out.length >= size) break;
    if (out.includes(e)) continue;
    if (e.type === 'event' && !isUpcomingEvent(e, now)) continue;
    out.push(e);
  }
  return out.slice(0, size);
}
