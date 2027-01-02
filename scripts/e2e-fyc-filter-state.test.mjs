/*
  /fyc FILTER STATE: one studio state, and the URL, the pressed tile, the
  status bars and every section agree about it.

  The stabilisation brief (2026-12-15) listed stale state on /fyc: a studio
  banner left behind by Show All Coverage, active-filter indicators that
  were wrong, unrelated pieces left inside a filtered section, filter and URL
  disagreeing, and headings landing under the sticky nav. None reproduced on
  the build this was written against; this suite keeps it that way. It adds
  what e2e-fyc-studio-scroll does not cover: deep links, Back/Forward, the
  empty-studio note while another studio is active, and Contents jumps.
*/
import { launchTestBrowser } from './e2e-browser.mjs';
import { startPreviewServer } from './e2e-server.mjs';
import { readFileSync } from 'node:fs';

const PATH = '/fyc/oscars-2026';
const CONFIG = JSON.parse(readFileSync(new URL('../src/data/fyc.json', import.meta.url), 'utf8'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const snap = (page) => page.evaluate(() => {
  const root = document.querySelector('[data-fyc-filter]');
  const vis = (el) => Boolean(el) && !el.closest('[hidden]') && el.getBoundingClientRect().height > 0;
  const sections = {};
  for (const s of root.querySelectorAll('[data-fyc-section]')) {
    if (!vis(s)) { sections[s.dataset.fycSection] = 'hidden'; continue; }
    const keys = new Set();
    for (const el of s.querySelectorAll('[data-fyc-company], [data-fyc-nav]')) if (vis(el)) keys.add(el.dataset.fycNav || el.dataset.fycCompany);
    sections[s.dataset.fycSection] = [...keys].sort().join(',');
  }
  return {
    search: location.search,
    pressed: [...root.querySelectorAll('[data-fyc-chip][aria-pressed="true"]')].map((c) => c.dataset.fycChip),
    active: vis(document.getElementById('fyc-active-clear')) ? document.querySelector('[data-fyc-active-text]').textContent : '',
    note: vis(document.querySelector('[data-fyc-studio-note-row]')) ? document.querySelector('[data-fyc-studio-note]').textContent : '',
    sections,
    hero: document.querySelector('[data-hero-title]')?.textContent.trim() ?? '',
  };
});

async function run() {
  const { stop } = await startPreviewServer();
  const browser = await launchTestBrowser();
  const failures = [];
  let checks = 0;
  const check = (ok, msg) => { checks += 1; if (!ok) failures.push(msg); };
  try {
    for (const [width, height] of [[390, 844], [1440, 900]]) {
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
      const press = (key) => page.evaluate((k) => document.querySelector(`[data-fyc-chip="${k}"]`).click(), key);

      await page.goto(`http://localhost:4321${PATH}`, { waitUntil: 'load' });
      await page.waitForSelector('[data-fyc-chip]');
      await sleep(300);
      const initial = await snap(page);
      const chips = await page.$$eval('[data-fyc-chip]', (cs) => cs.map((c) => ({ key: c.dataset.fycChip, empty: c.getAttribute('aria-disabled') === 'true' })));
      const live = chips.filter((c) => !c.empty).map((c) => c.key);
      const empty = chips.filter((c) => c.empty).map((c) => c.key);
      check(live.length > 0, `${tag}: no studio has coverage, nothing to test`);
      const studio = live.includes('a24') ? 'a24' : live[0];

      /* 1. A press: one state everywhere. */
      await press(studio); await sleep(300);
      const on = await snap(page);
      check(JSON.stringify(on.pressed) === JSON.stringify([studio]), `${tag}: pressed ${on.pressed}`);
      check(on.search === `?studio=${studio}`, `${tag}: URL ${on.search} after pressing ${studio}`);
      check(on.active.length > 0, `${tag}: no active-filter bar for ${studio}`);
      for (const [name, keys] of Object.entries(on.sections)) {
        check(keys === 'hidden' || keys === '' || keys === studio, `${tag}: ${name} still shows ${keys} under ${studio}`);
      }

      /* 2. Show All Coverage returns the page to exactly where it started. */
      await page.evaluate(() => document.querySelector('#fyc-active-clear [data-fyc-reset]').click()); await sleep(300);
      const all = await snap(page);
      check(all.pressed.length === 0 && !all.active && !all.note && all.search === '', `${tag}: Show All left state behind ${JSON.stringify(all)}`);
      check(JSON.stringify(all.sections) === JSON.stringify(initial.sections), `${tag}: sections after Show All ${JSON.stringify(all.sections)}`);
      check(all.hero === initial.hero, `${tag}: hero "${all.hero}" after Show All, was "${initial.hero}"`);

      /* 3. An empty studio never filters, and says what IS showing. */
      if (empty.length) {
        await press(studio); await sleep(200);
        await press(empty[0]); await sleep(200);
        const kept = await snap(page);
        check(JSON.stringify(kept.pressed) === JSON.stringify([studio]) && kept.search === `?studio=${studio}`, `${tag}: an empty studio changed the state ${JSON.stringify(kept)}`);
        check(/Still showing/.test(kept.note), `${tag}: the note does not say what is still showing: "${kept.note}"`);
        await press(studio); await sleep(200);
        const off = await snap(page);
        check(!off.note && off.pressed.length === 0, `${tag}: the empty-studio note outlived the filter: "${off.note}"`);
      }

      /* 3b. The big Inside Awards Season tile follows the filter. The list
         changed and the tile kept the first piece (reported 2026-12-24:
         Lionsgate, then Independent & Other, still showed Lionsgate). Every
         studio in turn, so each press starts from another studio's piece,
         then Show All. */
      const stage = () => page.evaluate(() => {
        const s = document.querySelector('[data-fyc-section="behind"]');
        if (!s || s.hidden) return null;
        const list = [...s.querySelectorAll('[data-behind-card]')].filter((c) => !c.hidden);
        const text = (el) => el?.textContent.trim().replace(/\s+/g, ' ') ?? '';
        return {
          title: text(s.querySelector('[data-behind-title]')),
          alt: s.querySelector('[data-behind-img]')?.alt.trim().replace(/\s+/g, ' ') ?? '',
          picked: list.filter((c) => c.getAttribute('aria-pressed') === 'true').map((c) => text(c.querySelector('.fyc-pick__title'))),
          list: list.map((c) => text(c.querySelector('.fyc-pick__title'))),
        };
      });
      const checkStage = async (when) => {
        const s = await stage();
        if (!s) return;
        check(s.list.includes(s.title), `${tag}: ${when}, the Inside Awards Season tile shows "${s.title}", which is not in its list ${JSON.stringify(s.list)}`);
        check(s.picked.length === 1 && s.picked[0] === s.title && s.alt === s.title, `${tag}: ${when}, tile, picture and selected row disagree ${JSON.stringify(s)}`);
      };
      const atStart = await stage();
      await checkStage('before any filter');
      for (const key of [...live, ...live.slice(0, -1).reverse()]) {
        await press(key); await sleep(150);
        await checkStage(`after pressing ${key}`);
      }
      await page.evaluate(() => document.querySelector('#fyc-active-clear [data-fyc-reset]').click()); await sleep(200);
      const shownAll = await stage();
      check(shownAll?.title === atStart?.title, `${tag}: Show All left the tile on "${shownAll?.title}", it opened on "${atStart?.title}"`);

      /* 4. A deep link is the same state as the press. */
      await page.goto(`http://localhost:4321${PATH}?studio=${studio}`, { waitUntil: 'load' });
      await sleep(500);
      const deep = await snap(page);
      check(JSON.stringify(deep.sections) === JSON.stringify(on.sections) && JSON.stringify(deep.pressed) === JSON.stringify(on.pressed) && deep.active === on.active,
        `${tag}: deep link differs from the press ${JSON.stringify({ deep, on })}`);

      for (const key of live) {
        await page.goto(`http://localhost:4321${PATH}?studio=${key}`, { waitUntil: 'load' });
        await sleep(400);
        await checkStage(`opened at ?studio=${key}`);
      }
      await page.goto(`http://localhost:4321${PATH}?studio=${studio}`, { waitUntil: 'load' });
      await sleep(500);

      /* 5. Back from a story returns to the same filtered page. */
      const href = await page.evaluate(() => [...document.querySelectorAll('[data-fyc-section] a[href^="/intel/"]')].find((a) => !a.closest('[hidden]'))?.getAttribute('href'));
      if (href) {
        await Promise.all([page.waitForNavigation({ waitUntil: 'load' }).catch(() => {}), page.evaluate((h) => document.querySelector(`[data-fyc-section] a[href="${h}"]`).click(), href)]);
        await sleep(400);
        await page.goBack({ waitUntil: 'load' }); await sleep(600);
        const back = await snap(page);
        check(back.search === `?studio=${studio}` && JSON.stringify(back.pressed) === JSON.stringify([studio]) && JSON.stringify(back.sections) === JSON.stringify(on.sections),
          `${tag}: Back did not restore the filtered page ${JSON.stringify(back)}`);
      }

      /* Shorts: their own row, never a wide frame (owner, 2027-01-02). Which
         studios have one is read from the page. */
      await page.goto(`http://localhost:4321${PATH}`, { waitUntil: 'load' });
      await sleep(300);
      const shorts = await page.evaluate(() => {
        const tiles = [...document.querySelectorAll('[data-fyc-short]')];
        const ids = tiles.map((t) => t.dataset.short);
        const hero = JSON.parse(document.querySelector('[data-hero-data]').textContent);
        return {
          ids,
          studios: [...new Set(tiles.map((t) => t.dataset.fycNav))],
          heroShorts: [hero.all, ...Object.values(hero.studios)].filter((p) => ids.includes(p.youtubeId)).length,
          elsewhere: [...document.querySelectorAll('.fyc-page [data-fyc-section]:not([data-fyc-section="shorts"])')].filter((s) => ids.some((i) => s.innerHTML.includes(i))).map((s) => s.dataset.fycSection),
          bare: [...document.querySelectorAll('[data-fyc-chip]:not([aria-disabled])')].map((c) => c.dataset.fycChip).find((k) => !tiles.some((t) => t.dataset.fycNav === k)),
        };
      });
      check(shorts.heroShorts === 0, `${tag}: a Short leads the hero`);
      check(shorts.elsewhere.length === 0, `${tag}: a Short is also in ${shorts.elsewhere}`);
      if (shorts.ids.length) {
        await press(shorts.studios[0]);
        await sleep(400);
        const on = await snap(page);
        check(on.sections.shorts === shorts.studios[0], `${tag}: the Shorts row shows ${on.sections.shorts} for ${shorts.studios[0]}`);
        /* One player at a time, across the two kinds of player. */
        await page.evaluate(() => document.querySelector('[data-fyc-short]:not([hidden]) [data-short-link]').click());
        await sleep(700);
        const playing = await page.evaluate(() => document.querySelectorAll('.inline-player-frame').length);
        check(playing === 1, `${tag}: a press on a Short started ${playing} players`);
        await page.evaluate(() => document.dispatchEvent(new CustomEvent('hq:player-start', { detail: { owner: document.body } })));
        await sleep(500);
        const left = await page.evaluate(() => ({ frames: document.querySelectorAll('.inline-player-frame').length, open: document.querySelector('[data-short-dialog]').open }));
        check(left.frames === 0 && !left.open, `${tag}: a Short keeps playing when another video starts`);
        if (shorts.bare) {
          await press(shorts.bare);
          await sleep(400);
          check((await snap(page)).sections.shorts === 'hidden', `${tag}: ${shorts.bare} has no Shorts but the row stays`);
        }
      }

      /* 6. Contents jumps land each heading below the sticky chrome. */
      await page.goto(`http://localhost:4321${PATH}`, { waitUntil: 'load' });
      await sleep(400);
      const ids = await page.evaluate(() => [...document.querySelectorAll('[data-contents]')].filter((e) => e.id && !e.closest('[hidden]')).map((e) => e.id));
      for (const id of ids) {
        await page.evaluate(() => {
          const nav = document.getElementById('navbar');
          if (!nav?.classList.contains('menu-open')) document.querySelector('#navbar .nav-toggle')?.click();
          const acc = document.getElementById('nav-menu-contents-toggle');
          if (acc && getComputedStyle(acc).display !== 'none' && acc.getAttribute('aria-expanded') === 'false') acc.click();
        });
        await sleep(250);
        const hit = await page.evaluate((i) => { const a = document.querySelector(`#nav-menu-contents-list a[href="#${i}"]`); if (!a) return false; a.click(); return true; }, id);
        check(hit, `${tag}: Contents has no entry for #${id}`);
        if (!hit) { await page.keyboard.press('Escape'); continue; }
        await sleep(1200);
        const m = await page.evaluate((i) => {
          const sec = document.getElementById(i);
          const h = sec.querySelector('h1, h2, h3') || sec;
          const chrome = Math.max(0, ...[...document.querySelectorAll('header, #navbar')].filter((n) => ['fixed', 'sticky'].includes(getComputedStyle(n).position)).map((n) => n.getBoundingClientRect().bottom));
          return { top: h.getBoundingClientRect().top, chrome };
        }, id);
        check(m.top >= m.chrome - 1 && m.top < height * 0.7, `${tag}: #${id} heading at ${Math.round(m.top)}px, chrome ends at ${Math.round(m.chrome)}px`);
      }

      check(errors.length === 0, `${tag}: page errors ${errors.join(' | ')}`);
      await page.close();
    }
  } finally {
    await browser.close();
    await stop();
  }
  if (failures.length) {
    console.error(`❌ /fyc filter state: ${failures.length} of ${checks} checks failed\n  - ${failures.join('\n  - ')}`);
    process.exit(1);
  }
  console.log(`✅ /fyc filter state: ${checks} checks passed (${CONFIG.seasons.length} seasons configured)`);
}

run().catch((e) => { console.error(e); process.exit(1); });
