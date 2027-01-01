/**
 * Real-browser & HTML verification suite for Title Hubs (/titles & /titles/[slug]).
 *
 * Environment-aware via `titlesEnabled(process.env, 'build')`:
 *   - Titles on (the default): verifies `/titles`, every generated
 *     `/titles/[slug]`, the integrated Hexed stage, and `/videos/[slug]` pages.
 *   - PUBLIC_ENABLE_TITLES=false: verifies zero `/titles` routes, links, search
 *     entries, sitemaps, or local-cms references, with `/videos/[slug]` intact.
 *
 * Optionally pass `CAPTURE_DIR=/abs/path` to save 1440px and 390px screenshots
 * outside the repository workspace.
 */
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { launchTestBrowser } from './e2e-browser.mjs';
import { titlesEnabled } from '../src/lib/preview-origin.mjs';

const DIST = path.resolve('dist/client');
const TITLES_DIR = path.join(DIST, 'titles');
const CAPTURE_DIR = process.env.CAPTURE_DIR ? path.resolve(process.env.CAPTURE_DIR) : null;
const EXPECT_TITLES = titlesEnabled(process.env, 'build');
const HEXED_VIDEO_SLUG = 'disneys-hexed-review-an-original-story-that-earns-its-magic';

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
  if (!fs.existsSync(DIST)) {
    throw new Error(`Missing built site at ${DIST}. Run "npm run build" first.`);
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

// ── PRODUCTION ISOLATION MODE ────────────────────────────────────────────────
if (!EXPECT_TITLES) {
  console.log('\nTitles E2E mode: OFF (titlesEnabled=false)');

  check('dist/client/titles directory does not exist in production', () => {
    assert.equal(fs.existsSync(TITLES_DIR), false, `unexpected /titles directory in production build: ${TITLES_DIR}`);
  });

  const samplePages = ['index.html', 'feed/index.html', 'intel/index.html', 'events/index.html', 'featured/index.html'];
  for (const rel of samplePages) {
    const full = path.join(DIST, rel);
    if (!fs.existsSync(full)) continue;
    check(`production ${rel} has zero /titles links`, () => {
      const html = fs.readFileSync(full, 'utf8');
      assert.doesNotMatch(html, /href="\/titles(?:\/|")/i, `found /titles link in production ${rel}`);
    });
  }

  const searchIndexPath = path.join(DIST, 'search-index.json');
  if (fs.existsSync(searchIndexPath)) {
    check('production search-index.json has zero /titles entries', () => {
      const raw = fs.readFileSync(searchIndexPath, 'utf8');
      assert.doesNotMatch(raw, /"\/titles(?:\/|")/i, 'found /titles entry in production search-index.json');
    });
  }

  const sitemaps = fs.readdirSync(DIST).filter((f) => /^sitemap.*\.xml$/i.test(f));
  for (const sm of sitemaps) {
    check(`production ${sm} has zero /titles URLs`, () => {
      const xml = fs.readFileSync(path.join(DIST, sm), 'utf8');
      assert.doesNotMatch(xml, /\/titles(?:\/|<)/i, `found /titles URL in production ${sm}`);
    });
  }

  const localCmsPath = path.join(DIST, 'local-cms');
  if (fs.existsSync(localCmsPath)) {
    check('production local-cms has zero /titles references', () => {
      const stack = [localCmsPath];
      while (stack.length > 0) {
        const cur = stack.pop();
        for (const entry of fs.readdirSync(cur, { withFileTypes: true })) {
          const next = path.join(cur, entry.name);
          if (entry.isDirectory()) stack.push(next);
          else if (/\.(html|js|json)$/i.test(entry.name)) {
            const text = fs.readFileSync(next, 'utf8');
            assert.doesNotMatch(text, /\/titles\//i, `found /titles reference in production ${next}`);
          }
        }
      }
    });
  }

  const hexedVideoFile = path.join(DIST, 'videos', HEXED_VIDEO_SLUG, 'index.html');
  check('production preserves standalone /videos/[slug] companion page', () => {
    assert.equal(fs.existsSync(hexedVideoFile), true, `missing standalone video page: ${hexedVideoFile}`);
  });

  const { server, base } = await startDistServer();
  const browser = await launchTestBrowser();
  try {
    const page = await browser.newPage();
    await page.setCacheEnabled(false);

    const titlesRes = await page.goto(`${base}/titles`, { waitUntil: 'networkidle2' });
    check('production /titles returns 404', () => {
      assert.equal(titlesRes?.status(), 404, `expected 404 for /titles in production, got ${titlesRes?.status()}`);
    });

    const videoRes = await page.goto(`${base}/videos/${HEXED_VIDEO_SLUG}`, { waitUntil: 'networkidle2' });
    check('production /videos/[slug] loads 200 with intact heading', async () => {
      assert.equal(videoRes?.status(), 200, `expected 200 for /videos/${HEXED_VIDEO_SLUG}`);
    });
    const videoTitle = await page.$eval('main h1', (el) => el.textContent?.trim() || '');
    assert.ok(videoTitle.length > 0, 'standalone /videos/[slug] missing h1');

    console.log(`\n✅ e2e-title-hubs (production isolation): ${passed} checks passed.`);
  } finally {
    await browser.close();
    server.close();
  }
  process.exit(0);
}

