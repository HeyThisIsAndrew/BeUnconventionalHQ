/**
 * FYC Scalability, Pagination & Deep-Link Test Suite (FYC-001 through FYC-009)
 *
 * Uses strictly in-memory fixtures (zero writes to src/data/fyc.json or any
 * production dataset) plus real-browser Puppeteer checks against the built
 * dist/client output when present.
 *
 * Run: node scripts/e2e-fyc-scalability.test.mjs
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync, existsSync } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { join, dirname, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildFilmCollection,
  buildTitleCollection,
  collectSeasonCoverage,
  buildEditorialEdition,
  fycCollectionPageSizeForWidth,
  fycTitleInitial,
  paginateFycList,
  fycStripStudios,
  seasonLineup,
  FYC_COLLECTION_PAGE_SIZE,
  FYC_ARCHIVE_PAGE_SIZE,
} from '../src/lib/fyc.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DIST = join(ROOT, 'dist/client');
const FYC_CONFIG = JSON.parse(readFileSync(join(ROOT, 'src/data/fyc.json'), 'utf8'));
const ARTICLES = JSON.parse(readFileSync(join(ROOT, 'src/data/articles.json'), 'utf8'));
const VIDEOS = JSON.parse(readFileSync(join(ROOT, 'src/data/videos.json'), 'utf8'));
const OSCARS = FYC_CONFIG.seasons.find((s) => s.slug === 'oscars-2026');
const LINEUP = seasonLineup(FYC_CONFIG, OSCARS);

function makeSyntheticItems(filmCount, entriesPerFilm = 1) {
  const companies = LINEUP.companies;
  const items = [];
  let seq = 0;
  for (let f = 0; f < filmCount; f++) {
    const company = companies[f % companies.length];
    const filmKey = `title-${String(f + 1).padStart(3, '0')}`;
    const letter = String.fromCharCode(65 + (f % 26));
    const filmTitle = f % 10 === 0
      ? `The ${letter}n Extremely Long Prestige Title Number ${f + 1} for Awards Season Scalability Verification`
      : f % 13 === 0
        ? `${f + 1} Numeric Opening Title`
        : `${letter} Film ${String(f + 1).padStart(3, '0')}`;
    for (let e = 0; e < entriesPerFilm; e++) {
      seq++;
      const isVideo = (f + e) % 2 === 1;
      const day = String(((seq - 1) % 28) + 1).padStart(2, '0');
      const month = String((((seq - 1) >> 4) % 12) + 1).padStart(2, '0');
      items.push({
        id: isVideo ? `video:syn${seq}` : `article:syn-${seq}`,
        title: `${filmTitle} - ${isVideo ? 'Video Review' : 'Editorial Essay'} #${e + 1}`,
        href: isVideo ? `https://www.youtube.com/watch?v=syn${seq}` : `/intel/syn-${seq}`,
        external: isVideo,
        kind: isVideo ? 'video' : 'article',
        youtubeId: isVideo ? `syn${seq}` : undefined,
        typeLabel: isVideo ? 'REVIEW' : 'ANALYSIS',
        ymd: `2026-${month}-${day}`,
        dateLabel: `2026-${month}-${day}`,
        company,
        outletLabel: company.label,
        brandName: company.label,
        brandLogo: company.logo || undefined,
        filmKey,
        filmTitle,
        image: f % 7 === 0 ? undefined : (isVideo ? undefined : `https://example.com/art-${f}.jpg`),
        durationLabel: isVideo ? '06:15' : undefined,
        priority: 0,
      });
    }
  }
  return items;
}

test('FYC-001: Film/Series pagination scales cleanly for 0, 1, 5, 6, 7, 12, 25, 50, 100 titles across breakpoints', () => {
  assert.equal(fycCollectionPageSizeForWidth(1440), FYC_COLLECTION_PAGE_SIZE.desktop);
  assert.equal(fycCollectionPageSizeForWidth(1024), 6);
  assert.equal(fycCollectionPageSizeForWidth(1023), FYC_COLLECTION_PAGE_SIZE.tablet);
  assert.equal(fycCollectionPageSizeForWidth(768), 4);
  assert.equal(fycCollectionPageSizeForWidth(640), 4);
  assert.equal(fycCollectionPageSizeForWidth(639), FYC_COLLECTION_PAGE_SIZE.mobile);
  assert.equal(fycCollectionPageSizeForWidth(390), 3);

  const counts = [0, 1, 5, 6, 7, 12, 25, 50, 100];
  const sizes = [6, 4, 3];

  for (const count of counts) {
    const dossiers = buildFilmCollection(makeSyntheticItems(count, 1), undefined, LINEUP.companies);
    assert.equal(dossiers.length, count, `expected ${count} dossiers`);

    for (const size of sizes) {
      const expectedPages = count === 0 ? 1 : Math.ceil(count / size);
      const first = paginateFycList(dossiers, 1, size);
      assert.equal(first.totalPages, expectedPages, `count=${count} size=${size}`);
      assert.equal(first.page, 1);
      assert.equal(first.items.length, Math.min(count, size));

      // Out-of-bounds page clamps safely (no empty trailing page)
      const clampedHigh = paginateFycList(dossiers, expectedPages + 10, size);
      assert.equal(clampedHigh.page, expectedPages);
      if (count > 0) {
        assert.ok(clampedHigh.items.length > 0, `last page must never be empty for count=${count} size=${size}`);
        assert.equal(clampedHigh.end, count);
      }

      const clampedLow = paginateFycList(dossiers, -5, size);
      assert.equal(clampedLow.page, 1);

      // Walk every page and verify complete non-overlapping coverage
      const seen = new Set();
      for (let p = 1; p <= expectedPages; p++) {
        const slice = paginateFycList(dossiers, p, size);
        for (const d of slice.items) {
          assert.ok(!seen.has(d.filmKey), `duplicate ${d.filmKey} on page ${p}`);
          seen.add(d.filmKey);
        }
      }
      assert.equal(seen.size, count);
    }
  }
});

test('FYC-002: 250 coverage entries paginate at 12/page with filter-before-paginate', () => {
  const items = makeSyntheticItems(50, 5); // 250 entries
  assert.equal(items.length, 250);
  assert.equal(FYC_ARCHIVE_PAGE_SIZE, 12);

  const p1 = paginateFycList(items, 1, FYC_ARCHIVE_PAGE_SIZE);
  assert.equal(p1.totalPages, 21);
  assert.equal(p1.items.length, 12);
  assert.equal(p1.start, 1);
  assert.equal(p1.end, 12);

  const p21 = paginateFycList(items, 21, FYC_ARCHIVE_PAGE_SIZE);
  assert.equal(p21.items.length, 10);
  assert.equal(p21.start, 241);
  assert.equal(p21.end, 250);

  // Filter BEFORE paginate: videos only
  const videosOnly = items.filter((i) => i.kind === 'video');
  const vp1 = paginateFycList(videosOnly, 1, FYC_ARCHIVE_PAGE_SIZE);
  assert.equal(vp1.total, videosOnly.length);
  assert.equal(vp1.totalPages, Math.ceil(videosOnly.length / 12));
  assert.ok(vp1.items.every((i) => i.kind === 'video'));
});

test('FYC-003: Multi-article, multi-video, mixed-format films & View All Coverage threshold', () => {
  const items = makeSyntheticItems(1, 8); // 8 mixed entries on 1 film
  const [dossier] = buildFilmCollection(items, undefined, LINEUP.companies);
  assert.equal(dossier.items.length, 8);
  assert.equal(dossier.articleCount, 4);
  assert.equal(dossier.videoCount, 4);

  const collectionSrc = readFileSync(join(ROOT, 'src/components/fyc/FycFilmCollection.astro'), 'utf8');
  assert.match(collectionSrc, /const ROWS = 2;/);
  const moreMatches = collectionSrc.match(/film\.entries\.length > ROWS && \(\s*<(?:button|li)[\s\S]*?data-dossier-more/g) || [];
  assert.equal(moreMatches.length, 2, 'both flagship panel and grid cell gate View All Coverage behind entries.length > ROWS');
  assert.doesNotMatch(collectionSrc, /film\.entries\.length > 0 && \(\s*<(?:button|li)[\s\S]{0,120}?data-dossier-more/);
});

test('FYC-004: Missing artwork degrades cleanly without broken image sources', () => {
  const noArtItems = [
    {
      id: 'article:no-art',
      title: 'No Art Review',
      href: '/intel/no-art',
      external: false,
      kind: 'article',
      typeLabel: 'REVIEW',
      ymd: '2026-12-10',
      dateLabel: 'December 10, 2026',
      company: LINEUP.companies[0],
      outletLabel: LINEUP.companies[0].label,
      filmKey: 'no-art-film',
      filmTitle: 'No Art Film',
      priority: 0,
    },
  ];
  const [d] = buildFilmCollection(noArtItems, undefined, LINEUP.companies);
  assert.equal(d.image, undefined);
  assert.equal(d.imageSource, '');
});

test('FYC-005: Long titles, leading articles & numeric/punctuation titles sort & bucket cleanly', () => {
  assert.equal(fycTitleInitial('The Invite'), 'I');
  assert.equal(fycTitleInitial('A Quiet Place'), 'Q');
  assert.equal(fycTitleInitial('An Autumn Tale'), 'A');
  assert.equal(fycTitleInitial('2001: A Space Odyssey'), '#');
  assert.equal(fycTitleInitial('Michael'), 'M');
  assert.equal(fycTitleInitial('Dune: Part Three'), 'D');
  assert.equal(fycTitleInitial('Coyote vs. Acme'), 'C');
  assert.equal(fycTitleInitial('Hexed'), 'H');
});

test('FYC-006: Uncovered dataset titles stay in model but separate from covered primary collection', () => {
  const items = makeSyntheticItems(3, 1);
  const season = {
    titles: [
      { key: 'uncovered-one', title: 'Uncovered Title One', studioKey: 'neon' },
      { key: 'uncovered-two', title: 'Uncovered Title Two', studioKey: 'a24' },
    ],
  };
  const all = buildFilmCollection(items, season, LINEUP.companies);
  assert.equal(all.length, 5);
  assert.equal(all.filter((d) => d.items.length > 0).length, 3);
  assert.equal(all.filter((d) => d.items.length === 0).length, 2);

  const collectionSrc = readFileSync(join(ROOT, 'src/components/fyc/FycFilmCollection.astro'), 'utf8');
  assert.match(collectionSrc, /const coveredDossiers = dossiers\.filter\(\(d\) => d\.items\.length > 0\);/);
  assert.match(collectionSrc, /const uncoveredDossiers = dossiers\.filter\(\(d\) => d\.items\.length === 0\);/);
  assert.match(collectionSrc, /No HQ Coverage Yet/);
});

test('FYC-007: Zero-result studios refused, Michael Lionsgate attribution & Hexed coverage intact', () => {
  const liveInputs = {
    articles: ARTICLES.map((a) => ({
      ...a,
      link: a.hasBody && a.slug ? `/intel/${a.slug}` : a.link,
      isExternal: !(a.hasBody && a.slug),
    })),
    videos: VIDEOS.filter((v) => !v.isShort && !v.isLive).map((v) => ({
      ...v,
      link: v.youtubeId ? `https://www.youtube.com/watch?v=${v.youtubeId}` : v.link,
      thumbnailUrl: v.thumbnailUrl || v.thumbnail,
    })),
    companies: LINEUP.companies,
    distributors: LINEUP.distributors,
    allowMock: false,
  };
  const items = collectSeasonCoverage(OSCARS, liveInputs);
  const edition = buildEditorialEdition(items, OSCARS, LINEUP.companies);
  const strip = fycStripStudios(items, LINEUP.companies, LINEUP.otherGroup);

  // Every studio's tile states its own count, 0 included
  for (const c of LINEUP.companies) {
    assert.equal(strip.find((s) => s.key === c.key)?.count, items.filter((i) => i.company?.key === c.key).length, c.key);
  }

  // Michael attribution: Lionsgate alone (owner, 2026-12-23)
  const michaelMeta = OSCARS.titles.find((t) => t.key === 'michael');
  assert.equal(michaelMeta.studioKey, 'lionsgate');
  assert.deepEqual(michaelMeta.distributors, ['lionsgate']);
  const michaelDossier = edition.filmCollection.find((d) => d.filmKey === 'michael');
  assert.equal(michaelDossier.companyKey, 'lionsgate');
  assert.equal(michaelDossier.brandName, 'LIONSGATE');
  assert.equal(michaelDossier.items.length, items.filter((i) => i.filmKey === 'michael').length);

  // Hexed intact: every entry, article cover image
  const hexed = edition.filmCollection.find((d) => d.filmKey === 'hexed');
  const hexedItems = items.filter((i) => i.filmKey === 'hexed');
  assert.ok(hexedItems.length > 0);
  assert.equal(hexed.items.length, hexedItems.length);
  assert.equal(hexed.articleCount, hexedItems.filter((i) => i.kind === 'article').length);
  assert.equal(hexed.videoCount, hexedItems.filter((i) => i.kind === 'video').length);
  assert.equal(hexed.imageSource, 'article');
});

test('FYC-008: TV / series awards seasons reuse buildTitleCollection cleanly', () => {
  assert.equal(buildTitleCollection, buildFilmCollection);
  const shows = buildTitleCollection(
    makeSyntheticItems(8, 2),
    { titles: [{ key: 'show-extra', title: 'The Extra Show', kind: 'show', studioKey: 'apple' }] },
    LINEUP.companies,
  );
  assert.equal(shows.length, 9);
  assert.equal(shows.find((s) => s.filmKey === 'show-extra')?.companyKey, 'apple');
});

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
};

test('FYC-009: Real-browser pagination, disclaimer width, View All Coverage & deep link beyond page 1', async (t) => {
  if (!existsSync(join(DIST, 'fyc/oscars-2026/index.html'))) {
    t.skip('dist/client/fyc/oscars-2026/index.html not built');
    return;
  }
  const { default: puppeteer } = await import('puppeteer');
  const server = createServer(async (req, res) => {
    try {
      const urlPath = (req.url || '/').split('?')[0];
      let filePath = join(DIST, urlPath);
      try {
        const s = await stat(filePath);
        if (s.isDirectory()) filePath = join(filePath, 'index.html');
      } catch {
        filePath = join(DIST, urlPath, 'index.html');
      }
      const buf = await readFile(filePath);
      res.writeHead(200, { 'Content-Type': MIME[extname(filePath)] || 'application/octet-stream' });
      res.end(buf);
    } catch {
      res.writeHead(404);
      res.end('Not found');
    }
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  const browser = await puppeteer.launch({
    headless: 'new',
    args: ['--no-sandbox', '--disable-setuid-sandbox'],
  });

  try {
    // 1. Desktop 1440px: disclaimer spans editorial container, 5-film pager hidden, View All Coverage pruned
    const desktop = await browser.newPage();
    const errors = [];
    desktop.on('pageerror', (e) => errors.push(e.message));
    await desktop.setViewport({ width: 1440, height: 900 });
    await desktop.goto(`${baseUrl}/fyc/oscars-2026`, { waitUntil: 'domcontentloaded' });
    await desktop.waitForSelector('[data-fyc-section="collection"]');
    await new Promise((r) => setTimeout(r, 200));

    const dCheck = await desktop.evaluate(() => {
      const disc = document.querySelector('.fyc-trademark');
      const bridge = document.querySelector('.fyc-bridge');
      const pager = document.querySelector('[data-collection-pager]');
      const archivePager = document.querySelector('[data-archive-pager]');
      const cells = [...document.querySelectorAll('[data-fyc-dossier]')];
      const moreButtons = cells.map((c) => ({
        film: c.getAttribute('data-film'),
        hasMore: Boolean(c.querySelector('[data-dossier-more]')),
      }));
      return {
        discWidth: disc.getBoundingClientRect().width,
        bridgeWidth: bridge.getBoundingClientRect().width,
        discMaxWidth: getComputedStyle(disc).maxWidth,
        pagerHidden: pager.hidden,
        archivePagerHidden: archivePager.hidden,
        visibleCells: cells.filter((c) => !c.hidden).length,
        films: cells.map((c) => c.getAttribute('data-film')),
        archiveTotal: document.querySelectorAll('[data-fyc-archive-row]').length,
        archiveFilms: [...document.querySelectorAll('[data-fyc-archive-row]')].map((r) => r.getAttribute('data-film')),
        overflowX: document.documentElement.scrollWidth > window.innerWidth + 1,
        moreButtons,
      };
    });
    assert.ok(Math.abs(dCheck.discWidth - dCheck.bridgeWidth) <= 1, `disclaimer width ${dCheck.discWidth} should match bridge ${dCheck.bridgeWidth}`);
    assert.equal(dCheck.discMaxWidth, 'none');
    /* The totals are the page's own: the season grows with every piece. */
    const { films, archiveTotal } = dCheck;
    const size = FYC_COLLECTION_PAGE_SIZE;
    const pieces = (film) => dCheck.archiveFilms.filter((f) => f === film).length;
    assert.ok(films.length > 0 && archiveTotal > 0);
    assert.equal(dCheck.pagerHidden, films.length <= size.desktop, `${films.length} films, ${size.desktop} a page`);
    assert.equal(dCheck.archivePagerHidden, archiveTotal <= FYC_ARCHIVE_PAGE_SIZE, `${archiveTotal} archive entries, ${FYC_ARCHIVE_PAGE_SIZE} a page`);
    assert.equal(dCheck.visibleCells, Math.min(films.length, size.desktop));
    assert.equal(dCheck.overflowX, false);

    const byFilm = Object.fromEntries(dCheck.moreButtons.map((b) => [b.film, b.hasMore]));
    for (const film of films) assert.equal(byFilm[film], pieces(film) > 2, `${film} (${pieces(film)} entries): View All Coverage shows past two`);
    assert.equal(byFilm['hexed'], true, 'Hexed keeps View All Coverage');

    // View All Coverage click on Hexed filters archive
    await desktop.click('[data-fyc-dossier][data-film="hexed"] [data-dossier-more]');
    await new Promise((r) => setTimeout(r, 150));
    const archiveFiltered = await desktop.evaluate(() => ({
      count: document.querySelector('[data-archive-count]').textContent,
      visibleRows: [...document.querySelectorAll('[data-fyc-archive-row]')].filter((r) => !r.hidden).length,
    }));
    assert.equal(archiveFiltered.visibleRows, Math.min(pieces('hexed'), FYC_ARCHIVE_PAGE_SIZE));
    assert.match(archiveFiltered.count, new RegExp(`Showing ${pieces('hexed')} of ${archiveTotal}`));
    assert.deepEqual(errors, []);
    await desktop.close();

    // 1b. The controls answer while pictures are still arriving. astro:page-load
    // waits for every image, so on a slow connection a press did nothing.
    const slow = await browser.newPage();
    await slow.setViewport({ width: 1440, height: 900 });
    await slow.setRequestInterception(true);
    const held = [];
    slow.on('request', (r) => { if (r.resourceType() === 'image') held.push(r); else r.continue(); });
    await slow.goto(`${baseUrl}/fyc/oscars-2026`, { waitUntil: 'domcontentloaded' });
    const early = await slow.evaluate(() => {
      const loading = document.readyState !== 'complete';
      document.querySelector('[data-fyc-dossier][data-film="hexed"] [data-dossier-more]').click();
      return { loading, rows: [...document.querySelectorAll('[data-fyc-archive-row]')].filter((r) => !r.hidden).length };
    });
    held.forEach((r) => r.abort().catch(() => {}));
    await slow.close();
    assert.equal(early.loading, true, 'the check only means something before load');
    assert.equal(early.rows, Math.min(pieces('hexed'), FYC_ARCHIVE_PAGE_SIZE), 'View All Coverage works before the pictures are in');

    // 2. Tablet 768px: the collection pages, disclaimer full container width
    const tablet = await browser.newPage();
    await tablet.setViewport({ width: 768, height: 1024 });
    await tablet.goto(`${baseUrl}/fyc/oscars-2026`, { waitUntil: 'domcontentloaded' });
    await new Promise((r) => setTimeout(r, 200));
    const tCheck = await tablet.evaluate(() => ({
      discWidth: document.querySelector('.fyc-trademark').getBoundingClientRect().width,
      bridgeWidth: document.querySelector('.fyc-bridge').getBoundingClientRect().width,
      pagerHidden: document.querySelector('[data-collection-pager]').hidden,
      status: document.querySelector('[data-collection-page-status]').textContent.trim(),
      visibleCells: [...document.querySelectorAll('[data-fyc-dossier]')].filter((c) => !c.hidden).length,
      overflowX: document.documentElement.scrollWidth > window.innerWidth + 1,
    }));
    assert.ok(Math.abs(tCheck.discWidth - tCheck.bridgeWidth) <= 1);
    const tabletPages = Math.ceil(films.length / size.tablet);
    assert.ok(tabletPages > 1, 'the season has more than one tablet page');
    assert.equal(tCheck.pagerHidden, false);
    assert.equal(tCheck.status, `Page 1 of ${tabletPages}`);
    assert.equal(tCheck.visibleCells, size.tablet);
    assert.equal(tCheck.overflowX, false);

    // Next page -> the next films in order
    await tablet.click('[data-collection-next]');
    await new Promise((r) => setTimeout(r, 150));
    const tP2 = await tablet.evaluate(() => ({
      status: document.querySelector('[data-collection-page-status]').textContent.trim(),
      visibleFilms: [...document.querySelectorAll('[data-fyc-dossier]')].filter((c) => !c.hidden).map((c) => c.getAttribute('data-film')),
    }));
    assert.equal(tP2.status, `Page 2 of ${tabletPages}`);
    assert.deepEqual(tP2.visibleFilms, films.slice(size.tablet, size.tablet * 2));
    await tablet.close();

    // 3. Mobile 390px: a deep link to the last film jumps straight to its page
    const lastFilm = films.at(-1);
    const mobilePages = Math.ceil(films.length / size.mobile);
    assert.ok(mobilePages > 1, 'the last film is past page 1 on a phone');
    const mobile = await browser.newPage();
    await mobile.setViewport({ width: 390, height: 844 });
    await mobile.goto(`${baseUrl}/fyc/oscars-2026?film=${lastFilm}`, { waitUntil: 'domcontentloaded' });
    await new Promise((r) => setTimeout(r, 250));
    const mDeep = await mobile.evaluate(() => ({
      discWidth: document.querySelector('.fyc-trademark').getBoundingClientRect().width,
      bridgeWidth: document.querySelector('.fyc-bridge').getBoundingClientRect().width,
      status: document.querySelector('[data-collection-page-status]').textContent.trim(),
      visibleFilms: [...document.querySelectorAll('[data-fyc-dossier]')].filter((c) => !c.hidden).map((c) => c.getAttribute('data-film')),
      featuredFilm: document.querySelector('[data-collection-panel].is-current')?.getAttribute('data-film'),
      overflowX: document.documentElement.scrollWidth > window.innerWidth + 1,
    }));
    assert.ok(Math.abs(mDeep.discWidth - mDeep.bridgeWidth) <= 1);
    assert.equal(mDeep.status, `Page ${mobilePages} of ${mobilePages}`, 'deep link beyond page 1 auto-advances collection pager');
    assert.ok(mDeep.visibleFilms.includes(lastFilm));
    assert.equal(mDeep.featuredFilm, lastFilm);
    assert.equal(mDeep.overflowX, false);
    await mobile.close();
  } finally {
    await browser.close();
    server.close();
  }
});
