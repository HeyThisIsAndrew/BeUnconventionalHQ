/*
  THE READER CAN SEE WHERE THEY LANDED (live test, 2026-12-24).

  Four things that passed every other check because the page was "right" and
  the reader still could not see it:

    1. Homepage Contents, fresh load: a jump lands its section just below the
       navbar. The sections above it are `content-visibility: auto`, so their
       heights were guesses until the scroll passed them, and Field Dispatches
       ended up 75px under the bar on a phone.
    2. Homepage videos rail, desktop, keyboard: every card stays on screen
       while it has focus. The endless loop moved the scroll back by a whole
       set, taking the focused card with it.
    3. /press: the email address never breaks inside a word.
    4. Event pages with no coverage yet: no hole under Details, where the side
       rail runs on past a short column. Phone order is unchanged.
*/
import { launchTestBrowser } from './e2e-browser.mjs';
import { startPreviewServer } from './e2e-server.mjs';
import { readdirSync, readFileSync, existsSync } from 'node:fs';

const BASE = 'http://localhost:4321';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const EVENTS = new URL('../dist/client/events/', import.meta.url);
const uncovered = readdirSync(EVENTS).filter((slug) => {
  const file = new URL(`${slug}/index.html`, EVENTS);
  if (!existsSync(file)) return false;
  const html = readFileSync(file, 'utf8');
  return html.includes('id="event-details"') && !html.includes('id="event-coverage"');
});

const { stop } = await startPreviewServer();
const browser = await launchTestBrowser();
const failures = [];
let checks = 0;
const check = (ok, msg) => { checks += 1; if (!ok) failures.push(msg); };
const open = async (path, width, height) => {
  const page = await browser.newPage();
  await page.setViewport({ width, height, isMobile: width < 900, hasTouch: width < 900 });
  await page.goto(BASE + path, { waitUntil: 'load' });
  await sleep(500);
  return page;
};

