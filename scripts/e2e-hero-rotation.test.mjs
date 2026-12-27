/*
  THE HOMEPAGE HERO'S ROTATION: IT STOPS WHEN ASKED, AND RESUMES WHEN ASKED.

  THE REPORT
  "Load the homepage, click a column tile to force a hero transition, press
  play: the progress bar fails to resume and the auto transition does not
  resume."

  WHY
  The rotation pauses while the pointer is over the hero or focus is inside
  it (the pause-on-interaction WCAG 2.2.2 asks of anything that moves). At the
  moment the reader presses Play, BOTH are true: the pointer is on the button
  and the button has focus. So the toggle flipped to "Pause rotation" while
  nothing moved, and because focus stays on a clicked button, it never
  resumed. Play now clears those two holds; the next mouseenter or focusin
  sets them again, so the pause still works for whoever arrives later.

  Nothing covered the rotation before this suite, which is how a toggle that
  said one thing and did another shipped.
*/
import { launchTestBrowser } from './e2e-browser.mjs';
import { startPreviewServer } from './e2e-server.mjs';
import assert from 'node:assert/strict';

const BASE = 'http://localhost:4321';
const DESKTOP = { width: 1440, height: 900 };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/** Which panel is open, how far its progress bar is, and what the toggle says. */
const state = (page) =>
  page.evaluate(() => {
    const panels = [...document.querySelectorAll('[data-acc-panel]')];
    const open = panels.findIndex((p) => p.classList.contains('is-open'));
    const fill = panels[open]?.querySelector('.acc-progress-fill');
    const m = /scaleX\(([\d.]+)\)/.exec(fill?.style.transform || '');
    return {
      open,
      fill: m ? Number(m[1]) : 0,
      toggle: document.querySelector('[data-acc-toggle]')?.getAttribute('aria-label'),
    };
  });

