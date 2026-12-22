/*
  End-to-end & contract verification for the Direction A + C Featured Hub
  redesign (/featured/[slug]), covering FEATURED-001 through FEATURED-008.

  Runs against dist/client (build first):
    WORKERS_CI_BRANCH=feat/nav-and-reach npm run build
    node scripts/e2e-featured-redesign.test.mjs
*/
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const puppeteer = require('puppeteer');

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const DIST = path.join(ROOT, 'dist', 'client');

if (!fs.existsSync(path.join(DIST, 'featured', 'dc-comics', 'index.html'))) {
  console.error('dist/client/featured/dc-comics/index.html missing — run npm run build first');
  process.exit(1);
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.json': 'application/json',
};

function startServer() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
      let filePath = path.join(DIST, urlPath);
      if (fs.existsSync(filePath) && fs.statSync(filePath).isDirectory()) {
        filePath = path.join(filePath, 'index.html');
      } else if (!fs.existsSync(filePath) && fs.existsSync(filePath + '.html')) {
        filePath += '.html';
      } else if (!fs.existsSync(filePath) && fs.existsSync(path.join(filePath, 'index.html'))) {
        filePath = path.join(filePath, 'index.html');
      }
      if (!fs.existsSync(filePath)) {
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
      resolve({ server, baseUrl: `http://127.0.0.1:${port}` });
    });
  });
}

let passed = 0;
let failed = 0;

async function check(id, label, fn) {
  try {
    await fn();
    passed++;
    console.log(`  ok  ${id} ${label}`);
  } catch (err) {
    failed++;
    console.error(`  FAIL ${id} ${label}\n    ${err.message}`);
  }
}

