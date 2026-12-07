/**
 * The movie/show name behind the ONE optional social hashtag
 * (src/lib/work-title.ts). Cases are real headlines and tags from the store.
 * The rule is conservative: a tag the headline does not say, a brand, an
 * event or a generic word never becomes a hashtag.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { workTitleOf } from '../src/lib/work-title.ts';

const BRANDS = ['Marvel Comics', 'DC Comics', 'Netflix', 'Disney', 'Warner Bros.', 'HBO Max', 'PlayStation', 'Xbox', 'A24'];
const EVENTS = ['The Game Awards', 'L.A. Comic Con', 'San Diego Comic Con'];
const NOT = { brands: [...BRANDS, 'BE Unconventional HQ', 'be unconventional'], events: [...EVENTS, 'AVENGERS: DOOMSDAY PREMIERE'] };

test('the work the headline leads with', () => {
  assert.equal(workTitleOf('Coyote vs. Acme | Looking Back Was It Worth The Drama?',
    ['Ketchup Entertainment', 'Coyote Vs Acme', 'Film', 'Movies', 'Review', 'Movie Review'], NOT), 'Coyote Vs Acme');
  assert.equal(workTitleOf('Godzilla Minus Zero | Review',
    ['Movie Premiere', 'Godzilla Minus Zero', 'The Chinese Theater', 'Movie', 'IMAX', 'Film', 'GKids'], NOT), 'Godzilla Minus Zero');
  assert.equal(workTitleOf('Hexed: How Walt Disney Animation Studios Broke Its Own Mold',
    ['Hexed', 'Hexed Movie Review', 'Disney', 'Walt Disney Animation Studios', 'Movie'], NOT), 'Hexed');
});

test('the subject, not a person named later in the headline', () => {
  assert.equal(workTitleOf('The Suicide Squad + How James Gunn’s Canon Confirmation Reshapes the Mature DCU',
    ['Warner Bros', 'DC Comics', 'DCU', 'DC', 'James Gunn', 'The Suicide Squad', 'HBO Max'], NOT), 'The Suicide Squad');
});

test('the longer name when two start in the same place', () => {
  assert.equal(workTitleOf('Avengers: Doomsday | When Cinematic Hype Meets Toy-Grade Merchandise',
    ['Disney', 'Marvel Studios', 'avengers doomsday', 'Avengers', 'Marvel', 'IMAX'], NOT), 'avengers doomsday');
});

test('a video tag loses its format words: the work, not "review" or "trailer"', () => {
  assert.equal(workTitleOf("Hexed Review: Disney's Best Original Story in Years?", ['Hexed review', 'disney'], NOT), 'Hexed');
  assert.equal(workTitleOf("I Can't Believe What They Did In The Avengers: Doomsday Trailer!", ['Avengers Doomsday trailer'], NOT), 'Avengers Doomsday');
  assert.equal(workTitleOf('Godzilla Minus Zero LA Premiere Reaction | More Heart Than Action?', ['Godzilla Minus Zero LA premiere'], NOT), 'Godzilla Minus Zero');
});

test('a film named like an event is still the film', () => {
  assert.equal(workTitleOf('Avengers: Doomsday | When Cinematic Hype Meets Toy-Grade Merchandise', ['avengers doomsday', 'Marvel'], NOT), 'avengers doomsday');
});

test('no brand, event, generic word or tag the headline does not say', () => {
  assert.equal(workTitleOf('Resident Alien: From SyFy Gem to Netflix Hit!',
    ['be unconventional hq', 'tv', 'streaming', 'netflix', 'Commentary'], NOT), null, 'Netflix is a brand; Resident Alien is not tagged');
  assert.equal(workTitleOf('The Game Awards 2026 | Tickets On Sale Now',
    ['Gaming', 'GTA VI', 'Events', 'The Game Awards 2026', 'Video Games'], NOT), null, 'an event is not a work, and GTA VI is not in the headline');
  assert.equal(workTitleOf('Marvel Is Back', ['Marvel'], NOT), null, 'no #Marvel');
  assert.equal(workTitleOf('A Review', [], NOT), null);
  assert.equal(workTitleOf('', ['Dune'], NOT), null);
});
