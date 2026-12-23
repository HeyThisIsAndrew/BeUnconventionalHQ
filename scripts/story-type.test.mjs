/**
 * ONE LABEL PER PIECE, THE SAME ON THE SITE, SOCIAL AND THE NEWSLETTER.
 *
 * Reported 2026-12-22: "2027 Is the Year of Spider-Man", tagged Editorial on
 * Substack, read NEWS on the site and ANNOUNCEMENT on Instagram.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { classifyArticle, classifyStory, coverageLabel, labelProblem, normalizeCoverageType, COVERAGE_TYPES, FORMAT_TAGS } from '../src/lib/story-type.ts';
import { getDisplayTagSlots } from '../src/lib/tags.ts';
import { articleEntry } from '../src/lib/dispatch-feed.ts';
import { contentTypeOf } from '../social-blast-worker/copy-engine.mjs';

const read = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8'));
const ARTICLES = read('../src/data/articles.json');
const TEMPLATES = read('../social-blast-worker/templates.json');
const SITE = 'https://beunconventionalhq.com';

/** What src/lib/articles.ts hands to every page and feed. */
const resolved = (a) => {
  const { type, stated } = classifyArticle(a);
  return { ...a, contentType: coverageLabel(type), coverageType: stated ? type : undefined };
};
const outward = (a) => {
  const entry = articleEntry(resolved(a), SITE);
  return { site: getDisplayTagSlots(resolved(a)).type, category: entry.categories[0], wording: contentTypeOf({ kind: 'article', categories: entry.categories }, TEMPLATES) };
};
const piece = (tags, more = {}) => ({ slug: 'x', title: 'A piece', isoDate: '2026-12-23T00:00:00Z', category: 'Film', tags, ...more });

test('the Spider-Man editorial is an editorial everywhere', () => {
  const a = ARTICLES.find((r) => r.slug === '2027-is-the-year-of-spider-man-imax');
  assert.deepEqual(outward(a), { site: 'EDITORIAL', category: 'Editorial', wording: 'story' });
});

test('a topic tag never decides what a piece is', () => {
  for (const topic of ['Trailer', 'New Trailer', 'Premiere', 'Event', 'First Look', 'Marvel Cinematic Review', 'Movie News Weekly']) {
    assert.equal(classifyArticle(piece([topic])).stated, false, topic);
    assert.equal(classifyArticle(piece(['Editorial', topic])).type, 'EDITORIAL', topic);
  }
});

test('an unlabelled piece goes out as a Story, never as news or an announcement', () => {
  const out = outward(piece(['Trailer', 'Marvel']));
  assert.equal(out.category, 'Story');
  assert.equal(out.wording, 'story');
  assert.match(labelProblem(piece(['Trailer'])), /no format tag/);
});

test('every format tag works on every surface, and the editor overrides it', () => {
  for (const { type, tags } of FORMAT_TAGS) for (const tag of tags) {
    assert.equal(outward(piece([tag])).site, type, tag);
    assert.equal(outward(piece([tag])).category, coverageLabel(type), tag);
  }
  assert.equal(outward(piece(['Review'], { editorial: { contentType: 'News' } })).site, 'NEWS');
  for (const type of COVERAGE_TYPES) assert.equal(normalizeCoverageType(coverageLabel(type)), type);
});

test('two format tags are reported, and News never beats the specific one', () => {
  assert.equal(classifyArticle(piece(['News', 'Editorial'])).type, 'EDITORIAL');
  assert.match(labelProblem(piece(['News', 'Editorial'])), /2 format tags/);
  assert.equal(labelProblem(piece(['Editorial'])), null);
});

test('the raw store and the resolved article give the same outward word', () => {
  /* The Instagram card builder reads articles.json directly. When the two
     differ the site finds no matching card and posts a plain picture. */
  for (const a of ARTICLES) {
    if (!a.isoDate) continue;
    assert.deepEqual(articleEntry(a, SITE).categories.slice(0, 1), articleEntry(resolved(a), SITE).categories.slice(0, 1), a.slug);
  }
});

test('a video is what its title says before what its search tags say', () => {
  assert.equal(classifyStory({ youtubeId: 'a', title: 'Clayface Theater Reaction', youtubeTags: ['Review'] }).type, 'REACTION');
  assert.equal(classifyStory({ youtubeId: 'a', title: 'Why IMAX Matters', youtubeTags: ['Spider-Man IMAX trailer'] }).type, '');
});

test('the site and social agree on every article in the archive', () => {
  for (const a of ARTICLES) {
    const out = outward(a);
    assert.ok(COVERAGE_TYPES.includes(out.site), a.slug);
    assert.ok(out.category === 'Story' || out.category.toUpperCase() === out.site, `${a.slug}: site ${out.site}, social ${out.category}`);
    assert.equal(a.contentType, coverageLabel(classifyArticle({ ...a, editorial: undefined }).type), `${a.slug}: stored label is stale`);
  }
});
