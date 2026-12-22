/* Quick taps on a rail's arrow must never ask for a place past its ends:
   iPhone Safari goes there and stays (see src/lib/step-scroll.ts). Chrome
   clamps by itself, so a browser test here could not catch it. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

globalThis.window = { matchMedia: () => ({ matches: false }) };
const { stepScroll } = await import('../src/lib/step-scroll.ts');

const asked = [];
/* A rail that has not moved yet: every tap lands mid-flight. */
const track = { scrollWidth: 1340, clientWidth: 308, scrollLeft: 0, scrollTo: ({ left }) => asked.push(left) };
for (let i = 0; i < 10; i++) stepScroll(track, 246);
assert.deepEqual(asked.slice(0, 3), [246, 492, 738], 'quick taps add up');
assert.equal(asked.at(-1), 1032, 'and stop at the end');
for (let i = 0; i < 10; i++) stepScroll(track, -246);
assert.equal(asked.at(-1), 0, 'and at the start');
assert.ok(asked.every((x) => x >= 0 && x <= 1032), 'never past either end');

const short = { scrollWidth: 300, clientWidth: 308, scrollLeft: 0, scrollTo: ({ left }) => asked.push(left) };
stepScroll(short, 246);
assert.equal(asked.at(-1), 0, 'a rail that fits does not move');

for (const file of ['src/lib/inline-player.ts', 'src/components/FeedGrid.astro', 'src/components/SubstackGallery.astro', 'src/components/home/WatchingRail.astro']) {
  const src = readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
  assert.match(src, /stepScroll\(/, `${file}: its arrows use stepScroll`);
  /* The looping desktop rail is the one exception: it has no ends to pass. */
  const by = [...src.matchAll(/^.*\.scrollBy\(\{ left:.*$/gm)].map(([line]) => line);
  assert.ok(by.every((line) => /if \(looping\)/.test(line)), `${file}: a smooth scrollBy can park past the end on iPhone: ${by}`);
}
console.log('step-scroll: arrows never leave a rail past its ends');
