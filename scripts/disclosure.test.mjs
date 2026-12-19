// Offline guard for src/lib/disclosure.ts (owner brief P4, 2026-12-17).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { disclosureLine, insertLinkDisclosure, hasAffiliateLink, LINK_DISCLOSURE_TEXT } from '../src/lib/disclosure.ts';

test('the access line states only what the owner set', () => {
  assert.equal(disclosureLine(null), '');
  assert.equal(disclosureLine({ kinds: [] }), '');
  assert.equal(disclosureLine({ kinds: ['screening'], host: 'Sony Pictures' }), 'BE Unconventional HQ attended a screening hosted by Sony Pictures.');
  assert.equal(disclosureLine({ kinds: ['screening', 'travel'], host: 'Sony Pictures' }),
    'BE Unconventional HQ attended a screening hosted by Sony Pictures. Sony Pictures provided travel for this coverage.');
  assert.equal(disclosureLine({ kinds: ['made-up'] }), '', 'an unknown kind prints nothing');
});

test('a link disclosure goes before the block holding the first affiliate link', () => {
  const html = '<p>Intro.</p><p>Buy it <a href="https://amzn.to/abc">here</a>.</p><p>Again <a href="https://amzn.to/x">x</a></p>';
  const out = insertLinkDisclosure(html);
  assert.equal(out.split(LINK_DISCLOSURE_TEXT).length, 2, 'exactly once');
  assert.ok(out.indexOf(LINK_DISCLOSURE_TEXT) > out.indexOf('Intro.'));
  assert.ok(out.indexOf(LINK_DISCLOSURE_TEXT) < out.indexOf('Buy it'));
  const list = '<p>a</p><ul><li><a href="https://www.axs.com/events/1">Tickets</a></li></ul>';
  assert.ok(insertLinkDisclosure(list).includes('</p><p class="article-link-disclosure"'));
  for (const host of ['https://link.amazon/B0x', 'https://feverup.com/x', 'https://www.fandango.com/x', 'https://www.mintmobile.com/x']) {
    assert.ok(hasAffiliateLink(`<a href="${host}">x</a>`), host);
  }
  assert.ok(!hasAffiliateLink('<a href="https://notamazon.com.evil.net/x">x</a>'));
  assert.ok(!hasAffiliateLink('<a href="https://www.youtube.com/watch?v=x">x</a>'));
  assert.equal(insertLinkDisclosure('<p>none</p>'), '<p>none</p>');
});

test('REVIEW is earned by a score: an unscored article reads ANALYSIS (owner brief P3)', async () => {
  const { getDisplayTagSlots, reviewScore } = await import('../src/lib/tags.ts');
  const base = { type: 'article', isoDate: '2026-12-10T00:00:00Z', tags: ['Movie Review'], contentType: 'Review' };
  assert.equal(getDisplayTagSlots(base).type, 'ANALYSIS');
  assert.equal(getDisplayTagSlots({ ...base, editorial: { score: { value: 7, best: 10 } } }).type, 'REVIEW');
  assert.equal(getDisplayTagSlots({ ...base, score: { value: 4, best: 5 } }).type, 'REVIEW');
  assert.equal(getDisplayTagSlots({ youtubeId: 'x', youtubeTags: ['Movie Review'] }).type, 'REVIEW', 'videos are out of scope');
  assert.equal(reviewScore({ editorial: { score: { value: 8 } } }), null, 'a score needs its scale');
  // Every review article in the store is unscored today, so none may print REVIEW.
  const { readFileSync } = await import('node:fs');
  const articles = JSON.parse(readFileSync(new URL('../src/data/articles.json', import.meta.url), 'utf8'));
  for (const a of articles) {
    if (!reviewScore(a)) assert.notEqual(getDisplayTagSlots({ ...a, type: 'article' }).type, 'REVIEW', a.slug);
  }
});
