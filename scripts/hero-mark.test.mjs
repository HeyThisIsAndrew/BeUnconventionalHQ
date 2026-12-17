/**
 * The /feed hero's mark cascade (src/lib/hero-mark.ts), shared by the server
 * render and the client swap. Regression: Michael via /feed?play showed the
 * house mark under EXPLORE UNIVERSAL PICTURES (2026-12-17).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pickHeroMark, HOUSE_LABEL } from '../src/lib/hero-mark.ts';

test('an FYC studio the hub decided wins over a hub with no logo (Michael / Universal)', () => {
  const m = pickHeroMark({ fycSrc: '/logos/fyc/universal.svg', fycLabel: 'UNIVERSAL PICTURES', hubSrc: '', hubLabel: 'Universal Pictures' });
  assert.deepEqual(m, { src: '/logos/fyc/universal.svg', label: 'Universal Pictures', isHouse: false });
});

test('an editor override beats everything, and the label follows the mark', () => {
  const m = pickHeroMark({ overrideSrc: '/o.png', overrideLabel: 'Ketchup', fycSrc: '/f.svg', fycLabel: 'X', hubSrc: '/h.png', hubLabel: 'Hub' });
  assert.deepEqual(m, { src: '/o.png', label: 'Ketchup', isHouse: false });
});

test('a house piece never takes a hub mark, and an empty cascade is the house', () => {
  assert.deepEqual(pickHeroMark({ hubSrc: '/h.png', hubLabel: 'Marvel', house: true }), { src: '', label: HOUSE_LABEL, isHouse: true });
  assert.deepEqual(pickHeroMark({}), { src: '', label: HOUSE_LABEL, isHouse: true });
});

test('a hub mark with its own name; a mixed-case FYC label is kept as written', () => {
  assert.equal(pickHeroMark({ hubSrc: '/h.png', hubLabel: 'DC Comics' }).label, 'DC Comics');
  assert.equal(pickHeroMark({ fycSrc: '/a24.svg', fycLabel: 'A24' }).label, 'A24');
});

test('server render, client swap and cards all go through the one cascade', () => {
  const hero = readFileSync(new URL('../src/components/FeedSpotlightHero.astro', import.meta.url), 'utf8');
  const card = readFileSync(new URL('../src/components/ContentCard.astro', import.meta.url), 'utf8');
  assert.equal((hero.match(/pickHeroMark\(\{/g) || []).length, 2, 'server and client each call pickHeroMark');
  assert.match(hero, /fycSrc: card\.getAttribute\('data-fyc-logo'\)/);
  assert.match(card, /'data-fyc-logo': fycHeroLogo/);
  assert.doesNotMatch(hero, /\(brandLogo && parsedBrand\.title\)/, 'the old client-only label cascade is gone');
});
