/**
 * The FYC Film Collection, in a real browser, for every film, at every width
 * the owner tests on, after every way a film reaches the flagship.
 *
 * ─── WHY THIS EXISTS ──────────────────────────────────────────────────────
 * The owner's iPhone showed the flagship's coverage rows centred, in 16px
 * body text, with the metadata run into the headline (2026-12-12). Every
 * source test passed, and so did a screenshot of the page as it LOADED,
 * because the bug was not there at load: the flagship's rows were rebuilt by
 * a script on each advance, and Astro's scoped CSS only matches markup the
 * component renders on the server, so every row after the first auto-advance
 * was unstyled. Dune is the film the page opens on, so the screenshots of
 * Dune AND Hexed were both script-built rows.
 *
 * The fix renders every film's panel on the server and the script only shows
 * one. This suite checks the result the way the owner looks at it: each film
 * selected by hand, each film reached by the auto-advance, after a studio
 * filter, and with a video playing, at 320 to 1920px. Each time it measures
 * the panel on screen rather than reading the source:
 *   - no counts ("4 Films", "3 Pieces", "Latest Coverage") anywhere visible;
 *   - every row is left-aligned, a grid, its meta line ABOVE its headline in
 *     separate boxes that do not overlap, in smaller type than the headline;
 *   - a video row is a <button>, an article row an <a>, nothing nested;
 *   - icons are SVGs no bigger than 16px, never a text glyph;
 *   - the page never scrolls sideways;
 *   - at every width every film gives the flagship, the section and the
 *     section after it the same position (the owner, 2026-12-12);
 *   - at most two rows, then View All Coverage when (and only when) the film
 *     has more than those two, which filters the Season Archive to the film
 *     and brings it on screen.
 */
import { launchTestBrowser } from './e2e-browser.mjs';
import { startPreviewServer } from './e2e-server.mjs';
import assert from 'node:assert/strict';

const URL_PATH = '/fyc/oscars-2026';
const MOBILE = [320, 375, 390, 402, 414, 430, 440];
const DESKTOP = [768, 1024, 1440, 1920];
const ADVANCE_MS = 7000; // FYC_ROTATE_MS.media

