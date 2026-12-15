// Prototype E is the site's design (owner, 2026-12-15), and its metadata
// tags are Baseline A's.
//
// 1. E SHIPS ON EVERY PAGE. src/styles/typo-e.css is bundled into the three
//    page shells (Layout and the two standalone print documents) and each
//    renders <html data-typo="e">, so the design paints with the first frame
//    and without JS. It used to be opt-in through `?typo=e`, which is why
//    the preview Worker and production both showed Baseline A.
// 2. METADATA TAGS STAY BASELINE A. E once set the event hero tags, card
//    format chips, hub badges and FYC meta line in JetBrains Mono; the owner
//    wants the production Inter plates everywhere, so no typo-*.css may
//    restyle a tag class.
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import assert from 'node:assert/strict';

const failures = [];

// ── 1. E is on by default ──────────────────────────────────────────────────
const SHELLS = [
  ['src/layouts/Layout.astro', '../styles/typo-e.css'],
  ['src/pages/media-kit.astro', '../styles/typo-e.css'],
  ['src/pages/collaborations/press-kit.astro', '../../styles/typo-e.css'],
];
for (const [file, importPath] of SHELLS) {
  const src = readFileSync(file, 'utf8');
  if (!src.includes(`import '${importPath}';`)) failures.push(`${file}: does not import ${importPath}`);
  if (!/<html lang="en" data-typo="e">/.test(src)) failures.push(`${file}: <html> is not server-rendered with data-typo="e"`);
}
const boot = readFileSync('src/components/TypographyLabBoot.astro', 'utf8');
if (/createElement\('link'\)/.test(boot)) {
  failures.push('TypographyLabBoot.astro: injects a stylesheet link; E is bundled, a late link only repaints the page');
}

// ── 2. Metadata tags are Baseline A ────────────────────────────────────────
const STYLE_DIR = 'src/styles';
const TAG_CLASSES = [
  'hero-meta-tag',
  'content-card-dynamic-tags',
  'content-card-format',
  'tile-meta',
  'tile-format',
  'hub-badge-chip',
  'links-tile-badge',
  'events-latest-meta',
  'intel-feature-meta',
  'spotlight-eyebrow',
  'spotlight-detail',
  'fyc-meta',
];

const files = readdirSync(STYLE_DIR).filter((f) => /^typo-.*\.css$/.test(f));
assert.ok(files.includes('typo-e.css'), 'expected src/styles/typo-e.css');

for (const file of files) {
  const css = readFileSync(join(STYLE_DIR, file), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  // Every selector list is the text before a `{`.
  for (const m of css.matchAll(/([^{}]+)\{/g)) {
    const selector = m[1];
    for (const cls of TAG_CLASSES) {
      if (new RegExp(`\\.${cls}(?![\\w-])`).test(selector)) {
        failures.push(`${file}: restyles .${cls} in "${selector.trim().replace(/\s+/g, ' ').slice(0, 120)}"`);
      }
    }
  }
}

assert.deepEqual(failures, [], `\n${failures.join('\n')}`);
console.log(`typo-lab-baseline-tags: E ships on ${SHELLS.length} page shells; ${files.length} stylesheet(s) leave every metadata tag on Baseline A`);
