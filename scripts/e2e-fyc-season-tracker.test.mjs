/**
 * The /fyc awards-season tracker (FycSeasonTracker.astro), in a real browser,
 * at phone and desktop widths. The STATES (done / in progress / next /
 * upcoming) are unit-tested in awards-schedule.test.mjs; this suite checks
 * what only a browser shows:
 *   - it is compact on a phone (the three tiles it replaced were 147px at
 *     390 and 216px at 320) and never makes the page scroll sideways;
 *   - every segment is at least a 24x24 target (WCAG 2.5.8);
 *   - hovering or focusing a segment rewrites the detail line and moves
 *     nothing;
 *   - "Full timeline" and each segment open the dialog: a bottom sheet under
 *     768px, a centred panel above; focus lands inside, Escape, the close
 *     button and a press outside all close it, and focus goes back to the
 *     control that opened it.
 *   - The cinematic timeline (the owner's brief, 2026-12-14): a 1,000 to
 *     1,160px panel on a desktop that shows EVERYTHING with no scrolling at
 *     1920x1080, 1440x900, 1366x768 and 1280x720; the three phases side by
 *     side; the next milestone and the summary; nothing clipped sideways at
 *     any width; on a phone, a sheet whose only scroller is the dialog.
 */
import { launchTestBrowser } from './e2e-browser.mjs';
import { startPreviewServer } from './e2e-server.mjs';