/** Runs in the page: the state of the flagship as a reader sees it. */
function audit() {
  const section = document.querySelector('#film-collection');
  const panels = [...section.querySelectorAll('[data-collection-panel]')];
  const shown = panels.filter((p) => p.classList.contains('is-current'));
  const panel = shown[0];
  const problems = [];
  if (shown.length !== 1) problems.push(`${shown.length} panels shown`);
  // What a sighted reader sees: screen-reader-only words do not count.
  const clone = section.cloneNode(true);
  clone.querySelectorAll('.sr-only, [data-collection-panel]:not(.is-current), [hidden]').forEach((el) => el.remove());
  const text = clone.textContent.replace(/\s+/g, ' ');
  for (const re of [/\b\d+\s+(films?|titles?|pieces?|shows?)\b/i, /latest coverage/i, /\bpieces?\b/i, /\b(published|runtime)\b/i]) {
    if (re.test(text)) problems.push(`visible text matches ${re}`);
  }
  if (/[▶►→➜➡]/.test(text)) problems.push('a glyph icon is visible');
  const rect = (el) => el.getBoundingClientRect();
  const rows = panel ? [...panel.querySelectorAll('.fyc-cov')] : [];
  const rowsOut = rows.map((row) => {
    const cs = getComputedStyle(row);
    const meta = row.querySelector('.fyc-cov__meta');
    const title = row.querySelector('.fyc-cov__title');
    const icon = row.querySelector('.fyc-cov__icon svg');
    const isVideo = row.dataset.kind === 'video';
    const label = title?.textContent?.trim().slice(0, 40) ?? '?';
    if (cs.textAlign !== 'left' && cs.textAlign !== 'start') problems.push(`${label}: text-align ${cs.textAlign}`);
    if (cs.display !== 'grid') problems.push(`${label}: display ${cs.display}`);
    if (!meta || !title) problems.push(`${label}: missing meta or title`);
    if (row.querySelector('a, button')) problems.push(`${label}: nested interactive element`);
    if (!['A', 'BUTTON'].includes(row.tagName)) problems.push(`${label}: row is a ${row.tagName}`);
    if (row.tagName === 'A' && !row.getAttribute('href')) problems.push(`${label}: link without href`);
    if (!icon) problems.push(`${label}: no SVG icon`);
    else if (rect(icon).width > 16.5 || rect(icon).height > 16.5) problems.push(`${label}: icon ${rect(icon).width}px`);
    if (meta && title) {
      const m = rect(meta);
      const t = rect(title);
      if (m.bottom > t.top + 1) problems.push(`${label}: meta (${m.bottom}) overlaps title (${t.top})`);
      if (Math.abs(m.left - t.left) > 1) problems.push(`${label}: meta and title not on one left edge`);
      const mf = parseFloat(getComputedStyle(meta).fontSize);
      const tf = parseFloat(getComputedStyle(title).fontSize);
      if (!(mf < tf)) problems.push(`${label}: meta ${mf}px is not smaller than the title ${tf}px`);
      if (getComputedStyle(title).display === 'inline') problems.push(`${label}: title is inline`);
      const parts = [...meta.querySelectorAll('.fyc-meta__part')].map((p) => p.textContent.replace(/\s+/g, ' ').trim());
      /* Owner brief P2 (2026-12-17): every row carries its date, so a video
         reads TYPE | DATE | RUNTIME and an article TYPE | DATE. */
      if (parts.length < 1 || parts.length > (isVideo ? 3 : 2)) problems.push(`${label}: ${parts.length} meta parts`);
      const visibleMeta = [...meta.querySelectorAll('.fyc-meta__part')]
        .map((p) => [...p.childNodes].filter((n) => !(n.nodeType === 1 && n.classList.contains('sr-only'))).map((n) => n.textContent).join(''))
        .map((s) => s.replace(/\s+/g, ' ').trim());
      const tail = visibleMeta[1] ?? '';
      if (isVideo && tail && !/^\d{1,2}:\d{2}(:\d{2})?$|^[A-Z]{3} \d{1,2}, \d{4}$/.test(tail.replace(/^\|\s*/, ''))) problems.push(`${label}: video tail "${tail}"`);
      const runtime = (visibleMeta[2] ?? '').replace(/^\|\s*/, '');
      if (isVideo && runtime && !/^\d{1,2}:\d{2}(:\d{2})?$/.test(runtime)) problems.push(`${label}: video runtime "${runtime}"`);
      if (!isVideo && tail && !/^[A-Z]{3} \d{1,2}, \d{4}$/.test(tail.replace(/^\|\s*/, ''))) problems.push(`${label}: article tail "${tail}"`);
    }
    return { isVideo, label };
  });
  // The film's own line: [LOGO] | DATE, above the title, nothing else.
  const filmMeta = panel?.querySelector('.fyc-meta');
  const filmTitle = panel?.querySelector('h3');
  if (filmMeta && filmTitle && rect(filmMeta).bottom > rect(filmTitle).top + 1) problems.push('film meta overlaps the film title');
  const filmParts = filmMeta ? [...filmMeta.querySelectorAll('.fyc-meta__part:not(.fyc-meta__part--mark)')] : [];
  if (filmParts.length > 2) problems.push(`film line has ${filmParts.length} text parts`);
  if (document.documentElement.scrollWidth > window.innerWidth + 1) problems.push(`page scrolls sideways (${document.documentElement.scrollWidth} > ${window.innerWidth})`);
  const flagship = section.querySelector('[data-collection-flagship]');
  if (rows.length > 2) problems.push(`${rows.length} coverage rows (at most 2)`);
  const more = panel?.querySelector('[data-dossier-more]');
  /* The archive holds every piece, so it is the count to compare against. */
  const pieces = panel ? document.querySelectorAll(`[data-fyc-archive-row][data-film="${panel.dataset.film}"]`).length : 0;
  if (rows.length !== Math.min(2, pieces)) problems.push(`${rows.length} coverage rows for ${pieces} pieces`);
  if (pieces > 2 && (!more || more.textContent.trim() !== 'View All Coverage')) problems.push('no View All Coverage button');
  if (pieces <= 2 && more) problems.push(`a View All Coverage button with only ${pieces} pieces, all of them already shown`);
  // What comes after the section: where it starts, relative to the section.
  const after = document.querySelector('[data-fyc-section="archive"]');
  const hiddenDisplay = panels.filter((p) => !p.classList.contains('is-current')).map((p) => getComputedStyle(p).display);
  const hiddenVisible = panels.filter((p) => !p.classList.contains('is-current')).some((p) => getComputedStyle(p).visibility !== 'hidden' && getComputedStyle(p).display !== 'none');
  if (hiddenVisible) problems.push('a panel not shown is still visible');
  return {
    film: panel?.dataset.film ?? '',
    rows: rowsOut.length,
    videos: rowsOut.filter((r) => r.isVideo).length,
    flagshipH: Math.round(flagship.getBoundingClientRect().height),
    sectionH: Math.round(section.getBoundingClientRect().height),
    nextAt: after ? Math.round(after.getBoundingClientRect().top - section.getBoundingClientRect().top) : null,
    moreAt: more ? Math.round(more.getBoundingClientRect().top - flagship.getBoundingClientRect().top) : null,
    panelH: Math.round(panel?.getBoundingClientRect().height ?? 0),
    hiddenDisplay,
    problems,
  };
}

