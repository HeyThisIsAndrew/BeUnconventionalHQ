/*
  THE CONTENTS MENU IS PERMANENT AND PAGE-AWARE (owner, 2026-12-14).

  The navbar's Contents button used to appear only on /feed and an article,
  so the header changed shape between pages. Now Layout renders ONE menu
  shell and FloatingPageNav fills it on every page from the page's own list,
  its `data-contents` section markers, or "Top of page" / "Footer".

  Asserted on the built site, at a desktop, a phone and a phone in landscape:

    - the button is visible on every Layout page, in the same place on each,
      and the navbar's other controls do not move between routes;
    - every entry points at an element that exists and is rendered;
    - the homepage lists its real sections, in order, with no nested
      duplicate; a page with too few sections gets the fallback;
    - the menu opens below the navbar, inside the viewport (scrolling within
      itself), and closes on Escape and on an outside click;
    - a click lands the section under the navbar and marks it active;
    - arrow keys move between entries;
    - after client-side navigation (ClientRouter) there is still exactly
      one menu, and it lists the NEW page's sections, not the old one's.

  /links hides the whole site header by design (a link-in-bio page), and the
  two print documents (/media-kit, /collaborations/press-kit) have no Layout,
  so none of the three carries the button.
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
const ROUTES = ['/', '/feed', '/intel', '/about', '/author/andrew-baxter', '/events', '/newsletter', '/collaborations'];
const HOME_ORDER = ['Top Stories', 'Intel', 'Featured', 'Inside the HQ', 'The HQ Is Watching'];

/* The button must never be hidden again: that is what made the header move. */
{
  const navbar = readFileSync(new URL('../src/components/Navbar.astro', import.meta.url), 'utf8');
  const start = navbar.indexOf('id="nav-contents-btn"');
  const openTag = navbar.slice(navbar.lastIndexOf('<button', start), navbar.indexOf('>', start));
  assert.doesNotMatch(openTag, /(^|\s)hidden(\s|=|$)/, '#nav-contents-btn must not ship hidden');
  const fpn = readFileSync(new URL('../src/components/FloatingPageNav.astro', import.meta.url), 'utf8');
  assert.doesNotMatch(fpn, /dockBtn\.hidden\s*=\s*true/, 'the script must never hide the Contents button');
  const layout = readFileSync(new URL('../src/layouts/Layout.astro', import.meta.url), 'utf8');
  assert.match(layout, /<FloatingPageNav shell \/>/, 'Layout must render the one menu shell');
  console.log('  ✓ source: button permanent, one shell in Layout');
}

