/**
 * Real-browser & HTML verification suite for Title Hubs (/titles & /titles/[slug]).
 *
 * Expects a preview build (`WORKERS_CI_BRANCH=feat/nav-and-reach npm run build`)
 * in `dist/client/titles/`.
 *
 * Optionally pass `CAPTURE_DIR=/abs/path` to save 1440px and 390px screenshots
 * outside the repository workspace.
 */
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { launchTestBrowser } from './e2e-browser.mjs';

const DIST = path.resolve('dist/client');
const TITLES_DIR = path.join(DIST, 'titles');
const CAPTURE_DIR = process.env.CAPTURE_DIR ? path.resolve(process.env.CAPTURE_DIR) : null;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.woff2': 'font/woff2',
  '.json': 'application/json',
  '.ico': 'image/x-icon',
  '.xml': 'application/xml',
  '.txt': 'text/plain; charset=utf-8',
};

function startDistServer() {
  if (!fs.existsSync(TITLES_DIR)) {
    throw new Error(
      `Missing built preview titles at ${TITLES_DIR}. Run "WORKERS_CI_BRANCH=feat/nav-and-reach npm run build" first.`,
    );
  }
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
      let filePath = path.join(DIST, urlPath);
      if (fs.existsSync(filePath) && fs.statSync(filePath).isDirectory()) {
        filePath = path.join(filePath, 'index.html');
      } else if (!path.extname(filePath) && fs.existsSync(path.join(filePath, 'index.html'))) {
        filePath = path.join(filePath, 'index.html');
      } else if (!path.extname(filePath) && fs.existsSync(filePath + '.html')) {
        filePath = filePath + '.html';
      }
      if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
        res.statusCode = 404;
        res.end('Not found');
        return;
      }
      const ext = path.extname(filePath).toLowerCase();
      res.setHeader('Content-Type', MIME[ext] || 'application/octet-stream');
      fs.createReadStream(filePath).pipe(res);
    });
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolve({ server, base: `http://127.0.0.1:${port}` });
    });
  });
}

function listBuiltTitleSlugs() {
  return fs
    .readdirSync(TITLES_DIR, { withFileTypes: true })
    .filter((d) => d.isDirectory() && fs.existsSync(path.join(TITLES_DIR, d.name, 'index.html')))
    .map((d) => d.name)
    .sort();
}

let passed = 0;
function check(label, fn) {
  fn();
  passed += 1;
  console.log(`  ✓ ${label}`);
}

const slugs = listBuiltTitleSlugs();
console.log(`\nBuilt title hubs (${slugs.length}): ${slugs.join(', ')}`);

assert.ok(slugs.length >= 4, 'expected built title hubs');
for (const required of ['avengers-doomsday', 'hexed', 'lanterns', 'grand-theft-auto-vi']) {
  assert.ok(slugs.includes(required), `expected /titles/${required} to be built`);
}

// Verify deadpool-and-wolverine is cleanly omitted (< 3 published pieces)
check('deadpool-and-wolverine cleanly omitted (< 3 published pieces after leak cleanup)', () => {
  assert.ok(
    !slugs.includes('deadpool-and-wolverine'),
    'deadpool-and-wolverine should not appear in built >= 3 title hubs',
  );
});

