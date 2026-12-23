/**
 * ─── SCRIPTS WAIT BEHIND WHAT THE READER SEES ────────────────────────────────
 *
 * Every page carries about fifteen small module scripts. A browser fetches a
 * module at HIGH priority, level with the fonts and the hero art, and then
 * finds each module's own imports one round trip later, also at HIGH. On a
 * phone they compete with the first paint and none of them draws anything:
 * the first screen is server-rendered. The event page's speed score sat on
 * its 90 line (88 to 91) and failed CI about every other run.
 *
 * After the build this marks our own module scripts `fetchpriority="low"` and
 * lists their imports as low-priority `modulepreload`s at the end of the
 * body, so they load together, after the picture and the headline font.
 * Nothing about WHEN they run changes: a module is deferred either way.
 */
import path from 'node:path';

const MODULE = /<script type="module" src="(\/assets\/[^"]+\.js)"/g;
const INLINE_MODULE = /<script type="module">([\s\S]*?)<\/script>/g;
/* Static imports only: `import("./x.js")` is loaded on demand, by design. */
const IMPORT = /(?:\bfrom|\bimport)\s*"([^"]+\.js)"/g;

/**
 * @param {string} html
 * @param {(url: string) => string | null} read  a built script's source by its URL, or null
 * @returns {string}
 */
export function lowPriorityModules(html, read) {
  const own = new Set([...html.matchAll(MODULE)].map((m) => m[1]));
  const queue = [...own];
  for (const [, body] of html.matchAll(INLINE_MODULE)) {
    for (const [, url] of body.matchAll(IMPORT)) if (url.startsWith('/')) queue.push(url);
  }
  if (!queue.length) return html;

  const seen = new Set();
  while (queue.length) {
    const url = /** @type {string} */ (queue.pop());
    if (seen.has(url)) continue;
    const source = read(url);
    if (source === null) continue;
    seen.add(url);
    for (const [, dep] of source.matchAll(IMPORT)) {
      queue.push(dep.startsWith('/') ? dep : path.posix.join(path.posix.dirname(url), dep));
    }
  }
  const links = [...seen].filter((url) => !own.has(url)).sort()
    .map((url) => `<link rel="modulepreload" fetchpriority="low" href="${url}">`).join('');
  const end = html.lastIndexOf('</body>');
  const out = links && end >= 0 ? html.slice(0, end) + links + html.slice(end) : html;
  return out.replace(MODULE, '<script type="module" fetchpriority="low" src="$1"');
}
