/*
  DRAWER-CONSOLIDATED CONTENTS NAVIGATION (approved 2026-12-21).

  Contents lives exclusively inside the expanded navigation drawer
  (#primary-nav-drawer -> #nav-menu-contents -> #nav-menu-contents-list).
  The standalone #nav-contents-btn and #floating-page-nav panel are removed
  so the top navbar stays uncluttered and never shifts between routes.

  Asserted on the built site, at desktop, mobile portrait, and mobile landscape:

    - #nav-contents-btn and #floating-page-nav are absent from the DOM;
    - navbar controls do not shift horizontally between routes;
    - every populated Contents entry points at a rendered element on the page;
    - the homepage lists its real sections in order with no nested duplicate;
    - opening the navigation drawer exposes Contents (collapsed by default on
      mobile portrait via #nav-menu-contents-toggle), keyboard arrows move
      between entries, Escape closes and returns focus to .nav-toggle, and
      an outside click closes the drawer;
    - clicking a Contents link lands the section below the navbar and marks
      it active;
    - after client-side navigation (ClientRouter), #nav-menu-contents-list
      updates to the NEW page's sections, not the old one's.
*/
import { launchTestBrowser } from './e2e-browser.mjs';
import { startPreviewServer } from './e2e-server.mjs';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const BASE = 'http://localhost:4321';
const VIEWPORTS = [
  { width: 1519, height: 1080 },
  { width: 390, height: 844, isMobile: true, hasTouch: true },
  { width: 844, height: 390, isMobile: true, hasTouch: true },
];
const ROUTES = ['/', '/feed', '/intel', '/about', '/author/andrew-baxter', '/events', '/newsletter', '/press'];
const HOME_ORDER = ['Top Stories', 'Intel', 'Featured', 'Inside the HQ', 'The HQ Is Watching'];

/* Source assertions: standalone button/panel removed; drawer list + Layout shell present. */
{
  const navbar = readFileSync(new URL('../src/components/Navbar.astro', import.meta.url), 'utf8');
  assert.doesNotMatch(navbar, /id="nav-contents-btn"/, 'standalone #nav-contents-btn must be removed');
  assert.match(navbar, /id="nav-menu-contents"/, 'Navbar must contain #nav-menu-contents inside drawer');
  assert.match(navbar, /id="nav-menu-contents-list"/, 'Navbar must contain #nav-menu-contents-list inside drawer');
  const fpn = readFileSync(new URL('../src/components/FloatingPageNav.astro', import.meta.url), 'utf8');
  assert.doesNotMatch(fpn, /id="floating-page-nav"/, 'obsolete #floating-page-nav panel must be removed');
  const layout = readFileSync(new URL('../src/layouts/Layout.astro', import.meta.url), 'utf8');
  assert.match(layout, /<FloatingPageNav shell \/>/, 'Layout must render the FloatingPageNav controller');
  console.log('  ✓ source: standalone Contents removed, drawer Contents + Layout shell present');
}

const state = (page) =>
  page.evaluate(() => {
    const list = document.getElementById('nav-menu-contents-list');
    const controls = [...document.querySelectorAll('#navbar .nav-toggle, #navbar .nav-logo, #navbar .nav-subscribe-link')]
      .map((el) => Math.round(el.getBoundingClientRect().left));
    return {
      hasStandaloneBtn: Boolean(document.getElementById('nav-contents-btn')),
      hasObsoletePanel: Boolean(document.getElementById('floating-page-nav')),
      hasDrawerList: Boolean(list),
      controls,
      items: [...(list?.querySelectorAll('[data-toc-link]') ?? [])].map((a) => ({
        id: a.dataset.tocLink,
        text: a.textContent.trim(),
        ok:
          a.dataset.tocLink === '__top' ||
          (() => {
            const el = document.getElementById(a.dataset.tocLink);
            return !!el && el.getClientRects().length > 0;
          })(),
      })),
    };
  });