// Static HTML checks across ALL generated hubs + /titles index
for (const slug of slugs) {
  const html = fs.readFileSync(path.join(TITLES_DIR, slug, 'index.html'), 'utf8');
  check(`${slug}: noindex, BreadcrumbList JSON-LD, no TODO comment`, () => {
    assert.match(html, /<meta name="robots" content="noindex/i);
    assert.match(html, /"@type":"BreadcrumbList"/);
    assert.match(html, /href="\/titles"/);
    assert.doesNotMatch(html, /TODO\(Andrew\)/);
  });
}

check('/titles directory: noindex, Browse Titles, filter controls, omits deadpool-and-wolverine', () => {
  const html = fs.readFileSync(path.join(TITLES_DIR, 'index.html'), 'utf8');
  assert.match(html, /<meta name="robots" content="noindex/i);
  assert.match(html, /Browse Titles/i);
  assert.match(html, /data-title-filter="film"/);
  assert.match(html, /data-title-filter="tv"/);
  assert.match(html, /data-title-filter="game"/);
  assert.doesNotMatch(html, /\/titles\/deadpool-and-wolverine/);
});

// Deep browser verification
if (CAPTURE_DIR) fs.mkdirSync(CAPTURE_DIR, { recursive: true });
const { server, base } = await startDistServer();
const browser = await launchTestBrowser();

try {
  const page = await browser.newPage();
  await page.setCacheEnabled(false);

  // 1. /titles directory interactive filter test + screenshots
  await page.setViewport({ width: 1440, height: 900 });
  await page.goto(`${base}/titles`, { waitUntil: 'networkidle2' });
  await page.evaluate(() => document.fonts.ready);

  const dirCheck = await page.evaluate(() => {
    const main = document.querySelector('main.titles-dir-page');
    const crumb = document.querySelector('nav[aria-label="Breadcrumb"]');
    const allCards = document.querySelectorAll('.titles-dir-item');
    const hasEmDash = /\u2014/.test(main?.innerText || '');
    const rounded = [];
    main?.querySelectorAll('*').forEach((el) => {
      const r = getComputedStyle(el).borderRadius;
      if (r && r !== '0px') rounded.push({ cls: el.className, r });
    });
    const cinzel = [];
    main?.querySelectorAll('*').forEach((el) => {
      const f = getComputedStyle(el).fontFamily;
      if (/cinzel/i.test(f)) cinzel.push(el.className);
    });
    return {
      cardCount: allCards.length,
      crumbTop: crumb ? crumb.getBoundingClientRect().top : 0,
      hasEmDash,
      rounded,
      cinzel,
      overflowX: document.documentElement.scrollWidth > window.innerWidth + 1,
    };
  });

  check('/titles desktop layout, clearance, zero em dash, square edges, no Cinzel', () => {
    assert.equal(dirCheck.cardCount, slugs.length);
    assert.ok(dirCheck.crumbTop >= 135, `expected crumbTop >= 135, got ${dirCheck.crumbTop}`);
    assert.equal(dirCheck.hasEmDash, false, 'em dash found in /titles rendered text');
    assert.deepEqual(dirCheck.rounded, [], `rounded elements found: ${JSON.stringify(dirCheck.rounded)}`);
    assert.deepEqual(dirCheck.cinzel, [], `Cinzel used on /titles: ${JSON.stringify(dirCheck.cinzel)}`);
    assert.equal(dirCheck.overflowX, false, 'horizontal overflow on /titles desktop');
  });

  // Test filter button click
  await page.click('[data-title-filter="tv"]');
  const tvVisible = await page.evaluate(() => {
    return Array.from(document.querySelectorAll('.titles-dir-item')).filter((el) => !el.hidden).length;
  });
  check('/titles TV filter works interactively', () => {
    assert.ok(tvVisible >= 1 && tvVisible < slugs.length, `unexpected TV visible count: ${tvVisible}`);
  });
  await page.click('[data-title-filter="all"]');

  if (CAPTURE_DIR) {
    await page.screenshot({ path: path.join(CAPTURE_DIR, 'titles-dir-1440.png'), fullPage: true });
    await page.setViewport({ width: 390, height: 844 });
    await page.evaluate(() => new Promise((r) => setTimeout(r, 200)));
    await page.screenshot({ path: path.join(CAPTURE_DIR, 'titles-dir-390.png'), fullPage: true });
  }

  // 2. Test EVERY generated title hub at 1440px and 390px
  const summaryRows = [];
  const screenshotTargets = new Set(['avengers-doomsday', 'hexed', 'lanterns', 'grand-theft-auto-vi']);

  for (const slug of slugs) {
    await page.setViewport({ width: 1440, height: 900 });
    await page.goto(`${base}/titles/${slug}`, { waitUntil: 'networkidle2' });
    await page.evaluate(() => document.fonts.ready);

    const desktop = await page.evaluate(() => {
      const main = document.querySelector('main.title-page');
      const crumb = document.querySelector('nav[aria-label="Breadcrumb"]');
      const h1 = document.querySelector('h1.title-heading');
      const container = document.querySelector('.title-page-inner');
      const shorts = Array.from(document.querySelectorAll('.title-short-card'));
      const shortTitles = shorts.map((el) => el.querySelector('.title-short-title')?.textContent?.trim() || '');
      const ledgerLinks = Array.from(document.querySelectorAll('.title-ledger-link'));
      const highlightLinks = Array.from(document.querySelectorAll('.title-highlight-card'));
      const relatedLinks = Array.from(document.querySelectorAll('.title-related-link')).map((a) => ({
        text: a.textContent?.replace(/\s*→\s*$/, '').trim(),
        href: a.getAttribute('href'),
      }));
      const hasEmDash = /\u2014/.test(main?.innerText || '');
      const rounded = [];
      main?.querySelectorAll('*').forEach((el) => {
        const r = getComputedStyle(el).borderRadius;
        if (r && r !== '0px') rounded.push({ cls: String(el.className), r });
      });
      const cinzel = [];
      main?.querySelectorAll('*').forEach((el) => {
        const f = getComputedStyle(el).fontFamily;
        if (/cinzel/i.test(f)) cinzel.push(String(el.className));
      });
      const visibleHrefs = Array.from(main?.querySelectorAll('a[href]') || []).map((a) => ({
        href: a.getAttribute('href'),
        action: a.getAttribute('data-action'),
        text: a.textContent?.replace(/\s+/g, ' ').trim(),
      }));
      const hasLeadImg = Boolean(document.querySelector('.title-lead-img'));
      const leadIsFallback = Boolean(document.querySelector('.title-lead-plate.is-fallback-only'));
      const hasShortsSection = Boolean(document.getElementById('title-shorts'));
      const hasArchiveSection = Boolean(document.getElementById('title-archive'));
      const hasRelatedSection = Boolean(document.getElementById('title-related'));
      const maxWidthPx = container ? container.getBoundingClientRect().width : 0;
      const statsText = document.querySelector('.title-desk-stats')?.textContent?.replace(/\s+/g, ' ').trim() || '';
      const hasOverflowIframe = Array.from(main?.querySelectorAll('iframe') || []).some((f) => {
        let p = f.parentElement;
        while (p) {
          if (getComputedStyle(p).overflow === 'hidden') return true;
          p = p.parentElement;
        }
        return false;
      });
      const modalIframeSrc = document.getElementById('modal-iframe')?.getAttribute('src') || '';
      return {
        title: h1?.textContent?.trim(),
        crumbTop: crumb ? crumb.getBoundingClientRect().top : 0,
        maxWidthPx,
        hasEmDash,
        rounded,
        cinzel,
        overflowX: document.documentElement.scrollWidth > window.innerWidth + 1,
        shortsCount: shorts.length,
        shortTitles,
        ledgerCount: ledgerLinks.length,
        highlightCount: highlightLinks.length,
        relatedLinks,
        visibleHrefs,
        hasLeadImg,
        leadIsFallback,
        hasShortsSection,
        hasArchiveSection,
        hasRelatedSection,
        statsText,
        hasOverflowIframe,
        modalIframeSrc,
      };
    });

    summaryRows.push({
      slug,
      stats: desktop.statsText,
      shorts: desktop.shortsCount,
      ledger: desktop.ledgerCount,
      highlights: desktop.highlightCount,
      related: desktop.relatedLinks.length,
    });

    check(`${slug} (1440px): clearance, <=1088px dossier, zero em dashes, square edges, no Cinzel, no overflow`, () => {
      assert.ok(desktop.crumbTop >= 135, `crumbTop=${desktop.crumbTop}`);
      assert.ok(desktop.maxWidthPx <= 1089, `expected container <= 1088px, got ${desktop.maxWidthPx}`);
      assert.equal(desktop.hasEmDash, false, `em dash in ${slug}`);
      assert.deepEqual(desktop.rounded, [], `rounded in ${slug}: ${JSON.stringify(desktop.rounded)}`);
      assert.deepEqual(desktop.cinzel, [], `Cinzel in ${slug}: ${JSON.stringify(desktop.cinzel)}`);
      assert.equal(desktop.overflowX, false, `horizontal overflow on ${slug} desktop`);
      assert.equal(desktop.hasOverflowIframe, false, `iframe under overflow:hidden on ${slug}`);
    });

    // Deep checks on target titles
    if (slug === 'avengers-doomsday') {
      check('avengers-doomsday deep: >=7 Shorts, hashtags stripped, Marvel + Doomsday Premiere links', () => {
        assert.ok(desktop.shortsCount >= 7, `expected >= 7 Shorts, got ${desktop.shortsCount}`);
        assert.ok(
          desktop.shortTitles.every((t) => !/#\w+/.test(t)),
          `hashtags leaked into Short card title: ${JSON.stringify(desktop.shortTitles)}`,
        );
        const relHrefs = desktop.relatedLinks.map((r) => r.href);
        assert.ok(relHrefs.includes('/featured/marvel-comics'), `missing Marvel hub link: ${relHrefs}`);
        assert.ok(
          relHrefs.includes('/events/avengers-doomsday-premiere'),
          `missing Doomsday event link: ${relHrefs}`,
        );
      });
    }

    if (slug === 'hexed') {
      check('hexed deep: companion /videos/[slug] preferred without modal hijack, 9 Shorts, Disney link', () => {
        const companionHref = '/videos/disneys-hexed-review-an-original-story-that-earns-its-magic';
        const companionLinks = desktop.visibleHrefs.filter((l) => l.href === companionHref);
        assert.ok(companionLinks.length >= 1, 'Hexed companion page link missing');
        assert.ok(
          companionLinks.every((l) => l.action !== 'open-video'),
          'Hexed companion link must navigate directly, not hijack with open-video modal',
        );
        assert.ok(
          companionLinks.some((l) => /watch & read/i.test(l.text || '')),
          'Hexed companion link should show Watch & read cue',
        );
        assert.equal(desktop.shortsCount, 9, `expected 9 Hexed Shorts, got ${desktop.shortsCount}`);
        assert.ok(
          desktop.relatedLinks.some((r) => r.href === '/featured/disney'),
          `missing Disney hub link: ${JSON.stringify(desktop.relatedLinks)}`,
        );
      });
    }

    if (slug === 'lanterns') {
      check('lanterns deep: 26 Shorts, split ledger, DC + Warner Bros. + HBO Max links', () => {
        assert.equal(desktop.shortsCount, 26, `expected 26 Lanterns Shorts, got ${desktop.shortsCount}`);
        assert.ok(desktop.ledgerCount >= 8, `expected rich ledger, got ${desktop.ledgerCount}`);
        const relHrefs = desktop.relatedLinks.map((r) => r.href);
        assert.ok(relHrefs.includes('/featured/dc-comics'), `missing DC link: ${relHrefs}`);
        assert.ok(relHrefs.includes('/featured/warner-bros'), `missing Warner Bros. link: ${relHrefs}`);
        assert.ok(relHrefs.includes('/featured/hbo-max'), `missing HBO Max link: ${relHrefs}`);
      });
    }

    if (slug === 'grand-theft-auto-vi') {
      check('grand-theft-auto-vi deep: article-only, Shorts omitted, Related links resolved, 3 ledger rows', () => {
        assert.equal(desktop.hasShortsSection, false, 'GTA VI must omit empty Shorts rail');
        assert.equal(desktop.ledgerCount, 3, `expected all 3 articles in GTA VI ledger, got ${desktop.ledgerCount}`);
        const relHrefs = desktop.relatedLinks.map((r) => r.href);
        assert.ok(relHrefs.includes('/events/the-game-awards-2026'), `expected The Game Awards event link: ${relHrefs}`);
      });
    }

    if (CAPTURE_DIR && screenshotTargets.has(slug)) {
      await page.evaluate(async () => {
        const imgs = Array.from(document.querySelectorAll('img[data-hq-thumb]'));
        imgs.forEach((img) => { img.loading = 'eager'; });
        await Promise.all(
          imgs.map((img) =>
            img.complete
              ? Promise.resolve()
              : new Promise((res) => {
                  img.addEventListener('load', res, { once: true });
                  img.addEventListener('error', res, { once: true });
                  setTimeout(res, 2500);
                }),
          ),
        );
      });
      await page.screenshot({ path: path.join(CAPTURE_DIR, `${slug}-1440.png`), fullPage: true });
    }

    // Mobile 390px overflow + header wrapping check
    await page.setViewport({ width: 390, height: 844 });
    await page.evaluate(() => new Promise((r) => setTimeout(r, 150)));
    const mobileOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1,
    );
    check(`${slug} (390px): zero horizontal overflow`, () => {
      assert.equal(mobileOverflow, false, `horizontal overflow on ${slug} mobile`);
    });

    if (CAPTURE_DIR && screenshotTargets.has(slug)) {
      await page.screenshot({ path: path.join(CAPTURE_DIR, `${slug}-390.png`), fullPage: true });
    }
  }

  console.log('\nBuilt Title Hub Summary:');
  for (const r of summaryRows) {
    console.log(`  - ${r.slug}: ${r.stats} (shorts=${r.shorts}, ledger=${r.ledger}, highlights=${r.highlights}, related=${r.related})`);
  }
  console.log(`\n✅ e2e-title-hubs: ${passed} checks passed across ${slugs.length} title hubs.`);
} finally {
  await browser.close();
  server.close();
}