const URL_PATH = '/fyc/oscars-2026';
const WIDTHS = [320, 375, 390, 430, 768, 1024, 1280, 1366, 1440, 1920];
/* The desktop windows the brief names, each at its own height. */
const HEIGHTS = { 1280: 720, 1366: 768, 1440: 900, 1920: 1080 };
const PHONE_MAX_H = 140;

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function run() {
  const { stop } = await startPreviewServer();
  const browser = await launchTestBrowser();
  const failures = [];
  const fail = (w, msg) => failures.push(`${w}px: ${msg}`);
  try {
    for (const width of WIDTHS) {
      const phone = width < 768;
      const page = await browser.newPage();
      await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
      await page.setViewport({ width, height: phone ? 844 : HEIGHTS[width] || 900, isMobile: width < 700, hasTouch: width < 700 });
      await page.setRequestInterception(true);
      page.on('request', (req) => {
        const host = new URL(req.url()).hostname;
        return host === 'localhost' || host === '127.0.0.1' ? req.continue() : req.abort();
      });
      await page.goto(`http://localhost:4321${URL_PATH}`, { waitUntil: 'load' });
      await wait(300);

      const base = await page.evaluate(() => {
        const t = document.querySelector('[data-fyc-tracker]');
        if (!t) return null;
        t.scrollIntoView({ block: 'center' });
        const segs = [...t.querySelectorAll('[data-tracker-seg]')].map((b) => b.getBoundingClientRect());
        return {
          h: t.getBoundingClientRect().height,
          docW: document.documentElement.scrollWidth,
          segs: segs.map((r) => [r.width, r.height]),
          states: [...t.querySelectorAll('.fyc-tracker__seg')].map((s) => s.dataset.state),
          headline: t.querySelector('[data-tracker-headline]').textContent.trim(),
        };
      });
      if (!base) {
        fail(width, 'no tracker');
        await page.close();
        continue;
      }
      if (base.docW > width) fail(width, `page scrolls sideways (${base.docW}px)`);
      if (phone && base.h > PHONE_MAX_H) fail(width, `tracker is ${Math.round(base.h)}px tall on a phone (max ${PHONE_MAX_H})`);
      if (!base.headline) fail(width, 'no current stage');
      if (!base.segs.length) fail(width, 'no segments');
      for (const [w, h] of base.segs) if (w < 24 || h < 24) fail(width, `segment target ${Math.round(w)}x${Math.round(h)} under 24x24`);
      if (base.states.filter((s) => s === 'next').length > 1) fail(width, 'more than one NEXT segment');

      // Focus a later segment: the detail line names it, the tracker keeps its height.
      const focused = await page.evaluate(() => {
        const t = document.querySelector('[data-fyc-tracker]');
        const segs = t.querySelectorAll('[data-tracker-seg]');
        const seg = segs[segs.length - 1];
        seg.focus();
        return {
          h: t.getBoundingClientRect().height,
          detail: t.querySelector('[data-tracker-detail]').textContent.replace(/\s+/g, ' ').trim(),
          title: seg.dataset.title,
        };
      });
      if (!focused.detail.includes(focused.title)) fail(width, `focus did not name the stage (${focused.detail})`);
      if (Math.abs(focused.h - base.h) > 0.5) fail(width, `focusing a segment moved the layout by ${focused.h - base.h}px`);
      await page.evaluate(() => document.activeElement.blur());

      if (!phone) {
        const segs = await page.$$('[data-tracker-seg]');
        await segs[Math.min(5, segs.length - 1)].hover();
        const h = await page.evaluate(() => document.querySelector('[data-fyc-tracker]').getBoundingClientRect().height);
        if (Math.abs(h - base.h) > 0.5) fail(width, 'hover moved the layout');
        await page.mouse.move(2, 2);
      }

      // Open from "Full timeline", close with Escape.
      await page.click('[data-tracker-open]');
      await wait(350);
      const open = await page.evaluate(() => {
        const d = document.querySelector('[data-tracker-dialog]');
        const r = d.getBoundingClientRect();
        return {
          open: d.open,
          inside: d.contains(document.activeElement),
          box: { x: r.x, w: r.width, h: r.height, bottom: r.bottom },
          vw: innerWidth,
          /* The page's own box, without its scrollbar gutter
             (scrollbar-gutter: stable). Not clientWidth: headless Chrome on
             Linux hides the scrollbar but still reserves its 15px, and
             clientWidth leaves out only a scrollbar that is drawn. */
          pageW: document.documentElement.getBoundingClientRect().width,
          vh: innerHeight,
          rows: d.querySelectorAll('.fyc-timeline__step').length,
          scroll: d.scrollHeight - d.clientHeight,
          side: d.scrollWidth - d.clientWidth,
          phases: [...d.querySelectorAll('.fyc-timeline__phase')].map((ph) => Math.round(ph.getBoundingClientRect().top)),
          next: d.querySelectorAll('.fyc-timeline__step[data-state="next"]').length,
          summary: [...d.querySelectorAll('[data-sum] [data-sum-title]')].every((e) => e.textContent.trim()),
          stateWords: [...d.querySelectorAll('[data-step-state]')].every((s) => s.textContent.trim().length > 0),
        };
      });
      if (!open.open) fail(width, 'Full timeline did not open the dialog');
      if (!open.inside) fail(width, 'focus is not inside the dialog');
      // Hard rule 14: the X is never the first focus (that is the "square"),
      // and it has no box, border, wash or ring at rest.
      const xRest = await page.evaluate(() => {
        const x = document.querySelector('[data-tracker-close]');
        const cs = getComputedStyle(x);
        return {
          focused: document.activeElement === x,
          glyph: x.textContent.trim(),
          bg: cs.backgroundColor,
          border: cs.borderTopStyle === 'none' || parseFloat(cs.borderTopWidth) === 0 || cs.borderTopColor === 'rgba(0, 0, 0, 0)',
          outline: cs.outlineStyle === 'none' || parseFloat(cs.outlineWidth) === 0,
          shadow: cs.boxShadow,
          color: cs.color,
        };
      });
      if (xRest.focused) fail(width, 'the X is the first focus on open (it paints a ring round it)');
      if (xRest.glyph !== '×') fail(width, `the X is "${xRest.glyph}", not the bare × glyph`);
      if (!/rgba\(0, 0, 0, 0\)|transparent/.test(xRest.bg) || !xRest.border || !xRest.outline || xRest.shadow !== 'none') {
        fail(width, `the X has a box at rest (${JSON.stringify(xRest)})`);
      }
      if (xRest.color !== 'rgb(255, 255, 255)') fail(width, `the X is ${xRest.color} at rest, not white`);
      if (!open.rows || !open.stateWords) fail(width, 'timeline rows missing their state in words');
      if (open.side > 0) fail(width, `the timeline overflows sideways by ${open.side}px`);
      if (!open.summary) fail(width, 'the last / next / progress summary is empty');
      if (open.next > 1) fail(width, `${open.next} steps marked next`);
      if (phone) {
        if (open.box.h > open.vh * 0.85) fail(width, `dialog is ${Math.round(open.box.h)}px of a ${open.vh}px screen (a takeover)`);
        if (Math.abs(open.box.bottom - open.vh) > 1 || Math.abs(open.box.w - open.vw) > 1) fail(width, 'phone dialog is not a bottom sheet');
      } else {
        if (Math.abs(open.box.x + open.box.w / 2 - open.pageW / 2) > 2) fail(width, `desktop dialog is not centred (its middle is at ${open.box.x + open.box.w / 2}, the page's is at ${open.pageW / 2})`);
        if (open.box.w > 1160) fail(width, `desktop dialog is ${Math.round(open.box.w)}px wide (max 1160)`);
        if (width >= 1280 && open.box.w < 1000) fail(width, `desktop dialog is ${Math.round(open.box.w)}px wide (min 1000)`);
        if (open.scroll > 0) fail(width, `desktop dialog scrolls (${open.scroll}px)`);
        if (width >= 960 && new Set(open.phases).size !== 1) fail(width, `the three phases are not side by side (${open.phases})`);
      }
      await page.keyboard.press('Escape');
      await wait(120);
      const esc = await page.evaluate(() => ({
        open: document.querySelector('[data-tracker-dialog]').open,
        back: Boolean(document.activeElement?.hasAttribute('data-tracker-open')),
      }));
      if (esc.open) fail(width, 'Escape did not close the dialog');
      if (!esc.back) fail(width, 'focus did not return to Full timeline');

      // Open from a segment (that stage is marked), close by pressing outside.
      const segs = await page.$$('[data-tracker-seg]');
      const last = segs[segs.length - 1];
      const key = await last.evaluate((b) => b.dataset.key);
      await last.click();
      await wait(350);
      const picked = await page.evaluate(() => document.querySelector('.fyc-timeline__step[data-picked]')?.dataset.key);
      if (picked !== key) fail(width, `the tapped stage is not marked in the timeline (${picked} vs ${key})`);
      await page.mouse.click(Math.round(width / 2), 6);
      await wait(120);
      const outside = await page.evaluate(() => ({
        open: document.querySelector('[data-tracker-dialog]').open,
        back: Boolean(document.activeElement?.hasAttribute('data-tracker-seg')),
      }));
      if (outside.open) fail(width, 'a press outside did not close the dialog');
      if (!outside.back) fail(width, 'focus did not return to the segment');

      // The close button.
      // The tap turns it red a quarter turn, and the sheet goes once it has.
      // (With motion allowed: under reduced motion it closes at once, by design.)
      await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'no-preference' }]);
      await page.click('[data-tracker-open]');
      await wait(700);
      await page.click('[data-tracker-close]');
      await wait(60);
      const turned = await page.evaluate(() => {
        const x = document.querySelector('[data-tracker-close]');
        const cls = x.classList.contains('is-turning');
        const open = document.querySelector('[data-tracker-dialog]').open;
        // Read where the turn ends, without waiting for it.
        x.style.transition = 'none';
        const cs = getComputedStyle(x);
        const out = { cls, open, color: cs.color, transform: cs.transform };
        x.style.transition = '';
        return out;
      });
      if (!turned.cls) fail(width, 'the X did not turn on tap (no .is-turning)');
      if (!turned.open) fail(width, 'the dialog closed before the X turn played');
      await wait(400);
      await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
      if (!/^rgb\((2[0-5]\d|1\d\d), \d{1,2}, \d{1,2}\)$/.test(turned.color)) fail(width, `the turned X is ${turned.color}, not red`);
      if (!/matrix\((?:-?0|[-\d.e]+), 1, -1,/.test(turned.transform)) fail(width, `the turned X is not a quarter turn (${turned.transform})`);
      if (await page.evaluate(() => document.querySelector('[data-tracker-dialog]').open)) fail(width, 'the close button did not close the dialog');
      // The next open starts from a white, unturned X.
      await page.click('[data-tracker-open]');
      await wait(350);
      if (await page.evaluate(() => document.querySelector('[data-tracker-close]').classList.contains('is-turning'))) fail(width, 'the X stayed turned on the next open');
      await page.keyboard.press('Escape');
      await wait(120);

      // On a short phone the sheet opens at the top, where the summary names
      // the next milestone in full; the dialog is the only scroller, and a
      // stage tapped on the bar is brought fully into view.
      if (phone) {
        await page.setViewport({ width, height: 667, isMobile: true, hasTouch: true });
        await wait(300);
        await page.click('[data-tracker-open]');
        await wait(350);
        const view = await page.evaluate(() => {
          const d = document.querySelector('[data-tracker-dialog]');
          const q = d.getBoundingClientRect();
          const next = d.querySelector('[data-sum="next"]').getBoundingClientRect();
          const inner = [...d.querySelectorAll('*')].filter((e) => { const cs = getComputedStyle(e); return /auto|scroll/.test(cs.overflowY) && e.scrollHeight > e.clientHeight; }).length;
          return { top: d.scrollTop, nextSeen: next.top >= q.top && next.bottom <= q.bottom, inner };
        });
        if (view.top !== 0 || !view.nextSeen) fail(width, 'the sheet does not open on the summary with the next milestone in view');
        if (view.inner) fail(width, 'something inside the sheet scrolls on its own');
        await page.keyboard.press('Escape');
        await wait(150);
        const segsShort = await page.$$('[data-tracker-seg]');
        const lastSeg = segsShort[segsShort.length - 1];
        const lastKey = await lastSeg.evaluate((b) => b.dataset.key);
        await lastSeg.click();
        await wait(350);
        const seen = await page.evaluate((k) => {
          const d = document.querySelector('[data-tracker-dialog]');
          const q = d.getBoundingClientRect();
          const r = d.querySelector(`.fyc-timeline__step[data-key="${k}"]`).getBoundingClientRect();
          return r.top >= q.top - 0.5 && r.bottom <= q.bottom + 0.5;
        }, lastKey);
        if (!seen) fail(width, 'a stage tapped on the bar is not in view when the timeline opens')
        await page.keyboard.press('Escape');
        await wait(150);
      }

      console.log(`  ${width}px: ${Math.round(base.h)}px, ${base.segs.length} stages, "${base.headline}"`);
      await page.close();
    }
  } finally {
    await browser.close();
    stop();
  }
  if (failures.length) {
    console.error(`❌ Season tracker: ${failures.length} problem(s)\n  ${failures.join('\n  ')}`);
    process.exit(1);
  }
  console.log('✅ Season tracker: compact, no shift, 24px targets, sheet / panel, Escape / outside / close, focus restored, the site X (no box, no first focus, turns red on tap).');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
