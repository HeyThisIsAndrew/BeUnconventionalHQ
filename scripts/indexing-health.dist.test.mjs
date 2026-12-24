/*
  What Google reads on the built site (Search Console report, 2026-12-23).
  Runs over dist/client after `npm run build` (part of `npm run test:dist`).

  Each rule is one way a page ended up in Search Console's "not indexed" list:
   1. a sitemap address must be a built page that is indexable, names itself
      as canonical and is not a redirect (/media-kit sat in the sitemap while
      it said noindex);
   2. every indexable page is in the sitemap;
   3. our own links go straight to the page, never to an old address or a
      trailing slash (/fyc is the one deliberate exception: its 302 follows
      the season);
   4. Googlebot reads path-shaped text inside inline scripts as links. The
      page-transition script held '/category' and '/author', which are not
      pages, and Google reported both as 404 on every crawl;
   5. the old copy on pages.dev says noindex, and there is NO such rule for
      workers.dev, which shares its cache with the real site.
*/
import fs from 'node:fs';
import path from 'node:path';

const repo = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const root = path.join(repo, 'dist', 'client');
if (!fs.existsSync(root)) { console.log('indexing-health: no dist/client, skipped (run npm run build).'); process.exit(0); }
const SITE = 'https://beunconventionalhq.com';

const pages = new Map();
const files = new Set();
(function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) { walk(full); continue; }
    const rel = '/' + path.relative(root, full).replace(/\\/g, '/');
    files.add(rel);
    if (!rel.endsWith('.html')) continue;
    const route = rel.replace(/\/index\.html$/, '').replace(/\.html$/, '') || '/';
    pages.set(route, fs.readFileSync(full, 'utf8'));
  }
})(root);

const rules = fs.readFileSync(path.join(root, '_redirects'), 'utf8').split('\n')
  .map((l) => l.trim()).filter((l) => l && !l.startsWith('#')).map((l) => l.split(/\s+/)[0]);
const redirected = new Set(rules.filter((r) => !/[*:]/.test(r)));
const robots = (html) => (html.match(/<meta\s+name="robots"\s+content="([^"]*)"/) ?? [])[1] ?? '';
const canonical = (html) => (html.match(/<link\s+rel="canonical"\s+href="([^"]*)"/) ?? [])[1] ?? '';
const problems = new Map();
const report = (what, where) => problems.set(what, [...(problems.get(what) ?? []), where]);

/* 1 and 2: the sitemap and the pages agree. */
const listed = new Set();
for (const name of files) {
  if (!/^\/sitemap-\d+\.xml$/.test(name)) continue;
  for (const [, loc] of fs.readFileSync(path.join(root, name), 'utf8').matchAll(/<loc>([^<]*)<\/loc>/g)) {
    const route = loc.replace(SITE, '') || '/';
    listed.add(route);
    const html = pages.get(route);
    if (redirected.has(route)) report(`sitemap lists a redirect: ${route}`, name);
    else if (!html) report(`sitemap lists an address with no page: ${route}`, name);
    else if (/noindex/.test(robots(html))) report(`sitemap lists a noindex page: ${route}`, name);
    else if ((canonical(html).replace(SITE, '') || '/') !== route) report(`sitemap page names another canonical: ${route} -> ${canonical(html)}`, name);
  }
}
if (!listed.size) report('no sitemap addresses found', 'sitemap');
for (const [route, html] of pages) {
  if (!/noindex/.test(robots(html)) && !listed.has(route)) report(`indexable page missing from the sitemap: ${route}`, route);
}

/* 3 and 4: links, and path-shaped text in inline scripts. */
const FOLLOWS_THE_SEASON = new Set(['/fyc']);
/* Answered by the Worker or the edge, so absent from dist. */
const ON_DEMAND = [/^\/api\//, /^\/img\/yt\//, /^\/nlsh(\/|$)/, /^\/cdn-cgi\//, /^\/_actions\//];
const isPage = (p) => pages.has(p) || files.has(p) || FOLLOWS_THE_SEASON.has(p) || ON_DEMAND.some((re) => re.test(p));
let links = 0;
for (const [route, html] of pages) {
  const body = html.replace(/<script[\s\S]*?<\/script>/g, '');
  for (const [, raw] of body.matchAll(/<a\b[^>]*\shref="([^"]*)"/g)) {
    const href = raw.replace(/&amp;/g, '&').replace(SITE, '') || '/';
    if (!/^\/(?!\/)/.test(href)) continue;
    links += 1;
    const p = href.split(/[?#]/)[0];
    if (FOLLOWS_THE_SEASON.has(p)) continue;
    if (p !== '/' && p.endsWith('/')) report(`link with a trailing slash (one redirect): ${p}`, route);
    else if (redirected.has(p)) report(`link to an old address (one redirect): ${p}`, route);
  }
  for (const [, attrs, code] of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)) {
    if (/type="application\/(ld\+)?json"/.test(attrs)) continue;
    for (const [, , p] of code.matchAll(/(["'`])(\/[a-z][a-z0-9-]*(?:\/[a-z0-9-]+)*)\1/g)) {
      if (!isPage(p)) report(`inline script holds a path that is not a page (Google crawls it): ${p}`, route);
    }
  }
}

/* 5: the copies. */
const headers = fs.readFileSync(path.join(root, '_headers'), 'utf8');
if (!/^https:\/\/\S*\.pages\.dev\/\*[ \t]*\n[ \t]+X-Robots-Tag: noindex/m.test(headers)) report('_headers does not mark the pages.dev copy noindex', '_headers');
if (/^https?:\S*workers\.dev/m.test(headers)) report('_headers has a workers.dev rule, which leaks onto the real domain through the shared cache', '_headers');

if (problems.size) {
  console.error(`indexing-health: ${problems.size} problem(s):`);
  for (const [what, where] of problems) console.error(`  ${what}  [${where.length} place(s), e.g. ${where[0]}]`);
  process.exit(1);
}
console.log(`indexing-health: ${listed.size} sitemap pages all indexable and self-canonical, ${links} links go straight to their page, no phantom paths in scripts, pages.dev noindex, no workers.dev rule.`);
