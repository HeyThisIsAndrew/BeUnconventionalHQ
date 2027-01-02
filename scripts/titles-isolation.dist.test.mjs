/**
 * Titles route isolation & SEO verification (TITLE-001..TITLE-005).
 *
 * Mirrors scripts/labs-gating.dist.test.mjs: reads the same titlesEnabled()
 * helper and environment astro.config.mjs used, so it enforces:
 * - Titles on (every build since 2026-12-21): /titles and its hubs are
 *   indexable, self-canonical and in the sitemap.
 * - Titles off (PUBLIC_ENABLE_TITLES=false): ZERO /titles HTML files, ZERO
 *   references in HTML, search-index.json, sitemap-*.xml, or JSON-LD.
 * - Both builds preserve /videos/[slug] companion pages and /videos ->
 *   /feed/videos redirect.
 */
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { titlesEnabled, TITLE_ROUTES } from '../src/lib/preview-origin.mjs';
import { buildNewsSitemapXml } from '../src/lib/news-sitemap.ts';

const DIST = 'dist/client';
const SERVER_DIST = 'dist/server';
assert.ok(existsSync(DIST), 'no dist/client: run npm run build first');

let passed = 0;
const check = (name, fn) => {
  fn();
  passed++;
  console.log(`  ✓ ${name}`);
};

const walk = (dir) =>
  readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });

const titlesOn = process.env.PUBLIC_ENABLE_TITLES
  ? process.env.PUBLIC_ENABLE_TITLES === 'true'
  : titlesEnabled(process.env, 'build');

const htmlFiles = walk(DIST).filter((f) => f.endsWith('.html'));
const sitemapFiles = walk(DIST).filter((f) => /sitemap.*\.xml$/.test(f));
const searchIndexPath = join(DIST, 'api', 'search-index.json');
const redirectsPath = join(DIST, '_redirects');

