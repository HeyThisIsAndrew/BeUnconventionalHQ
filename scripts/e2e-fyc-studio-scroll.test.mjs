/**
 * The FYC hub's studio navigation and scroll behaviour, in a real browser.
 *
 * ─── WHY THIS EXISTS ──────────────────────────────────────────────────────
 * The launch review (2026-12-13) found four things a source test could not
 * see, because each was a measurement of the page after a press:
 *   - a studio with no coverage could be pressed and kept another studio's
 *     piece on the hero under its name;
 *   - choosing a film in the Film Collection scrolled the page 543px (1440)
 *     and 1378px (390) to bring the flagship to it (the owner reversed this
 *     on 2026-12-14: a pick from the grid now SHOULD bring the flagship
 *     into view, as a piece pick always did);
 *   - "View All Coverage" left the Season Archive's heading 200px down the
 *     screen, with the Film Collection's tail above it;
 *   - Show All Coverage dropped focus to <body>.
 * Then the Studio Navigation Amendment (the owner, 2026-12-13) replaced
 * "every distributor gets a chip" with a curated lineup plus ONE
 * "Independent & Other" tile, while the archive stays granular and every
 * piece keeps its real distributor's name.
 *
 * Each check below presses what a reader presses (a mouse click at the
 * element's own spot, never an API call that scrolls it into view first,
 * which would hide the very movement being measured) and measures the page.
 */
import { launchTestBrowser } from './e2e-browser.mjs';
import { startPreviewServer } from './e2e-server.mjs';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { FYC_ARCHIVE_PAGE_SIZE } from '../src/lib/fyc.ts';

const URL_PATH = '/fyc/oscars-2026';
const CONFIG = JSON.parse(readFileSync(new URL('../src/data/fyc.json', import.meta.url), 'utf8'));
const LINEUP = CONFIG.companies.map((c) => c.key);
const GROUP = 'independent-other';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Click an element where it already is on screen (centre, clamped). */
async function clickInPlace(page, selector) {
  const box = await page.$eval(selector, (el) => {
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + Math.min(r.height / 2, 20), top: r.top, bottom: r.bottom };
  });
  assert.ok(box.top >= 0 && box.bottom <= (await page.evaluate(() => innerHeight)), `${selector} is fully on screen before the click`);
  await page.mouse.click(box.x, box.y);
}

async function bringTo(page, selector, block = 'center') {
  await page.evaluate((s, b) => document.querySelector(s).scrollIntoView({ block: b, behavior: 'instant' }), selector, block);
  await sleep(350);
}

const state = (page) => page.evaluate(() => ({
  scrollY: Math.round(scrollY),
  sections: [...document.querySelectorAll('[data-fyc-section]')].map((e) => `${e.dataset.fycSection}:${e.hidden ? 'H' : 'V'}`).join(' '),
  archive: [...document.querySelectorAll('[data-fyc-archive-row]')].filter((e) => !e.hidden).map((e) => e.dataset.fycCompany),
  pressed: [...document.querySelectorAll('[data-fyc-chip][aria-pressed="true"]')].map((e) => e.dataset.fycChip),
  hero: document.querySelector('[data-hero-title]')?.textContent.trim(),
  studioSel: document.querySelector('[data-archive-filter="studio"]')?.value,
  note: document.querySelector('[data-fyc-studio-note-row]')?.hidden ? '' : document.querySelector('[data-fyc-studio-note]')?.textContent,
  rowStudios: [...document.querySelectorAll('[data-fyc-archive-row]')].filter((e) => !e.hidden).map((e) => e.querySelector('img')?.alt || e.textContent.replace(/\s+/g, ' ').trim()),
}));

