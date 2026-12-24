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

    // ── FEATURED-002: Latest Coverage is a spread: a pick swaps the tile in place
    const settle = (ms = 250) => new Promise((r) => setTimeout(r, ms));
    await check('FEATURED-002', 'Latest Coverage swaps in place, headline on the art, deduped against Archive', async () => {
      const read = () => page.evaluate(() => {
        const root = document.querySelector('#hub-latest');
        const panel = [...root.querySelectorAll('[data-spread-panel]')].find((p) => !p.hidden);
        const stage = panel.querySelector('.spread-stage').getBoundingClientRect();
        const title = panel.querySelector('.spread-title').getBoundingClientRect();
        const list = root.querySelector('.spread-list').getBoundingClientRect();
        const last = [...root.querySelectorAll('.spread-row')].pop().getBoundingClientRect();
        return {
          lead: panel.querySelector('.spread-title').textContent.trim(),
          rows: [...root.querySelectorAll('.spread-row-title')].map((el) => el.textContent.trim()),
          current: [...root.querySelectorAll('.spread-row')].map((el) => el.getAttribute('aria-current')),
          archive: [...document.querySelectorAll('[data-archive-cell] .content-card-title')].map((el) => el.textContent.trim()),
          cols: getComputedStyle(root.querySelector('.hub-spread')).gridTemplateColumns.split(' ').length,
          titleOnArt: title.top >= stage.top && title.bottom <= stage.bottom,
          standfirst: panel.querySelector('.spread-standfirst').textContent.trim(),
          listGap: Math.abs(stage.bottom - last.bottom) + Math.abs(list.top - stage.top),
          top: stage.top,
          y: scrollY,
          path: location.pathname + location.search + location.hash,
          stagePlaying: document.querySelector('.hub-stage').classList.contains('is-chosen-video'),
        };
      });
      await page.$eval('#hub-latest', (el) => el.scrollIntoView({ block: 'start', behavior: 'instant' }));
      const before = await read();
      assert.equal(before.cols, 2, 'desktop Latest Coverage must be a 2-column split');
      assert.equal(before.rows.length, 4, 'the lead and its three neighbours');
      assert.deepEqual(before.current, ['true', null, null, null], 'the server marks the first row');
      assert.equal(before.lead, before.rows[0]);
      assert.equal(before.titleOnArt, true, 'the headline sits on the art, never in a box under it');
      assert.ok(before.standfirst.length > 0, 'a one-line standfirst');
      assert.ok(before.listGap <= 2, `the list must be exactly the tile's height (${before.listGap}px out)`);
      assert.deepEqual(before.archive.filter((t) => before.rows.includes(t)), [], 'Archive repeats a Latest story');

      await page.focus('#hub-latest .spread-row');
      await page.keyboard.press('ArrowDown');
      await page.keyboard.press('Enter');
      await settle();
      const after = await read();
      assert.equal(after.lead, before.rows[1], 'the picked story takes the tile');
      assert.deepEqual(after.current, [null, 'true', null, null], 'and its row says so');
      assert.equal(after.path, before.path, 'no navigation');
      assert.equal(after.y, before.y, `no scroll (page ${before.y} to ${after.y}, tile ${before.top} to ${after.top})`);
      assert.ok(Math.abs(after.top - before.top) < 1, 'nothing moves');
      assert.equal(after.stagePlaying, false, 'the hero stage is not involved');
    });

    // ── FEATURED-002b: one press plays a video in its own box; one player on the page
    await check('FEATURED-002b', 'Latest, In Focus, Shorts and the hero stage play one at a time, in place', async () => {
      const players = () => page.evaluate(() => [...document.querySelectorAll('main iframe')]
        .filter((f) => f.src && f.src !== 'about:blank')
        .map((f) => ({
          where: f.closest('#hub-latest, #hub-in-focus, #hub-shorts, .hub-stage')?.id || 'stage',
          src: f.src,
          full: f.allowFullscreen,
          clipped: (() => { for (let p = f.parentElement; p; p = p.parentElement) { const o = getComputedStyle(p); if (/hidden|clip/.test(o.overflowY) && p !== document.body && p !== document.documentElement) return p.className; } return ''; })(),
        })));
      /* The lead is whatever published last, so it can be an article. A reader
         picks a video from the list first; so does this. */
      const showVideo = (root) => page.$eval(root, (el) => {
        const plays = (key) => [...el.querySelectorAll('[data-spread-panel]')].find((p) => p.dataset.spreadPanel === key)?.querySelector('[data-inline-play]');
        if (el.querySelector('.spread-panel:not([hidden]) [data-inline-play]')) return;
        [...el.querySelectorAll('[data-spread-pick]')].find((a) => plays(a.dataset.spreadPick))?.click();
      });
      const press = async (selector) => { await page.$eval(selector, (el) => el.click()); await settle(); };

      /* DC's four newest can all be articles. Then Latest is pressed on a hub
         whose newest four include a video, and the rest carries on here. */
      const latestVideo = (slug) => /id="hub-latest"[\s\S]*?data-inline-play[\s\S]*?<\/section>/.test(
        (fs.readFileSync(path.join(DIST, 'featured', slug, 'index.html'), 'utf8').match(/<section[^>]*id="hub-latest"[\s\S]*?<\/section>/) || [''])[0]);
      const home = page.url();
      const elsewhere = latestVideo('dc-comics') ? '' : fs.readdirSync(path.join(DIST, 'featured'))
        .find((d) => fs.existsSync(path.join(DIST, 'featured', d, 'index.html')) && latestVideo(d));
      assert.notEqual(elsewhere, undefined, 'some hub has a video among its newest four');
      if (elsewhere) await page.goto(`${baseUrl}/featured/${elsewhere}`, { waitUntil: 'load' });
      await showVideo('#hub-latest');
      await press('#hub-latest .spread-panel:not([hidden]) [data-inline-play]');
      let now = await players();
      assert.deepEqual(now.map((p) => p.where), ['hub-latest'], 'pressing play in Latest');
      assert.match(now[0].src, /^https:\/\/www\.youtube-nocookie\.com\/embed\//);
      assert.doesNotMatch(now[0].src, /autoplay=1/);
      assert.equal(now[0].full, true);
      assert.equal(now[0].clipped, '', 'hard rule 3');

      if (elsewhere) await page.goto(home, { waitUntil: 'load' });
      await showVideo('#hub-in-focus');
      await press('#hub-in-focus .spread-panel:not([hidden]) [data-inline-play]');
      now = await players();
      assert.deepEqual(now.map((p) => p.where), ['hub-in-focus'], 'In Focus takes over from Latest');
      assert.equal(now[0].clipped, '', 'hard rule 3');
      const second = await page.$$eval('#hub-in-focus [data-spread-pick]', (els) => { els[1].click(); return els[1].dataset.spreadPick; });
      await settle();
      now = await players();
      assert.equal(now.length, 1, 'the playlist swaps its player');
      assert.ok(second.toLowerCase().includes(new URL(now[0].src).pathname.split('/').pop().toLowerCase()), 'to the picked video');

      await press('#hub-shorts [data-short-link]');
      now = await players();
      assert.deepEqual(now.map((p) => p.where), ['hub-shorts'], 'a Short takes over from In Focus');
      assert.equal(await page.$eval('#video-modal', (m) => m.getAttribute('aria-hidden')), 'true', 'never the lightbox');

      await press('[data-archive-cell][data-type="video"] .content-card[data-hub-play], [data-archive-cell][data-type="video"] [data-hub-play]');
      await settle(900);
      now = await players();
      assert.deepEqual(now.map((p) => p.where), ['stage'], 'an archive video plays on the hero stage, alone');

      await press('#hub-in-focus .spread-panel:not([hidden]) [data-inline-play]');
      now = await players();
      assert.deepEqual(now.map((p) => p.where), ['hub-in-focus'], 'and the stage gives way again');
      assert.equal(await page.$eval('.hub-stage', (el) => el.classList.contains('is-playing')), false);
    });

    // ── FEATURED-002c: a video YouTube will not embed leaves a poster and a door
    await check('FEATURED-002c', 'a refused embed gives the poster back with Watch on YouTube', async () => {
      const state = await page.evaluate(async () => {
        const panel = document.querySelector('#hub-in-focus .spread-panel:not([hidden])');
        const frame = panel.querySelector('iframe');
        window.dispatchEvent(new MessageEvent('message', {
          source: frame.contentWindow, origin: 'https://www.youtube-nocookie.com', data: JSON.stringify({ event: 'onError', info: 150 }),
        }));
        await new Promise((r) => setTimeout(r, 50));
        return { frames: panel.querySelectorAll('iframe').length, door: panel.querySelector('a[href^="https://www.youtube.com/watch"]')?.offsetParent !== null };
      });
      assert.deepEqual(state, { frames: 0, door: true });

      /* The trailer waits for a yes to cookies, and nobody has given one here:
         "Play trailer" is how it starts (scripts/e2e-consent.test.mjs). */
      await page.goto(`${baseUrl}/featured/dc-comics`, { waitUntil: 'load' });
      await settle(5000); // longer than the stage's own lead-in
      assert.equal(await page.$eval('.hub-stage-iframe', (f) => f.src.includes('/embed/')), false, 'no trailer before a yes or a press');
      await page.$eval('.hub-stage-replay', (el) => el.click());
      await page.waitForFunction(() => document.querySelector('.hub-stage-iframe').src.includes('/embed/'), { timeout: 15000 });
      const stage = await page.evaluate(async () => {
        const frame = document.querySelector('.hub-stage-iframe');
        const id = new URL(frame.src).pathname.split('/').pop();
        window.dispatchEvent(new MessageEvent('message', {
          source: frame.contentWindow, origin: 'https://www.youtube-nocookie.com', data: JSON.stringify({ event: 'onError', info: 150 }),
        }));
        await new Promise((r) => setTimeout(r, 400));
        const link = document.querySelector('.hub-stage-watch');
        return { src: frame.src, id, hidden: link.hidden, href: link.href };
      });
      assert.equal(stage.src, 'about:blank', 'no dead player on the hero');
      assert.equal(stage.hidden, false, 'the trailer that refused still has a way to be watched');
      assert.ok(stage.href.includes(stage.id), stage.href);
    });

    // ── FEATURED-003: In Focus is a full-height playlist with one way off
    await check('FEATURED-003', 'In Focus: seven rows at the player\'s height, articles marked READ, one link to the title', async () => {
      const dc = await page.evaluate(() => {
        const root = document.querySelector('#hub-in-focus');
        const panel = root.querySelector('.spread-panel:not([hidden])');
        const stage = panel.querySelector('.spread-stage').getBoundingClientRect();
        const rows = [...root.querySelectorAll('.spread-row')].filter((r) => r.offsetParent);
        return {
          rows: rows.length,
          gap: Math.abs(rows.at(-1).getBoundingClientRect().bottom - stage.bottom),
          unmarked: rows.filter((r) => r.getAttribute('href').startsWith('/intel/') && !/read/i.test(r.querySelector('.spread-row-cue')?.textContent || '')).length,
          titleLinks: [...panel.querySelectorAll('a[href^="/titles/"]')].map((a) => a.textContent.trim()),
          artLinks: panel.querySelectorAll('.spread-stage a[href^="/titles/"]').length,
          crushed: rows.filter((r) => r.querySelector('.spread-row-copy').scrollHeight > r.clientHeight + 1).length,
        };
      });
      assert.equal(dc.rows, 7, 'six to eight rows at 1440');
      assert.ok(dc.gap <= 2, `the list must end with the player (${dc.gap}px out)`);
      assert.equal(dc.unmarked, 0, 'an article row says READ');
      assert.equal(dc.artLinks, 0, 'the art never leaves the page');
      assert.equal(dc.titleLinks.length, 1);
      assert.match(dc.titleLinks[0], /^Explore .+ coverage/);
      assert.equal(dc.crushed, 0, 'no row clips its headline');
    });

    // ── FEATURED-004: the Shorts player (capped at 18, hashtag-free, lazy, plays here)
    await check('FEATURED-004', 'Shorts rail capped at 18 with 9:16 tiles, lazy imgs, clean titles and its own player', async () => {
      const info = await page.evaluate(() => {
        const root = document.querySelector('#hub-shorts');
        const cards = [...root.querySelectorAll('[data-short]')];
        const rect = cards[0].getBoundingClientRect();
        const mark = cards[0].querySelector('.play-button-wrapper').getBoundingClientRect();
        return {
          count: cards.length,
          allLazy: [...root.querySelectorAll('.short-tile img')].every((img) => img.getAttribute('loading') === 'lazy'),
          anyHash: [...root.querySelectorAll('.short-tile-title')].some((el) => /#[a-z0-9_]+/i.test(el.textContent)),
          modal: root.querySelectorAll('[data-action="open-video"]').length,
          hrefs: cards.every((c) => /^https:\/\/www\.youtube\.com\/shorts\//.test(c.querySelector('[data-short-link]').getAttribute('href'))),
          viewAll: !!root.querySelector('a[href$="/shorts"]'),
          ratio: rect.height / rect.width,
          radius: getComputedStyle(cards[0]).borderRadius,
          extraPlayers: [...root.querySelectorAll('[data-inline-host]:not([data-short])')].filter((el) => el.offsetParent || !el.closest('dialog')).length,
          width: Math.round(rect.width),
          fits: rect.height <= innerHeight - document.getElementById('navbar').getBoundingClientRect().height,
          preselected: root.querySelectorAll('.is-current, [aria-current]').length,
          corner: mark.width < 48 && mark.bottom < rect.top + 60 && mark.right < rect.left + 60,
          iframes: root.querySelectorAll('iframe').length,
        };
      });
      assert.ok(info.count > 0 && info.count <= 18, `expected 1..18 Shorts, got ${info.count}`);
      assert.equal(info.allLazy, true, 'all Shorts images must be loading="lazy"');
      assert.equal(info.anyHash, false, 'Shorts titles must have hashtags stripped');
      assert.equal(info.modal, 0, 'Shorts never open the lightbox');
      assert.equal(info.hrefs, true, 'each tile is a real link to its Short');
      assert.equal(info.iframes, 0, 'no player before a press');
      assert.ok(info.ratio > 1.65 && info.ratio < 1.9, `expected ~9:16, got ${info.ratio.toFixed(2)}`);
      assert.equal(info.radius, '0px', 'square');
      assert.equal(info.extraPlayers, 0, 'the tiles are the only players: no separate panel repeats one');
      assert.equal(info.preselected, 0, 'nothing is marked as playing before a press');
      assert.ok(info.width >= 200 && info.fits, `a tile is big enough to watch and fits the screen (${info.width}px wide)`);

      /* The Short you press is the one that plays, where it is. */
      const pressed = await page.evaluate(async () => {
        const root = document.querySelector('#hub-shorts');
        const tile = root.querySelectorAll('[data-short]')[2];
        const at = () => { const r = tile.getBoundingClientRect(); return [r.left, r.top, r.width, r.height].map(Math.round); };
        const before = { at: at(), y: scrollY, height: root.offsetHeight };
        tile.querySelector('[data-short-link]').click();
        await new Promise((r) => setTimeout(r, 300));
        const frame = root.querySelector('iframe');
        return {
          before, after: { at: at(), y: scrollY, height: root.offsetHeight },
          own: frame?.closest('[data-short]') === tile && frame.src.includes(tile.dataset.short),
          current: [...root.querySelectorAll('.is-current')].map((el) => el.dataset.short === tile.dataset.short),
          overlay: root.querySelector('[data-short-dialog]').open,
          watch: root.querySelector('[data-shorts-watch]').href.endsWith(tile.dataset.short),
        };
      });
      assert.equal(pressed.own, true, 'the pressed tile holds its own Short');
      assert.equal(pressed.overlay, false, 'the overlay is for phones: a desktop Short plays in its tile');
      assert.deepEqual(pressed.current, [true], 'and only it is marked');
      assert.equal(pressed.watch, true, 'the YouTube link follows it');
      assert.deepEqual(pressed.after, pressed.before, 'nothing on the page moves');
      assert.equal(info.corner, true, 'the play mark is a corner badge, off the captions');
      assert.equal(info.viewAll, true, 'DC Comics (>18 Shorts) must link to all of them');
    });

    // ── FEATURED-005: Archive scoping, tabs, three rows a page, deferred images
    await check('FEATURED-005', 'Archive filters + 9/page pagination + deferred page-2 images', async () => {
      const initial = await page.evaluate(() => {
        const cells = [...document.querySelectorAll('[data-archive-cell]')];
        const beyond = cells.slice(12);
        return {
          total: cells.length,
          visible: cells.filter((r) => r.offsetParent).length,
          cols: getComputedStyle(document.querySelector('[data-archive-grid]')).gridTemplateColumns.split(' ').length,
          deferred: beyond.every((r) => [...r.querySelectorAll('.content-card-img')].every((i) => i.hasAttribute('data-defer-src'))),
          tabs: document.querySelectorAll('[data-coverage="hub"] .filter-btn').length,
          status: document.querySelector('[data-pager-status]')?.textContent?.trim() || '',
          pages: [...document.querySelectorAll('[data-pager-page]')].filter((b) => !b.hidden).length,
          plain: cells.filter((c) => !c.querySelector('.content-card--condensed')).length,
          arrows: /(WATCH|READ)\s*→/i.test(document.querySelector('#hub-archive').textContent),
        };
      });
      assert.ok(initial.total > 12, `expected DC archive > 12 items, got ${initial.total}`);
      assert.equal(initial.cols, 3, '3 across at 1440');
      assert.equal(initial.visible, 9, 'page 1 must show exactly 9 tiles');
      assert.equal(initial.deferred, true, 'later pages must defer images');
      assert.equal(initial.tabs, 2, 'Archive must show ARTICLES and VIDEOS, and no ALL button');
      const pages = Math.ceil(initial.total / 9);
      assert.match(initial.status, new RegExp(`Page 1 of ${pages}`, 'i'));
      assert.equal(initial.pages, pages);
      assert.equal(initial.plain, 0, 'every archive tile is the condensed card');
      assert.equal(initial.arrows, false, 'no WATCH / READ arrows');

      await page.click('[data-pager-next]');
      /* The swap (180ms) and the fade end close to 500ms, which a fixed wait
         missed on a slow CI runner. Wait for the state itself: tiles that
         never fade in still time out here and fail below. */
      await page.waitForFunction(() => {
        const cells = [...document.querySelectorAll('[data-archive-cell]')].filter((r) => r.offsetParent);
        return /Page 2 of/i.test(document.querySelector('[data-pager-status]')?.textContent || '')
          && cells.length > 0 && cells.every((r) => getComputedStyle(r).opacity === '1' && !r.classList.contains('is-filtered-out'))
          && [...document.querySelectorAll('[data-archive-cell]')].slice(0, 9).every((r) => !r.offsetParent);
      }, { timeout: 4000 }).catch(() => {});
      const page2 = await page.evaluate(() => {
        const visible = [...document.querySelectorAll('[data-archive-cell]')].filter((r) => r.offsetParent);
        return {
          visible: visible.length,
          shown: visible.every((r) => getComputedStyle(r).opacity === '1'),
          hydrated: visible.every((r) => [...r.querySelectorAll('.content-card-img')].every((i) => !i.hasAttribute('data-defer-src') && i.getAttribute('src'))),
          status: document.querySelector('[data-pager-status]')?.textContent?.trim() || '',
        };
      });
      assert.equal(page2.visible, Math.min(9, initial.total - 9), 'page 2 must show the next tiles');
      assert.equal(page2.hydrated, true, 'page 2 images must hydrate when visible');
      assert.equal(page2.shown, true, 'and be faded in');
      assert.match(page2.status, new RegExp(`Page 2 of ${pages}`, 'i'));

      await page.click('[data-coverage="hub"] .filter-btn[data-filter="video"]');
      await settle(500);
      const filtered = await page.evaluate(() => {
        const visible = [...document.querySelectorAll('[data-archive-cell]')].filter((r) => r.offsetParent);
        return { count: visible.length, allVideos: visible.every((r) => r.dataset.type === 'video') };
      });
      assert.ok(filtered.count > 0 && filtered.allVideos, 'VIDEOS filter must show only videos on page 1');

      await page.click('[data-coverage="hub"] .filter-btn[data-filter="video"]');
      await settle(500);
      const cleared = await page.evaluate(() => ({
        visible: [...document.querySelectorAll('[data-archive-cell]')].filter((r) => r.offsetParent).length,
        pressed: document.querySelectorAll('[data-coverage="hub"] .filter-btn[aria-pressed="true"]').length,
      }));
      assert.deepEqual(cleared, { visible: initial.visible, pressed: 0 }, 'pressing the active filter again must show everything');
    });

    // ── FEATURED-005b: the players answer before the page has finished loading
    await check('FEATURED-005b', 'the boxes and the Shorts rail are live while images are still loading', async () => {
      const slow = await browser.newPage();
      await slow.setRequestInterception(true);
      const held = [];
      slow.on('request', (r) => { if (r.resourceType() === 'image') held.push(r); else r.continue(); });
      await slow.goto(`${baseUrl}/featured/dc-comics`, { waitUntil: 'domcontentloaded' });
      const state = await slow.evaluate(() => ({
        loading: document.readyState !== 'complete',
        bound: [...document.querySelectorAll('[data-spread], [data-shorts-player]')].map((el) => el.dataset.spreadBound || el.dataset.shortsBound || ''),
      }));
      held.forEach((r) => r.abort().catch(() => {}));
      await slow.close();
      assert.equal(state.loading, true, 'the check only means something before load');
      assert.deepEqual(state.bound, ['1', '1', '1']);
    });

    // ── FEATURED-006: Zero em dashes & border-radius: 0 & Explore section present
    await check('FEATURED-006', 'Explore spokes + connected hubs + square geometry + zero UI em dashes', async () => {
      const info = await page.evaluate(() => {
        const explore = document.querySelector('#hub-explore');
        const spokes = document.querySelectorAll('#hub-explore .art-tile').length;
        const connected = document.querySelectorAll('.logo-panel-tile').length;
        const newEls = Array.from(document.querySelectorAll('.art-tile-art, .logo-panel-tile, .fe-filter-tab, .fe-pager-btn, .shorts-player-arrow, .short-tile, .spread-stage, .spread-poster, .spread-row, .hub-module .tile-format, [data-archive-cell] .content-card'));
        const rounded = newEls.filter((el) => getComputedStyle(el).borderRadius !== '0px').length;
        const uiText = [
          document.querySelector('#hub-summary')?.textContent || '',
          document.querySelector('#hub-latest .hub-sec-head')?.textContent || '',
          document.querySelector('#hub-in-focus .hub-sec-head')?.textContent || '',
          document.querySelector('#hub-shorts .hub-sec-head')?.textContent || '',
          document.querySelector('#hub-explore .hub-sec-head')?.textContent || '',
          document.querySelector('#hub-archive .hub-sec-head')?.textContent || '',
        ].join(' ');
        const cells = [...document.querySelector('.fe-explore-grid').children].map((c) => c.getBoundingClientRect());
        const grid = document.querySelector('.fe-explore-grid').getBoundingClientRect();
        const rowEnd = Math.max(...cells.filter((c) => c.bottom > cells.at(-1).top).map((c) => c.right));
        const lastRowGap = Math.round(grid.right - rowEnd);
        const hasTitlePageReady = /title page ready/i.test(document.body.innerText);
        return { explore: !!explore, spokes, connected, rounded, hasEmDash: uiText.includes('\u2014'), hasTitlePageReady, lastRowGap };
      });
      assert.ok(info.explore && info.spokes > 0 && info.connected > 0, 'DC Comics Explore must show spokes and connected hubs');
      assert.ok(info.lastRowGap <= 2, `Explore leaves ${info.lastRowGap}px of its last row empty`);
      assert.equal(info.rounded, 0, `found ${info.rounded} new UI elements with non-zero border-radius`);
      assert.equal(info.hasEmDash, false, 'new UI headings/labels must contain zero em dashes');
      assert.equal(info.hasTitlePageReady, false, 'must never expose "Title Page Ready" copy');
    });

    // ── FEATURED-007: Thin-hub adaptation, on EVERY hub.
    // It used to name five hubs and their counts ("disney-plus has 1 item"), so
    // publishing one article tagged Disney+ failed CI on a page that was right.
    // The count now comes from the hub's own summary bar and decides what the
    // rest of that page must show.
    await check('FEATURED-007', 'every hub lays out for the number of stories it has', async () => {
      const slugs = fs.readdirSync(path.join(DIST, 'featured'), { withFileTypes: true })
        .filter((d) => d.isDirectory() && fs.existsSync(path.join(DIST, 'featured', d.name, 'index.html')))
        .map((d) => d.name);
      const seen = { none: [], quiet: [], solo: [], pair: [], few: [], archive: [] };
      for (const slug of slugs) {
        await page.goto(`${baseUrl}/featured/${slug}`, { waitUntil: 'domcontentloaded' });
        const hub = await page.evaluate(() => {
          const has = (sel) => !!document.querySelector(sel);
          const text = document.querySelector('#hub-summary')?.textContent?.replace(/\s+/g, ' ') || '';
          const count = (word) => Number(text.match(new RegExp(`(\\d+) ${word}s?\\b`, 'i'))?.[1] || 0);
          return {
            articles: count('Article'), videos: count('Video'),
            rows: document.querySelectorAll('#hub-latest .spread-row').length,
            solo: has('#hub-latest .hub-spread.is-solo'),
            desk: has('#hub-summary'), latest: has('#hub-latest'), inFocus: has('#hub-in-focus'),
            archive: has('#hub-archive'), filters: has('[data-coverage="hub"] .filter-btn'),
            shorts: has('#hub-shorts'), explore: has('#hub-explore'),
            empty: has('.empty-state'), quiet: has('.hub-quiet-empty'),
          };
        });
        const n = hub.articles + hub.videos;
        const at = `${slug} (${hub.articles}A+${hub.videos}V)`;
        assert.equal(hub.latest, n > 0, `${at}: Latest shows only when there is a story`);
        assert.equal(hub.archive, n > 4, `${at}: the Archive starts at the fifth story`);
        /* A solo lead is the stage alone; the list starts at two. */
        assert.equal(hub.rows, n === 1 ? 0 : Math.min(n, 4), `${at}: Latest lists up to four stories`);
        assert.equal(hub.solo, n === 1, `${at}: one story is a solo lead`);
        if (n <= 4) assert.equal(hub.filters, false, `${at}: no filters without an Archive`);
        if (n === 1) assert.equal(hub.inFocus, false, `${at}: one story is not repeated in In Focus`);
        if (n === 0) {
          assert.equal(hub.empty, !hub.desk, `${at}: the big empty state is for a hub with nothing at all`);
          assert.equal(hub.quiet, hub.desk, `${at}: a hub with an episode guide or Shorts gets the quiet note`);
          if (!hub.desk) assert.ok(!hub.shorts && !hub.explore, `${at}: an empty hub hides Shorts and Explore`);
        }
        seen[n === 0 ? (hub.desk ? 'quiet' : 'none') : n === 1 ? 'solo' : n === 2 ? 'pair' : n <= 4 ? 'few' : 'archive'].push(slug);
      }
      assert.ok(slugs.length >= 10 && seen.archive.length > 0, `the hubs and their summary bars were read: ${JSON.stringify(seen)}`);
      console.log(`      ${Object.entries(seen).map(([k, v]) => `${k}: ${v.join(', ') || 'no hub today'}`).join(' | ')}`);
    });

    // ── FEATURED-008: Mobile 390px layout hygiene (no horizontal overflow, wrapping sec-head, 2.2 Shorts)
    await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 1 });
    await page.goto(`${baseUrl}/featured/dc-comics`, { waitUntil: 'domcontentloaded' });
    await check('FEATURED-008', 'mobile 390px has zero horizontal overflow and clean wrapped section headers', async () => {
      const mobile = await page.evaluate(() => {
        const docOverflow = document.documentElement.scrollWidth > window.innerWidth + 1;
        const headCollisions = [];
        document.querySelectorAll('.hub-sec-head').forEach((head) => {
          const title = head.querySelector('h2')?.getBoundingClientRect();
          const meta = head.querySelector('.hub-sec-meta')?.getBoundingClientRect();
          if (title && meta) {
            const overlapX = title.left < meta.right && title.right > meta.left;
            const overlapY = title.top < meta.bottom && title.bottom > meta.top;
            if (overlapX && overlapY) headCollisions.push(head.textContent?.trim().slice(0, 40));
          }
        });
        const cardRect = document.querySelector('.short-tile')?.getBoundingClientRect();
        const trackRect = document.querySelector('.shorts-player-track')?.getBoundingClientRect();
        const cardsVisible = cardRect && trackRect ? trackRect.width / cardRect.width : 0;
        return { docOverflow, headCollisions, cardsVisible };
      });
      assert.equal(mobile.docOverflow, false, 'mobile 390px must not horizontally overflow document');
      assert.deepEqual(mobile.headCollisions, [], `mobile header overlap: ${mobile.headCollisions.join(', ')}`);
      assert.ok(mobile.cardsVisible >= 1.9 && mobile.cardsVisible <= 2.6, `expected ~2.2 mobile Shorts visible, got ${mobile.cardsVisible.toFixed(2)}`);
    });

    // ── FEATURED-015: on a phone a Short opens in an overlay; nothing behind it moves
    for (const [name, width, height] of [['portrait', 390, 844], ['small portrait', 320, 640], ['landscape', 844, 390]]) {
      await check('FEATURED-015', `${name}: a Short opens over the page, closes, and nothing behind it moves`, async () => {
        const phone = await browser.newPage();
        const size = (w, h) => phone.setViewport({ width: w, height: h, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
        try {
          await size(width, height);
          await phone.goto(`${baseUrl}/featured/dc-comics`, { waitUntil: 'domcontentloaded' });
          await phone.waitForSelector('[data-shorts-player][data-shorts-bound="1"]');
          await phone.$eval('#hub-shorts', (el) => el.scrollIntoView({ block: 'start', behavior: 'instant' }));
          await settle(500);

          const foot = await phone.evaluate(() => {
            const [a, b] = [...document.querySelectorAll('#hub-shorts .shorts-player-foot a')].map((e) => e.getBoundingClientRect());
            const t = document.querySelector('#hub-shorts [data-shorts-track]').getBoundingClientRect();
            return [a.left - t.left, t.right - b.right, a.top - b.top].map((n) => Math.abs(Math.round(n)));
          });
          assert.ok(foot[0] <= 1 && foot[1] <= 1 && foot[2] <= 4, `the two links sit at the two edges of one row: ${foot}`);

          /* From the first tile, a right-hand one, one half off the edge, and
             the last: every cell, the page and the row are watched per frame. */
          for (const where of ['first', 'second', 'cut off', 'last']) {
            const got = await phone.evaluate(async (which) => {
              const root = document.querySelector('#hub-shorts');
              const track = root.querySelector('[data-shorts-track]');
              const cells = [...track.querySelectorAll('[data-short]')];
              const dialog = root.querySelector('[data-short-dialog]');
              const wait = (ms) => new Promise((r) => setTimeout(r, ms));
              track.scrollLeft = which === 'last' ? track.scrollWidth : 0;
              await wait(350);
              const railBox = track.getBoundingClientRect();
              const flush = which === 'last'
                ? Math.abs(cells.at(-1).getBoundingClientRect().right - railBox.right)
                : Math.abs(cells[0].getBoundingClientRect().left - railBox.left);
              const tile = which === 'last' ? cells.at(-1) : which === 'first' ? cells[0] : which === 'second' ? cells[1]
                : cells.find((c) => c.getBoundingClientRect().right > railBox.right + 2);
              const shot = () => [scrollY, document.documentElement.scrollHeight, track.scrollLeft, track.scrollWidth, track.offsetHeight,
                ...cells.map((c) => c.getBoundingClientRect().left), cells[0].getBoundingClientRect().top];
              const rest = shot();
              let worst = 0;
              const widths = [];
              const watch = async (ms) => {
                const until = performance.now() + ms;
                while (performance.now() < until) {
                  await new Promise(requestAnimationFrame);
                  shot().forEach((v, i) => { worst = Math.max(worst, Math.abs(v - rest[i])); });
                  widths.push(root.querySelector('[data-short-stage]').getBoundingClientRect().width);
                }
              };
              tile.querySelector('[data-short-link]').click();
              await watch(600);
              const box = (el) => { const r = el.getBoundingClientRect(); return { l: r.left, r: r.right, t: r.top, b: r.bottom, w: r.width, h: r.height }; };
              const frame = root.querySelector('iframe');
              const open = {
                open: dialog.open, focus: document.activeElement === dialog,
                video: box(root.querySelector('[data-short-stage]')), x: box(root.querySelector('[data-short-close]')), link: box(root.querySelector('[data-short-dialog-watch]')),
                copy: box(root.querySelector('.short-dialog-copy')), title: root.querySelector('[data-short-dialog-title]').textContent === tile.dataset.shortTitle,
                own: !!frame?.closest('[data-short-stage]') && frame.src.includes(tile.dataset.short) && root.querySelector('[data-short-dialog-watch]').href.endsWith(tile.dataset.short),
              };
              const grew = widths.filter((w) => w > widths[0] + 2 && w < widths.at(-1) - 2).length;
              root.querySelector('[data-short-close]').click();
              await watch(900);
              return { flush, worst, grew, ...open, after: { open: dialog.open, frames: root.querySelectorAll('iframe').length, current: root.querySelectorAll('.is-current').length, focus: document.activeElement === document.body, shown: getComputedStyle(track).visibility } };
            }, where);
            const at = `${where} tile`;
            assert.ok(got.flush <= 1, `${at}: the row ends flush, no empty space (${got.flush}px)`);
            assert.ok(got.open && got.own, `${at}: its own Short opens in the overlay`);
            assert.equal(got.focus, true, `${at}: the X is not the first focus`);
            assert.ok(got.grew >= 3, `${at}: it rises out of the tile, never a pop (${got.grew} frames)`);
            assert.ok(got.worst < 1, `${at}: something behind the overlay moved ${got.worst}px`);
            assert.ok(Math.abs(got.video.h / got.video.w - 16 / 9) < 0.02, `${at}: 9:16`);
            for (const [part, r] of [['video', got.video], ['X', got.x], ['link', got.link]]) {
              assert.ok(r.l >= 0 && r.t >= 0 && r.r <= width && r.b <= height, `${at}: the ${part} is on screen ${JSON.stringify(r)}`);
            }
            if (width > height) {
              /* On its side: the headline beside the video, clear of the X, the
                 pair centred, and the video as tall as the screen allows. */
              assert.ok(got.copy.w > 0 && got.copy.l >= got.video.r && got.copy.r <= got.x.l && got.copy.b <= got.link.t, `${at}: the headline sits beside the video ${JSON.stringify(got.copy)}`);
              assert.ok(Math.abs((got.video.l + got.copy.r) / 2 - width / 2) <= 2, `${at}: the pair is centred`);
              assert.ok(got.video.h >= height - 30, `${at}: the video takes the height`);
              assert.ok(got.title, `${at}: the headline is this Short's`);
            }
            assert.ok(got.x.w >= 44 && got.x.h >= 44, 'an X a thumb can hit');
            for (const r of [got.x, got.link]) {
              assert.ok(r.b <= got.video.t + 1 || r.t >= got.video.b - 1 || r.l >= got.video.r - 1, `${at}: nothing covers the video`);
            }
            assert.deepEqual(got.after, { open: false, frames: 0, current: 0, focus: true, shown: 'visible' }, `${at}: the X closes it and stops the video`);
          }

          /* Turned round while open, it still fits; Escape closes it. */
          await phone.$$eval('#hub-shorts [data-short-link]', (links) => links.at(-1).click());
          await settle(500);
          await size(height, width);
          await settle(700);
          const turned = await phone.evaluate(() => ['[data-short-stage]', '[data-short-close]', '[data-short-dialog-watch]'].map((q) => {
            const r = document.querySelector(`#hub-shorts ${q}`).getBoundingClientRect();
            return r.width > 0 && r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight;
          }));
          assert.deepEqual(turned, [true, true, true], 'the video, the X and the link stay on screen');
          await phone.keyboard.press('Escape');
          await settle(600);
          assert.equal(await phone.$eval('#hub-shorts [data-short-dialog]', (d) => d.open), false, 'Escape closes it');
          assert.equal(await phone.evaluate(() => document.activeElement === [...document.querySelectorAll('#hub-shorts [data-short-link]')].at(-1)), true, 'and a keyboard is back on the tile');
        } finally {
          await phone.close();
        }
      });
    }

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
        const block = [...document.querySelectorAll('#hub-latest .spread-panel, #hub-latest .spread-row, #hub-in-focus .spread-row, [data-archive-cell]')];
        const rows = [];
        for (const el of block) {
          const link = el.matches('a') ? el : el.querySelector('a[href^="/intel/"]');
          const href = link?.getAttribute('href') || '';
          const date = text(el).match(/(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) \d{1,2}, \d{4}/i)?.[0];
          if (href.startsWith('/intel/') && date) rows.push({ href, date });
        }
        const nav = document.querySelector('#hub-shorts .shorts-player-nav');
        const track = document.querySelector('#hub-shorts [data-shorts-track]');
        return {
          name,
          rows,
          leadImg: document.querySelector('#hub-latest .spread-poster img')?.getAttribute('src') || '',
          focusImg: document.querySelector('#hub-in-focus .spread-poster img')?.getAttribute('src') || '',
          focusCounts: (text(document.querySelector('#hub-in-focus')).match(/\d+ Stories/gi) || []).length,
          hasFocus: Boolean(document.querySelector('#hub-in-focus')),
          focusArtIsLive: Boolean(document.querySelector('#hub-in-focus .spread-panel:not([hidden]) .spread-stage .spread-hit')),
          focusLeaves: document.querySelectorAll('#hub-in-focus .spread-stage a[href^="/titles/"], #hub-in-focus .spread-stage a[href^="#"]').length,
          /* Every place that dates the hub agrees (latest-coverage.ts). */
          deskDate: text(document.querySelector('#hub-summary')).match(/Latest: ([A-Z][a-z]{2} \d{1,2}, \d{4})/i)?.[1] || '',
          latestDate: text(document.querySelector('#hub-latest .hub-sec-meta')).match(/Updated ([A-Z][a-z]{2} \d{1,2}, \d{4})/i)?.[1] || '',
          titleDates: [...document.querySelectorAll('#hub-explore .art-tile')].map((a) => [a.getAttribute('href') || '', text(a).match(/Latest ([A-Z][a-z]{2} \d{1,2}, \d{4})/i)?.[1] || '']),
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
    await check('FEATURED-010', 'In Focus states its count once, its art is live, and it never leaves the page', async () => {
      const focus = seen.filter((h) => h.hasFocus);
      assert.ok(focus.length > 0, 'no hub shows In Focus');
      for (const h of focus) {
        assert.equal(h.focusCounts, 1, `${h.name}: the story count is printed ${h.focusCounts} times`);
        assert.equal(h.focusArtIsLive, true, `${h.name}: dead art`);
        assert.equal(h.focusLeaves, 0, `${h.name}: the art links away`);
      }
    });
    await check('FEATURED-014', 'the summary bar and Latest Coverage show one date', async () => {
      const both = seen.filter((h) => h.deskDate && h.latestDate);
      assert.ok(both.length > 0);
      for (const h of both) assert.equal(h.deskDate, h.latestDate, h.name);
    });
    await check('FEATURED-011', 'a Shorts rail that fits shows no arrows', async () => {
      assert.deepEqual(seen.filter((h) => h.deadArrows).map((h) => h.name), []);
    });

    // ── FEATURED-012: a review is labelled REVIEW, never ARTICLE
    await check('FEATURED-012', 'a review reads REVIEW on its hub', async () => {
      await page.goto(`${baseUrl}/featured/dc-comics`, { waitUntil: 'domcontentloaded' });
      const plates = await page.evaluate(() =>
        [...document.querySelectorAll('#hub-latest .spread-row, #hub-in-focus .spread-row')]
          .filter((el) => /\bReview\b/.test(el.querySelector('.spread-row-title')?.textContent || ''))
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