const TITLE_HREF_RE = /\/titles(?:\/|"|'|\?|<|$|\\|&quot;)/;

// TITLE-001: Source gating matrix & dual preview builder parity
check('TITLE-001: Titles is on in every build, and PUBLIC_ENABLE_TITLES=false turns it off', () => {
  for (const env of [{}, { GITHUB_REF_NAME: 'main' }, { WORKERS_CI_BRANCH: 'main' }, { WORKERS_CI_BRANCH: 'feat/x' }, { PUBLIC_ENABLE_TITLES: 'true' }]) {
    assert.equal(titlesEnabled(env, 'build'), true, `Titles must be on for ${JSON.stringify(env)}`);
    assert.equal(titlesEnabled({ ...env, PUBLIC_ENABLE_TITLES: 'false' }, 'build'), false, 'the off switch wins everywhere');
  }
  assert.equal(titlesEnabled({ PUBLIC_ENABLE_TITLES: 'false' }, 'dev'), false);

  assert.ok(!existsSync('src/pages/titles'), 'src/pages/titles must not exist (the off switch could not remove it)');
  for (const r of TITLE_ROUTES) {
    assert.ok(existsSync(r.entrypoint), `missing dev-route entrypoint: ${r.entrypoint}`);
  }
});

// TITLE-002: Dist output verification (mode-aware)
const titleHtmlFiles = htmlFiles.filter((f) => {
  const rel = f.slice(DIST.length);
  return rel === '/titles/index.html' || rel.startsWith('/titles/');
});

if (titlesOn) {
  check('TITLE-002 (on): every /titles page is indexable and canonical to itself', () => {
    assert.ok(existsSync(join(DIST, 'titles', 'index.html')), 'the build must emit /titles');
    assert.ok(titleHtmlFiles.length > 1, 'the build must emit title hubs');
    for (const file of titleHtmlFiles) {
      const html = readFileSync(file, 'utf8');
      const route = file.slice(DIST.length).replace(/\/index\.html$/, '');
      assert.doesNotMatch(html, /<meta name="robots" content="noindex/i, `${route} must be indexable`);
      assert.ok(html.includes(`<link rel="canonical" href="https://beunconventionalhq.com${route}"`), `${route} must be canonical to itself`);
    }
  });

  check('TITLE-011: a title never lists an event that excludes the piece tying them together', () => {
    /* The Odyssey vlog is tagged for Avengers: Doomsday, and the Doomsday
       premiere names it in excludeCoverage. Its page linked there anyway. */
    const html = readFileSync(join(DIST, 'titles', 'the-odyssey', 'index.html'), 'utf8');
    const related = html.slice(html.indexOf('id="title-related"'));
    assert.match(related, /href="\/featured\/universal"/);
    assert.doesNotMatch(related.slice(0, related.indexOf('</section>')), /avengers-doomsday-premiere/);
  });

  check('TITLE-002 (on): the sitemap lists exactly the /titles pages that were built', () => {
    const listed = sitemapFiles.flatMap((f) => [...readFileSync(f, 'utf8').matchAll(/<loc>https:\/\/[^/]+(\/titles[^<]*?)\/?<\/loc>/g)].map((m) => m[1]));
    const built = titleHtmlFiles.map((f) => f.slice(DIST.length).replace(/\/index\.html$/, ''));
    assert.deepEqual([...listed].sort(), built.sort());
  });

  check('TITLE-002 (on): search-index.json includes /titles entries', () => {
    assert.ok(existsSync(searchIndexPath), 'missing dist/client/api/search-index.json');
    const index = JSON.parse(readFileSync(searchIndexPath, 'utf8'));
    assert.ok(index.some((row) => row.url === '/titles'), 'preview search index includes /titles');
    assert.ok(index.some((row) => String(row.url).startsWith('/titles/')), 'preview search index includes /titles/[slug]');
  });
} else {
  check('TITLE-002 (off): ZERO /titles HTML pages emitted (genuine 404)', () => {
    assert.deepEqual(titleHtmlFiles, [], `unexpected /titles pages in prod dist: ${titleHtmlFiles.join(', ')}`);
  });

  check(`TITLE-002 (off): ZERO /titles references across all ${htmlFiles.length} HTML files (nav, breadcrumbs, JSON-LD)`, () => {
    const offenders = htmlFiles.filter((f) => TITLE_HREF_RE.test(readFileSync(f, 'utf8')));
    assert.deepEqual(offenders, [], `HTML files still reference /titles: ${offenders.join(', ')}`);
  });

  check('TITLE-002 (off): ZERO /titles entries in search-index.json and sitemap-*.xml', () => {
    assert.ok(existsSync(searchIndexPath), 'missing dist/client/api/search-index.json');
    const rawSearch = readFileSync(searchIndexPath, 'utf8');
    assert.doesNotMatch(rawSearch, /"\/titles(?:\/|")/, 'prod search-index.json must not contain /titles URLs');
    const index = JSON.parse(rawSearch);
    assert.deepEqual(
      index.filter((row) => row.url === '/titles' || String(row.url).startsWith('/titles/') || row.id === 'titles'),
      [],
    );

    assert.ok(sitemapFiles.length > 0, 'expected sitemap XML files in dist/client');
    for (const file of sitemapFiles) {
      assert.doesNotMatch(readFileSync(file, 'utf8'), /\/titles\b/, `${file} must not advertise /titles`);
    }
  });

  check('TITLE-002 (off): server SSR bundle (MCP) has no un-gated /titles route literal leaking', () => {
    if (!existsSync(SERVER_DIST)) return;
    const chunks = walk(SERVER_DIST).filter((f) => /\.(m?js|cjs)$/.test(f));
    const mcpFiles = chunks.filter((f) => readFileSync(f, 'utf8').includes('getTitlePages'));
    for (const file of mcpFiles) {
      const code = readFileSync(file, 'utf8');
      assert.match(code, /isTitlesEnabled/, `${file} references getTitlePages without isTitlesEnabled guard`);
    }
  });
}

// TITLE-003: /videos/[slug] companion pages remain intact
check('TITLE-003: /videos/[slug] companion pages remain intact with VideoObject schema', () => {
  const hexedPath = join(
    DIST,
    'videos',
    'disneys-hexed-review-an-original-story-that-earns-its-magic',
    'index.html',
  );
  assert.ok(existsSync(hexedPath), 'Hexed companion page must still build');
  const html = readFileSync(hexedPath, 'utf8');
  assert.match(html, /"@type":"VideoObject"/, 'VideoObject schema preserved');
  assert.match(html, /href="\/feed\/videos"/, 'Videos breadcrumb destination preserved');
  if (!titlesOn) {
    assert.doesNotMatch(html, TITLE_HREF_RE, 'prod /videos/[slug] must not link to /titles');
  }
});

// TITLE-004: /videos -> /feed/videos redirect preserved
check('TITLE-004: /videos -> /feed/videos redirect preserved in dist/client/_redirects', () => {
  assert.ok(existsSync(redirectsPath), 'missing dist/client/_redirects');
  const redirects = readFileSync(redirectsPath, 'utf8');
  assert.match(redirects, /^\/videos\s+\/feed\/videos\s+301/m, '/videos redirect must stay intact');
});

// TITLE-005: news-sitemap hardening & canonical URL integrity
check('TITLE-005: news-sitemap enforces canonical origin, dedupes, filters mocks, emits valid empty XML', () => {
  const routeSrc = readFileSync('src/pages/news-sitemap.xml.ts', 'utf8');
  assert.match(routeSrc, /site\.url/, 'news-sitemap must use canonical site.url');
  assert.doesNotMatch(routeSrc, /PUBLIC_PREVIEW_ORIGIN|request\.url/, 'news-sitemap must never leak preview origin');
  assert.match(routeSrc, /RESERVED_SLUGS/, 'news-sitemap filters RESERVED_SLUGS');
  assert.match(routeSrc, /isMock/, 'news-sitemap passes editorial.isMock');

  const now = Date.parse('2026-12-21T12:00:00Z');
  const emptyXml = buildNewsSitemapXml([], { nowMs: now, siteUrl: 'https://beunconventionalhq.com/' });
  assert.match(emptyXml, /^<\?xml version="1\.0" encoding="UTF-8"\?>\n<urlset [^>]+>\n<\/urlset>\n$/);

  const xml = buildNewsSitemapXml(
    [
      { slug: 'ok-1', title: 'Valid Story', isoDate: '2026-12-21T10:00:00Z', href: '/intel/ok-1/' },
      { slug: 'ok-1-dup', title: 'Duplicate Loc', isoDate: '2026-12-21T09:00:00Z', href: '/intel/ok-1' },
      { slug: 'mock-1', title: 'Mock Story', isoDate: '2026-12-21T10:00:00Z', isMock: true },
      { slug: 'ext-1', title: 'External Story', isoDate: '2026-12-21T10:00:00Z', href: 'https://preview.example.com/intel/ext-1' },
      { slug: 'old-1', title: 'Expired Story', isoDate: '2026-12-18T11:59:59Z' },
      { slug: 'future-1', title: 'Future Story', isoDate: '2026-12-22T00:00:00Z' },
    ],
    { nowMs: now, siteUrl: 'https://beunconventionalhq.com/' },
  );
  assert.equal((xml.match(/<url>/g) || []).length, 1, 'only canonical unique recent non-mock internal story included');
  assert.match(xml, /<loc>https:\/\/beunconventionalhq\.com\/intel\/ok-1<\/loc>/);
  assert.doesNotMatch(xml, /mock-1|preview\.example\.com|old-1|future-1|Duplicate Loc/);
});

// TITLE-010: dev-only local CMS titles endpoint never ships in dist/
check('TITLE-010: dev-only /api/local-cms/titles absent from built dist/client and dist/server', () => {
  const textExt = /\.(?:html|js|mjs|cjs|css|json|xml|txt|map)$/i;
  const distFiles = [
    ...(existsSync(DIST) ? walk(DIST) : []),
    ...(existsSync(SERVER_DIST) ? walk(SERVER_DIST) : []),
  ];
  const offenders = distFiles
    .filter((f) => textExt.test(f))
    .filter((f) => readFileSync(f, 'utf8').includes('/api/local-cms/titles'));
  assert.deepEqual(offenders, [], `dev-only endpoint leaked into dist/: ${offenders.join(', ')}`);
});

console.log(`\n✅ titles isolation (${titlesOn ? 'on' : 'off'}): ${passed} checks passed.`);
