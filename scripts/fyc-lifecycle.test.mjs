/*
  FYC lifecycle and correctness (production audit 2026-12-16): FYC-001,
  FYC-002, FYC-003, FYC-005, FYC-006, FYC-007, EVENTS-004, SEO-007, SEO-010.
*/
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { seasonForEvent, fycBadgeFor, buildFycBadgeIndex } from '../src/lib/fyc.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(root, p), 'utf8');
const fyc = JSON.parse(read('src/data/fyc.json'));
const videos = JSON.parse(read('src/data/videos.json'));

test('EVENTS-004: /events/oscars-2027 links its season during AND after the season', () => {
  assert.deepEqual(seasonForEvent(fyc.seasons, 'oscars-2027', '2026-12-16')?.href, '/fyc/oscars-2026');
  assert.equal(seasonForEvent(fyc.seasons, 'oscars-2027', '2026-12-16')?.state, 'active');
  const after = seasonForEvent(fyc.seasons, 'oscars-2027', '2027-03-15');
  assert.equal(after?.href, '/fyc/oscars-2026', 'the link survives the ceremony');
  assert.equal(after?.state, 'ended');
  assert.equal(seasonForEvent(fyc.seasons, 'oscars-2027', '2026-11-01'), null, 'never before the season starts');
  assert.equal(seasonForEvent(fyc.seasons, 'sdcc-2026', '2026-12-16'), null);
  const tbd = [{ slug: 'emmys-2027', startDate: null, endDate: null, eventHref: '/events/emmys-2027' }];
  assert.equal(seasonForEvent(tbd, 'emmys-2027', '2027-09-01'), null, 'an undated season is never linked');
  for (const f of ['src/components/EventAnnouncement.astro', 'src/components/EventFeatured.astro']) {
    assert.match(read(f), /eventAwards\.state === 'ended' \? `Revisit our coverage/);
  }
});

test('FYC-001: the badge means "on the hub": a title tag alone never earns it', () => {
  const films = [{ filmTitle: 'Dune: Part Three', filmKey: 'dune-part-three', companyKey: 'warner-bros', brandName: 'Warner Bros.', items: [{ id: 'video:onhub' }] }];
  const items = [{ id: 'video:onhub', kind: 'video', youtubeId: 'onhub', filmKey: 'dune-part-three', filmTitle: 'Dune: Part Three' }];
  const index = buildFycBadgeIndex('/fyc/oscars-2026', items, films);
  assert.ok(fycBadgeFor(index, { youtubeId: 'onhub' }), 'a hub member is badged');
  assert.equal(fycBadgeFor(index, { youtubeId: 'ks1bs4IDSJc', youtubeTags: ['Dune Part Three'] }), null, 'a Short tagged with the title is not');
  assert.equal(fycBadgeFor(index, { slug: 'x', tags: ['Dune: Part Three'] }), null);
});

test('FYC-002: Marvel Studios files under Disney, so a Warner + Marvel piece is two studios', () => {
  const disney = fyc.companies.find((c) => c.key === 'disney');
  assert.ok(disney.subsidiaries.some((s) => s.label === 'Marvel Studios' && s.tags.includes('marvel studios')));
});

test('FYC-003: every season page carries the independence and non-endorsement line, no em dash', () => {
  const page = read('src/pages/fyc/[season].astro');
  const m = page.match(/<p class="fyc-trademark fyc-disclaimer">([\s\S]*?)<\/p>/);
  assert.ok(m, 'disclaimer present');
  assert.match(m[1], /independent editorial publication/);
  assert.match(m[1], /does not imply an official nomination/);
  assert.doesNotMatch(m[1], /—/);
});

test('FYC-005: a finished season shows no "next milestone"', () => {
  const t = read('src/components/fyc/FycSeasonTracker.astro');
  assert.match(t, /data-sum="next" hidden=\{!tl\.next\}/);
  assert.match(t, /nextCell\.hidden = !tl\.next/);
});

test('FYC-006: search words come from the season; the archive has a way out', () => {
  const s = read('src/lib/search-index.ts');
  assert.doesNotMatch(s, /'Awards Season', 'Oscars', 'Academy Awards'/);
  assert.match(s, /fycBodyKeywords\(fycSeason\.href, fycSeason\.awardName\)/);
  const a = read('src/pages/fyc/archive.astro');
  assert.match(a, /<EmptyState/);
  assert.match(a, /actionHref=\{current \? `\/fyc\/\$\{current\.slug\}` : '\/events'\}/);
});

test('FYC-007: the Oscars event says ET / PT (DST starts that morning)', () => {
  const oscars = videos.find((d) => d._type === 'event' && d.slug?.current === 'oscars-2027');
  assert.match(oscars.description, /7 p\.m\. ET \/ 4 p\.m\. PT/);
  assert.doesNotMatch(oscars.description, /EST|PST/);
});

test('SEO-007: one robots tag per page; the 404 is noindex with no canonical', () => {
  const layout = read('src/layouts/Layout.astro');
  assert.equal((layout.match(/<meta name="robots"/g) ?? []).length, 1);
  assert.match(layout, /content=\{noindex \? 'noindex, nofollow' : 'max-image-preview:large'\}/);
  assert.match(layout, /\{!omitCanonical && <link rel="canonical"/);
  assert.match(read('src/pages/404.astro'), /<Layout [^>]*noindex omitCanonical>/);
});

test('SEO-010: the season hub ships CollectionPage + BreadcrumbList on the site origin', () => {
  const page = read('src/pages/fyc/[season].astro');
  assert.match(page, /'@type': 'CollectionPage'/);
  assert.match(page, /'@type': 'BreadcrumbList'/);
  assert.match(page, /new URL\(`\/fyc\/\$\{season\.slug\}`, site\.url\)/);
});

test('UX-016: the unused gold theme is retired; the palette stays black, red and neutral', () => {
  assert.equal(existsSync(join(root, 'src/styles/theme-gold.css')), false);
});
