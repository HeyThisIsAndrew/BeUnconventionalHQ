/*
  ─── SEARCH RELEVANCE ───────────────────────────────────────────────────────

  THIS IS AN `e2e-*` SUITE BECAUSE IT READS BUILD OUTPUT, NOT SOURCE.

  It asserts against `dist/client/api/search-index.json`, which only exists
  after `astro build`. It shipped named `search-relevance.test.mjs` and wired
  into `npm test` AHEAD of every other suite, where it did not merely fail: the
  `npm test` chain is joined by `&&`, so its `process.exit(1)` on a missing
  index took all thirty offline suites down with it and CI's `test-and-build`
  job never got past the first line. `npm test` is contractually the offline
  unit suite (see CLAUDE.md) and cannot depend on a build.

  As an `e2e-*` file it is auto-discovered by scripts/e2e-run.mjs, which CI runs
  in the job that has already produced `dist/`.
*/
import fs from 'fs';
import path from 'path';
import test from 'node:test';
import assert from 'node:assert';
import { rankSearch } from '../src/lib/search-rank.ts';
import { rankEntries } from '../src/lib/agent-tools.ts';

const indexPath = path.resolve('dist/client/api/search-index.json');
if (!fs.existsSync(indexPath)) {
  console.error("search-index.json not found. Run 'npm run build' first.");
  process.exit(1);
}

const searchData = JSON.parse(fs.readFileSync(indexPath, 'utf-8'));
const indexedIds = new Set(searchData.map((d) => d.id));