try {
  /* 1. Contents jumps, each on a fresh page. */
  for (const [w, h] of [[390, 844], [844, 390], [1440, 900]]) {
    const first = await open('/', w, h);
    const ids = await first.$$eval('#nav-menu-contents-list a[href^="#"]', (as) => as.map((a) => a.getAttribute('href').slice(1)).filter(Boolean));
    await first.close();
    check(ids.length > 3, `${w}: the homepage lists ${ids.length} sections`);
    for (const id of ids) {
      const page = await open('/', w, h);
      await page.evaluate(() => document.querySelector('#navbar .nav-toggle').click());
      await sleep(400);
      await page.evaluate((i) => {
        const t = document.getElementById('nav-menu-contents-toggle');
        if (t && getComputedStyle(t).display !== 'none' && t.getAttribute('aria-expanded') === 'false') t.click();
        document.querySelector(`#nav-menu-contents-list a[href="#${i}"]`).click();
      }, id);
      await sleep(3000);
      const m = await page.evaluate((i) => {
        const el = document.getElementById(i);
        const wanted = (parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0) + (parseFloat(getComputedStyle(el).scrollMarginTop) || 0);
        return { off: el.getBoundingClientRect().top - wanted, top: el.getBoundingClientRect().top, nav: document.getElementById('navbar').getBoundingClientRect().bottom, start: scrollY <= 1, end: scrollY + innerHeight >= document.documentElement.scrollHeight - 2 };
      }, id);
      check(m.start || m.top >= m.nav && (Math.abs(m.off) <= 4 || (m.end && m.off > 0)), `${w}x${h}: Contents > #${id} landed at ${Math.round(m.top)}px, ${Math.round(m.off)}px off its place (navbar ends at ${Math.round(m.nav)}px)`);
      await page.close();
    }
  }

  /* 2. Tab through the videos rail, then keep using the arrows. */
  for (const [w, h] of [[1440, 900], [1920, 1080]]) {
    const page = await open('/', w, h);
    await page.evaluate(() => document.getElementById('hq-is-watching').scrollIntoView());
    await sleep(1200);
    await page.evaluate(() => document.querySelector('[data-watching-prev]').focus());
    const total = await page.$$eval('[data-watching-item]', (c) => c.length);
    const seen = new Set();
    for (let i = 0; i < total * 5; i++) {
      await page.keyboard.press('Tab');
      await sleep(700);
      const at = await page.evaluate(() => {
        const track = document.querySelector('[data-watching-track]');
        const a = document.activeElement;
        if (!track.contains(a)) return null;
        const c = a.closest('li').getBoundingClientRect();
        const t = track.getBoundingClientRect();
        return { n: [...track.querySelectorAll('[data-watching-item]')].indexOf(a.closest('li')), left: Math.round(c.left - t.left), right: Math.round(t.right - c.right) };
      });
      if (!at) break;
      seen.add(at.n);
      check(at.left >= -2 && at.right >= -2, `${w}: card ${at.n + 1} of ${total} has focus but sits off screen (${at.left}px from the left, ${at.right}px from the right)`);
    }
    check(seen.size === total, `${w}: Tab reached ${seen.size} of ${total} cards`);
    for (let i = 0; i < 6; i++) { await page.evaluate(() => document.querySelector('[data-watching-next]').click()); await sleep(700); }
    /* By position, not by what sits at one point: a point can fall in the gap
       between two cards. The row is full when cards reach both ends of it. */
    const filled = await page.evaluate(() => {
      const track = document.querySelector('[data-watching-track]');
      const t = track.getBoundingClientRect();
      const on = [...track.children].map((c) => c.getBoundingClientRect()).filter((c) => c.right > t.left && c.left < t.right);
      return on.length > 0 && Math.min(...on.map((c) => c.left)) < t.left + 80 && Math.max(...on.map((c) => c.right)) > t.right - 80;
    });
    check(filled, `${w}: the rail ran out of cards after tabbing through it`);
    await page.close();
  }

  /* 2b. The same row, tabbed fast, backwards from below, and with a scroll
     coming to rest before the focused card has arrived (what a slow machine
     does: GitHub's, 2026-12-24). Wherever Tab stops, the card is in view. */
  {
    const page = await open('/', 1440, 900);
    const where = () => page.evaluate(() => {
      const track = document.querySelector('[data-watching-track]');
      const li = document.activeElement.closest('[data-watching-item]');
      if (!li) return null;
      const c = li.getBoundingClientRect(), t = track.getBoundingClientRect();
      return { n: [...track.querySelectorAll('[data-watching-item]')].indexOf(li), ok: c.left >= t.left - 2 && c.right <= t.right + 2, left: Math.round(c.left - t.left) };
    });
    const last = await page.$$eval('[data-watching-item]', (c) => c.length - 1);
    /* Backwards, straight onto the last card of a row not yet built. */
    await page.evaluate(() => {
      const below = document.getElementById('field-dispatches');
      below.tabIndex = -1;
      below.focus({ preventScroll: true });
    });
    /* The Next arrow first, then the card. */
    await page.keyboard.down('Shift'); await page.keyboard.press('Tab'); await page.keyboard.press('Tab'); await page.keyboard.up('Shift');
    await sleep(1500);
    const back = await where();
    check(back?.n === last && back.ok, `Shift+Tab onto the last card: ${JSON.stringify(back)}`);
    for (const presses of [6, 11, 17]) {
      await page.evaluate(() => document.querySelector('[data-watching-prev]').focus());
      await sleep(900);
      for (let i = 0; i < presses; i++) await page.keyboard.press('Tab');
      await sleep(1500);
      const at = await where();
      check(!at || at.ok, `${presses} quick Tabs: card ${at?.n + 1} has focus ${at?.left}px from the left`);
    }
    for (let n = 0; n <= last; n++) {
      await page.evaluate((i) => {
        const track = document.querySelector('[data-watching-track]');
        track.querySelectorAll('[data-watching-item]')[i].querySelector('a[href], button, [tabindex="0"]').focus({ preventScroll: true });
        track.dispatchEvent(new Event('scrollend'));
      }, n);
      await sleep(900);
      const at = await where();
      check(at?.ok, `scroll at rest before card ${n + 1} arrives: ${at?.left}px from the left`);
    }
    await page.close();
  }

  /* 2c. The Instagram row builds itself when near, then jumps to its middle
     copy. Tab can get there first; the post it is on must not be left behind
     (GitHub's machine, 2026-12-24). */
  {
    const page = await open('/', 1440, 900);
    const at = await page.evaluate(async () => {
      const rail = document.querySelector('infinite-marquee');
      const before = rail.dataset.ready;
      const tile = rail.querySelector('.ig-marquee-group a[href]');
      tile.focus();
      await new Promise((r) => setTimeout(r, 1500));
      const c = tile.getBoundingClientRect();
      return { before, ready: rail.dataset.ready, focused: document.activeElement === tile, left: Math.round(c.left), ok: c.right > 0 && c.left < innerWidth };
    });
    check(!at.before && at.ready === '1' && at.focused, `the Instagram row was not built around a focused post: ${JSON.stringify(at)}`);
    check(at.ok, `Instagram post has focus ${at.left}px from the left, off screen`);
    await page.close();
  }

  /* 2d. A post that takes the keyboard's focus is wholly in the row, not a
     slice at its edge, forwards and backwards (Claude Duet, 2026-12-24). */
  for (const width of [1440, 1920]) {
    const page = await open('/', width, 900);
    await page.evaluate(() => document.querySelector('infinite-marquee').scrollIntoView({ block: 'center', behavior: 'instant' }));
    await page.waitForSelector('infinite-marquee[data-ready]');
    await new Promise((r) => setTimeout(r, 500));
    await page.evaluate(() => {
      const first = document.querySelector('infinite-marquee a[href]');
      const stops = [...document.querySelectorAll('a[href], button')].filter((e) => e.tabIndex >= 0 && e.getClientRects().length);
      stops[stops.indexOf(first) - 1].focus({ preventScroll: true });
    });
    const cut = [];
    let stops = 0;
    for (const back of [false, true]) {
      for (let i = 0; i < 80; i += 1) {
        if (back) await page.keyboard.down('Shift');
        await page.keyboard.press('Tab');
        if (back) await page.keyboard.up('Shift');
        await new Promise((r) => setTimeout(r, 60));
        const at = await page.evaluate(() => {
          const tile = document.activeElement?.closest('.ig-carousel-track a[href]');
          if (!tile) return null;
          const c = tile.getBoundingClientRect();
          const row = tile.closest('.ig-carousel-track').getBoundingClientRect();
          return { left: Math.round(c.left - row.left), right: Math.round(row.right - c.right) };
        });
        if (!at) { if (stops) break; continue; }
        stops += 1;
        if (at.left < -1 || at.right < -1) cut.push(`${back ? 'back' : 'forward'} ${JSON.stringify(at)}`);
      }
    }
    check(stops > 4, `${width}: only ${stops} Instagram posts took focus`);
    check(!cut.length, `${width}: ${cut.length} of ${stops} focused Instagram posts are cut off: ${cut.slice(0, 3).join('; ')}`);
    await page.close();
  }

  /* 2e. Every official channel shows its whole name, at every width. */
  for (const path of ['/links', '/newsletter', '/about']) {
    const page = await open(path, 1440, 1000);
    const cut = [];
    for (const width of [320, 360, 390, 430, 479, 480, 520, 560, 600, 640, 700, 768, 834, 1023, 1024, 1060, 1100, 1180, 1280, 1366, 1440, 1920]) {
      await page.setViewport({ width, height: 1000 });
      await new Promise((r) => setTimeout(r, 60));
      cut.push(...await page.evaluate((w) => [...document.querySelectorAll('.hq-social-label')].filter((l) => l.scrollWidth > l.clientWidth).map((l) => `${l.textContent} at ${w}`), width));
    }
    check(!cut.length, `${path}: channel names are cut off: ${cut.join(', ')}`);
    await page.close();
  }

  /* 3. The press address: one line, or a break right after the @. */
  for (const w of [320, 360, 375, 390, 430, 768, 1440]) {
    const page = await open('/press', w, 800);
    const m = await page.evaluate(() => {
      const el = document.querySelector('.press-kit-email');
      const lines = new Map();
      const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      for (let n = walk.nextNode(); n; n = walk.nextNode()) {
        for (let i = 0; i < n.data.length; i++) {
          const r = document.createRange(); r.setStart(n, i); r.setEnd(n, i + 1);
          const top = Math.round(r.getBoundingClientRect().top);
          lines.set(top, (lines.get(top) ?? '') + n.data[i]);
        }
      }
      return { lines: [...lines.values()].map((l) => l.trim()).filter(Boolean), size: parseFloat(getComputedStyle(el).fontSize), over: el.getBoundingClientRect().right - el.parentElement.getBoundingClientRect().right, wide: document.documentElement.scrollWidth > innerWidth + 1 };
    });
    check(m.lines.length === 1 || (m.lines.length === 2 && m.lines[0].endsWith('@')), `/press at ${w}: the address breaks as ${JSON.stringify(m.lines)}`);
    check(m.size >= 12 && m.over <= 1 && !m.wide, `/press at ${w}: ${m.size}px type, ${Math.round(m.over)}px past its card, page scrolls sideways: ${m.wide}`);
    await page.close();
  }

  /* 4. No hole under Details. */
  check(uncovered.length > 0, 'no event without coverage to check');
  for (const slug of uncovered) {
    const page = await open(`/events/${slug}`, 1440, 900);
    const hole = await page.evaluate(() => {
      const box = document.querySelector('.article-layout').getBoundingClientRect();
      const mid = document.querySelector('.article-column').getBoundingClientRect();
      const support = document.querySelector('.article-layout .article-rail-support').getBoundingClientRect();
      const under = support.left < mid.right - 20 ? support.bottom : mid.bottom;
      return Math.round(box.bottom - under);
    });
    check(hole <= 140, `/events/${slug} at 1440: ${hole}px of empty space under Details`);
    await page.close();
  }
  if (uncovered.length) {
    const page = await open(`/events/${uncovered[0]}`, 390, 844);
    const order = await page.evaluate(() => ['#event-details', '.mini-calendar-wrapper', '.article-rail-support'].map((s) => document.querySelector(`.article-layout ${s}`)?.getBoundingClientRect().top ?? -1));
    check(order[0] < order[1] && order[1] < order[2], `phone: Details, calendar, Support The HQ are out of order ${order.map(Math.round)}`);
    await page.close();
  }
} finally {
  await browser.close();
  await stop();
}
if (failures.length) {
  console.error(`❌ landing, focus and fit: ${failures.length} of ${checks} checks failed`);
  for (const f of failures) console.error(`  - ${f}`);
  process.exit(1);
}
console.log(`✅ landing, focus and fit: ${checks} checks passed (${uncovered.length} events without coverage)`);
process.exit(0);