async function runTests() {
  console.log('Starting Astro preview server for Hero Rotation E2E...');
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
    const page = await browser.newPage();
    await page.setViewport(DESKTOP);
    /* Only the site itself: the art and YouTube are not what is under test. */
    await page.setRequestInterception(true);
    page.on('request', (r) => (r.url().startsWith(BASE) ? r.continue() : r.abort()));
    await page.goto(`${BASE}/`, { waitUntil: 'load' });
    /* Park the pointer on the navbar, away from the hero, so nothing holds. */
    await page.mouse.move(5, 5);
    await wait(1500);

    let s = await state(page);
    assert.ok(s.fill > 0, `the rotation should run on its own; the progress bar is at ${s.fill}`);
    pass('the rotation runs on its own');

    /* A manual pick stops it for good (until Play). */
    const tiles = await page.$$('[data-acc-trigger]');
    await tiles[2].click();
    await wait(1200);
    s = await state(page);
    assert.equal(s.open, 2, 'clicking the third tile should open it');
    assert.equal(s.toggle, 'Play rotation', 'a manual pick should stop the rotation');
    assert.equal(s.fill, 0, 'a stopped rotation should not advance its progress bar');
    pass('clicking a tile opens it and stops the rotation');

    /* THE BUG: Play, with the pointer still over the button and focus on it. */
    await page.click('[data-acc-toggle]');
    await wait(1500);
    s = await state(page);
    assert.equal(s.toggle, 'Pause rotation', 'the toggle should read Pause after Play');
    assert.ok(
      s.fill > 0.05,
      `after Play the progress bar should move at once, even with the pointer on the button; it is at ${s.fill}`,
    );
    pass('Play resumes the progress bar immediately, pointer and focus still on the button');

    await wait(7000);
    s = await state(page);
    assert.equal(s.open, 3, `the rotation should have advanced to the next panel; open is ${s.open}`);
    pass('...and the rotation advances to the next panel');

    /* The pause-on-hover is re-armed by the next mouseenter. */
    await page.mouse.move(5, 5);
    await wait(200);
    const panelBox = await (await page.$('.acc-panel.is-open'))?.boundingBox();
    await page.mouse.move(panelBox.x + panelBox.width / 2, panelBox.y + panelBox.height / 2);
    await wait(300);
    const before = (await state(page)).fill;
    await wait(1200);
    const after = (await state(page)).fill;
    assert.ok(Math.abs(after - before) < 0.01, `hovering the hero should still pause it (${before} -> ${after})`);
    pass('hovering the hero still pauses it afterwards');

    /* The video path: playing stops the rotation; closing it and pressing
       Play resumes it the same way. */
    await page.mouse.move(5, 5);
    /* Open the first panel that carries a video, whichever that is today. */
    const videoTile = await page.evaluate(() =>
      [...document.querySelectorAll('[data-acc-panel]')].findIndex((p) => p.querySelector('[data-play-video]')));
    /* Only when it is not already the open panel: an open panel's own tile
       collapses to 0x0, and the rotation above may well have landed on it
       (it did once the newest video sat in the fourth panel). */
    const videoTileOpen = videoTile >= 0 && await page.evaluate((i) =>
      document.querySelectorAll('[data-acc-panel]')[i]?.classList.contains('is-open'), videoTile);
    if (videoTile >= 0 && !videoTileOpen) {
      await (await page.$$('[data-acc-trigger]'))[videoTile].click();
      await wait(900);
    }
    /* The Play button first. A selector LIST matches in document order, not
       list order, so the list form found the art's decorative overlay
       (tabindex -1) whose centre sits under the headline link: the click
       went to /feed?play= and the hero was gone. That surfaced once the
       newest upload landed in a hero panel (2026-12-15). */
    const play = (await page.$('.acc-panel.is-open .acc-cta[data-play-video]'))
      ?? (await page.$('.acc-panel.is-open [data-play-video]'));
    if (play) {
      await play.click();
      await wait(600);
      s = await state(page);
      assert.equal(s.toggle, 'Play rotation', 'playing a video should stop the rotation');
      const close = await page.$('.acc-panel.is-open [data-close-video]');
      if (close) {
        await close.click();
        await wait(300);
      }
      await page.click('[data-acc-toggle]');
      await wait(1500);
      s = await state(page);
      assert.ok(s.fill > 0.05, `after a video, Play should resume the rotation; the bar is at ${s.fill}`);
      pass('after playing and closing a video, Play resumes the rotation');
    } else {
      console.log('  - skipped the video path: the open panel has no video');
    }

    /* THE PLAY FLASH: the panel drops its clip while a video plays (hard
       rule 3), and the art, hover-zoomed and sized to --open-w, spilled up
       to 23px past the panel until the video showed. Clicked with the
       pointer ON the panel, as a reader does, since the hover zoom was the
       half a scripted click missed. */
    await page.goto(`${BASE}/`, { waitUntil: 'load' });
    await wait(1200);
    const cta = await page.$('.acc-panel.is-open .acc-cta[data-play-video]');
    if (cta) {
      const box = await cta.boundingBox();
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await wait(1600); // let the hover zoom settle
      await page.evaluate(() => {
        window.__spill = [];
        const t0 = performance.now();
        const tick = () => {
          const p = document.querySelector('.acc-panel.is-open');
          const img = p?.querySelector('.acc-media img');
          if (p?.classList.contains('is-playing') && img && getComputedStyle(img).display !== 'none') {
            const a = p.getBoundingClientRect(), c = img.getBoundingClientRect();
            window.__spill.push(Math.max(a.left - c.left, c.right - a.right, a.top - c.top, c.bottom - a.bottom, 0));
          }
          if (performance.now() - t0 < 2000) requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      });
      await page.mouse.down();
      await page.mouse.up();
      await wait(2200);
      const spill = await page.evaluate(() => window.__spill);
      assert.ok(spill.length > 0, 'the panel never entered its playing state');
      assert.ok(Math.max(...spill) <= 1, `the art spilled ${Math.max(...spill).toFixed(1)}px past the panel as the video started`);
      pass(`pressing Play never lets the art spill past the panel (${spill.length} frames checked)`);
    }

    /* THE ROTATION COSTS NO LAYOUT SHIFT. The panels used to resize in layout,
       which scored 0.13 a slide, seven seconds after load with nobody touching
       the page. Two automatic slides, no pointer, no click. */
    const still = await browser.newPage();
    await still.setViewport(DESKTOP);
    await still.evaluateOnNewDocument(() => {
      window.__shift = 0;
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) window.__shift += entry.value;
      }).observe({ type: 'layout-shift', buffered: true });
    });
    await still.goto(`${BASE}/`, { waitUntil: 'load' });
    await wait(16000);
    const moved = await still.evaluate(() => window.__shift);
    assert.equal((await state(still)).open, 2, 'two automatic slides should have run');
    assert.ok(moved < 0.001, `two slides shifted the layout by ${moved.toFixed(4)}; it must be 0`);
    pass('two automatic slides cause no layout shift');
    await still.close();

    /* PHONES AND TABLETS ROTATE FROM THE FIRST LOAD (owner, 2026-12-23: a
       phone arrived paused). Nobody touches the page; the rows trade places
       without a layout shift, and the toggle stops and restarts it. */
    const touch = async ({ name, reduced, ...viewport }) => {
      const p = await browser.newPage();
      await p.setViewport({ isMobile: true, hasTouch: true, ...viewport });
      if (reduced) await p.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
      await p.evaluateOnNewDocument(() => {
        window.__shift = 0;
        new PerformanceObserver((list) => {
          for (const entry of list.getEntries()) window.__shift += entry.value;
        }).observe({ type: 'layout-shift', buffered: true });
      });
      await p.goto(`${BASE}/`, { waitUntil: 'load' });
      if (reduced) {
        await wait(8500);
        assert.equal((await state(p)).open, 0, 'reduced motion must hold the first story');
        assert.ok(await p.$eval('[data-acc-toggle]', (t) => t.hidden), 'reduced motion shows no rotation control');
        await p.close();
        return;
      }
      await wait(1000);
      let t = await state(p);
      assert.equal(t.toggle, 'Pause rotation', `${name}: it should load playing`);
      assert.ok(t.fill > 0, `${name}: the progress bar should be moving`);
      await wait(7000);
      assert.equal((await state(p)).open, 1, `${name}: it should have moved to the second story`);
      const rows = await p.evaluate(() => {
        const track = document.querySelector('.hero-acc-track').getBoundingClientRect();
        return [...document.querySelectorAll('.acc-panel:not(.is-open) .acc-trigger')].map((el) => {
          const r = el.getBoundingClientRect();
          const hit = document.elementFromPoint(r.left + r.width / 2, Math.min(r.top + r.height / 2, innerHeight - 1));
          return { inside: r.top >= track.top - 1 && r.bottom <= track.bottom + 1, y: Math.round(r.top), reachable: r.top > innerHeight - 4 || el.contains(hit) };
        });
      });
      assert.equal(new Set(rows.map((r) => r.y)).size, rows.length, `${name}: closed rows overlap: ${JSON.stringify(rows)}`);
      assert.ok(rows.every((r) => r.inside && r.reachable), `${name}: every closed row should show and be tappable: ${JSON.stringify(rows)}`);
      const shift = await p.evaluate(() => window.__shift);
      assert.ok(shift < 0.01, `${name}: an automatic slide shifted the layout by ${shift.toFixed(4)}`);
      await p.tap('[data-acc-toggle]');
      const held = await state(p);
      assert.equal(held.toggle, 'Play rotation', `${name}: Pause should pause`);
      await wait(1000);
      t = await state(p);
      assert.ok(t.open === held.open && Math.abs(t.fill - held.fill) < 0.02, `${name}: it moved while paused`);
      await p.tap('[data-acc-toggle]');
      await wait(1000);
      t = await state(p);
      assert.ok(t.toggle === 'Pause rotation' && t.fill > held.fill, `${name}: Play should resume it`);
      await p.close();
    };
    /* One at a time: a background tab gets no animation frames. */
    for (const v of [
      { name: 'phone', width: 390, height: 844 },
      { name: 'phone on its side', width: 844, height: 390 },
      { name: 'tablet', width: 820, height: 1180 },
    ]) {
      await touch(v);
      pass(`${v.name}: plays on load, no layout shift, every row tappable, pause and play work`);
    }
    await touch({ name: 'reduced motion', width: 390, height: 844, reduced: true });
    pass('phone with reduced motion: stays on the first story');

    /* 150% DESKTOP ZOOM (wide stacked viewports: 768-1024px wide, height >= 521px).
       The 30svh short-phone cap crushed 16:9 hero art into a ~5.1-5.3:1 strip
       (~180-196px tall). Verify proportional framing, matched open/closed media
       box heights (grid-area: 1 / 1 parity), and zero-CLS rotation. */
    for (const v of [
      { name: '150% zoom 1440x900', width: 960, height: 600, checkSlide: true },
      { name: '150% zoom 1512x982', width: 1008, height: 655, checkSlide: false },
    ]) {
      const z = await browser.newPage();
      await z.setViewport({ width: v.width, height: v.height, isMobile: false, hasTouch: false });
      await z.setRequestInterception(true);
      z.on('request', (r) => (r.url().startsWith(BASE) ? r.continue() : r.abort()));
      await z.evaluateOnNewDocument(() => {
        window.__shift = 0;
        new PerformanceObserver((list) => {
          for (const entry of list.getEntries()) window.__shift += entry.value;
        }).observe({ type: 'layout-shift', buffered: true });
      });
      await z.goto(`${BASE}/`, { waitUntil: 'load' });
      await z.mouse.move(5, 5);
      await wait(1000);

      const dims = await z.evaluate(() => {
        const openPanel = document.querySelector('.acc-panel.is-open');
        const openMedia = openPanel?.querySelector('.acc-media');
        const openRect = openMedia?.getBoundingClientRect();
        const openPanelRect = openPanel?.getBoundingClientRect();
        const heights = [...document.querySelectorAll('.acc-panel .acc-media')].map((el) =>
          el.getBoundingClientRect().height
        );
        return {
          width: openRect?.width ?? 0,
          height: openRect?.height ?? 0,
          openPanelBottom: openPanelRect?.bottom ?? 0,
          heights,
        };
      });
      assert.ok(dims.height > 0, `${v.name}: open .acc-media has zero height`);
      const ratio = dims.width / dims.height;
      assert.ok(
        ratio <= 3.0,
        `${v.name}: open .acc-media aspect ratio ${ratio.toFixed(2)}:1 (${Math.round(dims.width)}x${Math.round(dims.height)}) exceeds 3.0:1`
      );
      assert.ok(
        dims.height >= 300,
        `${v.name}: open .acc-media height ${dims.height.toFixed(1)}px is below 300px`
      );
      assert.ok(
        dims.openPanelBottom <= v.height,
        `${v.name}: open panel bottom ${dims.openPanelBottom.toFixed(1)}px exceeds viewport height ${v.height}px`
      );
      for (const h of dims.heights) {
        assert.ok(
          Math.abs(h - dims.height) <= 1,
          `${v.name}: closed/open .acc-media height mismatch (${h.toFixed(1)}px vs ${dims.height.toFixed(1)}px)`
        );
      }

      if (v.checkSlide) {
        await wait(8000);
        assert.equal((await state(z)).open, 1, `${v.name}: it should have moved to the second story`);
        const shift = await z.evaluate(() => window.__shift);
        assert.ok(shift < 0.01, `${v.name}: an automatic slide shifted the layout by ${shift.toFixed(4)}`);
        const rows = await z.evaluate(() => {
          const track = document.querySelector('.hero-acc-track').getBoundingClientRect();
          return [...document.querySelectorAll('.acc-panel:not(.is-open) .acc-trigger')].map((el) => {
            const r = el.getBoundingClientRect();
            return { inside: r.top >= track.top - 1 && r.bottom <= track.bottom + 1, y: Math.round(r.top) };
          });
        });
        assert.equal(new Set(rows.map((r) => r.y)).size, rows.length, `${v.name}: closed rows overlap: ${JSON.stringify(rows)}`);
        assert.ok(rows.every((r) => r.inside), `${v.name}: every closed row should sit inside the track: ${JSON.stringify(rows)}`);
      }

      await z.close();
      pass(`${v.name}: proportional hero framing (${Math.round(dims.width)}x${Math.round(dims.height)}, ${ratio.toFixed(2)}:1), matched media heights${v.checkSlide ? ', and 0-CLS rotation' : ''}`);
    }

    await page.close();
    console.log(`\n✅ Hero Rotation E2E tests passed (${passed} checks).`);
  } catch (error) {
    console.error('\n❌ Hero Rotation E2E failed:', error.message);
    exitCode = 1;
  } finally {
    await browser.close();
    stop();
    process.exit(exitCode);
  }
}

runTests();
