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
console.log(`redirects-unique: ${seen.size} rules, no duplicate path.`);
