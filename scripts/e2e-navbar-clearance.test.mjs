/**
 * Real-browser geometric regression suite for navbar clearance & responsive transitions.
 *
 * Covers:
 *   NAV-001: Expanded navbar height & --nav-h stable after scrolling down and back to top.
 *   NAV-002: Astro ClientRouter navigation from scrolled pages never retains collapsed clearance.
 *   NAV-003: Desktop-to-mobile breakpoint transition (900px -> 899px).
 *   NAV-004: Mobile-to-desktop breakpoint transition (899px -> 900px) & short landscape.
 *   NAV-005: Header overlap check across representative templates, standalone no-nav routes,
 *            Back/Forward, drawer open/close, Contents anchors, and fragment links.
 *   NAV-006: Keyboard navigation & visible focus restoration.
 *   NAV-007: On monitors up to 4K the section links stay centred under the
 *            wordmark and the footer runs edge to edge.
 *
 * Runs against built `dist/client` on an ephemeral localhost port (or `BASE_URL`).
 */
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { launchTestBrowser } from './e2e-browser.mjs';

const DIST = path.resolve('dist/client');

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
        const notFound = path.join(DIST, '404.html');
        res.statusCode = 404;
        if (fs.existsSync(notFound)) {
          res.setHeader('Content-Type', 'text/html; charset=utf-8');
          fs.createReadStream(notFound).pipe(res);
        } else {
          res.end('Not found');
        }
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

