/** Letterboxd ratings as review scores: src/lib/letterboxd.ts. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { letterboxdScore, mergeRatings, parseLetterboxdFeed } from '../src/lib/letterboxd.ts';

const film = (title, rating, year = 2026) => ({ title, year, rating, link: 'https://letterboxd.com/x/' });
const review = (title, over = {}) => ({ title, isoDate: '2026-12-21T10:00:00Z', category: 'Film', contentType: 'Review', ...over });

test('the feed: ratings read, lists and unrated entries skipped', () => {
  const item = (t, r) => `<item><link>https://letterboxd.com/beunconhq/film/x/</link><letterboxd:filmTitle>${t}</letterboxd:filmTitle><letterboxd:filmYear>2026</letterboxd:filmYear>${r ? `<letterboxd:memberRating>${r}</letterboxd:memberRating>` : ''}</item>`;
  const out = parseLetterboxdFeed(`${item('Tom &amp; Jerry&#039;s Day', '4.5')}${item('Unrated', '')}<item><link>https://letterboxd.com/beunconhq/list/dcu/</link></item>`);
  assert.deepEqual(out.map((f) => [f.title, f.rating]), [["Tom & Jerry's Day", 4.5]]);
});

test('a changed rating replaces the old one, and a film that left the feed is kept', () => {
  const out = mergeRatings([film('Hexed', 4), film('Clayface', 4.5)], [film('Hexed', 4.5), film('Hexed', 3)]);
  assert.deepEqual(out.map((f) => [f.title, f.rating]), [['Clayface', 4.5], ['Hexed', 4.5]]);
});

test('a review takes the rating of the film its headline opens with', () => {
  const all = [film('Avengers: Doomsday', 2.5), film('Hexed', 4.5), film('Clayface', 4.5), film('Coyote vs. Acme', 3)];
  const value = (t) => letterboxdScore(review(t), all)?.value;
  assert.equal(value('Avengers: Doomsday Review | Marvel Rushed Its Biggest Crossover'), 2.5);
  assert.equal(value('Hexed: How Walt Disney Animation Studios Broke Its Own Mold'), 4.5);
  assert.equal(value('Clayface Review'), 4.5);
  assert.equal(value('Coyote vs. Acme | Looking Back Was It Worth The Drama?'), 3);
});

test('no score is guessed', () => {
  const none = (a, all) => assert.equal(letterboxdScore(a, all), null, a.title);
  none(review('Dune: Part Three Review'), [film('Dune', 5, 2021)]);
  none(review('Why Hexed Works'), [film('Hexed', 4.5)]);
  none(review('Hexed Is Back'), [film('Hexed', 4.5)]);
  none(review('Hexed', { contentType: 'Analysis' }), [film('Hexed', 4.5)]);
  none(review('Lanterns', { category: 'TV' }), [film('Lanterns', 4)]);
});

test('a remake and its original are never mixed up', () => {
  const old = film('Beauty and the Beast', 5, 1991);
  const remake = film('Beauty and the Beast', 2, 2026);
  const value = (a, all) => letterboxdScore(a, all)?.value ?? null;
  const plain = review('Beauty and the Beast Review', { slug: 'batb' });
  // His Letterboxd entry links to the article: exact, whatever the years say.
  assert.equal(value(plain, [{ ...old, article: 'batb' }, remake]), 5);
  assert.equal(value(plain, [old, { ...remake, article: 'batb' }]), 2);
  // The headline states the year.
  assert.equal(value(review('Beauty and the Beast (1991) Review'), [old, remake]), 5);
  assert.equal(value(review('Beauty and the Beast (1991) Review'), [remake]), null);
  // Two rated versions and nothing to tell them apart: no score.
  assert.equal(value(plain, [old, remake]), null);
  // Only one rated: the new release, never the old one.
  assert.equal(value(plain, [remake]), 2);
  assert.equal(value(plain, [old]), null);
  // Two films with one name in one year stay two films, and neither is guessed.
  const twins = mergeRatings([], [{ ...remake, tmdb: '1' }, { ...remake, tmdb: '2', rating: 4 }]);
  assert.equal(twins.length, 2);
  assert.equal(value(review('Beauty and the Beast (2026) Review'), twins), null);
  // A rating that belongs to another article stays there.
  assert.equal(value(plain, [{ ...remake, article: 'batb-2026-review' }]), null);
});

test('the article link is read from the entry, and a rewatch without it keeps it', () => {
  const [f] = parseLetterboxdFeed('<item><link>https://letterboxd.com/x/</link><letterboxd:filmTitle>Clayface</letterboxd:filmTitle><letterboxd:filmYear>2026</letterboxd:filmYear><letterboxd:memberRating>4</letterboxd:memberRating><description><![CDATA[<a href="https://beunconventionalhq.com/intel/clayface-review">x</a>]]></description></item>');
  assert.equal(f.article, 'clayface-review');
  assert.deepEqual(mergeRatings([f], [film('Clayface', 3)]).map((x) => [x.rating, x.article]), [[3, 'clayface-review']]);
});

test('the editor comes first, then the article, then Letterboxd', () => {
  const src = readFileSync('src/lib/articles.ts', 'utf8');
  assert.match(src, /e\?\.score === false \? undefined : e\?\.score \?\? record\.score \?\? letterboxdScore\(/);
});

test('a score is never a bare number: both places name it', () => {
  const src = readFileSync(new URL('../src/pages/intel/[slug].astro', import.meta.url), 'utf8');
  const label = '<span class="article-score__label">Review score:</span>';
  assert.equal(src.split(label).length - 1, 2, 'the line above the headline and the verdict box');
});