async function run() {
  const { server, baseUrl } = await startServer();
  const browser = await puppeteer.launch({
    headless: 'new',
    args: ['--no-sandbox', '--disable-setuid-sandbox'],
  });

  try {
    const page = await browser.newPage();
    page.setDefaultTimeout(20000);
    await page.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1 });

    // ── FEATURED-001: Hero preserved, seam rule, desk bar, zero overflow:hidden on iframe ancestors
    await page.goto(`${baseUrl}/featured/dc-comics`, { waitUntil: 'domcontentloaded' });
    await check('FEATURED-001', 'preserved cinematic hero + seam rule + Desk Summary Strip + Hard Rule 3/4', async () => {
      const info = await page.evaluate(() => {
        const hero = document.querySelector('#hub-overview');
        const iframe = document.querySelector('.hub-stage-iframe');
        const desk = document.querySelector('#hub-summary');
        const heroBorder = hero ? getComputedStyle(hero).borderBottomWidth : '';
        const ancestors = [];
        let el = iframe?.parentElement;
        while (el && el !== document.body) {
          const ov = getComputedStyle(el).overflow;
          if (ov === 'hidden' || ov === 'clip') ancestors.push(el.className || el.tagName);
          el = el.parentElement;
        }
        return {
          hasHero: !!hero,
          hasLogoLockup: !!document.querySelector('.hero-logo, .hero-title'),
          hasStage: !!document.querySelector('.hub-stage'),
          hasRail: document.querySelectorAll('.hub-rail-card').length > 0,
          iframeSrc: iframe?.getAttribute('src'),
          heroBorder,
          clippingAncestors: ancestors,
          deskText: desk?.textContent?.replace(/\s+/g, ' ').trim() || '',
          deskJumps: Array.from(document.querySelectorAll('.hub-desk-jump')).map((a) => a.getAttribute('href')),
        };
      });
      assert.ok(info.hasHero && info.hasLogoLockup && info.hasStage && info.hasRail, 'hero structure missing');
      assert.equal(info.iframeSrc, 'about:blank', 'idle iframe src must be about:blank (Rule 4)');
      assert.equal(info.heroBorder, '1px', 'hero must have 1px bottom seam rule');
      assert.deepEqual(info.clippingAncestors, [], `iframe has clipping ancestors (Rule 3): ${info.clippingAncestors.join(', ')}`);
      assert.match(info.deskText, /Stories/i, 'desk summary strip must list story count');
      assert.match(info.deskText, /Short/i, 'desk summary strip must list Shorts count on DC Comics');
      assert.ok(info.deskJumps.includes('#hub-latest'), 'desk jump links must include #hub-latest');
      assert.ok(info.deskJumps.includes('#hub-shorts'), 'desk jump links must include #hub-shorts');
    });

    // ── FEATURED-002: Latest Coverage 61/39 spread, uncollided art, deduped against Archive
    await check('FEATURED-002', 'Latest Coverage lead + 3 supporting rows deduped against Archive', async () => {
      const data = await page.evaluate(() => {
        const leadTitle = document.querySelector('.fe-lead-title')?.textContent?.trim() || '';
        const supportTitles = Array.from(document.querySelectorAll('.fe-support-title')).map((el) => el.textContent?.trim());
        const archiveTitles = Array.from(document.querySelectorAll('.fe-archive-row .fe-row-title')).map((el) => el.textContent?.trim());
        const leadOverlay = document.querySelector('.fe-lead-media .fe-lead-title');
        const deckText = document.querySelector('.fe-lead-deck')?.textContent?.trim() || '';
        const latestGrid = document.querySelector('.fe-latest-grid');
        const cols = latestGrid ? getComputedStyle(latestGrid).gridTemplateColumns.split(' ').length : 0;
        return { leadTitle, supportTitles, archiveTitles, leadOverlay: !!leadOverlay, deckText, cols };
      });
      assert.equal(data.cols, 2, 'desktop Latest Coverage must be 2-column split');
      assert.equal(data.supportTitles.length, 3, 'DC Comics must render 3 supporting rows');
      assert.equal(data.leadOverlay, false, 'headline must never overlay lead image');
      assert.ok(data.leadTitle.length > 0 && data.deckText.length > 0, 'lead headline and serif deck expected');
      const latestSet = new Set([data.leadTitle, ...data.supportTitles]);
      const dupes = data.archiveTitles.filter((t) => latestSet.has(t));
      assert.deepEqual(dupes, [], `Archive duplicated Latest items: ${dupes.join(' | ')}`);
    });

    // ── FEATURED-003: In Focus auto-selection threshold (DC >= 6 & cluster >= 3)
    await check('FEATURED-003', 'In Focus renders on DC Comics and hides on thin hubs', async () => {
      const dcFocus = await page.evaluate(() => ({
        present: !!document.querySelector('#hub-in-focus'),
        title: document.querySelector('.fe-if-title')?.textContent?.trim() || '',
        quickLinks: document.querySelectorAll('.fe-if-quicklink').length,
      }));
      assert.ok(dcFocus.present, 'DC Comics must show In Focus spotlight');
      assert.ok(dcFocus.title.length > 0, 'In Focus must have a title');
      assert.ok(dcFocus.quickLinks >= 1, 'In Focus should list supporting quick-links');
    });

    // ── FEATURED-004: Dedicated 9:16 Shorts rail (capped at 18, hashtag-free, lazy, modal trigger, YT fallback)
    await check('FEATURED-004', 'Shorts rail capped at 18 with 9:16 cards, lazy imgs, clean titles & modal hook', async () => {
      const info = await page.evaluate(() => {
        const cards = Array.from(document.querySelectorAll('.fe-short-card'));
        const imgs = Array.from(document.querySelectorAll('.fe-short-img'));
        const titles = Array.from(document.querySelectorAll('.fe-short-title')).map((el) => el.textContent?.trim() || '');
        const allLink = document.querySelector('.fe-shorts-all-link');
        const firstCard = cards[0];
        const rect = firstCard?.getBoundingClientRect();
        const ratio = rect ? rect.height / rect.width : 0;
        const radius = firstCard ? getComputedStyle(firstCard).borderRadius : '';
        return {
          count: cards.length,
          allLazy: imgs.every((img) => img.getAttribute('loading') === 'lazy'),
          anyHash: titles.some((t) => /#[a-z0-9_]+/i.test(t)),
          hasAction: cards.every((c) => c.getAttribute('data-action') === 'open-video' && c.getAttribute('data-video-id')),
          hasFallbackHref: cards.every((c) => /^https:\/\/www\.youtube\.com\/shorts\//.test(c.getAttribute('href') || '')),
          hasViewAll: !!allLink,
          ratio,
          radius,
          iframesInShorts: document.querySelectorAll('#hub-shorts iframe').length,
        };
      });
      assert.ok(info.count > 0 && info.count <= 18, `expected 1..18 Shorts, got ${info.count}`);
      assert.equal(info.allLazy, true, 'all Shorts images must be loading="lazy"');
      assert.equal(info.anyHash, false, 'Shorts titles must have hashtags stripped');
      assert.equal(info.hasAction, true, 'Shorts cards must trigger open-video modal');
      assert.equal(info.hasFallbackHref, true, 'Shorts cards must have YouTube Shorts fallback href');
      assert.equal(info.iframesInShorts, 0, 'Shorts rail must never embed iframes on load');
      assert.ok(info.ratio > 1.65 && info.ratio < 1.9, `expected ~9:16 ratio (~1.78), got ${info.ratio.toFixed(2)}`);
      assert.equal(info.radius, '0px', 'Shorts cards must use border-radius: 0');
      assert.equal(info.hasViewAll, true, 'DC Comics (>18 Shorts) must show View all Shorts on YouTube link');
    });

    // ── FEATURED-005: Archive scoping, tabs, 12/page pagination, deferred lazy images
    await check('FEATURED-005', 'Archive filters + 12/page pagination + deferred page-2 images', async () => {
      const initial = await page.evaluate(() => {
        const rows = Array.from(document.querySelectorAll('.fe-archive-row'));
        const visible = rows.filter((r) => !r.hidden);
        const hidden = rows.filter((r) => r.hidden);
        const deferredOnHidden = hidden.every((r) => {
          const img = r.querySelector('img');
          return !img || img.hasAttribute('data-defer-src');
        });
        const tabs = Array.from(document.querySelectorAll('[data-coverage="hub"] .filter-btn')).map((b) => b.textContent?.trim());
        const status = document.querySelector('[data-pager-status]')?.textContent?.trim() || '';
        return { total: rows.length, visible: visible.length, deferredOnHidden, tabs, status };
      });
      assert.ok(initial.total > 12, `expected DC archive > 12 items, got ${initial.total}`);
      assert.equal(initial.visible, 12, 'page 1 must show exactly 12 archive rows');
      assert.equal(initial.deferredOnHidden, true, 'hidden page rows must defer images');
      assert.equal(initial.tabs.length, 3, 'Archive must show ALL, ARTICLES, VIDEOS tabs');
      assert.match(initial.status, /Page 1 of 2/i, `expected Page 1 of 2, got "${initial.status}"`);

      // Click Next page and verify hydration
      await page.click('[data-pager-next]');
      await new Promise((r) => setTimeout(r, 250));
      const page2 = await page.evaluate(() => {
        const visible = Array.from(document.querySelectorAll('.fe-archive-row')).filter((r) => !r.hidden);
        const hydrated = visible.every((r) => {
          const img = r.querySelector('img');
          return !img || (!img.hasAttribute('data-defer-src') && !!img.getAttribute('src'));
        });
        const status = document.querySelector('[data-pager-status]')?.textContent?.trim() || '';
        return { visible: visible.length, hydrated, status };
      });
      assert.equal(page2.visible, initial.total - 12, 'page 2 must show remaining rows');
      assert.equal(page2.hydrated, true, 'page 2 images must hydrate when visible');
      assert.match(page2.status, /Page 2 of 2/i, `expected Page 2 of 2, got "${page2.status}"`);

      // Filter to VIDEOS and verify reset to Page 1
      await page.click('[data-coverage="hub"] .filter-btn[data-filter="video"]');
      await new Promise((r) => setTimeout(r, 250));
      const filtered = await page.evaluate(() => {
        const visible = Array.from(document.querySelectorAll('.fe-archive-row')).filter((r) => !r.hidden);
        const allVideos = visible.every((r) => r.getAttribute('data-type') === 'video');
        return { count: visible.length, allVideos };
      });
      assert.ok(filtered.count > 0 && filtered.allVideos, 'VIDEOS filter must show only videos on page 1');
    });

    // ── FEATURED-006: Zero em dashes & border-radius: 0 & Explore section present
    await check('FEATURED-006', 'Explore spokes + connected hubs + square geometry + zero UI em dashes', async () => {
      const info = await page.evaluate(() => {
        const explore = document.querySelector('#hub-explore');
        const spokes = document.querySelectorAll('.fe-spoke-card').length;
        const connected = document.querySelectorAll('.fe-connected-link').length;
        const newEls = Array.from(document.querySelectorAll('.fe-spoke-card, .fe-connected-link, .fe-filter-tab, .fe-pager-btn, .fe-shorts-arrow, .fe-short-card, .fe-media, .fe-row-media, .fe-plate, .fe-row-plate'));
        const rounded = newEls.filter((el) => getComputedStyle(el).borderRadius !== '0px').length;
        const uiText = [
          document.querySelector('#hub-summary')?.textContent || '',
          document.querySelector('#hub-latest .fe-sec-head')?.textContent || '',
          document.querySelector('#hub-in-focus .fe-sec-head')?.textContent || '',
          document.querySelector('#hub-shorts .fe-shorts-head')?.textContent || '',
          document.querySelector('#hub-explore .fe-sec-head')?.textContent || '',
          document.querySelector('#hub-archive .fe-sec-head')?.textContent || '',
        ].join(' ');
        const hasTitlePageReady = /title page ready/i.test(document.body.innerText);
        return { explore: !!explore, spokes, connected, rounded, hasEmDash: uiText.includes('\u2014'), hasTitlePageReady };
      });
      assert.ok(info.explore && info.spokes > 0 && info.connected > 0, 'DC Comics Explore must show spokes and connected hubs');
      assert.equal(info.rounded, 0, `found ${info.rounded} new UI elements with non-zero border-radius`);
      assert.equal(info.hasEmDash, false, 'new UI headings/labels must contain zero em dashes');
      assert.equal(info.hasTitlePageReady, false, 'must never expose "Title Page Ready" copy');
    });

    // ── FEATURED-007: Thin-hub adaptation matrix
    await check('FEATURED-007', 'thin-hub matrix (disney-plus 1V, a24 1A+1V, xbox 2A, harry-potter EpGuide, peacock 0)', async () => {
      // disney-plus: 1 video -> solo lead, no archive, no In Focus
      await page.goto(`${baseUrl}/featured/disney-plus`, { waitUntil: 'domcontentloaded' });
      const dp = await page.evaluate(() => ({
        isSolo: !!document.querySelector('.fe-latest-grid.is-solo'),
        supportCount: document.querySelectorAll('.fe-support-row').length,
        hasArchive: !!document.querySelector('#hub-archive'),
        hasInFocus: !!document.querySelector('#hub-in-focus'),
      }));
      assert.equal(dp.isSolo, true, 'disney-plus (1 item) must render solo lead');
      assert.equal(dp.supportCount, 0, 'disney-plus must have zero supporting rows');
      assert.equal(dp.hasArchive, false, 'disney-plus must hide Archive');
      assert.equal(dp.hasInFocus, false, 'disney-plus must hide In Focus');

      // a24: 1A + 1V -> 2-up pair, no archive
      await page.goto(`${baseUrl}/featured/a24`, { waitUntil: 'domcontentloaded' });
      const a24 = await page.evaluate(() => ({
        isPair: !!document.querySelector('.fe-latest-grid.is-pair'),
        supportCount: document.querySelectorAll('.fe-support-row').length,
        hasArchive: !!document.querySelector('#hub-archive'),
      }));
      assert.equal(a24.isPair, true, 'a24 (2 items) must render 2-up pair');
      assert.equal(a24.supportCount, 1, 'a24 must show 1 supporting card');
      assert.equal(a24.hasArchive, false, 'a24 must hide Archive');

      // xbox: 2A, 0V -> 2-up pair, no archive, 2 Articles
      await page.goto(`${baseUrl}/featured/xbox`, { waitUntil: 'domcontentloaded' });
      const xbox = await page.evaluate(() => ({
        isPair: !!document.querySelector('.fe-latest-grid.is-pair'),
        deskText: document.querySelector('#hub-summary')?.textContent?.replace(/\s+/g, ' ').trim() || '',
        hasArchive: !!document.querySelector('#hub-archive'),
        hasFilters: !!document.querySelector('[data-coverage="hub"] .filter-btn'),
      }));
      assert.equal(xbox.isPair, true, 'xbox (2A) must render 2-up pair');
      assert.match(xbox.deskText, /2 Articles/i, 'xbox desk bar must show 2 Articles');
      assert.equal(xbox.hasArchive, false, 'xbox must hide Archive');
      assert.equal(xbox.hasFilters, false, 'xbox must hide filters');

      // harry-potter: 0 items + Episode Guide
      await page.goto(`${baseUrl}/featured/harry-potter`, { waitUntil: 'domcontentloaded' });
      const hp = await page.evaluate(() => ({
        hasDesk: !!document.querySelector('#hub-summary'),
        hasEpisodes: !!document.querySelector('#hub-episodes'),
        hasLatest: !!document.querySelector('#hub-latest'),
        hasBigEmpty: !!document.querySelector('.empty-state'),
        hasQuietEmpty: !!document.querySelector('.hub-quiet-empty'),
      }));
      assert.ok(hp.hasDesk && hp.hasEpisodes, 'harry-potter must keep Desk Bar + Episode Guide');
      assert.equal(hp.hasLatest, false, 'harry-potter must hide Latest');
      assert.equal(hp.hasBigEmpty, false, 'harry-potter must not render competing big empty state');
      assert.equal(hp.hasQuietEmpty, true, 'harry-potter must show compact quiet note');

      // peacock: 0 items, 0 Shorts
      await page.goto(`${baseUrl}/featured/peacock`, { waitUntil: 'domcontentloaded' });
      const pk = await page.evaluate(() => ({
        hasDesk: !!document.querySelector('#hub-summary'),
        hasLatest: !!document.querySelector('#hub-latest'),
        hasShorts: !!document.querySelector('#hub-shorts'),
        hasExplore: !!document.querySelector('#hub-explore'),
        hasArchive: !!document.querySelector('#hub-archive'),
        hasEmpty: !!document.querySelector('.empty-state'),
      }));
      assert.equal(pk.hasDesk, false, 'peacock must hide Desk Bar');
      assert.equal(pk.hasLatest, false, 'peacock must hide Latest');
      assert.equal(pk.hasShorts, false, 'peacock must hide Shorts');
      assert.equal(pk.hasExplore, false, 'peacock must hide Explore');
      assert.equal(pk.hasArchive, false, 'peacock must hide Archive');
      assert.equal(pk.hasEmpty, true, 'peacock must show refined empty state');
    });

    // ── FEATURED-008: Mobile 390px layout hygiene (no horizontal overflow, wrapping sec-head, 2.2 Shorts)
    await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 1 });
    await page.goto(`${baseUrl}/featured/dc-comics`, { waitUntil: 'domcontentloaded' });
    await check('FEATURED-008', 'mobile 390px has zero horizontal overflow and clean wrapped section headers', async () => {
      const mobile = await page.evaluate(() => {
        const docOverflow = document.documentElement.scrollWidth > window.innerWidth + 1;
        const headCollisions = [];
        document.querySelectorAll('.fe-sec-head, .fe-shorts-head').forEach((head) => {
          const title = head.querySelector('h2')?.getBoundingClientRect();
          const meta = head.querySelector('.fe-sec-meta, .fe-shorts-meta')?.getBoundingClientRect();
          if (title && meta) {
            const overlapX = title.left < meta.right && title.right > meta.left;
            const overlapY = title.top < meta.bottom && title.bottom > meta.top;
            if (overlapX && overlapY) headCollisions.push(head.textContent?.trim().slice(0, 40));
          }
        });
        const cardRect = document.querySelector('.fe-short-card')?.getBoundingClientRect();
        const trackRect = document.querySelector('.fe-shorts-track')?.getBoundingClientRect();
        const cardsVisible = cardRect && trackRect ? trackRect.width / cardRect.width : 0;
        return { docOverflow, headCollisions, cardsVisible };
      });
      assert.equal(mobile.docOverflow, false, 'mobile 390px must not horizontally overflow document');
      assert.deepEqual(mobile.headCollisions, [], `mobile header overlap: ${mobile.headCollisions.join(', ')}`);
      assert.ok(mobile.cardsVisible >= 1.9 && mobile.cardsVisible <= 2.6, `expected ~2.2 mobile Shorts visible, got ${mobile.cardsVisible.toFixed(2)}`);
    });

    // ── FEATURED-009: every hub's Latest rows carry the article's own date and label
    const hubDir = path.join(DIST, 'featured');
    const hubs = fs.readdirSync(hubDir, { withFileTypes: true })
      .filter((d) => d.isDirectory() && fs.existsSync(path.join(hubDir, d.name, 'index.html')))
      .map((d) => d.name);
    const articles = JSON.parse(fs.readFileSync(path.resolve('src/data/articles.json'), 'utf8'));
    const laDate = (iso) => new Date(iso).toLocaleDateString('en-US', {
      timeZone: 'America/Los_Angeles', month: 'short', day: 'numeric', year: 'numeric',
    });
    const dated = new Map(articles.map((a) => [`/intel/${a.slug}`, laDate(a.isoDate)]));
    await page.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1 });
    const seen = [];
    for (const hub of hubs) {
      await page.goto(`${baseUrl}/featured/${hub}`, { waitUntil: 'domcontentloaded' });
      seen.push(await page.evaluate((name) => {
        const text = (el) => el?.textContent?.replace(/\s+/g, ' ').trim() || '';
        const block = [...document.querySelectorAll('.fe-lead, .fe-support-row, .fe-archive-row')];
        const rows = [];
        for (const el of block) {
          const link = el.matches('a') ? el : el.querySelector('a[href^="/intel/"]');
          const href = link?.getAttribute('href') || '';
          const date = text(el).match(/(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) \d{1,2}, \d{4}/i)?.[0];
          if (href.startsWith('/intel/') && date) rows.push({ href, date });
        }
        const nav = document.querySelector('#hub-shorts .fe-shorts-nav');
        const track = document.querySelector('#hub-shorts [data-shorts-track]');
        return {
          name,
          rows,
          leadImg: document.querySelector('.fe-lead-media img')?.getAttribute('src') || '',
          focusImg: document.querySelector('.fe-if-media img')?.getAttribute('src') || '',
          focusCounts: (text(document.querySelector('#hub-in-focus')).match(/\d+ Stories/gi) || []).length,
          focusArtHref: document.querySelector('.fe-if-media')?.getAttribute('href') || '',
          focusCtaHref: document.querySelector('.fe-if-cta')?.getAttribute('href') || '',
          deadArrows: Boolean(nav && track && nav.offsetParent && track.scrollWidth - track.clientWidth <= 2),
        };
      }, hub));
    }
    await check('FEATURED-009', 'hub dates are the article\'s Los Angeles publish date', async () => {
      const rows = seen.flatMap((h) => h.rows.map((r) => ({ hub: h.name, ...r, want: dated.get(r.href) })));
      assert.ok(rows.length >= 10, `expected dated article rows to compare, got ${rows.length}`);
      const wrong = rows.filter((r) => r.want && r.want.toLowerCase() !== r.date.toLowerCase());
      assert.deepEqual(wrong, [], `wrong dates: ${JSON.stringify(wrong.slice(0, 4))}`);
    });
    await check('FEATURED-010', 'In Focus never repeats the Latest lead\'s picture, states its count once, and its art is live', async () => {
      const focus = seen.filter((h) => h.focusCtaHref);
      assert.ok(focus.length > 0, 'no hub shows In Focus');
      for (const h of focus) {
        assert.ok(!h.focusImg || h.focusImg !== h.leadImg, `${h.name}: In Focus repeats the lead art`);
        assert.equal(h.focusCounts, 1, `${h.name}: the story count is printed ${h.focusCounts} times`);
        assert.equal(h.focusArtHref, h.focusCtaHref, `${h.name}: the art must do what the button does`);
      }
    });
    await check('FEATURED-011', 'a Shorts rail that fits shows no arrows', async () => {
      assert.deepEqual(seen.filter((h) => h.deadArrows).map((h) => h.name), []);
    });

    // ── FEATURED-012: a review is labelled REVIEW, never ARTICLE
    await check('FEATURED-012', 'a review reads REVIEW on its hub', async () => {
      await page.goto(`${baseUrl}/featured/dc-comics`, { waitUntil: 'domcontentloaded' });
      const plates = await page.evaluate(() =>
        [...document.querySelectorAll('.fe-lead, .fe-support-row, .fe-archive-row')]
          .filter((el) => /\bReview\b/.test(el.querySelector('.fe-lead-title, .fe-support-title, .fe-row-title')?.textContent || ''))
          .map((el) => ({ text: el.textContent.replace(/\s+/g, ' ').trim() })));
      assert.ok(plates.length > 0, 'no review found on the DC hub');
      for (const p of plates) assert.doesNotMatch(p.text, /\bARTICLE\b/i, p.text.slice(0, 120));
    });

    // ── FEATURED-013: homepage precedence: the hero picks first, and Featured and
    // Intel both skip what it took. Intel may share a story with Featured by design
    // (it fills from the hero's leftovers, newest first: homepage-feed.ts)
    await page.goto(`${baseUrl}/`, { waitUntil: 'domcontentloaded' });
    await check('FEATURED-013', 'no hero story is repeated in Featured or Intel', async () => {
      const sets = await page.evaluate(() => {
        const keys = (root) => {
          const out = new Set();
          root?.querySelectorAll('a[href^="/intel/"]').forEach((a) => out.add(a.getAttribute('href').split(/[?#]/)[0]));
          root?.querySelectorAll('[data-video-id]').forEach((el) => out.add(`video:${el.dataset.videoId}`));
          root?.querySelectorAll('[data-video-wrapper]').forEach((el) => out.add(`video:${el.dataset.videoWrapper}`));
          return [...out].filter((k) => k !== 'video:');
        };
        return {
          hero: keys(document.querySelector('#top-stories')),
          featured: keys(document.querySelector('#home-featured')),
          intel: keys(document.querySelector('#home-intel')),
        };
      });
      for (const [name, list] of Object.entries(sets)) assert.ok(list.length > 0, `${name} shows no stories`);
      const both = (a, b) => a.filter((k) => b.includes(k));
      assert.deepEqual(both(sets.hero, sets.featured), [], 'Featured repeats a hero story');
      assert.deepEqual(both(sets.hero, sets.intel), [], 'Intel repeats a hero story');
    });
  } finally {
    await browser.close();
    server.close();
  }

  console.log(`\n${failed === 0 ? '✅' : '❌'} ${passed} passed, ${failed} failed.`);
  process.exit(failed === 0 ? 0 : 1);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