// ── PREVIEW MODE ─────────────────────────────────────────────────────────────
if (!fs.existsSync(TITLES_DIR)) {
  throw new Error(
    `Missing built preview titles at ${TITLES_DIR}. Run "WORKERS_CI_BRANCH=feat/nav-and-reach npm run build" first.`,
  );
}

const slugs = listBuiltTitleSlugs();
console.log(`\nTitles E2E mode: ON (titlesEnabled=true) — ${slugs.length} hubs: ${slugs.join(', ')}`);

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
  check(`${slug}: indexable, BreadcrumbList JSON-LD, no TODO comment`, () => {
    assert.doesNotMatch(html, /<meta name="robots" content="noindex/i);
    assert.match(html, /"@type":"BreadcrumbList"/);
    assert.match(html, /href="\/titles"/);
    assert.doesNotMatch(html, /TODO\(Andrew\)/);
  });
}

check('/titles directory: indexable, Browse Titles, filter controls, omits deadpool-and-wolverine', () => {
  const html = fs.readFileSync(path.join(TITLES_DIR, 'index.html'), 'utf8');
  assert.doesNotMatch(html, /<meta name="robots" content="noindex/i);
  assert.match(html, /Browse Titles/i);
  assert.match(html, /data-title-filter="film"/);
  assert.match(html, /data-title-filter="tv"/);
  assert.match(html, /data-title-filter="game"/);
  assert.doesNotMatch(html, /TV Series/i, 'the site says TV, never TV Series');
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
    const crumb = document.querySelector('.titles-dir-eyebrow');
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

  const dirArt = await page.evaluate(async () => {
    const out = [];
    for (const img of document.querySelectorAll('.art-tile-art img')) {
      img.loading = 'eager';
      out.push({ href: img.closest('a').getAttribute('href'), src: img.getAttribute('src') });
    }
    return out;
  });
  check('/titles: every card carries art, and no two titles share a picture', () => {
    assert.equal(dirArt.length, slugs.length, 'a title card has no art');
    assert.equal(new Set(dirArt.map((a) => a.src)).size, dirArt.length, `shared art: ${JSON.stringify(dirArt)}`);
  });

  /* Art and the name only: counts and dates on a tile are noise (owner). */
  const noisy = await page.$$eval('.titles-dir-item a, [data-title-filter]', (els) => els.map((el) => el.textContent.replace(/\s+/g, ' ').trim())
    .filter((t) => /updated|\d+ (article|video|short)|\d{4}$|(film|tv|games) \d/i.test(t)));
  check('/titles: no counts or dates on the tiles or the filters', () => assert.deepEqual(noisy, []));
  const dirUpdated = await page.$eval('.titles-dir-eyebrow', (el) => el.textContent.match(/Updated ([A-Z][a-z]{2} \d{1,2}, \d{4})/i)?.[1] || '');
  const hubDates = [];
  const columns = async (width) => {
    await page.setViewport({ width, height: 900 });
    return page.$eval('#titles-dir-grid .tile-grid', (g) => getComputedStyle(g).gridTemplateColumns.split(' ').length);
  };
  const cols = [await columns(390), await columns(1024), await columns(1440)];
  check('/titles: 2, 3 and 3 across at 390, 1024 and 1440', () => assert.deepEqual(cols, [2, 3, 3]));

  // Test filter button click
  const filterWidths = await page.$$eval('[data-title-filter]', (els) => els.map((el) => Math.round(el.getBoundingClientRect().width)));
  check('/titles: Film, TV and Games are the same size', () => assert.ok(Math.max(...filterWidths) - Math.min(...filterWidths) <= 1, String(filterWidths)));
  await page.click('[data-title-filter="tv"]');
  const tvVisible = await page.evaluate(() => {
    return Array.from(document.querySelectorAll('.titles-dir-item')).filter((el) => !el.hidden).length;
  });
  check('/titles TV filter works interactively', () => {
    assert.ok(tvVisible >= 1 && tvVisible < slugs.length, `unexpected TV visible count: ${tvVisible}`);
  });
  /* No "All" button on this site: pressing the active filter again clears it. */
  await page.click('[data-title-filter="tv"]');
  const cleared = await page.evaluate(() => ({
    visible: [...document.querySelectorAll('.titles-dir-item')].filter((el) => !el.hidden).length,
    pressed: document.querySelectorAll('[data-title-filter][aria-pressed="true"]').length,
    all: document.querySelectorAll('[data-title-filter="all"]').length,
  }));
  check('/titles: pressing the active filter again shows every title', () =>
    assert.deepEqual(cleared, { visible: slugs.length, pressed: 0, all: 0 }));

  const filterRows = [];
  for (const width of [320, 390, 768]) {
    await page.setViewport({ width, height: 844 });
    filterRows.push(await page.$$eval('[data-title-filter]', (els) => ({
      rows: new Set(els.map((el) => Math.round(el.getBoundingClientRect().top))).size,
      fits: els.every((el) => el.scrollWidth <= el.clientWidth && el.getBoundingClientRect().right <= innerWidth),
    })));
  }
  check('/titles: the filters stay on one row at 320, 390 and 768', () =>
    assert.deepEqual(filterRows, Array(3).fill({ rows: 1, fits: true })));
  await page.setViewport({ width: 1440, height: 900 });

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
      const container = document.querySelector('#title-archive');
      const shorts = Array.from(document.querySelectorAll('#title-shorts [data-short]'));
      const shortTitles = shorts.map((el) => el.querySelector('.short-tile-title')?.textContent?.trim() || '');
      const ledgerLinks = Array.from(document.querySelectorAll('.title-ledger-link'));
      const highlightLinks = Array.from(document.querySelectorAll('.title-highlight-card'));
      const relatedLinks = Array.from(document.querySelectorAll('#title-related .logo-panel-tile')).map((a) => ({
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
      const hasOpenVideoHijack = Boolean(main?.querySelector('[data-action="open-video"]'));
      const hasStageCompanion = Boolean(document.querySelector('[data-stage-companion]'));
      const hasStagePlayerSlot = Boolean(document.querySelector('[data-stage-player-slot]'));
      const stageCompanionText = document.querySelector('[data-stage-companion]')?.textContent?.trim() || '';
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
      return {
        title: h1?.textContent?.trim() || h1?.querySelector('img')?.alt,
        heroArt: Boolean(document.querySelector('.title-hero-art img')),
        highImages: document.querySelectorAll('main img[fetchpriority="high"]').length,
        gutter: container ? Math.round(container.getBoundingClientRect().left) : 0,
        updated: document.querySelector('.title-desk-stats')?.textContent.match(/Updated ([A-Z][a-z]{2} \d{1,2}, \d{4})/i)?.[1] || '',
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
        hasOpenVideoHijack,
        hasStageCompanion,
        hasStagePlayerSlot,
        stageCompanionText,
        hasShortsSection,
        hasArchiveSection,
        hasRelatedSection,
        statsText,
        hasOverflowIframe,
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

    check(`${slug} (1440px): clearance, full-width gutters, hero, zero em dashes, square edges, no Cinzel, no overflow`, () => {
      assert.ok(desktop.crumbTop >= 135, `crumbTop=${desktop.crumbTop}`);
      /* --page-gutter: 3.5% of the window, the same line every page starts on. */
      assert.ok(Math.abs(desktop.gutter - 1440 * 0.035) <= 2, `content starts on the page gutter, got ${desktop.gutter}`);
      assert.ok(desktop.title, 'the hero names the title, in type or by its logo\'s alt');
      assert.ok(desktop.highImages <= 1, 'one high-priority image');
      assert.ok(Date.parse(desktop.updated), 'the hub shows its date');
      hubDates.push(desktop.updated);
      assert.equal(desktop.hasEmDash, false, `em dash in ${slug}`);
      assert.deepEqual(desktop.rounded, [], `rounded in ${slug}: ${JSON.stringify(desktop.rounded)}`);
      assert.deepEqual(desktop.cinzel, [], `Cinzel in ${slug}: ${JSON.stringify(desktop.cinzel)}`);
      assert.equal(desktop.overflowX, false, `horizontal overflow on ${slug} desktop`);
      assert.equal(desktop.hasOverflowIframe, false, `iframe under overflow:hidden on ${slug}`);
    });

    // Deep checks on target titles (source-derived / non-hardcoded counts)
    if (slug === 'avengers-doomsday') {
      check('avengers-doomsday deep: Shorts present, hashtags stripped, Marvel + Doomsday Premiere links', () => {
        assert.ok(desktop.shortsCount >= 1, `expected >= 1 Short, got ${desktop.shortsCount}`);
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
      check('hexed deep: integrated stage companion without modal hijack, Shorts present, Disney link', () => {
        assert.equal(desktop.hasOpenVideoHijack, false, 'Hexed hub must use inline stage, not open-video modal');
        assert.equal(desktop.hasStagePlayerSlot, true, 'Hexed hub missing inline stage player slot');
        assert.equal(desktop.hasStageCompanion, true, 'Hexed hub missing integrated companion container');
        assert.ok(desktop.shortsCount >= 1, `expected >= 1 Hexed Short, got ${desktop.shortsCount}`);
        assert.ok(
          desktop.relatedLinks.some((r) => r.href === '/featured/disney'),
          `missing Disney hub link: ${JSON.stringify(desktop.relatedLinks)}`,
        );
      });
    }

    if (slug === 'lanterns') {
      check('lanterns deep: Shorts rail + coverage ledger present, DC + Warner Bros. + HBO Max links', () => {
        assert.ok(desktop.shortsCount >= 1, `expected >= 1 Lanterns Short, got ${desktop.shortsCount}`);
        assert.ok(desktop.ledgerCount >= 1, `expected >= 1 coverage row, got ${desktop.ledgerCount}`);
        const relHrefs = desktop.relatedLinks.map((r) => r.href);
        assert.ok(relHrefs.includes('/featured/dc-comics'), `missing DC link: ${relHrefs}`);
        assert.ok(relHrefs.includes('/featured/warner-bros'), `missing Warner Bros. link: ${relHrefs}`);
        assert.ok(relHrefs.includes('/featured/hbo-max'), `missing HBO Max link: ${relHrefs}`);
      });
    }

    if (slug === 'grand-theft-auto-vi') {
      check('grand-theft-auto-vi deep: article-only, Shorts omitted, Related links resolved, ledger populated', () => {
        assert.equal(desktop.hasShortsSection, false, 'GTA VI must omit empty Shorts rail');
        assert.ok(desktop.ledgerCount >= 1, `expected >= 1 article in GTA VI ledger, got ${desktop.ledgerCount}`);
        const relHrefs = desktop.relatedLinks.map((r) => r.href);
        assert.ok(relHrefs.includes('/events/the-game-awards-2026'), `expected The Game Awards event link: ${relHrefs}`);
      });
    }

    /* What the page opens on, where each row goes, and whether its art shows. */
    const opening = await page.evaluate(async () => {
      const items = JSON.parse(document.querySelector('[data-stage-items]').textContent);
      const byId = new Map(items.map((i) => [i.id, i]));
      const lead = items.find((i) => i.contentType !== 'short') ?? items[0];
      document.querySelectorAll('.title-ledger img, .title-ledger-link img').forEach((img) => { img.loading = 'eager'; });
      await new Promise((r) => setTimeout(r, 300));
      const rows = [...document.querySelectorAll('.title-ledger-link')];
      const blanked = [...document.querySelectorAll('.title-ledger-link .is-thumb-broken, .title-ledger-link.is-thumb-broken')]
        .filter((el) => el.querySelector('img')?.srcset && el.querySelector('img').naturalWidth > 0).length;
      return {
        headline: document.querySelector('[data-stage-headline]').textContent.trim(),
        leadTitle: lead.title,
        iframes: document.querySelectorAll('main iframe').length,
        blanked,
        badLinks: rows.filter((r) => !/^\/(intel|videos)\/|^https:\/\/www\.youtube\.com\/|^\/feed/.test(r.getAttribute('href') || '')).map((r) => r.outerHTML.slice(0, 120)),
        hijackedArticles: rows.filter((r) => byId.get(r.dataset.stageSelect)?.contentType === 'article').length,
        items: items.length,
        rows: rows.length,
      };
    });
    check(`${slug}: opens on its newest long piece, idle, with real links and visible art`, () => {
      assert.equal(opening.headline, opening.leadTitle, 'the stage must not swap the lead for a Short on load');
      assert.equal(opening.iframes, 0, 'no player before a press');
      assert.equal(opening.blanked, 0, 'a loaded ledger thumbnail was hidden as a placeholder');
      assert.deepEqual(opening.badLinks, [], 'every row needs a real destination');
      assert.equal(opening.hijackedArticles, 0, 'an article row opens the article');
    });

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
    await page.setViewport({ width: 844, height: 390 });
    await page.evaluate(() => new Promise((r) => setTimeout(r, 150)));
    const landscapeOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1,
    );
    check(`${slug} (844x390): zero horizontal overflow`, () => {
      assert.equal(landscapeOverflow, false, `horizontal overflow on ${slug} phone landscape`);
    });

    if (CAPTURE_DIR && screenshotTargets.has(slug)) {
      await page.screenshot({ path: path.join(CAPTURE_DIR, `${slug}-390.png`), fullPage: true });
    }
  }

  // 2b. The stage, pressed: one player, started by command, and a way back.
  await page.setViewport({ width: 1440, height: 900 });
  await page.goto(`${base}/titles/hexed`, { waitUntil: 'networkidle2' });
  const target = await page.evaluate(() => {
    const items = JSON.parse(document.querySelector('[data-stage-items]').textContent);
    return items.find((i) => i.contentType === 'video' && i.companionHref);
  });
  /* An older video can sit on a later page of the list; the press is the same. */
  const pickRow = () => page.$eval(`.title-ledger-link[data-stage-select="${target.id}"]`, (a) => a.click());
  await pickRow();
  const stageState = () => page.evaluate(() => ({
    path: location.pathname,
    item: new URLSearchParams(location.search).get('item'),
    frames: [...document.querySelectorAll('[data-stage-player-slot] iframe')].map((f) => ({ src: f.src, fs: f.allowFullscreen })),
    headline: document.querySelector('[data-stage-headline]').textContent.trim(),
    videoPage: document.querySelector('[data-stage-companion-link]').hidden ? '' : document.querySelector('[data-stage-companion-link]').getAttribute('href'),
    youtube: document.querySelector('[data-stage-yt-link]').hidden ? '' : document.querySelector('[data-stage-yt-link]').href,
    closeHidden: document.querySelector('[data-stage-stop-btn]').hidden,
  }));
  const playing = await stageState();
  check('hexed: a video row plays on the stage in one press, never by autoplay', () => {
    assert.equal(playing.path, '/titles/hexed', 'the row must not leave the page');
    assert.equal(playing.item, target.id, 'the address names the video on stage');
    assert.equal(playing.frames.length, 1, 'exactly one player');
    assert.match(playing.frames[0].src, new RegExp(`^https://www\\.youtube-nocookie\\.com/embed/${target.youtubeId}\\?`));
    assert.doesNotMatch(playing.frames[0].src, /autoplay=1/);
    assert.equal(playing.frames[0].fs, true, 'fullscreen must be allowed');
    assert.equal(playing.headline, target.title);
    assert.equal(playing.videoPage, target.companionHref, 'the stage links to the video\'s own page');
    assert.equal(playing.youtube, target.watchUrl);
    assert.equal(playing.closeHidden, false);
  });
  await page.$eval('[data-stage-stop-btn]', (b) => b.click());
  const stopped = await stageState();
  check('hexed: Close Player removes the player', () => {
    assert.equal(stopped.frames.length, 0);
    assert.equal(stopped.closeHidden, true);
  });

  // 2c. A Short plays in the rail's own player, and takes over from the stage.
  await pickRow();
  await page.$eval('#title-shorts [data-short-link]', (a) => a.click());
  await new Promise((r) => setTimeout(r, 250));
  const oneAtATime = await page.evaluate(() => ({
    path: location.pathname,
    where: [...document.querySelectorAll('main iframe')].map((f) => f.closest('#title-shorts') ? 'shorts' : 'stage'),
  }));
  check('hexed: a Short plays inline and the stage gives way', () => {
    assert.deepEqual(oneAtATime, { path: '/titles/hexed', where: ['shorts'] });
  });

  check('/titles: its Updated date is the newest date on any hub', () => {
    assert.equal(hubDates.length, slugs.length);
    assert.equal(Date.parse(dirUpdated), Math.max(...hubDates.map((d) => Date.parse(d))));
  });

  // 3. Verify standalone /videos/[slug] companion page remains intact alongside Title Hubs
  await page.setViewport({ width: 1440, height: 900 });
  const videoRes = await page.goto(`${base}/videos/${HEXED_VIDEO_SLUG}`, { waitUntil: 'networkidle2' });
  const videoHeading = await page.$eval('main h1', (el) => el.textContent?.trim() || '');
  check('standalone /videos/[slug] companion page loads intact in preview', () => {
    assert.equal(videoRes?.status(), 200, `expected 200 for /videos/${HEXED_VIDEO_SLUG}`);
    assert.ok(videoHeading.length > 0, 'standalone /videos/[slug] missing h1');
  });

  console.log('\nBuilt Title Hub Summary:');
  for (const r of summaryRows) {
    console.log(`  - ${r.slug}: ${r.stats} (shorts=${r.shorts}, ledger=${r.ledger}, highlights=${r.highlights}, related=${r.related})`);
  }
  console.log(`\n✅ e2e-title-hubs (preview): ${passed} checks passed across ${slugs.length} title hubs.`);
} finally {
  await browser.close();
  server.close();
}