const state = (page) =>
  page.evaluate(() => {
    const btn = document.getElementById('nav-contents-btn');
    const r = btn?.getBoundingClientRect();
    const nav = document.getElementById('floating-page-nav');
    const controls = [...document.querySelectorAll('#navbar .nav-search-btn, #navbar .nav-logo')]
      .map((el) => Math.round(el.getBoundingClientRect().left));
    return {
      menus: document.querySelectorAll('#floating-page-nav').length,
      visible: !!btn && !btn.hidden && getComputedStyle(btn).display !== 'none' && r.width > 0,
      x: r ? Math.round(r.left) : null,
      controls,
      items: [...(nav?.querySelectorAll('[data-toc-link]') ?? [])].map((a) => ({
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
      assert.equal(s.menus, 1, `${tag} ${route}: exactly one menu`);
      assert.ok(s.visible, `${tag} ${route}: the Contents button must be visible`);
      assert.ok(s.items.length >= 2, `${tag} ${route}: at least two entries, got ${s.items.length}`);
      for (const it of s.items) assert.ok(it.ok, `${tag} ${route}: "${it.text}" points at nothing`);
      if (!first) first = s;
      assert.equal(s.x, first.x, `${tag} ${route}: the button moved (${s.x} vs ${first.x})`);
      assert.deepEqual(s.controls, first.controls, `${tag} ${route}: navbar controls moved`);
    }
    console.log(`  ✓ ${tag}: button visible and fixed on ${ROUTES.length} routes, every entry resolves`);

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

    /* Open: below the navbar, inside the viewport. */
    await page.click('#nav-contents-btn');
    await page.waitForSelector('#floating-page-nav.is-open');
    /* The panel slides in from a few px up (0.22s); measure where it rests. */
    await new Promise((r) => setTimeout(r, 400));
    const box = await page.evaluate(() => {
      const r = document.getElementById('floating-page-nav').getBoundingClientRect();
      const n = document.getElementById('navbar').getBoundingClientRect();
      return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, navBottom: n.bottom, vh: innerHeight, vw: innerWidth };
    });
    assert.ok(box.top >= box.navBottom - 1, `${tag}: menu must open below the navbar`);
    assert.ok(box.bottom <= box.vh + 1 && box.right <= box.vw + 1 && box.left >= 0, `${tag}: menu must stay in the viewport`);

    /* Keyboard: arrows move, Escape closes and returns focus. */
    await page.focus('#floating-page-nav [data-toc-link]');
    await page.keyboard.press('ArrowDown');
    const second = await page.evaluate(() => document.activeElement?.textContent.trim());
    assert.equal(second, home[1], `${tag}: ArrowDown must move to the second entry`);
    await page.keyboard.press('End');
    assert.equal(await page.evaluate(() => document.activeElement?.textContent.trim()), 'Back to top');
    await page.keyboard.press('Escape');
    assert.ok(
      await page.evaluate(() => !document.getElementById('floating-page-nav').classList.contains('is-open') &&
        document.activeElement?.id === 'nav-contents-btn'),
      `${tag}: Escape must close and return focus to the button`,
    );

    /* Outside click closes. */
    await page.click('#nav-contents-btn');
    await page.waitForSelector('#floating-page-nav.is-open');
    /* A click on the page itself, dispatched rather than aimed: a real click
       at fixed coordinates can land on a link and navigate away. */
    await page.evaluate(() => document.getElementById('page-content').dispatchEvent(new MouseEvent('click', { bubbles: true })));
    assert.ok(
      await page.evaluate(() => !document.getElementById('floating-page-nav').classList.contains('is-open')),
      `${tag}: an outside click must close the menu`,
    );

    /* A jump lands the section under the navbar and marks it active. */
    await page.click('#nav-contents-btn');
    await page.waitForSelector('#floating-page-nav.is-open');
    await page.click('#floating-page-nav [data-toc-link="inside-the-hq"]');
    await page.waitForFunction(() => {
      const t = document.getElementById('inside-the-hq').getBoundingClientRect().top;
      return t > 0 && t < innerHeight / 2;
    }, { timeout: 6000 });
    const active = await page.evaluate(() => document.querySelector('#floating-page-nav a.active')?.dataset.tocLink);
    assert.equal(active, 'inside-the-hq', `${tag}: the jumped-to section must be active`);
    const landed = await page.evaluate(() => ({
      top: document.getElementById('inside-the-hq').getBoundingClientRect().top,
      nav: document.getElementById('navbar').getBoundingClientRect().bottom,
    }));
    assert.ok(landed.top >= landed.nav - 2, `${tag}: the section must land below the navbar, not under it`);
    console.log(`  ✓ ${tag}: home order, in-viewport panel, keys, Escape, outside click, jump + active`);

    /* ClientRouter: navigate away and back, one menu, the new page's list. */
    await page.evaluate(() => document.querySelector('#navbar a[href="/about"]')?.click());
    await page.waitForFunction(() => location.pathname === '/about', { timeout: 6000 });
    await page.waitForFunction(
      () => [...document.querySelectorAll('#floating-page-nav [data-toc-link]')].some((a) => a.textContent.includes('Masthead')),
      { timeout: 6000 },
    );
    let s = await state(page);
    assert.equal(s.menus, 1, `${tag}: one menu after client-side navigation`);
    assert.ok(!s.items.some((i) => i.text === 'Top Stories'), `${tag}: the homepage's list must not survive the navigation`);
    await page.goBack();
    await page.waitForFunction(() => location.pathname === '/', { timeout: 6000 });
    await page.waitForFunction(
      () => [...document.querySelectorAll('#floating-page-nav [data-toc-link]')].some((a) => a.textContent.includes('Top Stories')),
      { timeout: 6000 },
    );
    s = await state(page);
    assert.equal(s.menus, 1, `${tag}: one menu after back`);
    console.log(`  ✓ ${tag}: ClientRouter swap and back keep one menu with the current page's list`);

    assert.deepEqual(errors, [], `${tag}: page errors`);
    await page.close();
  }
} finally {
  await browser.close();
  stop();
}
console.log('e2e-contents-menu: all checks passed');