/*
  Punctuation-insensitive comparison, so "spider-man" matches "Spider-Man" and
  the curly apostrophe in "Gunn's" cannot fail a word it does not appear in.
  Anything that is not a letter or a digit becomes a space.
*/
const normalise = (value) =>
  String(value ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

const tokenise = (value) => normalise(value).split(' ').filter(Boolean);

/*
  Since the shared engine (src/lib/search-rank.ts) replaced the two Fuse.js
  copies, this suite runs THAT engine over the built index: the one the
  palette, WebMCP and the server MCP all call. Every assertion the Fuse era
  made is kept; the matrix below adds relevance of EVERY result, not only
  the first.
*/
const search = (query, opts) => rankSearch(searchData, query, opts);

test('Search Relevance', async (t) => {
  const queries = [
    // Branded Hubs (Priority 1 matches)
    { query: 'netflix', expectedTopId: 'netflix', expectedType: 'hub' },
    { query: 'marvel', expectedTopId: 'marvel-comics', expectedType: 'hub' },
    { query: 'star wars', expectedTopId: 'star-wars', expectedType: 'hub' },
    { query: 'disney', expectedTopId: 'disney', expectedType: 'hub' },
    { query: 'xbox', expectedTopId: 'xbox', expectedType: 'hub' },
    { query: 'playstation', expectedTopId: 'playstation', expectedType: 'hub' },
    { query: 'nintendo', expectedTopId: 'nintendo', expectedType: 'hub' },
    { query: 'hbo', expectedTopId: 'hbo-max', expectedType: 'hub' },
    { query: 'warner bros', expectedTopId: 'warner-bros', expectedType: 'hub' },
    { query: 'universal', expectedTopId: 'universal', expectedType: 'hub' },
    { query: 'dc', expectedTopId: 'dc-comics', expectedType: 'hub' },

    // Core Nav / Pages
    { query: 'intel', expectedTopId: 'intel', expectedType: 'page' },
    { query: 'featured', expectedTopId: 'featured', expectedType: 'page' },
    { query: 'events', expectedType: 'page' },
    { query: 'media kit', expectedTopId: 'media-kit', expectedType: 'page' },

    /*
      ─── CONTENT QUERIES ASSERT RELEVANCE, NOT IDENTITY ──────────────────

      These pinned an exact article id each, and that is not a testable
      property of a site whose content is synced. "lanterns" took this suite
      red on main when a SECOND Lanterns article was published: "Lanterns |
      The Grounded Blueprint for James Gunn's DCU" outranks "LANTERNS Premiere
      Review" because its title opens with the word. Fuse was right. Six items
      in the index now match that term, and which of them wins is an editorial
      fact that changes every time something is posted.

      The skip guard below already conceded this point for content that
      DISAPPEARS. A sibling outranking it is the same thing — a content change,
      not a code change — and it deserves the same treatment.

      So the assertion is what the suite actually exists to protect: the top
      hit has to be ABOUT the query. That still catches every real regression
      — a broken ranking config returns nothing or returns something unrelated,
      and either fails here — while surviving publication.

      Hub and page queries above keep their exact ids. Those are defined in
      code, they are stable, and "a hub must beat an article for its own brand
      name" is precisely the ranking rule worth pinning.
    */
    { query: 'avengers', mustMatchQuery: true },
    { query: 'lanterns', mustMatchQuery: true },
    { query: 'god of war', mustMatchQuery: true },
    { query: 'mortal kombat', mustMatchQuery: true },
    /* The owner's own report (2026-12-23): the hub, with its art, first. */
    { query: 'spider-man', expectedTopId: 'title-spider-man-beyond-the-spider-verse', expectedType: 'hub' },
    { query: 'the boys', mustMatchQuery: true },
  ];

  for (const { query, expectedTopId, expectedType, mustMatchQuery } of queries) {
    /*
      Hubs and pages are defined in code, so their ids are stable. Article and
      video ids are synced content: a post can be retitled, unpublished or
      simply age out of the index, and when that happens this suite was going
      red on main for a content change rather than a code one.

      So a missing expectation SKIPS, and a present one still has to rank
      first. That keeps the thing the suite exists to catch - a relevance
      regression - while dropping the failure mode that has nothing to do with
      the search code.
    */
    if (expectedTopId && !indexedIds.has(expectedTopId)) {
      await t.test(`Query "${query}"`, { skip: `"${expectedTopId}" is no longer in the search index` }, () => {});
      continue;
    }
    await t.test(`Query "${query}"`, () => {
      const results = search(query);
      assert.ok(results.length > 0, `Query "${query}" returned no results`);
      
      const top = results[0].item;
      if (expectedTopId) {
        assert.strictEqual(
          top.id,
          expectedTopId,
          `Expected top result id to be "${expectedTopId}", but got "${top.id}" (title: "${top.title}")`
        );
      }
      if (expectedType) {
        assert.strictEqual(
          top.type,
          expectedType,
          `Expected top result type to be "${expectedType}", but got "${top.type}" (id: "${top.id}")`
        );
      }
      if (mustMatchQuery) {
        const haystack = normalise([top.title, ...(top.tags ?? [])].join(' '));
        const missing = tokenise(query).filter((word) => !haystack.includes(word));
        assert.deepStrictEqual(
          missing,
          [],
          `Top result for "${query}" is not about it: "${top.title}" (id: "${top.id}") ` +
            `is missing ${JSON.stringify(missing)}`
        );
      }
    });
  }
});

/*
  ─── THE QUERY MATRIX ──────────────────────────────────────────────────────

  Each query carries a relevance judgement written from the index's OWN
  authoritative fields (title text, hub membership from hub-match.ts, FYC
  membership from fyc-badge.ts, the displayed TYPE from tags.ts), never from
  the score. Precision@5, Precision@10 and MRR are computed over it, and the
  floors below are what the 2026-12-15 build achieves. The Fuse baseline on
  the same index scored P@5 0.20 for "FYC" after the hub, 0.00 for "Dune
  review" and 0.20 for "DC Studios".
*/
const text = (e) => normalise([e.title, ...(e.tags ?? []), ...(e.aliases ?? [])].join(' '));
const has = (e, phrase) => ` ${text(e)} `.includes(` ${normalise(phrase)} `);
const inHub = (e, slug) => e.id === slug || e.slug === slug || (e.hubs ?? []).includes(slug);
const isFyc = (e) => e.fyc === true || e.url === '/fyc' || /^\/fyc\//.test(e.url);

const MATRIX = [
  { q: 'FYC', rel: isFyc, p5: 1, p10: 1, top: (e) => e.url.startsWith('/fyc') },
  { q: 'For Your Consideration', rel: isFyc, p5: 1, p10: 1 },
  { q: 'Oscars', rel: (e) => isFyc(e) || has(e, 'oscars') || has(e, 'academy awards'), p5: 1, p10: 1 },
  { q: 'Dune', rel: (e) => has(e, 'dune') || (e.type === 'hub' && isFyc(e)), p5: 1, p10: 1 },
  { q: 'Dune review', rel: (e) => has(e, 'dune') || (e.type === 'hub' && isFyc(e)), p5: 1, p10: 1 },
  { q: 'Avengers', rel: (e) => has(e, 'avengers'), p5: 1, p10: 1 },
  { q: 'Marvel', rel: (e) => has(e, 'marvel') || inHub(e, 'marvel-comics') || inHub(e, 'marvel-studios'), p5: 1, p10: 1 },
  { q: 'DC', rel: (e) => has(e, 'dc') || has(e, 'dcu') || inHub(e, 'dc-comics'), p5: 1, p10: 1 },
  { q: 'DC Studios', rel: (e) => has(e, 'dc') || has(e, 'dcu') || inHub(e, 'dc-comics'), p5: 1, p10: 1 },
  { q: 'A24', rel: (e) => has(e, 'a24') || inHub(e, 'a24'), p5: 1, p10: 1 },
  { q: 'Netflix', rel: (e) => has(e, 'netflix') || inHub(e, 'netflix'), p5: 1, p10: 1 },
  { q: 'HBO Max', rel: (e) => has(e, 'hbo') || inHub(e, 'hbo-max'), p5: 1, p10: 1 },
  { q: 'Warner Bros', rel: (e) => has(e, 'warner bros') || inHub(e, 'warner-bros'), p5: 1, p10: 1 },
  { q: 'PlayStation', rel: (e) => has(e, 'playstation') || inHub(e, 'playstation'), p5: 1, p10: 1 },
  { q: 'Spider-Man', rel: (e) => has(e, 'spider man'), p5: 1, p10: 1 },
  { q: 'Spider Man', rel: (e) => has(e, 'spider man'), p5: 1, p10: 1 },
  { q: 'Spiderman', rel: (e) => has(e, 'spider man'), p5: 1, p10: 1 },
  { q: 'Spidr Man', rel: (e) => has(e, 'spider man'), p5: 1, p10: 1 },
  { q: 'Lanterns', rel: (e) => has(e, 'lanterns'), p5: 1, p10: 1 },
  { q: 'Hexed', rel: (e) => has(e, 'hexed') || (e.type === 'hub' && isFyc(e)), p5: 1, p10: 1 },
  { q: 'The Invite', rel: (e) => has(e, 'the invite') || (e.type === 'hub' && isFyc(e)), p5: 1, p10: 1 },
  { q: 'Coyote vs Acme', rel: (e) => has(e, 'coyote') || (e.type === 'hub' && isFyc(e)), p5: 1, p10: 1 },
  { q: 'Film reviews', rel: (e) => e.kind === 'REVIEW' && e.category === 'film', p5: 1, p10: 1 },
  { q: 'TV reviews', rel: (e) => e.kind === 'REVIEW' && e.category === 'tv', p5: 1, p10: 1 },
  { q: 'Press Kit', rel: (e) => e.url === '/press/kit', p5: 1, p10: 1 },
  { q: 'Media Kit', rel: (e) => e.url === '/media-kit', p5: 1, p10: 1 },
  { q: 'About', rel: (e) => e.url === '/about', p5: 1, p10: 1 },
  { q: 'Newsletter', rel: (e) => e.url === '/newsletter', p5: 1, p10: 1 },
  { q: 'Upcoming Events', rel: (e) => e.url === '/events' || e.type === 'event', p5: 1, p10: 1 },
  { q: 'Editorial standards', rel: (e) => e.url === '/ethics', p5: 1, p10: 1 },
];

const precisionAt = (rows, k, rel) => {
  const top = rows.slice(0, k);
  return top.length ? top.filter(rel).length / top.length : 1;
};

test('Query matrix: every result is relevant (P@5, P@10, MRR)', async (t) => {
  const report = [];
  let mrrSum = 0;
  for (const { q, rel, p5, p10, top } of MATRIX) {
    await t.test(`"${q}"`, () => {
      const rows = search(q, { limit: 10 }).map((r) => r.item);
      assert.ok(rows.length > 0, `"${q}" returned nothing`);
      const firstRel = rows.findIndex(rel);
      const rr = firstRel === -1 ? 0 : 1 / (firstRel + 1);
      mrrSum += rr;
      const P5 = precisionAt(rows, 5, rel);
      const P10 = precisionAt(rows, 10, rel);
      report.push(`${q.padEnd(24)} n=${String(rows.length).padStart(2)} P@5=${P5.toFixed(2)} P@10=${P10.toFixed(2)} RR=${rr.toFixed(2)}`);
      const offenders = rows.filter((e) => !rel(e)).map((e) => `${e.type}: ${e.title}`);
      assert.ok(P5 >= p5, `"${q}" P@5 ${P5.toFixed(2)} < ${p5}; off-topic: ${JSON.stringify(offenders)}`);
      assert.ok(P10 >= p10, `"${q}" P@10 ${P10.toFixed(2)} < ${p10}; off-topic: ${JSON.stringify(offenders)}`);
      assert.equal(rr, 1, `"${q}": first result is not relevant: ${rows[0].title}`);
      if (top) assert.ok(top(rows[0]), `"${q}": wrong first result ${rows[0].title}`);
    });
  }
  console.log('\n' + report.join('\n'));
  console.log(`MRR over ${MATRIX.length} queries: ${(mrrSum / MATRIX.length).toFixed(3)}`);
});

test('A title hub carries its own art, never the crown', () => {
  const registry = JSON.parse(fs.readFileSync('src/data/title-registry.json', 'utf8')).titles;
  for (const row of searchData.filter((e) => e.url.startsWith('/titles/'))) {
    const art = registry[row.url.slice('/titles/'.length)]?.art?.src;
    if (!art) continue;
    assert.ok(row.image, `${row.title} has art on file and none in search`);
    if (!art.startsWith('/assets/titles/')) continue;
    assert.equal(row.image.replace(/-\d+\.webp$/, ''), art.replace(/-\d+\.webp$/, ''), `${row.title} shows someone else's picture`);
    assert.ok(fs.existsSync(path.join('dist/client', row.image)), `${row.image} was not built`);
  }
});

test('Nonsense and stopwords return nothing', () => {
  for (const q of ['xqzvbn wplm', 'the', '   ']) assert.deepStrictEqual(search(q), [], `"${q}"`);
});

/*
  PARITY. The palette calls rankSearch() on the fetched index; WebMCP and the
  server MCP call rankEntries(), which wraps the same function. They must
  return the same rows in the same order for every query in the matrix.
*/
test('Browser and MCP return identical results', async () => {
  for (const { q } of MATRIX) {
    const browser = search(q, { limit: 10 }).map((r) => r.item.url);
    const mcp = (await rankEntries(searchData, q, undefined, 10)).map((r) => r.url);
    assert.deepStrictEqual(mcp, browser, `"${q}" differs between the palette and the MCP tools`);
  }
});

test('The index carries no invalid or duplicate rows', () => {
  const urls = new Set();
  for (const e of searchData) {
    assert.ok(e.title && typeof e.title === 'string', `untitled row ${e.id}`);
    assert.ok(/^(\/|https:\/\/)/.test(e.url) && !/\/undefined\b/.test(e.url), `bad url ${e.url}`);
    assert.ok(!urls.has(e.url), `duplicate ${e.url}`);
    urls.add(e.url);
  }
});
