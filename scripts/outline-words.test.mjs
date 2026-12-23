/** The big outlined words are shapes, never stretched text (src/lib/outline-words.ts). */
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { HQ_PATH, TITLES_PATH, UNCONVENTIONAL_PATH } from '../src/lib/outline-words.ts';

for (const file of readdirSync('src', { recursive: true }).filter((f) => /\.(astro|tsx|svg)$/.test(f))) {
  assert.ok(!/\stextLength=/.test(readFileSync(`src/${file}`, 'utf8')), `${file}: iPhone Safari cuts off or fills text stretched with textLength; draw it as a path`);
}

/* Every letter is there, across the whole width it is drawn at. */
const xs = (d) => [...d.matchAll(/(-?\d+) -?\d+/g)].map((m) => Number(m[1]));
for (const [name, d, from, to, letters] of [
  ['UNCONVENTIONAL', UNCONVENTIONAL_PATH, 0, 2400, 14],
  ['HQ', HQ_PATH, 2452, 2792, 2],
  ['TITLES', TITLES_PATH, 0, 1030, 6],
]) {
  assert.ok(Math.min(...xs(d)) >= from && Math.min(...xs(d)) < from + 40, `${name} starts at its left edge`);
  assert.ok(Math.max(...xs(d)) <= to && Math.max(...xs(d)) > to - 40, `${name} reaches its right edge`);
  assert.ok((d.match(/M/g) ?? []).length >= letters, `${name} has all its letters`);
}
console.log('outline-words: ok');
