// NO `viewport-fit=cover` ON THE SITE (CLAUDE.md hard rule 15).
//
// With cover, iPhone Safari in landscape exposes the notch inset (~62px) to
// the page, and YouTube's cross-origin inline iframe then paints shifted right
// with a black strip down its left edge. Confirmed on a physical iPhone on
// 2026-12-14 with the /lab/player-test matrix (scripts/ios-player-investigation.md):
// every configuration WITH cover failed, the same configurations WITHOUT it
// passed. It had arrived silently once already (PR #299 added it for one
// Instagram overlay), so this guards every page, not just Layout.
//
// The lab pages are exempt on purpose: /lab/player-test keeps cover as the
// control that reproduces the bug.
//
// Run: node scripts/viewport-fit.test.mjs
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const ROOT = new URL('..', import.meta.url).pathname;
const stripComments = (s) =>
  s
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '');

const walk = (dir) =>
  readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    return statSync(full).isDirectory() ? walk(full) : [full];
  });

// 1. Layout's default viewport, which every <Layout> page renders.
const layout = readFileSync(join(ROOT, 'src/layouts/Layout.astro'), 'utf8');
const def = layout.match(/^\s*viewport\s*=\s*'([^']*)'/m);
assert.ok(def, 'Layout.astro: expected a default `viewport` prop');
assert.ok(!/viewport-fit/.test(def[1]), `Layout.astro: the default viewport must not set viewport-fit ("${def[1]}")`);
assert.match(def[1], /width=device-width/, 'Layout.astro: default viewport keeps width=device-width');
assert.doesNotMatch(def[1], /user-scalable=no|maximum-scale/, 'Layout.astro: the page stays zoomable');
assert.match(stripComments(layout), /<meta name="viewport" content=\{viewport\} \/>/, 'Layout.astro: the meta renders the prop');

// 2. No page, component or layout outside the lab asks for cover.
const offenders = walk(join(ROOT, 'src'))
  .filter((f) => /\.(astro|ts|tsx|js|mjs|html)$/.test(f))
  .filter((f) => !relative(ROOT, f).startsWith('src/dev-routes/lab/'))
  .filter((f) => /viewport-fit\s*=\s*cover/.test(stripComments(readFileSync(f, 'utf8'))))
  .map((f) => relative(ROOT, f));
assert.deepEqual(offenders, [], `viewport-fit=cover outside the lab: ${offenders.join(', ')}`);

// 3. The lab control still reproduces the bug, so the iPhone gate stays meaningful.
const lab = readFileSync(join(ROOT, 'src/dev-routes/lab/_player-test-configs.ts'), 'utf8');
assert.match(lab, /viewport-fit=cover/, 'the lab keeps a cover configuration as the control');

console.log('viewport-fit: no page outside the lab sets viewport-fit=cover; Layout default verified');