async function run() {
  const { stop } = await startPreviewServer();
  const browser = await launchTestBrowser();
  const failures = [];
  const check = (ok, msg) => { if (!ok) failures.push(msg); };
  try {
    for (const [width, height] of [[390, 844], [1440, 900], [1440, 700]]) {
      const tag = `${width}x${height}`;
      const page = await browser.newPage();
      await page.setViewport({ width, height, isMobile: width < 700, hasTouch: width < 700 });
      await page.setRequestInterception(true);
      page.on('request', (req) => {
        const host = new URL(req.url()).hostname;
        return host === 'localhost' || host === '127.0.0.1' ? req.continue() : req.abort();
      });
      const errors = [];
      page.on('pageerror', (e) => errors.push(String(e)));
      await page.goto(`http://localhost:4321${URL_PATH}`, { waitUntil: 'load' });
      await page.waitForSelector('[data-fyc-chip]');

      // ── 1. The brands row is the curated lineup plus ONE group tile. ──
      const chips = await page.$$eval('[data-fyc-chip]', (els) => els.map((e) => ({
        key: e.dataset.fycChip, count: Number(e.dataset.fycCount), off: e.getAttribute('aria-disabled') === 'true',
        text: e.textContent.replace('×', '').trim(),
      })));
      check(JSON.stringify(chips.map((c) => c.key)) === JSON.stringify([...LINEUP, GROUP]), `${tag}: brands row is ${chips.map((c) => c.key)}`);
      for (const c of chips) check(c.off === (c.count === 0), `${tag}: ${c.key} count ${c.count} but aria-disabled=${c.off}`);
      check(chips.at(-1).text === 'Independent & Other', `${tag}: group tile reads "${chips.at(-1).text}"`);
      check(!chips.some((c) => /ketchup|mubi|gkids/i.test(c.key)), `${tag}: a distributor got its own tile`);

      // ── 2. A tile with no coverage is refused and the page does not move. ──
      const empty = chips.find((c) => c.off);
      if (empty) {
        await bringTo(page, `[data-fyc-chip="${empty.key}"]`);
        const before = await state(page);
        await clickInPlace(page, `[data-fyc-chip="${empty.key}"]`);
        await sleep(500);
        const after = await state(page);
        check(after.scrollY === before.scrollY, `${tag}: pressing empty ${empty.key} scrolled ${after.scrollY - before.scrollY}px`);
        check(after.hero === before.hero && after.sections === before.sections && after.archive.length === before.archive.length, `${tag}: pressing empty ${empty.key} changed the page`);
        check(after.pressed.length === 0, `${tag}: empty ${empty.key} became pressed`);
        check(/^No .+ coverage yet this season\./.test(after.note || ''), `${tag}: empty ${empty.key} note "${after.note}"`);
      }

      // ── 3. The group tile: everything outside the lineup, real names kept. ──
      const all = await state(page);
      /* Every row in the archive, not the page of it on screen: the season
         outgrows one page as the owner publishes. */
      const every = await page.$$eval('[data-fyc-archive-row]', (els) => els.map((e) => e.dataset.fycCompany));
      const outside = every.filter((k) => !LINEUP.includes(k));
      const group = chips.at(-1);
      check(group.count === outside.length, `${tag}: group tile counts ${group.count}, archive has ${outside.length} outside the lineup`);
      if (group.count > 0) {
        await bringTo(page, `[data-fyc-chip="${GROUP}"]`);
        await clickInPlace(page, `[data-fyc-chip="${GROUP}"]`);
        await sleep(700);
        const g = await state(page);
        check(g.pressed.join() === GROUP, `${tag}: pressed after group tile: ${g.pressed}`);
        check(g.archive.length === Math.min(group.count, FYC_ARCHIVE_PAGE_SIZE) && g.archive.every((k) => !LINEUP.includes(k)), `${tag}: group shows ${g.archive}`);
        check(g.studioSel === GROUP, `${tag}: the archive select shows "${g.studioSel}" for the group`);
        check(g.rowStudios.every((s) => !/independent\s*&\s*other/i.test(s)), `${tag}: a row is attributed to the group: ${g.rowStudios}`);
        // The archive stays granular: pick the first named distributor by name.
        const granular = await page.$$eval('[data-archive-filter="studio"] option', (os, lineup, grp) =>
          os.map((o) => o.value).filter((v) => v && !lineup.includes(v) && v !== grp && v !== 'other-independent'), LINEUP, GROUP);
        check(granular.length > 0, `${tag}: the archive lists no distributor on its own`);
        if (granular.length) {
          await page.select('[data-archive-filter="studio"]', granular[0]);
          await sleep(700);
          const d = await state(page);
          check(d.archive.length > 0 && d.archive.every((k) => k === granular[0]), `${tag}: archive ${granular[0]} shows ${d.archive}`);
          check(d.pressed.join() === GROUP, `${tag}: picking ${granular[0]} in the archive presses ${d.pressed}, not the group tile`);
        }
        // Show All Coverage: page stays, focus returns to the tile that was on.
        await bringTo(page, '#fyc-active-clear [data-fyc-reset]');
        const y0 = await page.evaluate(() => scrollY);
        await clickInPlace(page, '#fyc-active-clear [data-fyc-reset]');
        await sleep(800);
        const r = await state(page);
        check(r.pressed.length === 0 && r.archive.length === all.archive.length, `${tag}: Show All left ${r.pressed} pressed, ${r.archive.length} rows`);
        const focus = await page.evaluate(() => document.activeElement?.dataset?.fycChip || document.activeElement?.tagName);
        check(focus === GROUP, `${tag}: focus after Show All is ${focus}`);
        const dy = Math.round((await page.evaluate(() => scrollY)) - y0);
        check(Math.abs(dy) <= 2, `${tag}: Show All Coverage scrolled the page ${dy}px`);
      }

      // ── 4. Choosing a film in the Film Collection brings the flagship into
      //       view (the owner, 2026-12-14). ──
      await page.evaluate(() => scrollTo(0, 0));
      /* The collection is paginated, so the last film a reader can press is
         the last one on this page, not the last in the markup. */
      const cells = await page.$$eval('[data-dossier-select]', (els) =>
        els.filter((e) => e.getClientRects().length > 0).map((e) => e.dataset.dossierSelect));
      check(cells.length > 1, `${tag}: only ${cells.length} film(s) can be chosen`);
      if (cells.length > 1) {
        const sel = `[data-dossier-select="${cells.at(-1)}"]`;
        await bringTo(page, sel, 'center');
        await clickInPlace(page, sel);
        await sleep(1200);
        const shown = await page.evaluate(() => {
          const r = document.querySelector('[data-collection-flagship]').getBoundingClientRect();
          return { top: Math.round(r.top), film: document.querySelector('[data-collection-panel].is-current')?.dataset.film };
        });
        const want = await page.$eval(sel, (e) => e.closest('[data-film]')?.dataset.film);
        check(shown.film === want, `${tag}: chose ${want}, the flagship shows ${shown.film}`);
        check(shown.top >= -2 && shown.top < 200, `${tag}: after choosing a film the flagship top is at ${shown.top}px, not in view`);
        const name = await page.$eval(sel, (e) => ({ label: e.getAttribute('aria-label'), text: e.textContent.replace(/\s+/g, ' ').trim() }));
        check(name.label === null, `${tag}: the film cell has aria-label "${name.label}" (accessible name must be its visible text)`);
      }

      // ── 5. View All Coverage lands the archive heading under the navbar. ──
      await page.evaluate(() => scrollTo(0, 0));
      const more = '[data-collection-panel].is-current [data-dossier-more]';
      if (await page.$(more)) {
        await bringTo(page, more);
        /* Record the page's position every frame through the glide (the
           owner's "jarring pop", 2026-12-14: a smooth scroll that stopped
           short, then an instant correction). */
        await page.evaluate(() => {
          window.__ys = [];
          const t0 = performance.now();
          const tick = () => { window.__ys.push(scrollY); if (performance.now() - t0 < 1900) requestAnimationFrame(tick); };
          requestAnimationFrame(tick);
        });
        await clickInPlace(page, more);
        await sleep(2000);
        const ys = await page.evaluate(() => window.__ys);
        /* A glide decelerates into place, so its LAST step is small. The
           pop measured 112px in one frame at 1440 and 1920, just after the
           page had nearly stopped 112px short. */
        const steps = ys.slice(1).map((y, k) => Math.abs(y - ys[k])).filter((d) => d >= 1);
        const lastStep = steps.length ? steps[steps.length - 1] : 0;
        check(steps.length > 0, `${tag}: View All Coverage did not move the page`);
        check(lastStep <= 16, `${tag}: View All Coverage ended on a ${Math.round(lastStep)}px jump (a second, snapping scroll)`);
        const land = await page.evaluate(() => ({
          top: document.querySelector('[data-fyc-section="archive"]').getBoundingClientRect().top,
          nav: parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--nav-h')),
          focus: document.activeElement?.id,
          atBottom: Math.abs(scrollY - (document.documentElement.scrollHeight - innerHeight)) <= 2,
        }));
        /* Exactly under the navbar, or, when a short filtered archive leaves
           the page too short for that (no height floor: it made a screen of
           empty page, the owner 2026-12-13), scrolled to the bottom with the
           heading in full below the navbar. */
        const landed = Math.abs(land.top - land.nav) <= 3 || (land.atBottom && land.top >= land.nav - 3);
        check(landed, `${tag}: archive top ${Math.round(land.top)}px, navbar ${Math.round(land.nav)}px, at bottom ${land.atBottom}`);
        check(land.focus === 'fyc-folio-archive', `${tag}: focus after View All is #${land.focus}`);
      }

      // ── 6. The Category filter is offered only with two populated categories. ──
      const cat = await page.evaluate(() => ({
        shown: Boolean(document.querySelector('[data-archive-filter="cat"]')),
        options: document.querySelectorAll('[data-archive-filter="cat"] option[value]:not([value=""])').length,
      }));
      check(!cat.shown || cat.options >= 2, `${tag}: Category filter shown with ${cat.options} categories`);

      // ── 7. Tracker kicker uses the agreed words. ──
      const kicker = await page.$eval('[data-tracker-kicker]', (e) => e.textContent.trim()).catch(() => null);
      if (kicker !== null) check(['', 'Upcoming', 'Current stage', 'Last milestone', 'Season complete'].includes(kicker), `${tag}: tracker kicker "${kicker}"`);

      check(errors.length === 0, `${tag}: page errors ${errors.join(' | ')}`);
      await page.close();
    }
  } finally {
    await browser.close();
    stop();
  }
  if (failures.length) {
    console.error(`✗ FYC studio navigation and scroll: ${failures.length} problem(s)\n  - ${failures.join('\n  - ')}`);
    process.exit(1);
  }
  console.log('✓ FYC studio navigation and scroll: lineup + group tile, empty tiles refused, granular archive, no scroll jumps, archive landing, focus');
}

run().catch((e) => {
  console.error(e);
  process.exit(1);
});
