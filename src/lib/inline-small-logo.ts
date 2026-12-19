/**
 * Small studio marks as data URIs (owner brief P12, 2026-12-17).
 *
 * PageSpeed logged /logos/fyc/a24.svg timing out on the homepage: a 1.1KB
 * lazy image fetched late in a throttled load. A mark that small costs more
 * as a request than as bytes in the page, so an SVG under INLINE_MAX is
 * written into the src as a data URI (img-src allows data:). Larger marks
 * stay files and stay lazy. Only for an <img>: the SVG is not put in the DOM,
 * so its ids and styles cannot collide with the page's.
 *
 * Vite build-time glob, so this module is for .astro frontmatter, not for
 * the plain-node test runner.
 */
const RAW = import.meta.glob('/public/logos/fyc/*.svg', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;

export const INLINE_MAX = 2048;

const INLINE = new Map<string, string>();
for (const [file, svg] of Object.entries(RAW)) {
  if (typeof svg === 'string' && svg.length <= INLINE_MAX) {
    INLINE.set(file.replace(/^\/public/, ''), `data:image/svg+xml,${encodeURIComponent(svg.trim())}`);
  }
}

/** The data URI for a small mark at `src`, else `src` unchanged. */
export function inlineSmallLogo(src: string): string {
  return INLINE.get(src) ?? src;
}
