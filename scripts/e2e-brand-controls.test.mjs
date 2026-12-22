/*
  THE LOGO AND THE MENU'S HOME ARE BOTH HOME LINKS.

  HOME used to slide in beside the logo past 100px of scroll. The approved
  masthead (9c9b5397) is hamburger and Search, the wordmark, then SUBSCRIBE,
  so HOME moved into the menu and the bar carries one home link.

  THE CONTRACT
    .nav-logo          navigation is NEVER prevented, on any page.
    the menu's Home    the same: never prevented. Out of reach while the menu
                       is shut, and the first link in it once open, at least
                       44px tall, alone (never two), in one colour.
    #nav-identity      gone. It must not come back beside the wordmark.

  Why the click is checked at the router: the navbar's handler binds every
  `a[href="/"]` and on the homepage jumps to the top. A brand control that
  swallowed its own click stopped being a link once already.
*/
import { launchTestBrowser } from './e2e-browser.mjs';
import { startPreviewServer } from './e2e-server.mjs';
import assert from 'node:assert/strict';

const VIEWPORT = { width: 1280, height: 900 };

/** Put the page in the state where both controls are live and visible. */
async function settle(page) {
  await page.evaluate(async () => {
    const root = document.documentElement;
    root.classList.remove('splash-armed', 'splash-lifting', 'splash-dropping');
    window.__hqScrollLock?.release?.();
    await new Promise((r) => setTimeout(r, 50));
    /* Past 100px, so the bar is in its scrolled state.

       INSTANT, then wait for the position to hold. The page sets
       `scroll-behavior: smooth`, so a bare scrollTo() ANIMATES, and a fixed
       500ms was not always enough on a loaded CI runner: the click then landed
       while that smooth scroll was still in flight, and CI read the page at
       1px instead of 0 (flaky since 3783ee80; it never reproduced on an idle
       machine). The assertion below is unchanged: the page must end at 0. */
    window.scrollTo({ top: 600, behavior: 'instant' });
    const deadline = Date.now() + 3000;
    let stable = 0;
    let last = -1;
    while (Date.now() < deadline && stable < 4) {
      await new Promise((r) => setTimeout(r, 50));
      stable = window.scrollY === last ? stable + 1 : 0;
      last = window.scrollY;
    }
    await new Promise((r) => setTimeout(r, 150));
  });
}

/**
 * Click a selector and report whether the click was SWALLOWED before it could
 * reach the router.
 *
 * Note what is deliberately NOT asserted: `defaultPrevented`. Astro's
 * ClientRouter calls `preventDefault()` on every internal link — that is how
 * client-side navigation works — so a navigating logo and a swallowed one look
 * identical by that measure. An earlier version of this test used it and
 * reported a passing fix as broken.
 *
 * The discriminator is `stopPropagation()`. Hero.astro's brand intercept is a
 * CAPTURE-phase listener on `document` that stops the event dead, so a
 * bubble-phase listener on `document` receives the click only when the element
 * was left alone.
 */
function clickAndReport(page, selector) {
  return page.evaluate((sel) => {
    const el = document.querySelector(sel);
    if (!el) return { missing: true };

    let reachedRouter = false;
    const spy = () => {
      reachedRouter = true;
    };
    document.addEventListener('click', spy);
    const event = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 });
    el.dispatchEvent(event);
    document.removeEventListener('click', spy);

    return {
      missing: false,
      reachedRouter,
      defaultPrevented: event.defaultPrevented,
      href: el.getAttribute('href'),
    };
  }, selector);
}

