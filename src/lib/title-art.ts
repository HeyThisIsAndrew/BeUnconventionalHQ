/**
 * ─── WHAT MAY STAND FOR A TITLE ─────────────────────────────────────────────
 *
 * Pure (no JSON or Astro imports), so scripts/title-art.test.mjs can hold the
 * rule to the real data under plain `node`.
 *
 * In order:
 *   1. `art` on the title's record in src/data/title-registry.json: official
 *      key art, or a picture the editor chose. Editorial, never synced over.
 *   2. The newest article or long video whose headline names THIS title and
 *      no other one. A comparison ("Dune: Part Three vs. Avengers: Doomsday")
 *      is drawn with both films in it, so it can stand for neither.
 *      A headline that OPENS on the title comes before one that only mentions
 *      it (a preview of The Game Awards once stood for GTA VI), and an
 *      article's picture before a video's cover, which has the channel's own
 *      words set across it.
 *   3. Nothing: the caller sets the title's name in type.
 *
 * A Short is never step 2. Its cover is a vertical frame of the presenter,
 * padded out to 16:9, which is a picture of the channel and not of the film.
 */

export type TitleArtKind = 'official-key-art' | 'official-still' | 'official-logo' | 'article-art';

/** The registry's editorial `art` (and `logo`) field. */
export interface RegistryArt {
  src: string;
  credit: string;
  kind: TitleArtKind;
}

export interface NamedTitle {
  slug: string;
  title: string;
  match?: RegExp;
  aliases?: string[];
}

export interface ArtCandidate {
  title: string;
  thumbnail?: string;
  isoDate?: string;
  isShort?: boolean;
  contentType?: string;
}

const words = (raw: string) =>
  raw.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').trim();

/** Does this headline name this title? */
export function headlineNames(headline: string, def: NamedTitle): boolean {
  if (def.match) return new RegExp(def.match.source, def.match.flags.replace(/[gy]/g, '')).test(headline);
  const text = ` ${words(headline)} `;
  const name = words(def.title);
  /* A one-word title with no pattern of its own ("Michael") is also just a
     word, so it only counts where a headline opens on it. */
  if (name && (name.includes(' ') ? text.includes(` ${name} `) : text.startsWith(` ${name} `))) return true;
  return (def.aliases ?? []).some((alias) => {
    const a = words(alias);
    return a.includes(' ') && text.includes(` ${a} `);
  });
}

/** Every title a headline names, by slug. */
export function titlesNamedIn(headline: string, catalog: readonly NamedTitle[]): string[] {
  return catalog.filter((def) => headlineNames(headline, def)).map((def) => def.slug);
}

/** "X vs. Y" against anything, whether or not Y has a page here. The title's
    own name is lifted out first, so Coyote vs. Acme is not a comparison. */
function isComparison(headline: string, def: NamedTitle): boolean {
  const rest = def.match ? headline.replace(new RegExp(def.match.source, 'gi'), ' ') : headline;
  return /\b(vs\.?|versus)(?=\s)/i.test(rest);
}

const opensOn = (headline: string, def: NamedTitle): boolean => {
  const at = def.match ? headline.search(new RegExp(def.match.source, 'i')) : -1;
  return at === 0 || `${words(headline)} `.startsWith(`${words(def.title)} `);
};

/** Whether this piece's own picture may stand for this title. */
export function mayStandFor(piece: ArtCandidate, def: NamedTitle, catalog: readonly NamedTitle[]): boolean {
  if (!piece.thumbnail || piece.isShort || piece.contentType === 'short') return false;
  const named = titlesNamedIn(piece.title, catalog);
  return named.length === 1 && named[0] === def.slug && !isComparison(piece.title, def);
}

/** Step 2: the piece whose picture is of this title alone, or null. */
export function pickArtPiece<T extends ArtCandidate>(
  pieces: readonly T[],
  def: NamedTitle,
  catalog: readonly NamedTitle[],
): T | null {
  const rank = (p: T) => (opensOn(p.title, def) ? 0 : 2) + (p.contentType === 'article' ? 0 : 1);
  const time = (p: T) => Date.parse(p.isoDate ?? '') || 0;
  return (
    pieces
      .filter((p) => mayStandFor(p, def, catalog))
      .sort((a, b) => rank(a) - rank(b) || time(b) - time(a))[0] ?? null
  );
}
