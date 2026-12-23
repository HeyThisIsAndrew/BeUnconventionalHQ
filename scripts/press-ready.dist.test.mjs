/**
 * What an accreditation reviewer checks, read off the BUILT site (press brief,
 * 2026-12-22): every article on the author page once, a byline on /intel, no
 * "Date TBD" on a title page, and an ethics page that matches the reviews.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';

const dist = ['dist/client', 'dist'].find((d) => existsSync(`${d}/index.html`));
const page = (path) => {
  const file = [`${dist}/${path}.html`, `${dist}/${path}/index.html`].find(existsSync);
  assert.ok(file, `${path} was not built`);
  const html = readFileSync(file, 'utf8');
  return html.slice(html.indexOf('<main'), html.lastIndexOf('</main>'));
};
const intelPages = readdirSync(`${dist}/intel`).map((f) => f.replace(/\.html$/, '')).filter((f) => !/^\d+$/.test(f) && f !== 'topic' && f !== 'index');

test('the author page lists every article, each once, and counts them', () => {
  const html = page('author/andrew-baxter');
  const cards = [...html.matchAll(/<a class="card-hit" href="(\/intel\/[^"]+)"|<a[^>]*class="[^"]*content-card[^"]*"[^>]*href="(\/intel\/[^"]+)"|<a[^>]*href="(\/intel\/[^"]+)"[^>]*class="[^"]*content-card /g)].map((m) => m[1] || m[2] || m[3]);
  assert.equal(new Set(cards).size, cards.length, 'an article is on the page twice');
  assert.deepEqual([...new Set(cards)].sort(), intelPages.map((s) => `/intel/${s}`).sort());
  assert.match(html, new RegExp(`>${cards.length} articles published`));
});

test('the author page opens short: one row a section, the rest behind a button', () => {
  const open = page('author/andrew-baxter').replace(/<details[\s\S]*?<\/details>/g, '');
  for (const section of open.split('<section').slice(1)) {
    const cards = new Set([...section.matchAll(/href="(\/intel\/[^"]+)"/g)].map((m) => m[1]));
    assert.ok(cards.size <= 4, `${cards.size} articles show in one section before expanding`);
  }
});

test('every list on the author page runs newest to oldest', () => {
  const published = new Map(JSON.parse(readFileSync('src/data/articles.json', 'utf8')).map((a) => [`/intel/${a.slug}`, Date.parse(a.isoDate)]));
  let lists = 0;
  for (const section of page('author/andrew-baxter').split('<section').slice(1)) {
    const dates = [...new Set([...section.matchAll(/href="(\/intel\/[^"]+)"/g)].map((m) => m[1]))].map((href) => published.get(href));
    if (!dates.length) continue;
    lists++;
    assert.ok(!dates.includes(undefined), 'a card has no published date');
    assert.deepEqual(dates, [...dates].sort((a, b) => b - a));
  }
  assert.ok(lists >= 2);
});

test('/intel names the writer on its cards', () => {
  const html = page('intel');
  assert.match(html, /intel-feature-byline[^>]*>By Andrew Baxter/);
  assert.match(html, /intel-rail-byline[^>]*>By Andrew Baxter/);
  assert.match(html, /content-card-byline[^>]*>By Andrew Baxter/);
});

test('no title page prints a release line without a date', () => {
  if (!existsSync(`${dist}/titles`)) return;
  for (const f of readdirSync(`${dist}/titles`)) assert.doesNotMatch(page(`titles/${f.replace(/\.html$/, '')}`), /Date TBD/, f);
});

test('/ethics allows a review with no score', () => {
  assert.doesNotMatch(page('ethics'), /without a score is labelled/);
  assert.match(page('ethics'), /Our reviews are written criticism, whether or not they include a score\./);
});