async function openDrawerWithContents(page) {
  await page.click('#navbar .nav-toggle');
  await page.waitForFunction(() => document.getElementById('navbar')?.classList.contains('menu-open'), { timeout: 3000 });
  await page.evaluate(() => {
    const toggle = document.getElementById('nav-menu-contents-toggle');
    if (toggle && getComputedStyle(toggle).display !== 'none' && toggle.getAttribute('aria-expanded') === 'false') {
      toggle.click();
    }
  });
  await page.waitForFunction(
    () => [...document.querySelectorAll('#nav-menu-contents-list [data-toc-link]')].some((a) => a.getClientRects().length > 0),
    { timeout: 3000 },
  );
}

const { stop } = await startPreviewServer();
const browser = await launchTestBrowser();
try {
  for (const vp of VIEWPORTS) {
    const page = await browser.newPage();
    await page.setViewport(vp);
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const tag = `${vp.width}x${vp.height}`;

    let first = null;
    for (const route of ROUTES) {
      await page.goto(BASE + route, { waitUntil: 'load' });
      const s = await state(page);
      assert.equal(s.hasStandaloneBtn, false, `${tag} ${route}: #nav-contents-btn must not exist`);
      assert.equal(s.hasObsoletePanel, false, `${tag} ${route}: #floating-page-nav must not exist`);
      assert.equal(s.hasDrawerList, true, `${tag} ${route}: #nav-menu-contents-list must exist`);
      for (const it of s.items) assert.ok(it.ok, `${tag} ${route}: "${it.text}" points at nothing`);
      if (!first) first = s;
      assert.deepEqual(s.controls, first.controls, `${tag} ${route}: navbar controls moved`);
    }
    console.log(`  ✓ ${tag}: navbar controls fixed across ${ROUTES.length} routes, every Contents entry resolves`);

    /* Homepage: its real sections, in order, nothing nested twice. */
    await page.goto(BASE + '/', { waitUntil: 'load' });
    const home = (await state(page)).items.map((i) => i.text);
    let at = -1;
    for (const label of HOME_ORDER) {
      const i = home.indexOf(label);
      assert.ok(i > at, `${tag} /: "${label}" missing or out of order in ${home.join(' | ')}`);
      at = i;
    }
    assert.equal(new Set(home).size, home.length, `${tag} /: duplicate entries`);
    assert.ok(!home.includes('Featured Articles'), `${tag} /: the Intel magazine is nested in Intel and must not be listed twice`);
    assert.equal(home[home.length - 1], 'Back to top');

    /* Open drawer: inside viewport, keyboard arrows move, Escape closes and returns focus to .nav-toggle. */
    await openDrawerWithContents(page);
    await new Promise((r) => setTimeout(r, 350));
    const box = await page.evaluate(() => {
      const r = document.getElementById('primary-nav-drawer').getBoundingClientRect();
      return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, vh: innerHeight, vw: innerWidth };
    });
    assert.ok(box.bottom <= box.vh + 2 && box.right <= box.vw + 2 && box.left >= -1, `${tag}: drawer must stay in viewport`);

    await page.focus('#nav-menu-contents-list [data-toc-link]');
    await page.keyboard.press('ArrowDown');
    const second = await page.evaluate(() => document.activeElement?.textContent.trim());
    assert.equal(second, home[1], `${tag}: ArrowDown must move to the second entry`);
    await page.keyboard.press('End');
    assert.equal(await page.evaluate(() => document.activeElement?.textContent.trim()), 'Back to top');
    await page.keyboard.press('Escape');
    assert.ok(
      await page.evaluate(() => !document.getElementById('navbar')?.classList.contains('menu-open') &&
        document.activeElement?.classList.contains('nav-toggle')),
      `${tag}: Escape must close drawer and return focus to .nav-toggle`,
    );

    /* Outside click closes drawer. */
    await openDrawerWithContents(page);
    await page.evaluate(() => document.getElementById('page-content').dispatchEvent(new MouseEvent('click', { bubbles: true })));
    assert.ok(
      await page.evaluate(() => !document.getElementById('navbar')?.classList.contains('menu-open')),
      `${tag}: an outside click must close the drawer`,
    );

    /* A jump lands the section under the navbar and marks it active. */
    await openDrawerWithContents(page);
    await page.click('#nav-menu-contents-list [data-toc-link="inside-the-hq"]');
    await page.waitForFunction(() => {
      const t = document.getElementById('inside-the-hq').getBoundingClientRect().top;
      return t > 0 && t < innerHeight / 2;
    }, { timeout: 6000 });
    const active = await page.evaluate(() => document.querySelector('#nav-menu-contents-list a.active')?.dataset.tocLink);
    assert.equal(active, 'inside-the-hq', `${tag}: the jumped-to section must be active`);
    const landed = await page.evaluate(() => ({
      top: document.getElementById('inside-the-hq').getBoundingClientRect().top,
      nav: document.getElementById('navbar').getBoundingClientRect().bottom,
    }));
    assert.ok(landed.top >= landed.nav - 2, `${tag}: the section must land below the navbar, not under it`);
    console.log(`  ✓ ${tag}: home order, drawer Contents, keys, Escape, outside click, jump + active`);

    /* One long heading must not open a gap between two others (Andrew, on the
       Infinity Vision article). The longest entry is made longer still, so
       this holds whatever the article says later. */
    await page.goto(BASE + '/intel/infinity-vision-why-marvel-and-disneys', { waitUntil: 'load' });
    await openDrawerWithContents(page);
    const gaps = await page.evaluate(() => {
      /* The links, not their <li>s: a grid stretches the <li> over the gap. */
      const items = [...document.querySelectorAll('#nav-menu-contents-list a')];
      const measure = () => items.map((a) => a.getBoundingClientRect())
        .flatMap((r, i, all) => (i > 0 && Math.abs(r.left - all[i - 1].left) < 14 ? [Math.round(r.top - all[i - 1].bottom)] : []));
      const asPublished = measure();
      items.at(-1).textContent += ' and a good deal more text to wrap over several further lines';
      return { asPublished, longer: measure() };
    });
    assert.ok(gaps.asPublished.length > 0, `${tag}: no Contents entries to measure`);
    assert.ok(Math.max(...gaps.asPublished, ...gaps.longer) <= 4, `${tag}: a gap in the Contents list: ${JSON.stringify(gaps)}`);
    console.log(`  ✓ ${tag}: a long heading leaves no gap in the Contents list`);
    await page.goto(BASE + '/', { waitUntil: 'load' });

    /* ClientRouter: navigate away and back, drawer Contents updates to the new page's list. */
    await page.evaluate(() => document.querySelector('#navbar a[href="/about"]')?.click());
    await page.waitForFunction(() => location.pathname === '/about', { timeout: 6000 });
    await page.waitForFunction(
      () => [...document.querySelectorAll('#nav-menu-contents-list [data-toc-link]')].some((a) => a.textContent.includes('Masthead')),
      { timeout: 6000 },
    );
    let s = await state(page);
    assert.equal(s.hasObsoletePanel, false, `${tag}: no obsolete panel after client-side navigation`);
    assert.ok(!s.items.some((i) => i.text === 'Top Stories'), `${tag}: the homepage's list must not survive the navigation`);
    await page.goBack();
    await page.waitForFunction(() => location.pathname === '/', { timeout: 6000 });
    await page.waitForFunction(
      () => [...document.querySelectorAll('#nav-menu-contents-list [data-toc-link]')].some((a) => a.textContent.includes('Top Stories')),
      { timeout: 6000 },
    );
    s = await state(page);
    assert.equal(s.hasObsoletePanel, false, `${tag}: no obsolete panel after back`);
    console.log(`  ✓ ${tag}: ClientRouter swap and back update drawer Contents to current page`);

    assert.deepEqual(errors, [], `${tag}: page errors`);
    await page.close();
  }
} finally {
  await browser.close();
  stop();
}
console.log('e2e-contents-menu: all checks passed');