async function selectFilm(page, i) {
  await page.evaluate((i) => {
    const sel = document.querySelector(`#film-collection [data-dossier-select="${i}"]`);
    sel.scrollIntoView({ block: 'center' });
    sel.click();
  }, i);
  await new Promise((r) => setTimeout(r, 450));
}

async function run() {
  const { stop } = await startPreviewServer();
  const browser = await launchTestBrowser();
  const failures = [];
  const note = (where, res) => {
    for (const p of res.problems) failures.push(`${where} ${res.film}: ${p}`);
  };
  try {
    for (const width of [...MOBILE, ...DESKTOP]) {
      const mobile = width < 960;
      const page = await browser.newPage();
      await page.setViewport({ width, height: mobile ? 844 : 900, isMobile: width < 700, hasTouch: width < 700 });
      await page.setRequestInterception(true);
      // Third-party HOSTS only: a pattern on the whole URL also matched the
      // site's own /_astro/youtube-*.js chunk and stopped every FYC script.
      page.on('request', (req) => {
        const host = new URL(req.url()).hostname;
        return host === 'localhost' || host === '127.0.0.1' ? req.continue() : req.abort();
      });
      await page.goto(`http://localhost:4321${URL_PATH}`, { waitUntil: 'load' });
      await page.waitForSelector('#film-collection [data-collection-panel]');
      const n = await page.$$eval('#film-collection [data-dossier-select]', (els) => els.length);
      assert.ok(n >= 2, `${width}: ${n} films`);

      // 1. As loaded (server-rendered lead).
      note(`${width} load`, await page.evaluate(audit));

      // 2. The auto-advance, from the lead, at least one step. This is the
      //    path the owner's screenshots came from.
      await page.evaluate(() => document.querySelector('#film-collection [data-collection-flagship]').scrollIntoView({ block: 'center' }));
      await page.mouse.move(0, 0);
      const startFilm = (await page.evaluate(audit)).film;
      await page.waitForFunction(
        (f) => document.querySelector('#film-collection [data-collection-panel].is-current')?.dataset.film !== f,
        { timeout: ADVANCE_MS + 4000 },
        startFilm,
      ).catch(() => failures.push(`${width}: the collection did not auto-advance from ${startFilm}`));
      await new Promise((r) => setTimeout(r, 400));
      note(`${width} auto`, await page.evaluate(audit));
      // At one phone and one desktop width, ride the clock through EVERY film
      // on the page. The grid is paginated and the clock never turns the page.
      if (width === 390 || width === 1440) {
        const onPage = await page.$$eval('#film-collection [data-dossier-select]', (els) => els.filter((e) => e.getClientRects().length > 0).length);
        assert.ok(onPage >= 2, `${width}: ${onPage} films on the first page`);
        const seen = new Set([startFilm, (await page.evaluate(audit)).film]);
        for (let k = 0; k < onPage && seen.size < onPage; k++) {
          const cur = (await page.evaluate(audit)).film;
          await page.waitForFunction(
            (f) => document.querySelector('#film-collection [data-collection-panel].is-current')?.dataset.film !== f,
            { timeout: ADVANCE_MS + 4000 },
            cur,
          ).catch(() => {});
          await new Promise((r) => setTimeout(r, 400));
          const res = await page.evaluate(audit);
          note(`${width} auto`, res);
          seen.add(res.film);
        }
        if (seen.size < onPage) failures.push(`${width}: the auto-advance reached ${seen.size} of ${onPage} films`);
      }

      // 3. Every film, chosen by hand.
      const heights = [];
      for (let i = 0; i < n; i++) {
        await selectFilm(page, i);
        const res = await page.evaluate(audit);
        note(`${width} manual`, res);
        const want = await page.evaluate((i) => document.querySelector(`#film-collection [data-dossier-index="${i}"]`)?.dataset.film, i);
        if (want && res.film !== want) failures.push(`${width}: chose ${want}, the flagship shows ${res.film}`);
        heights.push(res);
        if (res.hiddenDisplay.some((d) => d === 'none')) {
          failures.push(`${width} ${res.film}: a hidden panel left the stack, so the height can jump`);
        }
      }
      // The owner (2026-12-12): switching films never moves anything, at any width.
      for (const [key, label] of [['flagshipH', 'flagship height'], ['sectionH', 'section height'], ['nextAt', 'the next section'], ['moreAt', 'View All Coverage']]) {
        const vals = new Set(heights.map((h) => h[key]).filter((v) => v !== null));
        if (vals.size > 1) failures.push(`${width}: ${label} moves between films (${[...vals].join(', ')})`);
      }

      // 4. A studio filter, then clearing it.
      const chip = await page.$('[data-fyc-chip]:not([hidden])');
      if (chip) {
        await page.evaluate(() => document.querySelector('[data-fyc-chip]').click());
        await new Promise((r) => setTimeout(r, 450));
        note(`${width} filter`, await page.evaluate(audit));
        await page.evaluate(() => document.querySelector('[data-fyc-reset]')?.click());
        await new Promise((r) => setTimeout(r, 300));
      }

      // 4b. View All Coverage: the Season Archive, filtered to this film.
      {
        const withMore = await page.$$eval('#film-collection [data-collection-panel]', (els) => els.findIndex((p) => p.querySelector('[data-dossier-more]')));
        assert.ok(withMore >= 0, `${width}: no film has View All Coverage to press`);
        await selectFilm(page, withMore);
        const film = await page.evaluate(() => {
          const panel = document.querySelector('#film-collection [data-collection-panel].is-current');
          panel.querySelector('[data-dossier-more]').click();
          return panel.dataset.film;
        });
        await new Promise((r) => setTimeout(r, 900));
        const res = await page.evaluate((film) => {
          const archive = document.querySelector('[data-fyc-section="archive"]');
          const select = archive.querySelector('[data-archive-filter="film"]');
          const rows = [...archive.querySelectorAll('[data-fyc-archive-row]')].filter((r) => !r.hidden);
          const top = archive.getBoundingClientRect().top;
          return { value: select?.value ?? '', rows: rows.length, onScreen: top > -40 && top < window.innerHeight / 2 };
        }, film);
        const total = await page.evaluate((film) => document.querySelectorAll(`#film-collection [data-collection-panel][data-film="${film}"]`).length, film);
        if (res.value !== film) failures.push(`${width}: View All Coverage set the archive film filter to "${res.value}", not ${film}`);
        if (res.rows < 1) failures.push(`${width}: View All Coverage left the archive empty for ${film}`);
        if (!res.onScreen) failures.push(`${width}: View All Coverage did not bring the archive on screen`);
        void total;
        await page.evaluate(() => document.querySelector('[data-fyc-section="archive"] [data-archive-clear], [data-fyc-reset]')?.click());
      }

      // 5. A video row plays in place: the stage gets a frame, the row stays a row.
      const filmWithVideo = heights.findIndex((h) => h.videos > 0);
      if (filmWithVideo >= 0) {
        await selectFilm(page, filmWithVideo);
        await page.evaluate(() => document.querySelector('#film-collection [data-collection-panel].is-current button.fyc-cov[data-kind="video"]')?.click());
        await new Promise((r) => setTimeout(r, 600));
        const framed = await page.evaluate(() => {
          const f = document.querySelector('#film-collection iframe.fyc-stage-iframe');
          return f ? f.getAttribute('src') || f.getAttribute('data-src') || 'frame' : '';
        });
        if (!framed || framed === 'about:blank') failures.push(`${width}: a video row did not start the stage`);
        note(`${width} play`, await page.evaluate(audit));
      }
      await page.close();
      console.log(`  ${width}px: ${n} films checked`);
    }
  } finally {
    await browser.close();
    stop();
  }
  if (failures.length) {
    console.error(`❌ Film Collection: ${failures.length} problem(s)\n  ${[...new Set(failures)].join('\n  ')}`);
    process.exit(1);
  }
  console.log('✅ Film Collection: every film, every width, load / auto-advance / manual / filter / play.');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
