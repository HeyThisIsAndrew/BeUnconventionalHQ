// Metadata tags are Baseline A in every typography prototype (owner,
// 2026-12-15). Prototype E once set the event hero tags, card format chips,
// hub badges and FYC meta line in JetBrains Mono; the owner wants the
// production Inter plates everywhere. Every public/design-lab/typo-*.css is
// checked, so a new prototype cannot bring a restyled tag back.
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import assert from 'node:assert/strict';

const LAB_DIR = 'public/design-lab';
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

const files = readdirSync(LAB_DIR).filter((f) => /^typo-.*\.css$/.test(f));
assert.ok(files.length > 0, 'expected at least one typo-*.css prototype');

let failures = [];
for (const file of files) {
  const css = readFileSync(join(LAB_DIR, file), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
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

assert.deepEqual(failures, [], `metadata tags must stay Baseline A:\n${failures.join('\n')}`);
console.log(`typo-lab-baseline-tags: ${files.length} prototype stylesheet(s) leave every metadata tag on Baseline A`);
