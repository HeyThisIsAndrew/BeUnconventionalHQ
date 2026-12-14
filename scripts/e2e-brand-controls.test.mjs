/*
  THE LOGO AND HOME ARE BOTH HOME LINKS (owner, 2026-12-14).

  The stacked "BE UNCONVENTIONAL HQ" text beside the logo used to be a
  scroll-to-top control that appeared past 100px. It was replaced IN PLACE by
  HOME, a home link, so the contract changed with it:

  THE CONTRACT
    .nav-logo     — navigation is NEVER prevented, on any page.
    #nav-identity — (HOME) the same: never prevented, always visible and
                    focusable without scrolling, and it reads "HOME" with
                    the H in HQ red. It is never a second item in the
                    desktop link list.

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
    /* Past 100px so #nav-identity is revealed and interactive.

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
            `logo is a home button on every page; only #nav-identity scrolls. ` +
            `Check Hero.astro's brand intercept — it must match #nav-identity, ` +
            `not "#navbar a[href=\\"/\\"]", which is both controls.`
        );
        pass(`${route}: the logo's click reaches the router (not swallowed)`);
        await page.close();
      }

      /* ─── HOME IS A HOME LINK, VISIBLE BEFORE ANY SCROLL ────────────── */
      {
        const page = await browser.newPage();
        await page.setViewport(VIEWPORT);
        await page.goto(`http://localhost:4321${route}`, { waitUntil: 'networkidle2' });

        const shape = await page.evaluate(() => {
          const el = document.getElementById('nav-identity');
          if (!el) return null;
          const cs = getComputedStyle(el);
          const h = el.querySelector('.nav-home-h');
          const r = el.getBoundingClientRect();
          const desktopHomeItems = [...document.querySelectorAll('#navbar .nav-list a')]
            .filter((a) => a.getAttribute('href') === '/' && a.getBoundingClientRect().width > 0).length;
          return {
            text: el.innerText.trim(),
            visible: cs.display !== 'none' && cs.visibility !== 'hidden' && Number(cs.opacity) > 0.99 && r.width > 0,
            focusable: el.tabIndex >= 0,
            href: el.getAttribute('href'),
            hRed: h ? getComputedStyle(h).color : null,
            restColor: getComputedStyle(el.querySelector('.nav-home-word')).color,
            desktopHomeItems,
            sameRowAsLogo: Math.abs(
              (r.top + r.bottom) / 2 -
              ((b) => (b.top + b.bottom) / 2)(document.querySelector('.nav-logo').getBoundingClientRect())
            ) < 6,
          };
        });
        assert.ok(shape, `${route}: no #nav-identity (HOME) in the navbar.`);
        assert.equal(shape.text, 'HOME', `${route}: the mark beside the logo reads "${shape.text}", not HOME.`);
        assert.equal(shape.visible, true, `${route}: HOME is hidden at scrollY 0. It is a home link, never a scroll reveal.`);
        assert.equal(shape.focusable, true, `${route}: HOME is not keyboard focusable.`);
        assert.equal(shape.href, '/', `${route}: HOME points at "${shape.href}".`);
        assert.notEqual(shape.hRed, shape.restColor, `${route}: the H of HOME is not set apart in red.`);
        assert.equal(shape.desktopHomeItems, 0, `${route}: a second HOME is showing in the desktop link list.`);
        assert.equal(shape.sameRowAsLogo, true, `${route}: HOME has left the logo's row.`);

        await settle(page);
        const home = await clickAndReport(page, '#nav-identity');
        assert.equal(
          home.reachedRouter,
          true,
          `${route}: the click on HOME was swallowed before the router saw it; HOME must navigate home.`
        );
        if (route !== '/') {
          /* The router takes the click (it calls preventDefault for its own
             client-side navigation), so the proof is where the page ends up. */
          await page.waitForFunction(() => location.pathname === '/', { timeout: 10000 }).catch(() => {});
          const path = await page.evaluate(() => location.pathname);
          assert.equal(path, '/', `${route}: clicking HOME left the reader on ${path}, not the homepage.`);
        }
        pass(`${route}: HOME is visible, focusable, red H, and navigates home`);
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
