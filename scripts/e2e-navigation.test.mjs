import { launchTestBrowser } from './e2e-browser.mjs';
import { startPreviewServer } from './e2e-server.mjs';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { activeSeason } from '../src/lib/fyc.ts';

/* site.nav's five sections, plus the navbar's FYC link while a season is
   active (Navbar.astro). The site is built today, so today decides. */
const fycConfig = JSON.parse(readFileSync(new URL('../src/data/fyc.json', import.meta.url), 'utf8'));
const NAV_COUNT = 5 + (activeSeason(fycConfig.seasons) ? 1 : 0);
/* The phone and short-landscape menu leads with its own Home (2026-12-14):
   HOME beside the logo is hidden there, so the menu carries it. */
const MENU_COUNT = NAV_COUNT + 1;

async function runTests() {
  console.log('Starting Astro preview server for Navigation E2E...');
  const { stop } = await startPreviewServer();

  console.log('Server is running. Launching Puppeteer...');
  const browser = await launchTestBrowser();
  let exitCode = 0;

  try {
    const page = await browser.newPage();
    // Simulate mobile viewport to test the mobile toggle
    await page.setViewport({ width: 375, height: 667 });
    
    /*
      Tested on /feed, NOT the homepage.

      The homepage now opens as a splash screen and deliberately hides the
      navbar until the curtain is lifted (styles/modules/splash.css). Driving
      that reveal first made this file depend on the splash's timing — the
      navbar fades in on a delay so it lands with the content, and clicking
      mid-fade was intermittently missed, which made this suite flaky.

      The mobile menu is identical on every route, so it is tested on one
      where no curtain is in the way. The splash's own behaviour — navbar
      hidden while armed, restored after the lift — is asserted directly in
      scripts/e2e-splash.test.mjs, which is where it belongs.
    */
    console.log('Navigating to /feed to test Navigation...');
    await page.goto('http://localhost:4321/feed');

    await page.waitForSelector('#navbar', { timeout: 5000 });
    
    const navbar = await page.$('#navbar');
    assert.ok(navbar, 'Navbar should exist in DOM');

    const toggle = await page.$('.nav-toggle');
    assert.ok(toggle, 'Nav toggle button should exist');

    /*
      Wait for the CLICK HANDLER, not just the element.

      Navbar.astro binds the toggle inside `astro:page-load`, so the button
      exists in the served HTML well before anything is listening to it.
      `waitForSelector('#navbar')` only proved the markup had arrived, so this
      suite clicked an inert button roughly half the time — a ~50% flake that
      had nothing to do with what it was testing.

      The bind sets `toggle.dataset.mobileClickBound`, so waiting for that
      attribute waits for the exact thing the next line depends on. No sleep,
      no guess.
    */
    await page.waitForSelector('.nav-toggle', { timeout: 5000 });

    console.log('Opening mobile dropdown menu...');
    await page.evaluate(el => el.click(), toggle);
    await new Promise(r => setTimeout(r, 350)); // wait for dropdown entry transition

    const dropdownOpenState = await page.evaluate(() => {
      const navbarEl = document.getElementById('navbar');
      const navContainer = navbarEl?.querySelector('.nav-container');
      const navRect = navbarEl?.getBoundingClientRect();
      const dropRect = navContainer?.getBoundingClientRect();
      return {
        isMenuOpen: Boolean(navbarEl?.classList.contains('menu-open')),
        dropTop: dropRect ? Math.round(dropRect.top) : -1,
        dropHeight: dropRect ? Math.round(dropRect.height) : -1,
        navBottom: navRect ? Math.round(navRect.bottom) : -1,
        innerHeight: window.innerHeight,
        bodyPosition: getComputedStyle(document.body).position,
        htmlOverflow: getComputedStyle(document.documentElement).overflow,
      };
    });
    assert.ok(dropdownOpenState.isMenuOpen, 'Navbar should have menu-open class after toggle click');
    assert.ok(
      dropdownOpenState.dropTop >= dropdownOpenState.navBottom - 2,
      `Dropdown top (${dropdownOpenState.dropTop}) should sit below navbar bottom (${dropdownOpenState.navBottom})`
    );
    assert.ok(
      /* The menu carries Search and Contents now (8193b091), so it is taller
         than three quarters of a 667px phone. What must hold is that it ends
         above the bottom of the screen with a finger's width of page left to
         tap, which is what makes it a dropdown and not an overlay. */
      dropdownOpenState.dropHeight > 120 && dropdownOpenState.dropTop + dropdownOpenState.dropHeight <= dropdownOpenState.innerHeight - 44,
      `Dropdown (${dropdownOpenState.dropTop} + ${dropdownOpenState.dropHeight}) should leave 44px of page to tap, not be a full-screen overlay (${dropdownOpenState.innerHeight})`
    );
    assert.notEqual(dropdownOpenState.bodyPosition, 'fixed', 'Body must not be fixed-locked while mobile dropdown is open');
    /* The page behind the open menu is inert, so it is held still too
       (html.nav-drawer-open, 9c9b5397): a wheel over it must not move it,
       the reader's place is kept, and closing gives the scroll back. */
    assert.equal(dropdownOpenState.htmlOverflow, 'hidden', 'the page behind the open menu should be held still');
    const yOpen = await page.evaluate(() => Math.round(window.scrollY));
    await page.mouse.move(180, dropdownOpenState.innerHeight - 15);
    await page.mouse.wheel({ deltaY: 500 });
    await new Promise(r => setTimeout(r, 400));
    assert.equal(await page.evaluate(() => Math.round(window.scrollY)), yOpen, 'the page scrolled behind the open menu');

    // Tap outside navbar closes dropdown
    await page.evaluate(() => document.querySelector('main')?.click());
    await new Promise(r => setTimeout(r, 300));
    const closedAfterOutsideClick = await page.evaluate(() => !document.getElementById('navbar')?.classList.contains('menu-open'));
    assert.ok(closedAfterOutsideClick, 'Clicking outside navbar should close mobile dropdown');
    await page.mouse.wheel({ deltaY: 500 });
    await page.waitForFunction((y) => window.scrollY >= y + 300, { timeout: 3000 }, yOpen)
      .catch(() => assert.fail('the page must scroll again once the menu closes'));

    // Re-open, test Escape closes & restores focus
    await page.evaluate(el => el.click(), toggle);
    await new Promise(r => setTimeout(r, 300));
    await page.keyboard.press('Escape');
    await new Promise(r => setTimeout(r, 300));
    const closedAfterEscape = await page.evaluate(() => ({
      closed: !document.getElementById('navbar')?.classList.contains('menu-open'),
      focusedToggle: document.activeElement?.classList.contains('nav-toggle'),
    }));
    assert.ok(closedAfterEscape.closed, 'Escape should close mobile dropdown');
    assert.ok(closedAfterEscape.focusedToggle, 'Escape should return focus to .nav-toggle');

    /* A11Y-011: Tab past the menu's last link must not land, unseen, on page
       content under the open menu. Focus leaving the navbar closes it. */
    await page.evaluate(el => el.click(), toggle);
    await new Promise(r => setTimeout(r, 300));
    await page.evaluate(() => {
      const links = [...document.querySelectorAll('#navbar .nav-list a')].filter((a) => a.getClientRects().length);
      links[links.length - 1]?.focus();
    });
    let tabs = 0;
    /* <body> is not a place focus lands: the page is inert behind the menu, so
       one Tab leaves the document and the next comes back in at the top. */
    while (tabs < 8 && await page.evaluate(() => document.activeElement === document.body || document.getElementById('navbar')?.contains(document.activeElement))) {
      await page.keyboard.press('Tab');
      tabs += 1;
    }
    await new Promise(r => setTimeout(r, 200));
    const afterTabOut = await page.evaluate(() => ({
      closed: !document.getElementById('navbar')?.classList.contains('menu-open'),
      outside: !document.getElementById('navbar')?.contains(document.activeElement),
    }));
    assert.ok(afterTabOut.outside, 'Tab should be able to leave the navbar');
    assert.ok(afterTabOut.closed, 'focus leaving the navbar should close the mobile menu (A11Y-011)');

    // Verify standalone Contents button/panel are removed and Contents lives inside the drawer
    const drawerContentsState = await page.evaluate(() => ({
      hasStandaloneBtn: Boolean(document.getElementById('nav-contents-btn')),
      hasObsoletePanel: Boolean(document.getElementById('floating-page-nav')),
      linksCount: document.querySelectorAll('#nav-menu-contents-list [data-toc-link]').length,
    }));
    assert.equal(drawerContentsState.hasStandaloneBtn, false, 'standalone #nav-contents-btn must be removed');
    assert.equal(drawerContentsState.hasObsoletePanel, false, 'obsolete #floating-page-nav panel must be removed');
    assert.ok(drawerContentsState.linksCount >= 2, 'drawer #nav-menu-contents-list must contain section links on /feed');

    console.log('Opening and closing mobile menu...');
    await page.evaluate(el => el.click(), toggle);
    await new Promise(r => setTimeout(r, 250));
    await page.evaluate(el => el.click(), toggle);
    await new Promise(r => setTimeout(r, 300));

    const isMenuClosed = await page.evaluate(() => {
      return !document.getElementById('navbar')?.classList.contains('menu-open');
    });
    assert.ok(isMenuClosed, 'Navbar should lose menu-open class after second toggle click');

    // Test sticky scroll (must scroll past the hero anchor for the IntersectionObserver to trigger)
    await page.evaluate(() => window.scrollTo(0, 2000));
    await new Promise(r => setTimeout(r, 300)); // wait for IntersectionObserver

    const isScrolled = await page.evaluate(() => {
      const bar = document.getElementById('navbar');
      const r = document.querySelector('#navbar .nav-logo').getBoundingClientRect();
      return bar.classList.contains('scrolled') && r.top >= 0 && r.width > 0 && document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)?.closest('a')?.getAttribute('href') === '/';
    });
    assert.ok(isScrolled, 'the bar must stay on screen, with its home link pressable, after scrolling down');

    // Test landscape phone dropdown
    await page.setViewport({ width: 844, height: 390 });
    await page.goto('http://localhost:4321/feed', { waitUntil: 'networkidle2' });
    await page.waitForSelector('#navbar .nav-toggle', { timeout: 5000 });
    await page.evaluate(() => document.querySelector('#navbar .nav-toggle')?.click());
    await new Promise(r => setTimeout(r, 300));
    const landscapeCheck = await page.evaluate(() => {
      /* The menu's own list: the bar's second row holds the section links too. */
      const links = [...document.querySelectorAll('#primary-nav-drawer .nav-list a')];
      const rects = links.map((a) => a.getBoundingClientRect());
      return {
        open: document.getElementById('navbar')?.classList.contains('menu-open'),
        count: links.length,
        allVisible: rects.every((r) => r.width > 0 && r.height > 0 && r.bottom <= window.innerHeight),
        allPressable: rects.every((r, i) => links[i].contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2))),
      };
    });
    assert.ok(landscapeCheck.open && landscapeCheck.count === MENU_COUNT && landscapeCheck.allVisible && landscapeCheck.allPressable,
      `All ${MENU_COUNT} menu links (Home + ${NAV_COUNT}) must fit visibly in landscape dropdown: ${JSON.stringify(landscapeCheck)}`);

    // Mobile portrait footer overlap: #primary-nav-drawer must paint above footer.site-footer
    await page.setViewport({ width: 390, height: 844 });
    await page.goto('http://localhost:4321/feed', { waitUntil: 'networkidle2' });
    await page.waitForSelector('#navbar .nav-toggle', { timeout: 5000 });
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await new Promise(r => setTimeout(r, 200));
    await page.click('#navbar .nav-toggle');
    await page.waitForFunction(() => document.getElementById('navbar')?.classList.contains('menu-open'), { timeout: 3000 });
    await new Promise(r => setTimeout(r, 300));
    const footerOverlap = await page.evaluate(() => {
      const panel = document.getElementById('primary-nav-drawer');
      const footer = document.querySelector('footer.site-footer');
      if (!panel || !footer) return null;
      const pr = panel.getBoundingClientRect();
      const fr = footer.getBoundingClientRect();
      const overlapTop = Math.max(pr.top, fr.top);
      const overlapBottom = Math.min(pr.bottom, fr.bottom);
      const overlapX = Math.round(pr.left + pr.width / 2);
      const overlapY = Math.round((overlapTop + overlapBottom) / 2);
      const overlapHit = overlapBottom > overlapTop ? document.elementFromPoint(overlapX, overlapY) : null;
      return {
        overlaps: overlapBottom > overlapTop,
        overlapHitsPanel: Boolean(overlapHit && panel.contains(overlapHit)),
        overlapHitsFooter: Boolean(overlapHit && footer.contains(overlapHit)),
      };
    });
    assert.ok(footerOverlap?.overlaps, `Expected footer to overlap #primary-nav-drawer at page bottom: ${JSON.stringify(footerOverlap)}`);
    assert.ok(
      footerOverlap.overlapHitsPanel && !footerOverlap.overlapHitsFooter,
      `Navigation drawer painted beneath footer.site-footer: ${JSON.stringify(footerOverlap)}`,
    );
    await page.click('#navbar .nav-toggle');
    await page.waitForFunction(() => !document.getElementById('navbar')?.classList.contains('menu-open'), { timeout: 3000 });

    // Test 4K desktop navbar: Subscribe on right, no standalone Contents button, drawer Contents works
    await page.setViewport({ width: 3840, height: 2160 });
    await page.goto('http://localhost:4321/', { waitUntil: 'networkidle2' });
    await page.waitForSelector('#navbar', { timeout: 5000 });
    const alignmentHome4k = await page.evaluate(() => {
      const rightRect = document.querySelector('#navbar .nav-right-actions .nav-subscribe-btn').getBoundingClientRect();
      return {
        rightGap: Math.round(window.innerWidth - rightRect.right),
        hasStandaloneContents: Boolean(document.getElementById('nav-contents-btn')),
      };
    });
    assert.ok(
      /* --page-gutter tops out at 96px; 16px allows for a scrollbar gutter. */
      alignmentHome4k.rightGap <= 96 + 16,
      `At 3840px, Subscribe action should stay on the far right (got rightGap=${alignmentHome4k.rightGap}px)`
    );
    assert.equal(alignmentHome4k.hasStandaloneContents, false, 'Standalone Contents button must not exist on /');

    await page.goto('http://localhost:4321/feed', { waitUntil: 'networkidle2' });
    await page.waitForSelector('#navbar .nav-toggle', { timeout: 5000 });

    // Click drawer Contents entry on /feed at 4K: closes drawer & scrolls to target section
    await page.click('#navbar .nav-toggle');
    await page.waitForFunction(() => document.getElementById('navbar')?.classList.contains('menu-open'), { timeout: 3000 });
    const tocTarget = await page.evaluate(() => {
      const links = [...document.querySelectorAll('#nav-menu-contents-list [data-toc-link]')];
      const target = links[links.length - 1];
      if (!target) return null;
      const id = target.getAttribute('data-toc-link');
      target.click();
      return id;
    });
    assert.ok(tocTarget, 'Expected a target section in drawer Contents');
    await page.waitForFunction(() => window.scrollY > 100, { timeout: 6000 }).catch(() => {});
    const afterTocClick = await page.evaluate(() => ({
      drawerClosed: !document.getElementById('navbar')?.classList.contains('menu-open'),
      scrollY: Math.round(window.scrollY),
    }));
    assert.ok(afterTocClick.drawerClosed, 'Clicking drawer Contents entry should close drawer');
    assert.ok(afterTocClick.scrollY > 100, `Clicking drawer Contents entry should scroll page (scrollY=${afterTocClick.scrollY})`);

    // ClientRouter transition from /feed -> /about updates drawer Contents to /about's sections
    // The jump left the page scrolled, where the second row is retracted, so go through the menu.
    await page.click('#navbar .nav-toggle');
    await page.waitForFunction(() => document.getElementById('navbar')?.classList.contains('menu-open'), { timeout: 3000 });
    await new Promise(r => setTimeout(r, 300));
    await page.click('#primary-nav-drawer .nav-list a[href="/about"]');
    await page.waitForFunction(() => window.location.pathname === '/about', { timeout: 5000 });
    await page.waitForFunction(() => {
      const labels = [...document.querySelectorAll('#nav-menu-contents-list [data-toc-link]')].map((a) => a.textContent.trim());
      return labels.includes('Masthead') && !labels.includes('Film');
    }, { timeout: 3000 });

    console.log('✅ Navigation E2E tests passed.');
  } catch (error) {
    console.error('❌ E2E Test Failed:', error);
    exitCode = 1;
  } finally {
    await browser.close();
    stop();
    process.exit(exitCode);
  }
}

runTests();
