// Cloudflare refuses to deploy a _redirects file that names the same path
// twice ("Duplicate rule for path ...", code 100324), and `astro build` does
// not check. Astro appends a rule for every `redirects` entry in
// astro.config.mjs (both slash forms) after the hand-written public/_redirects,
// so a path in both places builds cleanly and fails only at upload. That
// happened on 2026-12-17 with the renamed press pages. Run over the BUILT
// file by `npm run test:dist`, after a build.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const built = path.join(root, 'dist/client/_redirects');
if (!fs.existsSync(built)) {
  console.error('redirects-unique: no dist/client/_redirects. Run the build first.');
  process.exit(1);
}
const seen = new Map();
const dupes = [];
fs.readFileSync(built, 'utf8').split('\n').forEach((line, i) => {
  const t = line.trim();
  if (!t || t.startsWith('#')) return;
  const from = t.split(/\s+/)[0];
  if (seen.has(from)) dupes.push(`${from} (lines ${seen.get(from)} and ${i + 1})`);
  else seen.set(from, i + 1);
});
if (dupes.length) {
  console.error(`redirects-unique: Cloudflare will refuse this _redirects file:\n  ${dupes.join('\n  ')}`);
  process.exit(1);
}
/* SEO-002: every built event page without an overflow page forwards its
   coverage address (both forms) to the event, ABOVE the generic slash rule. */
const lines = fs.readFileSync(built, 'utf8').split('\n').map((l) => l.trim());
// Cloudflare's edge honours file order for a static rule only ABOVE the
// first dynamic one (measured 2026-12-17), so that is the bound, not `/*/`.
const generic = lines.findIndex((l) => { const f = l.split(/\s+/)[0]; return f && !f.startsWith('#') && /[*:]/.test(f); });
const eventsDir = path.join(root, 'dist/client/events');
const missing = [];
let covered = 0;
for (const slug of fs.existsSync(eventsDir) ? fs.readdirSync(eventsDir) : []) {
  const dir = path.join(eventsDir, slug);
  if (!fs.existsSync(path.join(dir, 'index.html')) || fs.existsSync(path.join(dir, 'coverage'))) continue;
  if (slug === 'archive') continue; // /events/archive is a listing, not an event
  for (const from of [`/events/${slug}/coverage`, `/events/${slug}/coverage/`]) {
    const i = lines.findIndex((l) => l.split(/\s+/)[0] === from);
    if (i < 0 || lines[i].split(/\s+/)[1] !== `/events/${slug}` || (generic >= 0 && i > generic)) missing.push(from);
    else covered += 1;
  }
}
/* No static rule may sit below a dynamic one: on Cloudflare's edge it loses
   to it, and every Astro redirect's slash form took two hops in production. */
const late = lines.filter((l, i) => { const f = l.split(/\s+/)[0]; return i > generic && generic >= 0 && f && !f.startsWith('#') && !/[*:]/.test(f); });
if (late.length) missing.push(...late.map((l) => `static rule below a dynamic one: ${l}`));
/* Every Astro action keeps its POST: a STATIC 308 from its slash URL (the
   client always posts with the slash), above every dynamic rule. */
const actionsSrc = fs.readFileSync(path.join(root, 'src/actions/index.ts'), 'utf8');
const actionNames = [...actionsSrc.matchAll(/^\s{2}([A-Za-z0-9_]+):\s*defineAction\(/gm)].map((m) => m[1]);
if (!actionNames.length) missing.push('no actions found in src/actions/index.ts (the pattern needs updating)');
for (const name of actionNames) {
  const i = lines.findIndex((l) => l.split(/\s+/)[0] === `/_actions/${name}/`);
  if (i < 0 || lines[i].split(/\s+/)[1] !== `/_actions/${name}` || lines[i].split(/\s+/)[2] !== '308' || (generic >= 0 && i > generic)) missing.push(`/_actions/${name}/ needs a static 308 above the dynamic rules`);
}
if (missing.length) {
  console.error(`redirects-unique: problems in the built _redirects:\n  ${missing.join('\n  ')}`);
  process.exit(1);
}
console.log(`redirects-unique: ${seen.size} rules, no duplicate path; ${covered} event coverage addresses forward in one hop; ${actionNames.length} actions keep their POST (308).`);
