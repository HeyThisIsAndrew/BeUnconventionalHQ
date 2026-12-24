/**
 * A title's running series on the BUILT site (src/lib/title-series.ts): the
 * tag sits only on pieces the title's page lists, always links to that page,
 * and the homepage banner carries one slide for it until the release.
 * No counts: how many pieces a series has changes whenever he publishes.
 */
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { toYMD } from '../src/lib/events.ts';

const page = (p) => readFileSync(`dist/client${p}/index.html`, 'utf8');
const { titles } = JSON.parse(readFileSync('src/data/title-registry.json', 'utf8'));
const running = Object.values(titles).filter((t) => t.series);
assert.ok(running.length, 'at least one title runs as a series');

const home = page('');
for (const t of running) {
  const href = `/titles/${t.slug}`;
  assert.ok(existsSync(`dist/client${href}/index.html`), `${href} is built`);
  const hub = page(href);
  assert.ok(hub.includes(t.series.name), `${href} names its series`);

  const tag = new RegExp(`<a[^>]*data-hub-badge="${t.slug}"[^>]*>`, 'g');
  const tags = ['', '/feed', '/intel'].flatMap((p) => page(p).match(tag) ?? []);
  assert.ok(tags.length, `${t.series.name}: the tag is on the site`);
  for (const a of tags) assert.ok(a.includes(`href="${href}"`), `the tag links to ${href}: ${a}`);

  /* An article says it belongs exactly when the title's page lists it. */
  const articles = JSON.parse(readFileSync('src/data/articles.json', 'utf8'));
  for (const { slug } of Array.isArray(articles) ? articles : articles.articles ?? articles.items) {
    if (!existsSync(`dist/client/intel/${slug}/index.html`)) continue;
    const eyebrow = page(`/intel/${slug}`).match(/<div class="article-eyebrow"[\s\S]*?<\/div>/)?.[0] ?? '';
    assert.equal(eyebrow.includes(`data-hub-badge="${t.slug}"`), hub.includes(`/intel/${slug}"`), `${slug}: tag and page agree`);
  }

  const slides = home.match(/<a[^>]*data-slide-key="title"[^>]*>/g) ?? [];
  const mine = slides.filter((s) => s.includes(`href="${href}"`));
  assert.equal(mine.length, t.releaseDate > toYMD() ? 1 : 0, 'one banner slide, until the release');
}

/* The /titles slide shows the page's own wall, never a list of its own. */
const srcs = (html) => [...html.matchAll(/<img[^>]*?\s(?:data-defer-)?src="([^"]+)"/g)].map((m) => m[1]);
const browse = home.match(/<a[^>]*data-slide-key="titles"[^>]*>[\s\S]*?<\/a>/)?.[0] ?? '';
assert.match(browse, /href="\/titles"/, 'the Browse Titles slide opens /titles');
const wall = page('/titles').match(/<div class="titles-wall"[\s\S]*?<\/div>/)?.[0] ?? '';
assert.ok(srcs(wall).length, '/titles has its wall');
assert.deepEqual(srcs(browse), srcs(wall), 'the same wall, in the same order');

/* /titles goes by year, newest first, and by name inside a year. */
const groups = [...page('/titles').matchAll(/<section class="titles-year"[\s\S]*?<\/section>/g)].map(([html]) => ({
  year: html.match(/titles-year-label"[^>]*>([^<]*)</)[1].trim(),
  slugs: [...html.matchAll(/href="\/titles\/([^"]+)"/g)].map((m) => m[1]),
}));
assert.deepEqual(groups.map((g) => g.year), groups.map((g) => g.year).sort((a, b) => b.localeCompare(a)), 'years run newest first');
for (const { year, slugs } of groups) {
  const names = slugs.map((s) => titles[s].displayTitle);
  assert.deepEqual(names, [...names].sort((a, b) => a.localeCompare(b)), `${year} is alphabetical`);
  for (const s of slugs) {
    const known = titles[s].releaseDate?.slice(0, 4) ?? String(titles[s].releaseYear ?? '');
    if (known) assert.equal(year, known, `${s} sits under its own year`);
  }
}
const listed = groups.flatMap((g) => g.slugs);
assert.equal(new Set(listed).size, listed.length, 'each title is listed once');

const hq = home.match(/<a[^>]*data-slide-key="subscribe"[^>]*>[\s\S]*?<\/a>/)?.[0] ?? '';
assert.match(hq, /href="\/newsletter"/, 'the HQ slide opens the subscribe page');
assert.doesNotMatch(hq, />\s*subscribe\s*</i, 'and its button does not say Subscribe');
console.log('title-series: ok');
