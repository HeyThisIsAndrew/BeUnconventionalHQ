/**
 * WHAT A PIECE IS: one classifier for the whole publication.
 *
 * The site's cards, the social posts, the Instagram card, the newsletter label
 * and the article's structured data all read their type from here. There used
 * to be two guessers (one for the site in tags.ts, one for social and the
 * newsletter in articles-transform.ts), and they disagreed. "2027 Is the Year
 * of Spider-Man", tagged Editorial on Substack, went out as NEWS on the site
 * and ANNOUNCEMENT on Instagram, because neither knew the word "Editorial" and
 * both read the TOPIC tag "Trailer" as a format (owner, 2026-12-22).
 *
 * The rules:
 *  1. The editor's own word wins (CMS).
 *  2. A FORMAT tag, matched exactly. "Editorial" is a format; "Trailer",
 *     "Premiere" and "Event" are what a piece is ABOUT and never decide it.
 *  3. A format word in the title.
 *  4. Otherwise it is a guess, and `stated` is false. Social and the newsletter
 *     then say "Story" and never name a format nobody chose.
 *
 * YouTube is read title first: its tags are search phrases ("Hexed movie
 * review" sits on a Q&A), while its titles say what the video is.
 *
 * No imports, so plain `node` tests and scripts can load it.
 * Owner's guide: scripts/article-tagging-guide.md.
 */

/**
 * The closed set of formats, in editorial priority order, highest first.
 * EDITORIAL joined on 2026-12-22: it is the owner's own Substack tag for an
 * opinion piece, which is neither reporting nor a breakdown.
 */
export const COVERAGE_TYPES = [
  'REVIEW',
  'ANALYSIS',
  'EDITORIAL',
  'NEWS',
  'EVENT',
  'INTERVIEW',
  'Q&A',
  'REACTION',
  'FIRST IMPRESSION',
  'VLOG',
] as const;

export type CoverageType = (typeof COVERAGE_TYPES)[number];

/** Other names for a type: spellings an editor types, and retired labels. */
const COVERAGE_ALIASES: Record<string, CoverageType> = {
  'Q & A': 'Q&A', 'Q AND A': 'Q&A', 'QA': 'Q&A', 'Q+A': 'Q&A',
  'ANNOUNCEMENT': 'NEWS',
  'COMMENTARY': 'EDITORIAL', 'OPINION': 'EDITORIAL',
  'EVENT COVERAGE': 'EVENT', 'DISPATCH': 'EVENT',
};

/** A stored value matched to the closed set, or '' if it names none. */
export function normalizeCoverageType(raw: unknown): CoverageType | '' {
  const value = String(raw ?? '').trim().toUpperCase().replace(/\s+/g, ' ');
  if (!value) return '';
  if (COVERAGE_ALIASES[value]) return COVERAGE_ALIASES[value];
  return ((COVERAGE_TYPES as readonly string[]).find((t) => t === value) as CoverageType) ?? '';
}

/** "FIRST IMPRESSION" as prose: "First Impression". */
export function coverageLabel(type: CoverageType): string {
  return type.toLowerCase().replace(/(^|[\s&])([a-z])/g, (_, gap, c) => gap + c.toUpperCase());
}

/**
 * The tags that name a format, spaces and punctuation closed up. When a piece
 * carries two, the first row that matches wins: the specific formats lead and
 * NEWS is last, so "Editorial" plus "News" is an editorial.
 */
export const FORMAT_TAGS: Array<{ type: CoverageType; tags: string[] }> = [
  { type: 'Q&A', tags: ['Q&A', 'QANDA', 'Q+A'] },
  { type: 'INTERVIEW', tags: ['INTERVIEW', 'INTERVIEWS'] },
  { type: 'FIRST IMPRESSION', tags: ['FIRSTIMPRESSION', 'FIRSTIMPRESSIONS'] },
  { type: 'REACTION', tags: ['REACTION', 'TRAILERREACTION'] },
  { type: 'VLOG', tags: ['VLOG', 'CHANNELVLOG'] },
  { type: 'REVIEW', tags: ['REVIEW', 'REVIEWS', 'MOVIEREVIEW', 'MOVIEREVIEWS', 'FILMREVIEW', 'FILMREVIEWS', 'TVREVIEW', 'TVREVIEWS', 'GAMEREVIEW', 'GAMEREVIEWS', 'EPISODEREVIEW', 'SERIESREVIEW'] },
  { type: 'EDITORIAL', tags: ['EDITORIAL', 'OPINION', 'OPED', 'ESSAY', 'COMMENTARY'] },
  { type: 'ANALYSIS', tags: ['ANALYSIS', 'BREAKDOWN', 'DEEPDIVE', 'EXPLAINER'] },
  { type: 'EVENT', tags: ['EVENTCOVERAGE', 'DISPATCH'] },
  { type: 'NEWS', tags: ['NEWS', 'BREAKINGNEWS', 'ANNOUNCEMENT'] },
];

