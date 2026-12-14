/**
 * SITE-SIDE ARTICLE NOTES (src/data/article-notes.json, ArticleNotes.astro).
 *
 * The update above the Game Awards tickets post and the "Keep reading" lists
 * live outside the Substack-synced body so the sync cannot erase them. This
 * pins that every note names a real article, every internal link resolves to
 * a page this site builds, and the copy follows house style.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => JSON.parse(fs.readFileSync(path.join(root, p), 'utf8'));
const notes = read('src/data/article-notes.json');
const articlesRaw = read('src/data/articles.json');
const articles = Array.isArray(articlesRaw) ? articlesRaw : articlesRaw.articles ?? Object.values(articlesRaw);
const articleSlugs = new Set(articles.filter((a) => a.hasBody && a.slug).map((a) => a.slug));
const videosRaw = read('src/data/videos.json');
const docs = Array.isArray(videosRaw) ? videosRaw : videosRaw.documents ?? videosRaw.docs ?? Object.values(videosRaw);
const eventSlugs = new Set(docs.filter((d) => d && d._type === 'event').map((d) => d.slug?.current).filter(Boolean));

let failures = 0;
const test = (name, fn) => {
  try { fn(); console.log(`  ok  ${name}`); } catch (err) { failures++; console.error(`  FAIL ${name}\n${err.message}`); }
};

function resolves(href) {
  if (/^https:\/\//.test(href)) return true;
  let m = href.match(/^\/intel\/([^/?#]+)$/);
  if (m) return articleSlugs.has(m[1]);
  m = href.match(/^\/events\/([^/?#]+)$/);
  if (m) return eventSlugs.has(m[1]);
  return false;
}

function* segments(paragraphs) {
  for (const p of paragraphs ?? []) for (const seg of p) yield seg;
}

test('every note is keyed by a published article', () => {
  for (const slug of [...Object.keys(notes.updates), ...Object.keys(notes.readNext)]) {
    assert.ok(articleSlugs.has(slug), `${slug} is not a published article`);
  }
});

test('every link resolves to a page the site builds (or is https)', () => {
  for (const [slug, u] of Object.entries(notes.updates)) {
    const all = [...segments(u.paragraphs), ...(u.guide?.sections ?? []).flatMap((s) => [...segments(s.paragraphs)])];
    for (const seg of all) if (typeof seg !== 'string') assert.ok(resolves(seg.href), `${slug}: ${seg.href}`);
  }
  for (const [slug, links] of Object.entries(notes.readNext)) {
    for (const l of links) {
      assert.ok(resolves(l.href), `${slug}: ${l.href}`);
      assert.notEqual(l.href, `/intel/${slug}`, `${slug} links to itself`);
    }
  }
});

test('no em dashes in the copy', () => {
  const text = JSON.stringify({ updates: notes.updates, readNext: notes.readNext });
  assert.ok(!/—/.test(text), 'em dash in article-notes.json');
});

test('the intel page renders both parts, OUTSIDE the synced body', () => {
  const page = fs.readFileSync(path.join(root, 'src/pages/intel/[slug].astro'), 'utf8');
  const update = page.indexOf('<ArticleNotes slug={article.slug} part="update" />');
  const body = page.indexOf('<div class="article-body" set:html={bodyHtml} />');
  const next = page.indexOf('<ArticleNotes slug={article.slug} part="readNext" />');
  assert.ok(update > 0 && body > update && next > body, 'update before the body, readNext after it');
});

if (failures) { console.error(`article-notes: ${failures} failed`); process.exit(1); }
console.log('article-notes: all passed');
