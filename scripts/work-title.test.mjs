/**
 * The movie/show name behind the ONE optional social hashtag
 * (src/lib/work-title.ts). Cases are real headlines and tags from the store.
 * The rule is conservative: a tag the headline does not say, a brand, an
 * event or a generic word never becomes a hashtag.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { extraHashtags, workContext, workTitleOf } from '../src/lib/work-title.ts';

const BRANDS = ['Marvel Comics', 'DC Comics', 'Netflix', 'Disney', 'Warner Bros.', 'HBO Max', 'PlayStation', 'Xbox', 'A24'];
const EVENTS = ['The Game Awards', 'L.A. Comic Con', 'San Diego Comic-Con'];
const NOT = { brands: [...BRANDS, 'BE Unconventional HQ', 'be unconventional'], events: [...EVENTS, 'Avengers: Doomsday Premiere'] };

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

const SITE = workContext({
  hubs: [{ title: 'Marvel Comics' }, { title: 'DC Comics' }, { title: 'Harry Potter', episodeGuide: {} }],
  events: [{ title: 'The Game Awards' }, { title: 'Dune: Part Three Premiere' }],
  fyc: { companies: [{ label: 'LIONSGATE', tags: ['lionsgate'] }], distributors: [], seasons: [{ titles: [{ title: 'Michael', aliases: ['Michael movie'] }] }] },
  registry: { titles: { dune: { displayTitle: 'Dune: Part Three' }, doom: { displayTitle: 'Avengers: Doomsday' }, bnd: { displayTitle: 'Spider-Man: Brand New Day' } } },
  siteName: 'BE Unconventional HQ',
  stories: [{ title: "The Odyssey Trailer Reaction! This May Be Christopher Nolan's Masterpiece!" }],
});

test('a title the site knows wins, tagged or not', () => {
  assert.equal(workTitleOf('Michael Review: I Wish I Had Seen This in IMAX', ['FYC', 'Lionsgate', 'Jaafar Jackson'], SITE), 'Michael');
  assert.equal(workTitleOf('Jaafar Jackson on 3 Years Preparing for Michael', ['Michael movie', 'Jaafar Jackson'], SITE), 'Michael');
  assert.equal(workTitleOf('Michael Giacchino Scores Again', ['Film'], SITE), null, 'some other Michael');
  assert.equal(workTitleOf('Harry Potter HBO Series: Why 2 Hours Already Beats the Movies', ['HBO Max'], SITE), 'Harry Potter', 'a hub with an episode guide is a show');
});

test('the film, not the prop: and a wider tag stays wide', () => {
  assert.equal(workTitleOf('I Sat on the Dune Throne', ['Dune throne', 'Dune Part Three'], SITE), 'Dune: Part Three');
  assert.equal(workTitleOf('2027 Is the Year of Spider-Man', ['Spider-Man', 'Spider-Man Brand New Day'], SITE), 'Spider-Man');
});

test('an untagged title the headline opens on, never a sentence, company or FYC', () => {
  assert.equal(workTitleOf('The Odyssey | FYC IMAX HQ Event Experience', ['FYC', 'IMAX'], SITE), 'The Odyssey');
  assert.equal(workTitleOf('The Accountant 2 - Movie Review | Who Asked For This?', [], SITE), 'The Accountant 2');
  assert.equal(workTitleOf('Warfare (2025) Movie Review: In 4DX', [], SITE), 'Warfare');
  for (const title of ['Why I Left | A Story', 'The Game Awards 2026 | Tickets On Sale Now', 'The State of DC Studios Under Skydance']) {
    assert.equal(workTitleOf(title, ['Skydance', 'FYC'], SITE), null, title);
  }
});

test('extras: a second title, then a name the HQ itself says; two at most', () => {
  assert.deepEqual(extraHashtags({ title: 'Dune: Part Three vs. Avengers: Doomsday', tags: ['Marvel', 'Film'] }, SITE), ['Avengers: Doomsday']);
  const odyssey = { title: 'The Odyssey in 70mm', tags: ['The Odyssey', 'Christopher Nolan', 'Matt Damon', 'Los Angeles', '70mm film'] };
  assert.deepEqual(extraHashtags(odyssey, SITE), ['Christopher Nolan'], 'another Odyssey story names them; nobody named Matt Damon');
  assert.deepEqual(extraHashtags({ title: 'Michael Review', summary: 'How Jaafar Jackson and Nia Long did it', tags: ['Jaafar Jackson', 'Michael movie', 'Nia Long', 'Movie Review'] }, SITE), ['Jaafar Jackson', 'Nia Long']);
  assert.deepEqual(extraHashtags({ title: 'A Story', tags: ['IMAX', 'Marvel Comics', 'Film'] }, SITE), []);
});
