/**
 * The branded Instagram card (src/lib/instagram-card.ts,
 * scripts/sync-instagram-images.mjs). Offline.
 *
 *   1. A card is only offered while it still matches its story: an edited
 *      headline or kind, or a new picture, retires it (Instagram falls back
 *      to the plain picture until the sync draws the new one).
 *   2. Every card the manifest names is on disk, 1080x1350, and named by its
 *      own signature; nothing on disk is unnamed (the sync prunes).
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync, readdirSync } from 'node:fs';
import sharp from 'sharp';
import {
  cardSignature, instagramCardUrl, headlineOf, sectionOf,
  INSTAGRAM_CARD_WIDTH, INSTAGRAM_CARD_HEIGHT, INSTAGRAM_CARD_PUBLIC_PATH,
} from '../src/lib/instagram-card.ts';
import { plannedCards } from './sync-instagram-images.mjs';

const SITE = 'https://beunconventionalhq.com';
const story = { guid: `${SITE}/intel/coyote`, title: 'Coyote vs. Acme | Looking Back', categories: ['Review', 'Film'] };
const picture = '/dispatch/images/ccfa9d6fe8e62f50.jpg';
const cardFor = (s, pic) => {
  const sig = cardSignature(s, pic);
  return { src: `${INSTAGRAM_CARD_PUBLIC_PATH}/${sig}.jpg`, width: 1080, height: 1350, sig };
};

test('the section is the only word a card may carry', () => {
  for (const [categories, word] of [[['Announcement', 'Film'], 'FILM'], [['Video', 'TV'], 'TV'], [['Review', 'Games'], 'GAMES'], [['Event', 'Events'], 'EVENTS'], [['News'], ''], [['Video'], ''], [undefined, '']]) {
    assert.equal(sectionOf(categories), word);
  }
});

test('headline', () => {
  assert.deepEqual(headlineOf('Coyote vs. Acme | Looking Back Was It Worth The Drama?'), { main: 'Coyote vs. Acme', sub: 'Looking Back Was It Worth The Drama?' });
  assert.deepEqual(headlineOf('Spider-Man: Beyond the Spider-Verse'), { main: 'Spider-Man: Beyond the Spider-Verse', sub: '' });
  assert.deepEqual(headlineOf('A|B'), { main: 'A|B', sub: '' }, 'only the spaced separator splits');
});

test('a current card is offered as an absolute URL', () => {
  const manifest = { [story.guid]: cardFor(story, picture) };
  assert.equal(instagramCardUrl(story, picture, manifest, SITE), `${SITE}${manifest[story.guid].src}`);
});

test('a stale card is never offered: edited headline, moved section, new picture, no picture, wrong size', () => {
  const manifest = { [story.guid]: cardFor(story, picture) };
  assert.equal(instagramCardUrl({ ...story, title: 'Coyote vs. Acme | Revisited' }, picture, manifest, SITE), null);
  assert.equal(instagramCardUrl({ ...story, categories: ['Review', 'TV'] }, picture, manifest, SITE), null);
  assert.equal(instagramCardUrl(story, '/dispatch/images/other.jpg', manifest, SITE), null);
  assert.equal(instagramCardUrl(story, null, manifest, SITE), null);
  assert.equal(instagramCardUrl(story, picture, {}, SITE), null);
  assert.equal(instagramCardUrl(story, picture, { [story.guid]: { ...manifest[story.guid], width: 1200 } }, SITE), null);
});

test('the card carries the crown and the section, no kind label and no typed name', async () => {
  const { instagramCardHtml } = await import('./instagram-image.mjs');
  for (const categories of [['Announcement', 'Film'], ['Review', 'TV']]) {
    const html = await instagramCardHtml({ ...story, categories }, 'data:,');
    assert.match(html, new RegExp(`class="section">${categories[1].toUpperCase()}<`));
    assert.match(html, /<div class="top"><img class="crown"[^>]*><span class="section"/);
    assert.doesNotMatch(html, />\s*BE UNCONVENTIONAL/);
    assert.doesNotMatch(html, /class="kicker"|ANNOUNCEMENT|>REVIEW/i);
  }
});

test('the sync plans one card per story with a composed picture', () => {
  const entries = [
    { link: story.guid, title: story.title, categories: story.categories, imageSource: 'https://src/a.jpg' },
    { link: `${SITE}/videos/x`, title: 'No picture', categories: ['Video'], imageSource: 'https://src/missing.jpg' },
    { link: `${SITE}/videos/y`, title: 'No source', categories: ['Video'], imageSource: null },
  ];
  const planned = plannedCards(entries, { 'https://src/a.jpg': { src: picture } });
  assert.equal(planned.length, 1);
  assert.equal(planned[0].guid, story.guid);
  assert.equal(planned[0].sig, cardSignature(story, picture));
});

test('every committed card is on disk, 1080x1350, named by its signature, and nothing is orphaned', async () => {
  const manifest = JSON.parse(readFileSync(new URL('../src/data/instagram-images.json', import.meta.url), 'utf8'));
  const dir = new URL(`../public${INSTAGRAM_CARD_PUBLIC_PATH}/`, import.meta.url);
  const files = new Set(readdirSync(dir).filter((f) => f.endsWith('.jpg')));
  for (const [guid, card] of Object.entries(manifest)) {
    assert.equal(card.src, `${INSTAGRAM_CARD_PUBLIC_PATH}/${card.sig}.jpg`, guid);
    const file = card.src.split('/').pop();
    assert.ok(files.delete(file), `${guid}: ${file} is missing`);
    const meta = await sharp(new URL(file, dir).pathname).metadata();
    assert.deepEqual([meta.format, meta.width, meta.height], ['jpeg', INSTAGRAM_CARD_WIDTH, INSTAGRAM_CARD_HEIGHT], file);
  }
  assert.deepEqual([...files], [], 'card files no manifest entry names');
});
