// THE SITE'S CLOSE X (owner's standing rule, 2026-12-13; CLAUDE.md hard rule 14).
// Every <dialog> in src closes with a bare × that is never autofocused (a
// dialog's automatic first focus paints a keyboard ring round it: the
// "square" the owner kept seeing on iPhone) and that turns a quarter turn
// to red on tap (`.is-turning`, src/lib/close-x.ts) before the dialog goes.
// Run: node scripts/close-x.test.mjs
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const ROOT = new URL('..', import.meta.url).pathname;
const walk = (dir) =>
  readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
const files = walk(join(ROOT, 'src'));
const css = files.filter((f) => f.endsWith('.css')).map((f) => readFileSync(f, 'utf8')).join('\n');
const stripComments = (s) => s.replace(/\{\/\*[\s\S]*?\*\/\}/g, '').replace(/<!--[\s\S]*?-->/g, '');

let checked = 0;
for (const f of files.filter((p) => p.endsWith('.astro'))) {
  const src = readFileSync(f, 'utf8');
  const markup = stripComments(src);
  if (!/<dialog[\s>]/.test(markup)) continue;
  const rel = relative(ROOT, f);
  const xs = [...markup.matchAll(/<button\b([^>]*aria-label="Close[^"]*"[^>]*)>([\s\S]*?)<\/button>/g)];
  assert.ok(xs.length, `${rel}: a dialog with no close X`);
  for (const [, attrs, inner] of xs) {
    assert.doesNotMatch(attrs, /\bautofocus\b/, `${rel}: the X is autofocused (it opens wearing a focus ring)`);
    assert.match(inner, /×|&times;|&#215;/, `${rel}: the X is not the bare × glyph`);
    assert.doesNotMatch(inner, /<svg/, `${rel}: the X is an icon, not the × glyph`);
  }
  /* The turn may live in the script the component imports. */
  const libs = [...src.matchAll(/from '[./]*\/lib\/([\w-]+)(?:\.ts)?'/g)]
    .map(([, name]) => readFileSync(join(ROOT, `src/lib/${name}.ts`), 'utf8')).join('\n');
  assert.ok(/is-turning/.test(src) || /turnThenClose\(/.test(src + libs), `${rel}: the X does not turn on tap`);
  const turns = /\.is-turning[^{]*\{[^}]*rotate\(90deg\)/.test(src + css);
  assert.ok(turns, `${rel}: no .is-turning rule with a quarter turn`);
  checked++;
}

const helper = readFileSync(join(ROOT, 'src/lib/close-x.ts'), 'utf8');
assert.match(helper, /X_TURN_MS = 300/, 'the turn lasts as long as the newsletter X turn');
assert.match(helper, /prefers-reduced-motion/, 'reduced motion closes at once');

const tracker = readFileSync(join(ROOT, 'src/components/fyc/FycSeasonTracker.astro'), 'utf8');
const xRule = tracker.match(/\.fyc-timeline__close \{[^}]*\}/)?.[0] ?? '';
assert.match(xRule, /border: none/, 'FYC timeline X: no border');
assert.match(xRule, /background: none/, 'FYC timeline X: no background');
assert.match(tracker, /dialog\.focus\(/, 'FYC timeline: the dialog takes first focus, not the X');

console.log(`close-x: ${checked} dialogs checked, every X is bare, never autofocused and turns on tap`);
