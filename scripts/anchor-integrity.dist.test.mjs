/*
  CONTENT-005 (production audit 2026-12-16): every same-site link with a
  #fragment, on every built page, lands on something with that id (or a
  FeedGrid data-row). /intel linked /feed#all-videos for months after the
  row it named was removed; a source test cannot see that, the built site can.
  Runs over dist/client, after `npm run build` (part of `npm run test:dist`).
*/
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..', 'dist', 'client');
if (!fs.existsSync(root)) { console.log('anchor-integrity: no dist/client, skipped (run npm run build).'); process.exit(0); }

const pages = new Map();
(function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full);
    else if (entry.name.endsWith('.html')) {
      let route = '/' + path.relative(root, full).replace(/\\/g, '/').replace(/index\.html$/, '').replace(/\.html$/, '');
      route = route.length > 1 ? route.replace(/\/$/, '') : '/';
      pages.set(route, fs.readFileSync(full, 'utf8'));
    }
  }
})(root);

/* Fragments a page's script handles by itself, not by element id. */
const HANDLED = new Set(['', 'top', 'main', 'content', 'page-content']);
const idsOf = new Map();
const targetsOf = (html) => {
  const set = new Set();
  /* data-row: FeedGrid's rows; data-category: /featured's accordion rows,
     both opened by the page's own hash handler. */
  for (const m of html.matchAll(/\s(?:id|data-row|data-category)="([^"]+)"/g)) set.add(m[1]);
  return set;
};

const failures = [];
for (const [route, html] of pages) {
  const body = html.replace(/<script[\s\S]*?<\/script>/g, '').replace(/<template[\s\S]*?<\/template>/g, '');
  for (const m of body.matchAll(/<a\b[^>]*\shref="(\/[^"#?]*)?(?:\?[^"#]*)?#([^"]+)"/g)) {
    const target = (m[1] || route).replace(/\/$/, '') || '/';
    const frag = decodeURIComponent(m[2]);
    if (HANDLED.has(frag) || frag.includes('=') || frag.startsWith(':~:')) continue;
    const html2 = pages.get(target);
    if (!html2) continue; // an on-demand route or a redirect: not this test's business
    if (!idsOf.has(target)) idsOf.set(target, targetsOf(html2));
    if (!idsOf.get(target).has(frag)) failures.push(`${route}: ${target}#${frag}`);
  }
}

const unique = [...new Set(failures)];
if (unique.length) {
  console.error(`anchor-integrity: ${unique.length} link(s) point at a fragment the target page does not have:`);
  for (const f of unique.slice(0, 40)) console.error(`  ${f}`);
  process.exit(1);
}
console.log(`anchor-integrity: every #fragment link on ${pages.size} built pages resolves.`);