async function runTests() {
  console.log('Starting Astro preview server for Brand Controls E2E...');
  const { stop } = await startPreviewServer();

  console.log('Server is running. Launching Puppeteer...');
  const browser = await launchTestBrowser();
  let exitCode = 0;
  let passed = 0;
  const pass = (msg) => {
    console.log(`  ✓ ${msg}`);
    passed++;
  };

  try {
    /* The homepage is where the two used to behave identically, and interior
       routes are where the wordmark used to navigate away instead of
       scrolling. Both matter. */
    for (const route of ['/', '/feed', '/intel']) {
      /* ─── THE LOGO NAVIGATES ─────────────────────────────────────────── */
      {
        const page = await browser.newPage();
        await page.setViewport(VIEWPORT);
        await page.goto(`http://localhost:4321${route}`, { waitUntil: 'networkidle2' });
        await settle(page);

        const logo = await clickAndReport(page, '.nav-logo');
        assert.equal(logo.missing, false, `${route}: no .nav-logo in the navbar.`);
        assert.equal(
          logo.href,
          '/',
          `${route}: .nav-logo points at "${logo.href}" rather than the homepage.`
        );
        assert.equal(
          logo.reachedRouter,
          true,
          `${route}: the click on .nav-logo was swallowed by a capture-phase ` +
            `stopPropagation() and never reached the router, so the logo is ` +
            `being used as a scroll-to-top button instead of navigating. The ` +
            `logo is a home button on every page. ` +
            `Look for a capture-phase listener on the navbar's home links.`
        );
        pass(`${route}: the logo's click reaches the router (not swallowed)`);
        await page.close();
      }

      /* ─── HOME: THE FIRST LINK IN THE MENU ──────────────────────────── */
      {
        const page = await browser.newPage();
        await page.setViewport(VIEWPORT);
        await page.goto(`http://localhost:4321${route}`, { waitUntil: 'networkidle2' });
        await settle(page);

        const HOME = '#primary-nav-drawer .nav-item--home a';
        const readHome = () => page.evaluate((sel) => {
          const el = document.querySelector(sel);
          if (!el) return null;
          const r = el.getBoundingClientRect();
          const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
          el.focus();
          const shown = (a) => a.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && a.getBoundingClientRect().height > 0;
          const drawerLinks = [...document.querySelectorAll('#primary-nav-drawer .nav-list a')].filter(shown);
          return {
            text: el.innerText.trim().toUpperCase(),
            href: el.getAttribute('href'),
            pressable: Boolean(hit && el.contains(hit)),
            focusable: document.activeElement === el,
            height: Math.round(r.height),
            first: drawerLinks[0] === el,
            homes: [...document.querySelectorAll('#navbar a[href="/"]:not(.nav-logo)')].filter(shown).length,
            colours: new Set([...el.querySelectorAll('.nav-drawer-link-label, .nav-drawer-link-label *')].map((n) => getComputedStyle(n).color)).size,
            oldHome: Boolean(document.getElementById('nav-identity')),
          };
        }, HOME);
        const shut = await readHome();
        assert.ok(shut, `${route}: no Home in the menu.`);
        assert.equal(shut.oldHome, false, `${route}: the retired #nav-identity is back beside the wordmark.`);
        assert.equal(shut.pressable, false, `${route}: Home can be pressed while the menu is shut.`);
        assert.equal(shut.focusable, false, `${route}: Home is in the tab order while the menu is shut.`);

        await page.click('#navbar .nav-toggle');
        await new Promise((r) => setTimeout(r, 600));
        const shape = await readHome();
        assert.equal(shape.text, 'HOME', `${route}: the menu's home link reads "${shape.text}".`);
        assert.equal(shape.href, '/', `${route}: Home points at "${shape.href}".`);
        assert.equal(shape.pressable, true, `${route}: Home cannot be pressed in the open menu.`);
        assert.equal(shape.focusable, true, `${route}: Home is not keyboard focusable in the open menu.`);
        assert.equal(shape.first, true, `${route}: Home is not the first link in the menu.`);
        assert.equal(shape.homes, 1, `${route}: ${shape.homes} Home links are showing.`);
        assert.ok(shape.height >= 44, `${route}: Home is ${shape.height}px tall, under 44px.`);
        assert.equal(shape.colours, 1, `${route}: Home has more than one text colour (no red H).`);

        const home = await clickAndReport(page, HOME);
        assert.equal(
          home.reachedRouter,
          true,
          `${route}: the click on Home was swallowed before the router saw it; Home must navigate home.`
        );
        if (route !== '/') {
          /* The router takes the click (it calls preventDefault for its own
             client-side navigation), so the proof is where the page ends up. */
          await page.waitForFunction(() => location.pathname === '/', { timeout: 10000 }).catch(() => {});
          const path = await page.evaluate(() => location.pathname);
          assert.equal(path, '/', `${route}: clicking Home left the reader on ${path}, not the homepage.`);
        }
        pass(`${route}: Home is the menu's first link, out of reach until it opens, and navigates home`);
        await page.close();
      }
    }

    console.log(`\n✅ Brand Controls E2E tests passed (${passed} checks).`);
  } catch (error) {
    console.error('\n❌ Brand Controls E2E failed:', error.message);
    exitCode = 1;
  } finally {
    await browser.close();
    stop();
    process.exit(exitCode);
  }
}

runTests();
