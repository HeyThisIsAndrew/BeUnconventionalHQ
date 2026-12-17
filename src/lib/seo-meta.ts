/**
 * Search-result lengths for every page's <title> and meta description, and
 * the social image a page with no art of its own borrows from its lead item.
 *
 * ─── WHY THE LIMITS LIVE IN CODE, NOT IN A REVIEW CHECKLIST ──────────────
 * A Search Console / SEO audit (2026-12) found 18 titles over 60 characters
 * (the Suicide Squad piece at 102), 43 descriptions under 70 (the A24 hub at
 * 24) and 48 pages sharing the default /og-image.png. Article titles and
 * subtitles are the author's Substack copy and arrive by automated sync, so a
 * rule that depends on someone remembering to write a short version fails on
 * the next post. These helpers make the LENGTH a property of the code; the
 * hand-written short titles in src/data/seo-overrides.json only improve the
 * wording of the ones the rule would otherwise have to cut.
 *
 * Plain node imports this file (scripts/seo-meta.test.mjs), so it imports
 * nothing that statically pulls in videos.json.
 */

/** Google shows roughly 60 characters of a title before truncating it. */
export const TITLE_MAX = 60;
/** Google ignores very short descriptions and truncates around 155-160. */
export const DESCRIPTION_MIN = 120;
export const DESCRIPTION_MAX = 155;

const squash = (s: unknown): string => String(s ?? '').replace(/\s+/g, ' ').trim();

/** Cut at a word boundary to at most `max` characters, ending in an ellipsis. */
function wordTrim(text: string, max: number): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max - 1);
  const space = cut.lastIndexOf(' ');
  return `${(space > max / 2 ? cut.slice(0, space) : cut).replace(/[\s,;:|.\-]+$/, '')}…`;
}

/**
 * A title name that fits TITLE_MAX on its own (no brand suffix). Long
 * headlines are usually "Subject | Angle" or "Subject: Angle", and the
 * subject alone is a better search title than an angle cut mid-phrase, so a
 * separator is tried first; a word-boundary cut is the last resort.
 */
export function fitTitleName(name: unknown, max = TITLE_MAX): string {
  const text = squash(name);
  if (text.length <= max) return text;
  for (const sep of [' | ', ': ', ' – ', ' - ']) {
    const at = text.lastIndexOf(sep, max);
    if (at >= 12) return text.slice(0, at).trim();
  }
  return wordTrim(text, max);
}

/**
 * The full <title>: "Name | Brand" when that fits, else the name alone
 * (fitted). A long headline is worth more in the 60 characters than the brand,
 * which Google shows beside the result anyway.
 */
export function composeTitle(name: unknown, brand: string, pageNumber?: number): string {
  const suffix = pageNumber && pageNumber > 1 ? ` - Page ${pageNumber}` : '';
  const core = `${squash(name)}${suffix}`;
  const full = `${core} | ${brand}`;
  if (full.length <= TITLE_MAX) return full;
  return fitTitleName(core);
}

/**
 * An /intel/ article's <title>: ALWAYS "Name | Brand" (owner's call,
 * 2026-12-11). composeTitle() drops the brand past 60 characters; article
 * pages keep it so every story is attributed in search results, accepting
 * that Google may truncate the tail on a long one. The NAME is still fitted
 * (a hand-written override from seo-overrides.json is used verbatim), so a
 * 100-character Substack headline never becomes the title.
 */
export function articleTitle(name: unknown, brand: string, override?: string): string {
  const core = override ? squash(override) : fitTitleName(name);
  return `${core} | ${brand}`;
}

/**
 * Fit a description into DESCRIPTION_MIN..DESCRIPTION_MAX.
 *
 * Too long: end at the last full sentence that still clears the floor, else
 * at a word boundary with an ellipsis. Too short: append the longest of
 * `tails` that fits, the same all-or-nothing rule buildEventDescription()
 * uses, because a truthful short sentence beats one that stops mid-clause.
 */
export function fitDescription(text: unknown, tails: string[] = []): string {
  let out = squash(text);
  if (out.length > DESCRIPTION_MAX) {
    const window = out.slice(0, DESCRIPTION_MAX);
    const lastStop = Math.max(window.lastIndexOf('. '), window.lastIndexOf('? '), window.lastIndexOf('! '));
    out = lastStop + 1 >= DESCRIPTION_MIN ? window.slice(0, lastStop + 1) : wordTrim(out, DESCRIPTION_MAX);
  }
  if (out.length < DESCRIPTION_MIN) {
    const sep = out && !/[.!?…]$/.test(out) ? '. ' : ' ';
    const fits = tails
      .map((tail) => squash(tail))
      .filter(Boolean)
      .sort((a, b) => b.length - a.length)
      .find((tail) => (out + sep + tail).length <= DESCRIPTION_MAX);
    if (fits) out = out ? out + sep + fits : fits;
  }
  return out;
}

/**
 * An article's description, in the author's own words: the Substack
 * subtitle when it is already the right length, else the opening paragraph
 * (`preview[0]`, which is what the article itself leads with), else the
 * subtitle followed by as much of the opening as fits. Never rewritten copy.
 */
export function articleDescription(article: { excerpt?: unknown; preview?: unknown }, tails: string[] = []): string {
  const subtitle = squash(article?.excerpt);
  const paragraphs = Array.isArray(article?.preview) ? article.preview.map(squash).filter(Boolean) : [];
  const inRange = (s: string) => s.length >= DESCRIPTION_MIN && s.length <= DESCRIPTION_MAX;

  if (inRange(subtitle)) return subtitle;
  const lede = paragraphs.find((p) => p !== subtitle) ?? '';
  if (inRange(lede)) return lede;

  const joined = [subtitle, lede]
    .filter(Boolean)
    .map((s) => (/[.!?…]$/.test(s) ? s : `${s}.`))
    .join(' ');
  return fitDescription(joined || subtitle, tails);
}

/**
 * The social image for a listing page: its lead item's own art. Feed items
 * carry an absolute `image` (Substack CDN for articles, YouTube for videos).
 * Returns undefined when there is nothing, so Layout falls back to the
 * site default rather than emitting an empty og:image.
 */
export function ogImageFromItems(items: Array<{ image?: unknown; thumbnailUrl?: unknown }> | undefined): string | undefined {
  for (const item of items ?? []) {
    const src = squash(item?.image || item?.thumbnailUrl);
    if (/^https:\/\//.test(src)) return src;
  }
  return undefined;
}

/**
 * A schema.org BreadcrumbList from a trail of { name, path } (SEO-004,
 * 2026-12-17). Paths are resolved against the site origin, so every `item`
 * is absolute, which is what Search Console expects. The last crumb is the
 * page itself. Returns null for a trail of fewer than two crumbs: a list
 * with only Home in it says nothing.
 */
export function breadcrumbSchema(trail: Array<{ name: unknown; path: string }>, origin: string): Record<string, unknown> | null {
  const crumbs = (trail ?? []).filter((c) => c && String(c.name ?? '').trim() && typeof c.path === 'string');
  if (crumbs.length < 2) return null;
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: crumbs.map((crumb, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: String(crumb.name).trim(),
      item: new URL(crumb.path, origin).toString(),
    })),
  };
}

/** A JSON-LD payload safe to drop into a <script> (no "</script>" breakout). */
export function jsonLd(value: unknown): string {
  return JSON.stringify(value).replace(/</g, '\\u003c');
}
