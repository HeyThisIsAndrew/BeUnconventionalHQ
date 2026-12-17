/*
  Owner brief P12 (2026-12-17): "a link check over the built site with zero
  broken links". Every same-site href on every built page must reach
  something: a built page, a file in dist/client, a rule in _redirects, or a
  route rendered on demand. Fragments are anchor-integrity's job; this one
  checks the path. A bare href="#" (a link to nowhere) fails too.
  Runs over dist/client after `npm run build` (part of `npm run test:dist`).
*/
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..', 'dist', 'client');
if (!fs.existsSync(root)) { console.log('link-integrity: no dist/client, skipped (run npm run build).'); process.exit(0); }

const pages = new Map();
const files = new Set();
(function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) { walk(full); continue; }
    const rel = '/' + path.relative(root, full).replace(/\\/g, '/');
    files.add(rel);
    if (entry.name.endsWith('.html')) {
      let route = rel.replace(/index\.html$/, '').replace(/\.html$/, '');
      route = route.length > 1 ? route.replace(/\/$/, '') : '/';
      pages.set(route, fs.readFileSync(full, 'utf8'));
    }
  }
})(root);

/* Redirect sources, exact and splat (`/foo/*`, `/:name/`). */
const redirects = [];
const rf = path.join(root, '_redirects');
if (fs.existsSync(rf)) {
  for (const line of fs.readFileSync(rf, 'utf8').split('\n')) {
    const src = line.trim().split(/\s+/)[0];
    if (!src || src.startsWith('#')) continue;
    const re = new RegExp('^' + src.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/:[a-z]+/gi, '[^/]+') + '$');
    /* The generic trailing-slash rule matches every path; it is not proof a page exists. */
    if (src === '/*/') continue;
    redirects.push(re);
  }
}

/* Rendered by the Worker on request (prerender = false), so absent from dist. */
const ON_DEMAND = [/^\/intel\/[^/]+$/, /^\/api\//, /^\/img\/yt\//, /^\/fyc$/, /^\/nlsh(\/|$)/, /^\/cdn-cgi\//, /^\/_actions\//];

function resolves(p) {
  let route = p.length > 1 ? p.replace(/\/$/, '') : '/';
  try { route = decodeURIComponent(route); } catch { /* keep raw */ }
  if (pages.has(route) || files.has(route) || files.has(route + '/index.html') || files.has(route + '.html')) return true;
  if (redirects.some((re) => re.test(p) || re.test(route))) return true;
  return ON_DEMAND.some((re) => re.test(route));
}

const failures = [];
let checked = 0;
for (const [route, html] of pages) {
  const body = html.replace(/<script[\s\S]*?<\/script>/g, '').replace(/<template[\s\S]*?<\/template>/g, '');
  for (const m of body.matchAll(/<a\b[^>]*\shref="([^"]*)"/g)) {
    const href = m[1].replace(/&amp;/g, '&');
    if (href === '#' || href === '') { failures.push(`${route}: a link to nowhere (href="${href}")`); continue; }
    let url;
    try { url = new URL(href, `https://beunconventionalhq.com${route === '/' ? '/' : route + '/'}`); } catch { continue; }
    if (url.hostname !== 'beunconventionalhq.com' && url.hostname !== 'www.beunconventionalhq.com') continue;
    if (!/^(https?:|\/)/.test(href) && !href.startsWith('.')) continue; /* mailto:, tel:, #frag */
    if (href.startsWith('#')) continue;
    checked++;
    if (!resolves(url.pathname)) failures.push(`${route}: ${url.pathname}`);
  }
}

if (failures.length) {
  const uniq = [...new Set(failures)];
  console.error(`link-integrity: ${uniq.length} broken link(s):\n  ` + uniq.slice(0, 60).join('\n  '));
  process.exit(1);
}
console.log(`link-integrity: ${checked} same-site links on ${pages.size} pages, every one resolves.`);