/** Format words a title says outright. A topic word ("trailer") is not one. */
const TITLE_FORMATS: Array<{ type: CoverageType; regex: RegExp }> = [
  { type: 'REACTION', regex: /\breaction\b/i },
  { type: 'FIRST IMPRESSION', regex: /\bfirst impressions?\b/i },
  { type: 'Q&A', regex: /\bq\s?&\s?a\b/i },
  { type: 'INTERVIEW', regex: /\binterview\b/i },
  { type: 'VLOG', regex: /\bvlog\b/i },
  { type: 'REVIEW', regex: /\breview\b/i },
  { type: 'ANALYSIS', regex: /\b(?:breakdown|explained|analysis)\b/i },
  { type: 'NEWS', regex: /\bnews\b/i },
];

/** YouTube search phrases, the weakest evidence: "Hexed movie review". */
const PHRASE_FORMATS: Array<{ type: CoverageType; regex: RegExp }> = [
  { type: 'FIRST IMPRESSION', regex: /FIRSTIMPRESSION/ },
  { type: 'Q&A', regex: /Q&APANEL$|FYCQ&A$/ },
  { type: 'INTERVIEW', regex: /INTERVIEW/ },
  { type: 'REACTION', regex: /REACTION/ },
  { type: 'VLOG', regex: /VLOG/ },
  { type: 'REVIEW', regex: /REVIEW/ },
  { type: 'ANALYSIS', regex: /ANALYSIS|DEEPDIVE|BREAKDOWN/ },
];

const compact = (tag: unknown): string =>
  typeof tag === 'string' ? tag.replace(/[#@\s_-]/g, '').toUpperCase() : '';

/** Every format the tags name outright, strongest first. */
export function formatTagsOf(tags: unknown): CoverageType[] {
  const own = new Set((Array.isArray(tags) ? tags : []).map(compact).filter(Boolean));
  return FORMAT_TAGS.filter((f) => f.tags.some((t) => own.has(t))).map((f) => f.type);
}

const formatInTitle = (title: unknown): CoverageType | '' =>
  TITLE_FORMATS.find((f) => f.regex.test(String(title ?? '')))?.type ?? '';

export interface StoryType {
  /** '' only for a video or a bare item that gives nothing to go on. */
  type: CoverageType | '';
  /** True when the editor, a format tag or the title says so. */
  stated: boolean;
  source: 'editor' | 'tag' | 'title' | 'phrase' | 'category' | 'fallback';
}

export function classifyStory(item: any): StoryType {
  const editor = normalizeCoverageType(item?.badge2)
    || normalizeCoverageType(item?.fycFormat ?? item?.editorial?.fycFormat)
    || normalizeCoverageType(item?.editorial?.contentType)
    || normalizeCoverageType(item?.coverageType);
  if (editor) return { type: editor, stated: true, source: 'editor' };

  const title = formatInTitle(item?.title);
  const video = Boolean(item?.youtubeId || item?.videoId || Array.isArray(item?.youtubeTags));
  if (video && title) return { type: title, stated: true, source: 'title' };

  const tags = [
    ...(Array.isArray(item?.youtubeTags) ? item.youtubeTags : []),
    ...(Array.isArray(item?.tags) ? item.tags : []),
  ];
  const own = tags.map(compact).filter(Boolean);
  if (video) {
    const phrase = PHRASE_FORMATS.find((f) => own.some((t) => f.regex.test(t)))?.type;
    const [exact] = formatTagsOf(tags);
    const type = exact === 'Q&A' ? exact : phrase ?? exact;
    if (type) return { type, stated: true, source: exact ? 'tag' : 'phrase' };
    if (String(item?.category ?? '').toUpperCase() === 'EVENTS') return { type: 'EVENT', stated: false, source: 'category' };
    return { type: '', stated: false, source: 'fallback' };
  }

  const [tagged] = formatTagsOf(tags);
  if (tagged) return { type: tagged, stated: true, source: 'tag' };
  if (title) return { type: title, stated: true, source: 'title' };
  if (String(item?.category ?? '').toUpperCase() === 'EVENTS') return { type: 'EVENT', stated: false, source: 'category' };
  /* A record already resolved elsewhere (a card's own `contentType`). */
  const carried = normalizeCoverageType(item?.contentType);
  return { type: carried, stated: false, source: 'fallback' };
}

/** What an article nobody labelled shows on the site. Social says "Story". */
export const ARTICLE_FALLBACK: CoverageType = 'ANALYSIS';

export function classifyArticle(item: any): StoryType & { type: CoverageType } {
  const result = classifyStory(item);
  return { ...result, type: result.source === 'fallback' ? ARTICLE_FALLBACK : (result.type || ARTICLE_FALLBACK) };
}

/**
 * What to fix before a post goes out, in the owner's words, or null. The sync
 * prints it for every new or changed article.
 */
export function labelProblem(item: any): string | null {
  const { type, source } = classifyArticle(item);
  if (source === 'editor') return null;
  const named = formatTagsOf(item?.tags);
  if (named.length > 1) return `carries ${named.length} format tags (${named.map(coverageLabel).join(', ')}); showing ${coverageLabel(type)}. Keep one.`;
  if (source === 'category' || source === 'fallback') return `has no format tag; the site shows ${coverageLabel(type)} and social says "Story". Add one: Review, Analysis, Editorial, News or Interview.`;
  return null;
}
