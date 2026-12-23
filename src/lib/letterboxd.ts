/**
 * The HQ's own Letterboxd ratings, as review scores (owner, 2026-12-22).
 *
 * Substack has no score field, and he already rates every film on Letterboxd.
 * `scripts/sync-letterboxd.mjs` reads the profile's PUBLIC RSS feed into
 * src/data/letterboxd-ratings.json; a film review with no score of its own
 * takes the rating from there. The CMS score always wins (articles.ts).
 *
 * Remakes share a name (Beauty and the Beast, 1991 and 2026), and a wrong
 * score is worse than none, so a rating is matched in this order:
 *   1. The Letterboxd entry links to the article (/intel/<slug>). Exact.
 *   2. The headline opens with the film's whole name and states its year:
 *      "Beauty and the Beast (1991) Review".
 *   3. The headline opens with the name, the article came out in the film's
 *      year or the next, and he has rated only ONE film of that name.
 * Anything else shows no score. A rating linked to one article is never given
 * to another. Plain node imports this: no JSON, no Astro.
 */
export interface FilmRating {
  title: string;
  year: number;
  /** The film's fixed TMDB number: two films can share a name and a year. */
  tmdb?: string;
  /** Stars out of five, halves allowed. */
  rating: number;
  link: string;
  /** The /intel slug his Letterboxd entry links to, when it links to one. */
  article?: string;
}

const words = (s: unknown) =>
  String(s ?? '').normalize('NFKC').toLowerCase().replace(/['’]/g, '').replace(/&/g, ' and ').split(/[^\p{L}\p{N}]+/u).filter(Boolean).join(' ');

const decode = (s: string) =>
  s.replace(/<!\[CDATA\[|\]\]>/g, '')
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')
    .trim();

const articleLink = (item: string) => {
  const slug = item.match(/beunconventionalhq\.com\/intel\/([a-z0-9-]+)/i)?.[1];
  return slug ? { article: slug.toLowerCase() } : {};
};

/** Every rated film in the feed, newest first. Lists and unrated entries are skipped. */
export function parseLetterboxdFeed(xml: string): FilmRating[] {
  const field = (item: string, tag: string) => decode(item.match(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`))?.[1] ?? '');
  return [...String(xml).matchAll(/<item>[\s\S]*?<\/item>/g)]
    .map(([item]) => ({
      title: field(item, 'letterboxd:filmTitle'),
      year: Number(field(item, 'letterboxd:filmYear')),
      rating: Number(field(item, 'letterboxd:memberRating')),
      link: field(item, 'link'),
      ...(field(item, 'tmdb:movieId') ? { tmdb: field(item, 'tmdb:movieId') } : {}),
      ...articleLink(item),
    }))
    .filter((f) => f.title && f.year > 1880 && f.rating >= 0.5 && f.rating <= 5 && f.link.startsWith('https://letterboxd.com/'));
}

const key = (f: FilmRating) => f.tmdb ?? `${words(f.title)}|${f.year}`;
const order = (f: FilmRating) => `${words(f.title)}|${f.year}|${f.tmdb ?? ''}`;

/** The feed only reaches back so far, so a stored film is never dropped. The newest entry for a film wins. */
export function mergeRatings(stored: FilmRating[], feed: FilmRating[]): FilmRating[] {
  const all = new Map(stored.map((f) => [key(f), f]));
  for (const f of [...feed].reverse()) {
    /* A rewatch logged without the link keeps the article it had. */
    const article = f.article ?? all.get(key(f))?.article;
    all.set(key(f), article ? { ...f, article } : f);
  }
  return [...all.values()].sort((a, b) => order(a).localeCompare(order(b), 'en'));
}

/** The score for an article, or null. */
export function letterboxdScore(
  article: { slug?: string; title: string; isoDate: string; category?: string; contentType?: string },
  ratings: FilmRating[],
): { value: number; best: number } | null {
  if (article.contentType !== 'Review') return null;
  const score = (f: FilmRating) => ({ value: f.rating, best: 5 });

  const linked = ratings.filter((f) => f.article && f.article === article.slug);
  if (linked.length) return linked.length === 1 ? score(linked[0]) : null;
  if (article.category !== 'Film') return null;

  /* The name the headline opens with: up to a bar or a dash, or up to a colon
     followed by a space, with a closing "Review" and a "(1991)" taken off. */
  const lead = String(article.title).split(/\s+[|–—-]\s+/)[0];
  const stated = Number(lead.match(/\((\d{4})\)/)?.[1] ?? 0);
  const parts = lead.replace(/\(\d{4}\)/, ' ').split(/:\s+/);
  const names = parts.map((_, i) => words(parts.slice(0, i + 1).join(' ')).replace(/ (?:movie |film )?review$/, ''));
  /* The longest name wins: "Dune: Part Three" is never read as "Dune". */
  const name = names.reverse().find((n) => ratings.some((f) => words(f.title) === n));
  if (!name) return null;

  const published = Number(String(article.isoDate).slice(0, 4));
  const versions = ratings.filter((f) => words(f.title) === name);
  const fits = stated
    ? versions.filter((f) => f.year === stated)
    : versions.length === 1
      ? versions.filter((f) => published === f.year || published === f.year + 1)
      : [];
  return fits.length === 1 && !fits[0].article ? score(fits[0]) : null;
}