function findFirstChildRoute(dirRel, exclude = new Set()) {
  const full = path.join(DIST, dirRel);
  if (!fs.existsSync(full)) return null;
  for (const entry of fs.readdirSync(full, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    if (exclude.has(entry.name)) continue;
    if (fs.existsSync(path.join(full, entry.name, 'index.html'))) {
      return `/${dirRel}/${entry.name}`;
    }
  }
  return null;
}

function findFirstCategoryRoute() {
  const full = path.join(DIST, 'category');
  if (!fs.existsSync(full)) return null;
  for (const entry of fs.readdirSync(full, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    if (fs.existsSync(path.join(full, entry.name, 'index.html'))) {
      return `/category/${entry.name}`;
    }
  }
  return null;
}

async function waitMs(ms) {
  await new Promise((r) => setTimeout(r, ms));
}

async function waitForNavState(page, expected, timeout = 2500) {
  await page.waitForFunction(
    (exp) => {
      const nav = document.getElementById('navbar');
      if (!nav) return false;
      const scrolled = nav.classList.contains('scrolled');
      const navBottom = Math.round(nav.getBoundingClientRect().bottom);
      const navVisibleH = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--nav-visible-h')) || null;
      if (exp.scrolled !== undefined && scrolled !== exp.scrolled) return false;
      if (exp.navBottom !== undefined && navBottom !== exp.navBottom) return false;
      if (exp.navVisibleH !== undefined && navVisibleH !== exp.navVisibleH) return false;
      return true;
    },
    { timeout },
    expected,
  );
}

async function getNavMetrics(page, targetSelector = null) {
  return page.evaluate((sel) => {
    const nav = document.getElementById('navbar');
    const topRow = nav?.querySelector('.nav-top-row');
    const subRow = nav?.querySelector('.nav-subrow');
    const cs = getComputedStyle(document.documentElement);
    const navRect = nav?.getBoundingClientRect();
    const topRect = topRow?.getBoundingClientRect();
    const subRect = subRow?.getBoundingClientRect();
    const el = sel ? document.querySelector(sel) : null;
    const elRect = el?.getBoundingClientRect();
    return {
      path: location.pathname,
      scrollY: window.scrollY,
      hasNav: !!nav,
      navVisible: !!nav && getComputedStyle(nav).display !== 'none',
      scrolled: !!nav?.classList.contains('scrolled'),
      navBottom: navRect ? Math.round(navRect.bottom) : null,
      topRowH: topRect ? Math.round(topRect.height) : null,
      subRowDisplay: subRow ? getComputedStyle(subRow).display : null,
      subRowH: subRect ? Math.round(subRect.height) : null,
      navH: parseFloat(cs.getPropertyValue('--nav-h')) || null,
      navVisibleH: parseFloat(cs.getPropertyValue('--nav-visible-h')) || null,
      targetTop: elRect ? Math.round(elRect.top * 100) / 100 : null,
    };
  }, targetSelector);
}

async function findFirstContentTop(page) {
  return page.evaluate(() => {
    const nav = document.getElementById('navbar');
    const navBottom = nav ? nav.getBoundingClientRect().bottom : 0;
    const candidates = [
      document.querySelector('main h1'),
      document.querySelector('.breadcrumb, nav[aria-label="Breadcrumb"]'),
      document.querySelector('.follow-yt-card'),
      document.querySelector('.brand-hero-eyebrow, .hub-hero-eyebrow, .hero-eyebrow'),
      document.querySelector('.fyc-eyebrow, .fyc-hero-eyebrow, .fyc-title'),
      document.querySelector('main > *'),
    ];
    for (const el of candidates) {
      if (!el) continue;
      const r = el.getBoundingClientRect();
      const style = getComputedStyle(el);
      if (style.position === 'fixed' || style.display === 'none' || style.visibility === 'hidden') continue;
      if (el.classList.contains('sr-only') || r.height < 4 || r.width < 4) continue;
      return {
        tag: el.tagName.toLowerCase(),
        cls: (el.className || '').toString().slice(0, 60),
        top: Math.round(r.top * 100) / 100,
        navBottom: Math.round(navBottom * 100) / 100,
      };
    }
    return null;
  });
}

const ownServer = process.env.BASE_URL ? null : await startDistServer();
const BASE = process.env.BASE_URL || ownServer.base;
const browser = await launchTestBrowser();

try {
  const page = await browser.newPage();
  const pageErrors = [];
  page.on('pageerror', (err) => pageErrors.push(err.message));

  const hasDoomsdayTitle = fs.existsSync(path.join(DIST, 'titles', 'avengers-doomsday', 'index.html'));

  // ── NAV-001: Expanded height & --nav-h stable after scroll down & back to top ──
  await page.setViewport({ width: 1363, height: 900 });
  const nav001Pages = [
    { path: '/newsletter', sel: '.follow-yt-card', minTop: 135 },
    ...(hasDoomsdayTitle
      ? [{ path: '/titles/avengers-doomsday', sel: 'nav[aria-label="Breadcrumb"], .breadcrumb', minTop: 135 }]
      : []),
    { path: '/featured/dc-comics', sel: '.brand-hero-eyebrow, .hub-hero-eyebrow, .hero-eyebrow', minTop: 130 },
  ];
  for (const t of nav001Pages) {
    await page.goto(BASE + t.path, { waitUntil: 'networkidle0' });
    await waitForNavState(page, { scrolled: false, navBottom: 117, navVisibleH: 117 });
    const fresh = await getNavMetrics(page, t.sel);
    assert.equal(fresh.navBottom, 117, `NAV-001 ${t.path} fresh navBottom`);
    assert.equal(fresh.topRowH, 72, `NAV-001 ${t.path} fresh Row 1 height`);
    assert.equal(fresh.subRowH, 44, `NAV-001 ${t.path} fresh Row 2 height`);
    assert.equal(fresh.navH, 117, `NAV-001 ${t.path} fresh --nav-h`);
    assert.equal(fresh.navVisibleH, 117, `NAV-001 ${t.path} fresh --nav-visible-h`);
    assert.ok(fresh.targetTop >= t.minTop, `NAV-001 ${t.path} fresh targetTop=${fresh.targetTop} < ${t.minTop}`);

    await page.evaluate(() => window.scrollTo({ top: 500, behavior: 'instant' }));
    await waitForNavState(page, { scrolled: true, navBottom: 73, navVisibleH: 73 });
    const scrolled = await getNavMetrics(page, t.sel);
    assert.equal(scrolled.scrolled, true, `NAV-001 ${t.path} scrolled class`);
    assert.equal(scrolled.topRowH, 72, `NAV-001 ${t.path} scrolled Row 1 must not resize`);
    assert.equal(scrolled.navBottom, 73, `NAV-001 ${t.path} scrolled navBottom`);
    assert.equal(scrolled.navH, 117, `NAV-001 ${t.path} scrolled --nav-h must stay expanded`);
    assert.equal(scrolled.navVisibleH, 73, `NAV-001 ${t.path} scrolled --nav-visible-h`);

    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
    await waitForNavState(page, { scrolled: false, navBottom: 117, navVisibleH: 117 });
    const returned = await getNavMetrics(page, t.sel);
    assert.equal(returned.scrolled, false, `NAV-001 ${t.path} returned scrolled class`);
    assert.equal(returned.topRowH, 72, `NAV-001 ${t.path} returned Row 1 height`);
    assert.equal(returned.subRowH, 44, `NAV-001 ${t.path} returned Row 2 height`);
    assert.equal(returned.navBottom, 117, `NAV-001 ${t.path} returned navBottom`);
    assert.equal(returned.navH, 117, `NAV-001 ${t.path} returned --nav-h must stay 117px`);
    assert.equal(returned.navVisibleH, 117, `NAV-001 ${t.path} returned --nav-visible-h must restore to 117px`);
    assert.equal(returned.targetTop, fresh.targetTop, `NAV-001 ${t.path} targetTop shifted after scroll cycle`);
  }

  /* The links ride down with the row. They used to stay hidden behind the
     masthead for half the animation and then appear in a few frames. */
  for (const [width, height] of [[1440, 900], [844, 390]]) {
    await page.setViewport({ width, height });
    await page.goto(BASE + '/about', { waitUntil: 'networkidle0' });
    const frames = await page.evaluate(async () => {
      const wait = (ms) => new Promise((r) => setTimeout(r, ms));
      window.scrollTo({ top: 900, behavior: 'instant' });
      await wait(700);
      const row = document.getElementById('nav-subrow');
      const top = document.querySelector('.nav-top-row');
      const seen = [];
      window.scrollTo({ top: 0, behavior: 'instant' });
      const start = performance.now();
      while (performance.now() - start < 600) {
        await new Promise(requestAnimationFrame);
        const r = row.getBoundingClientRect();
        seen.push({ height: r.height, visible: Math.max(0, r.bottom - top.getBoundingClientRect().bottom) });
      }
      return seen;
    });
    const hidden = frames.filter((f) => f.height > 4 && f.visible < f.height - 2);
    assert.deepEqual(hidden, [], `NAV-001 ${width}px: the link row is covered while it opens`);
    assert.equal(Math.round(frames.at(-1).visible), 44, `NAV-001 ${width}px: the link row ends fully open`);
  }
  await page.setViewport({ width: 1363, height: 900 });

  console.log('✓ NAV-001: expanded height & --nav-h stable across scroll cycles');

  // ── NAV-002: Astro ClientRouter navigation from scrolled pages ──
  await page.goto(BASE + '/feed', { waitUntil: 'networkidle0' });
  await waitMs(150);
  await page.evaluate(() => window.scrollTo({ top: 600, behavior: 'instant' }));
  await waitMs(250);
  const preNav = await getNavMetrics(page);
  assert.equal(preNav.scrolled, true, 'NAV-002 precondition: /feed is scrolled');
  assert.equal(preNav.navH, 117, 'NAV-002 precondition: --nav-h stays 117px while scrolled');

  await page.click('#navbar .nav-subscribe-btn');
  await page.waitForFunction(() => location.pathname.startsWith('/newsletter'), { timeout: 10000 });
  await waitMs(300);
  const postNav = await getNavMetrics(page, '.follow-yt-card');
  assert.equal(postNav.scrolled, false, 'NAV-002 /newsletter must un-scroll navbar');
  assert.equal(postNav.navBottom, 117, 'NAV-002 /newsletter navBottom');
  assert.equal(postNav.navH, 117, 'NAV-002 /newsletter --nav-h');
  assert.equal(postNav.navVisibleH, 117, 'NAV-002 /newsletter --nav-visible-h');
  assert.ok(postNav.targetTop >= 140, `NAV-002 /newsletter card top=${postNav.targetTop}`);

  // Chain a second scrolled ClientRouter hop via drawer: /newsletter(scrolled) -> /about
  await page.evaluate(() => window.scrollTo({ top: 500, behavior: 'instant' }));
  await waitMs(250);
  await page.click('#navbar .nav-toggle');
  await waitMs(180);
  await page.click('#primary-nav-drawer a[href="/about"]');
  await page.waitForFunction(() => location.pathname.startsWith('/about'), { timeout: 10000 });
  await waitMs(300);
  const aboutNav = await getNavMetrics(page, 'main h1');
  assert.equal(aboutNav.navBottom, 117, 'NAV-002 /about navBottom');
  assert.equal(aboutNav.navH, 117, 'NAV-002 /about --nav-h');
  assert.ok(aboutNav.targetTop >= 117, `NAV-002 /about heading overlaps navbar (top=${aboutNav.targetTop})`);
  console.log('✓ NAV-002: ClientRouter navigation from scrolled pages preserves 117px clearance');

  // ── NAV-003: Desktop-to-mobile breakpoint transition (900px -> 899px) ──
  await page.goto(BASE + '/newsletter', { waitUntil: 'networkidle0' });
  /* Portrait on both sides, so the WIDTH is what crosses the breakpoint: below
     900px a landscape window keeps the desktop bar by design (f6b3246e). */
  await page.setViewport({ width: 900, height: 1200 });
  await waitMs(200);
  const at900 = await getNavMetrics(page, '.follow-yt-card');
  assert.equal(at900.topRowH, 72, 'NAV-003 900px Row 1 height');
  assert.equal(at900.subRowDisplay, 'block', 'NAV-003 900px subrow visible');
  assert.equal(at900.navBottom, 117, 'NAV-003 900px navBottom');
  assert.equal(at900.navH, 117, 'NAV-003 900px --nav-h');

  await page.setViewport({ width: 899, height: 1200 });
  await waitMs(200);
  const at899 = await getNavMetrics(page, '.follow-yt-card');
  assert.equal(at899.topRowH, 64, 'NAV-003 899px Row 1 height');
  assert.equal(at899.subRowDisplay, 'none', 'NAV-003 899px subrow hidden');
  assert.equal(at899.navBottom, 65, 'NAV-003 899px navBottom');
  assert.equal(at899.navH, 65, 'NAV-003 899px --nav-h');
  assert.equal(at899.navVisibleH, 65, 'NAV-003 899px --nav-visible-h');
  assert.ok(at899.targetTop >= 65, `NAV-003 899px card top=${at899.targetTop}`);
  console.log('✓ NAV-003: desktop-to-mobile transition (900px -> 899px) clean');

  // ── NAV-004: Mobile-to-desktop breakpoint transition (899px -> 900px) & landscape ──
  await page.evaluate(() => window.scrollTo({ top: 300, behavior: 'instant' }));
  await waitMs(200);
  await page.setViewport({ width: 900, height: 1200 });
  await waitMs(250);
  const back900Scrolled = await getNavMetrics(page);
  assert.equal(back900Scrolled.topRowH, 72, 'NAV-004 scrolled 900px Row 1 height');
  assert.equal(back900Scrolled.navH, 117, 'NAV-004 scrolled 900px --nav-h');
  assert.equal(back900Scrolled.navVisibleH, 73, 'NAV-004 scrolled 900px --nav-visible-h');

  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  /* The link row glides open: wait for it to settle, then measure. A fixed
     250ms caught it at 116 of 117px on a slow CI runner. */
  await waitForNavState(page, { scrolled: false, navBottom: 117, navVisibleH: 117 });
  const back900Top = await getNavMetrics(page, '.follow-yt-card');
  assert.equal(back900Top.navBottom, 117, 'NAV-004 returned 900px navBottom');
  assert.equal(back900Top.navH, 117, 'NAV-004 returned 900px --nav-h');
  assert.equal(back900Top.navVisibleH, 117, 'NAV-004 returned 900px --nav-visible-h');
  assert.ok(back900Top.targetTop >= 135, `NAV-004 returned 900px card top=${back900Top.targetTop}`);

  await page.setViewport({ width: 844, height: 390 });
  await waitForNavState(page, { scrolled: false, navBottom: 97, navVisibleH: 97 });
  const landscape = await getNavMetrics(page);
  const landscapeLinkH = await page.evaluate(() => {
    const link = document.querySelector('#nav-subrow .nav-list--desktop .nav-item a');
    return link ? Math.round(link.getBoundingClientRect().height) : 0;
  });
  assert.equal(landscape.topRowH, 52, 'NAV-004 mobile landscape Row 1 height');
  assert.equal(landscape.subRowDisplay, 'block', 'NAV-004 mobile landscape keeps desktop-style subrow');
  assert.equal(landscape.subRowH, 44, 'NAV-004 mobile landscape Row 2 height');
  assert.equal(landscape.navBottom, 97, 'NAV-004 mobile landscape navBottom');
  assert.equal(landscape.navH, 97, 'NAV-004 mobile landscape --nav-h');
  assert.ok(landscapeLinkH >= 44, `NAV-004 mobile landscape subrow target height ${landscapeLinkH}px < 44px`);
  console.log('✓ NAV-004: mobile-to-desktop (899px -> 900px) & mobile landscape (44px targets) clean');

  // ── NAV-005: Header overlap sweep, standalone routes, Back/Forward, drawer, Contents, fragments ──
  await page.setViewport({ width: 1363, height: 900 });
  const articleSample = findFirstChildRoute('intel', new Set(['topic', 'page']));
  const eventSample = findFirstChildRoute('events', new Set(['archive', 'page']));
  const categorySample = findFirstCategoryRoute();
  const routes = [
    '/', '/feed', '/feed/articles', '/feed/videos', '/intel', '/events',
    '/featured', '/featured/dc-comics', '/fyc/oscars-2026', '/fyc/archive',
    '/newsletter', ...(hasDoomsdayTitle ? ['/titles/avengers-doomsday'] : []), '/about', '/press',
    '/privacy', '/ethics', '/404',
    articleSample, eventSample, categorySample,
  ].filter(Boolean);

  for (const r of routes) {
    /* The header's own state, never a silent network: one slow picture on an
       outside host timed the whole sweep out on CI (2027-01-01). */
    await page.goto(BASE + r, { waitUntil: 'domcontentloaded' });
    await waitForNavState(page, { scrolled: false, navBottom: 117, navVisibleH: 117 });
    await page.evaluate(() => document.fonts.ready.then(() => true));
    await waitMs(120);
    const nav = await getNavMetrics(page);
    assert.equal(nav.navBottom, 117, `NAV-005 ${r} navBottom=${nav.navBottom}`);
    assert.equal(nav.navH, 117, `NAV-005 ${r} --nav-h=${nav.navH}`);
    const first = await findFirstContentTop(page);
    if (first && r !== '/') {
      assert.ok(
        first.top >= nav.navBottom - 1,
        `NAV-005 ${r} overlap: <${first.tag} class="${first.cls}"> top=${first.top} < navBottom=${nav.navBottom}`,
      );
    }
  }

  // Standalone / no-navbar routes remain unaffected
  for (const r of ['/media-kit', '/press/kit', '/links']) {
    await page.goto(BASE + r, { waitUntil: 'networkidle0' });
    const nav = await getNavMetrics(page);
    assert.equal(nav.navVisible, false, `NAV-005 standalone route ${r} must not render visible navbar`);
  }

  // Back / Forward navigation keeps clearance
  await page.goto(BASE + '/newsletter', { waitUntil: 'networkidle0' });
  await page.evaluate(() => window.scrollTo({ top: 450, behavior: 'instant' }));
  await waitMs(220);
  await page.click('#navbar .nav-toggle');
  await waitMs(180);
  await page.click('#primary-nav-drawer a[href="/events"]');
  await page.waitForFunction(() => location.pathname.startsWith('/events'), { timeout: 10000 });
  await waitMs(250);
  await page.goBack({ waitUntil: 'networkidle0' });
  await waitMs(250);
  const afterBack = await getNavMetrics(page, '.follow-yt-card');
  assert.equal(afterBack.navH, 117, 'NAV-005 Back navigation --nav-h');
  assert.equal(afterBack.navVisibleH, afterBack.navBottom, 'NAV-005 Back navigation --nav-visible-h matches navBottom');
  if (afterBack.scrollY > 0) {
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
    /* Settle, then measure, as in NAV-004: the row takes about 235ms to open,
       and 260ms caught it at 111 of 117px on a slow CI runner. */
    await waitForNavState(page, { scrolled: false, navBottom: 117, navVisibleH: 117 });
    const backTop = await getNavMetrics(page, '.follow-yt-card');
    assert.equal(backTop.navH, 117, 'NAV-005 Back-then-top --nav-h');
    assert.equal(backTop.navBottom, 117, 'NAV-005 Back-then-top navBottom');
    assert.equal(backTop.navVisibleH, 117, 'NAV-005 Back-then-top --nav-visible-h');
  } else {
    assert.equal(afterBack.navBottom, 117, 'NAV-005 Back navigation navBottom');
  }
  await page.goForward({ waitUntil: 'networkidle0' });
  await waitMs(250);
  const afterFwd = await getNavMetrics(page);
  assert.equal(afterFwd.navH, 117, 'NAV-005 Forward navigation --nav-h');

  // Drawer open/close & mobile inertness
  await page.goto(BASE + '/newsletter', { waitUntil: 'networkidle0' });
  await page.click('#navbar .nav-toggle');
  await waitMs(200);
  const drawerDesktop = await page.evaluate(() => {
    const nav = document.getElementById('navbar');
    const drawer = document.getElementById('primary-nav-drawer');
    const main = document.querySelector('main');
    return {
      open: nav.classList.contains('menu-open'),
      drawerTop: Math.round(drawer.getBoundingClientRect().top),
      topRowBottom: Math.round(nav.querySelector('.nav-top-row').getBoundingClientRect().bottom),
      mainInert: main.hasAttribute('inert'),
    };
  });
  assert.equal(drawerDesktop.open, true, 'NAV-005 desktop drawer opens');
  assert.ok(drawerDesktop.drawerTop >= drawerDesktop.topRowBottom - 1, 'NAV-005 desktop drawer sits below Row 1');
  assert.equal(drawerDesktop.mainInert, false, 'NAV-005 desktop drawer does not inert main');
  await page.click('#navbar .nav-toggle');
  await waitMs(150);

  await page.setViewport({ width: 390, height: 844 });
  await waitMs(150);
  await page.click('#navbar .nav-toggle');
  await waitMs(200);
  const mobileInert = await page.evaluate(() => document.querySelector('main').hasAttribute('inert'));
  assert.equal(mobileInert, true, 'NAV-005 mobile drawer inerts main');
  await page.setViewport({ width: 1363, height: 900 });
  await waitMs(150);
  const resizedInert = await page.evaluate(() => document.querySelector('main').hasAttribute('inert'));
  assert.equal(resizedInert, false, 'NAV-005 resizing open drawer to desktop clears main inert');
  await page.click('#navbar .nav-toggle');
  await waitMs(150);

  // Drawer-based Contents (no standalone #nav-contents-btn or #floating-page-nav) & fragment link
  await page.goto(BASE + '/', { waitUntil: 'networkidle0' });
  await waitMs(150);
  const navAudit = await page.evaluate(() => ({
    hasStandaloneContentsBtn: Boolean(document.getElementById('nav-contents-btn')),
    hasObsoleteDivider: Boolean(document.querySelector('#navbar .nav-right-divider')),
    hasObsoleteFloatingNav: Boolean(document.getElementById('floating-page-nav')),
    hasDuplicateNewsletter: Boolean(document.querySelector('#navbar .nav-menu-newsletter')),
    subscribeLinkCount: document.querySelectorAll('#navbar a[href="/newsletter"]').length,
    contentsHiddenOnHome: Boolean(document.getElementById('nav-menu-contents')?.hidden),
    contentsLinksCount: document.querySelectorAll('#nav-menu-contents-list a[data-toc-link]').length,
  }));
  assert.equal(navAudit.hasStandaloneContentsBtn, false, 'NAV-005 standalone #nav-contents-btn must be removed');
  assert.equal(navAudit.hasObsoleteDivider, false, 'NAV-005 obsolete divider beside Subscribe must be removed');
  assert.equal(navAudit.hasObsoleteFloatingNav, false, 'NAV-005 obsolete #floating-page-nav panel must be removed');
  assert.equal(navAudit.hasDuplicateNewsletter, false, 'NAV-005 duplicate newsletter column must be removed');
  assert.equal(navAudit.subscribeLinkCount, 1, 'NAV-005 exactly one Subscribe link in navbar');
  assert.equal(navAudit.contentsHiddenOnHome, false, 'NAV-005 homepage populates drawer Contents');
  assert.ok(navAudit.contentsLinksCount >= 2, 'NAV-005 homepage has >= 2 drawer Contents destinations');

  // Desktop Search from open drawer dismisses drawer & restores focus to visible Search trigger
  await page.click('#navbar .nav-toggle');
  await waitMs(180);
  await page.click('#navbar .nav-search-btn');
  await page.waitForSelector('#command-palette[open]', { timeout: 5000 });
  const desktopSearchState = await page.evaluate(() => ({
    drawerOpen: document.getElementById('navbar')?.classList.contains('menu-open'),
    activeIsInput: document.activeElement?.id === 'cmd-palette-input',
  }));
  assert.equal(desktopSearchState.drawerOpen, false, 'NAV-005 opening Search dismisses open desktop drawer');
  assert.equal(desktopSearchState.activeIsInput, true, 'NAV-005 opening Search focuses search input');
  await page.keyboard.press('Escape');
  await waitMs(180);
  const desktopFocusRestored = await page.evaluate(() =>
    document.activeElement === document.querySelector('#navbar .nav-search-btn'),
  );
  assert.equal(desktopFocusRestored, true, 'NAV-005 Escape from desktop Search restores focus to persistent Search button');

  // Mobile Search from drawer dismisses drawer & restores focus to visible hamburger button (never body)
  await page.setViewport({ width: 390, height: 844 });
  await waitMs(150);
  await page.click('#navbar .nav-toggle');
  await waitMs(180);
  await page.click('#primary-nav-drawer .nav-menu-search-box');
  await page.waitForSelector('#command-palette[open]', { timeout: 5000 });
  await page.keyboard.press('Escape');
  await waitMs(180);
  const mobileFocusRestored = await page.evaluate(() => ({
    isBody: document.activeElement === document.body,
    isToggle: document.activeElement === document.querySelector('#navbar .nav-toggle'),
  }));
  assert.equal(mobileFocusRestored.isBody, false, 'NAV-005 mobile Search dismissal must never drop focus to body');
  assert.equal(mobileFocusRestored.isToggle, true, 'NAV-005 mobile Search dismissal restores focus to visible hamburger button');

  await page.setViewport({ width: 1363, height: 900 });
  await page.goto(BASE + '/newsletter#follow-dispatch-heading', { waitUntil: 'networkidle0' });
  await waitMs(200);
  const frag = await page.evaluate(() => ({
    top: Math.round(document.getElementById('follow-dispatch-heading').getBoundingClientRect().top),
    navBottom: Math.round(document.getElementById('navbar').getBoundingClientRect().bottom),
  }));
  assert.ok(frag.top >= frag.navBottom - 2, `NAV-005 fragment heading top=${frag.top} < navBottom=${frag.navBottom}`);
  console.log(`✓ NAV-005: overlap sweep (${routes.length} routes), standalone routes, Back/Forward, drawer Contents, Search focus & fragment links`);

  // ── NAV-006: Keyboard navigation & visible focus restoration ──
  await page.setViewport({ width: 1363, height: 900 });
  await page.goto(BASE + '/newsletter', { waitUntil: 'networkidle0' });
  await page.focus('#navbar .nav-toggle');
  await page.keyboard.press('Enter');
  await waitMs(180);
  const expanded = await page.$eval('#navbar .nav-toggle', (el) => el.getAttribute('aria-expanded'));
  assert.equal(expanded, 'true', 'NAV-006 Enter opens drawer');
  await page.keyboard.press('Escape');
  await waitMs(180);
  const focusCheck = await page.evaluate(() => {
    const toggle = document.querySelector('#navbar .nav-toggle');
    return {
      expanded: toggle.getAttribute('aria-expanded'),
      activeIsToggle: document.activeElement === toggle,
      outlineStyle: getComputedStyle(toggle).outlineStyle,
    };
  });
  assert.equal(focusCheck.expanded, 'false', 'NAV-006 Escape closes drawer');
  assert.equal(focusCheck.activeIsToggle, true, 'NAV-006 Escape restores focus to .nav-toggle');
  assert.notEqual(focusCheck.outlineStyle, 'none', 'NAV-006 restored focus has visible outline');

  // Focus inside scrolled subrow reveals Row 2
  await page.evaluate(() => window.scrollTo({ top: 500, behavior: 'instant' }));
  await waitMs(220);
  await page.evaluate(() => {
    document.getElementById('nav-subrow').removeAttribute('inert');
    document.querySelector('#nav-subrow a').focus();
    window.dispatchEvent(new Event('scroll'));
  });
  await waitMs(220);
  const subFocusNav = await getNavMetrics(page);
  assert.equal(subFocusNav.navH, 117, 'NAV-006 --nav-h remains 117px');
  assert.equal(subFocusNav.scrolled, false, 'NAV-006 focus-within subrow keeps Row 2 expanded');
  console.log('✓ NAV-006: keyboard drawer Escape focus restoration & subrow focus reveal');

  // ── NAV-007: wide monitors (reported from a 4K screen, 2026-12-23) ──
  for (const width of [1440, 1920, 2560, 3840]) {
    await page.setViewport({ width, height: 1200 });
    await page.goto(BASE + '/about', { waitUntil: 'networkidle0' });
    const wide = await page.evaluate(() => {
      const links = [...document.querySelectorAll('.nav-list--desktop .nav-item')].map((el) => el.getBoundingClientRect());
      const shell = document.querySelector('.footer-shell').getBoundingClientRect();
      const view = document.documentElement.clientWidth;
      /* Against the wordmark and the bar's own box, never the window: Linux
         reserves a scrollbar gutter that clientWidth does not report, which
         moves the bar, wordmark and links 8px together (CI, 2026-12-23). */
      const mid = (r) => (r.left + r.right) / 2;
      const bar = document.querySelector('#navbar').getBoundingClientRect();
      const mark = document.querySelector('#navbar .site-wordmark, #navbar a[href="/"]').getBoundingClientRect();
      return {
        offCentre: Math.abs((links[0].left + links.at(-1).right) / 2 - mid(mark)),
        markOff: Math.abs(mid(mark) - mid(bar)),
        barShort: view - bar.width,
        left: shell.left,
        right: view - shell.right,
        overflow: document.documentElement.scrollWidth - view,
      };
    });
    assert.ok(wide.offCentre <= 2, `NAV-007 ${width}px: links sit ${Math.round(wide.offCentre)}px off the wordmark's centre`);
    assert.ok(wide.markOff <= 2, `NAV-007 ${width}px: the wordmark sits ${Math.round(wide.markOff)}px off the bar's centre`);
    assert.ok(wide.barShort <= 20, `NAV-007 ${width}px: the bar stops ${Math.round(wide.barShort)}px short of the window`);
    /* The footer starts on --page-gutter (3.5% of the window, 96px at most),
       like the page above it. 16px allows for a reserved scrollbar gutter. */
    const edge = Math.min(width * 0.035, 96) + 16;
    assert.ok(wide.left <= edge && wide.right <= edge, `NAV-007 ${width}px: footer stops ${Math.round(wide.left)}px and ${Math.round(wide.right)}px short`);
    assert.ok(wide.overflow <= 0, `NAV-007 ${width}px: page scrolls sideways`);
  }
  /* The founder's box spans the same row as the cards under it, on both pages. */
  for (const [route, row] of [['/about', '.stats-grid'], ['/author/andrew-baxter', '.highlights-section .card-grid']]) {
    for (const width of [1920, 2560, 3840]) {
      await page.setViewport({ width, height: 1200 });
      await page.goto(BASE + route, { waitUntil: 'networkidle0' });
      const gap = await page.evaluate((sel) => {
        const box = document.querySelector('.masthead-container').getBoundingClientRect();
        const cards = document.querySelector(sel).getBoundingClientRect();
        return Math.max(Math.abs(box.left - cards.left), Math.abs(box.right - cards.right));
      }, row);
      assert.ok(gap <= 2, `NAV-007 ${route} ${width}px: the founder's box is ${Math.round(gap)}px out of line with the row below`);
    }
  }
  console.log('✓ NAV-007: links centred, footer edge to edge and pages in line up to 4K');

  assert.equal(pageErrors.length, 0, `Unexpected page errors: ${pageErrors.join(' | ')}`);
  console.log('\n✅ All NAV-001..007 browser geometry checks passed.');
} finally {
  await browser.close();
  if (ownServer) ownServer.server.close();
}
