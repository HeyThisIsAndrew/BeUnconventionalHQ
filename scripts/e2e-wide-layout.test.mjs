/*
  WIDE SCREENS: THE ROW IS FULL, AND NOTHING STANDS ON ANYTHING ELSE.

  Reported from a 4K monitor on 2027-01-01, the day every page went gutter to
  gutter. The gutters were right and two pages were broken inside them:
  /featured fanned half-transparent cards over each other, so cropped logos
  showed through one another with the hub's own mark behind them, and /about
  left its logo and copy at laptop size in a row twice as wide. A check on the
  gutters alone passed both, so this one measures what stands between them.
*/
import { launchTestBrowser } from './e2e-browser.mjs';
import { startPreviewServer } from './e2e-server.mjs';
import assert from 'node:assert/strict';

const BASE = 'http://localhost:4321';
const WIDTHS = [1440, 1920, 2560, 3840];
const { stop } = await startPreviewServer();
const browser = await launchTestBrowser();
let passed = 0;
let exitCode = 0;
const ok = (name) => { passed++; console.log('  ok ', name); };

try {
  const page = await browser.newPage();
  const open = async (path, width, height = Math.round(width * 0.53)) => {
    await page.setViewport({ width, height });
    await page.goto(BASE + path, { waitUntil: 'load' });
  };

  /* Every row of the deck, with the first and the last hub brought forward. */
  for (const width of WIDTHS) {
    await open('/featured', width);
    const rows = await page.$$eval('.accordion-section', (els) => els.length);
    for (let row = 0; row < rows; row++) {
      for (const which of ['first', 'last']) {
        const deck = await page.evaluate(async (row, which) => {
          const section = document.querySelectorAll('.accordion-section')[row];
          if (!section.classList.contains('expanded')) section.querySelector('.accordion-header').click();
          const thumbs = section.querySelectorAll('.deck-nav-thumb');
          (which === 'first' ? thumbs[0] : thumbs[thumbs.length - 1])?.click();
          /* Until the cards stop, never a fixed time: at 4K on CI they were
             still sliding after 1.5 seconds. */
          const moving = () => section.getAnimations({ subtree: true })
            .some((a) => a.playState === 'running' && a.effect.getTiming().iterations !== Infinity);
          const deadline = performance.now() + 20000;
          for (let still = 0; still < 3 && performance.now() < deadline;) {
            await new Promise((r) => setTimeout(r, 150));
            still = moving() ? 0 : still + 1;
          }
          const box = (el) => { const r = el.getBoundingClientRect(); return { left: r.left, right: r.right, ratio: r.width / r.height }; };
          const stack = section.querySelector('.deck-stack');
          const mark = section.querySelector('.brand-info-panel.active .brand-stage-mark:not(:has(.fyc-stage-slate))');
          return {
            solo: stack.classList.contains('deck-stack--solo'),
            stack: box(stack),
            cards: ['active', 'next-1', 'next-2'].map((c) => stack.querySelector(`.deck-card.${c}`)).filter(Boolean)
              .map((c) => ({ ...box(c), opacity: Number(getComputedStyle(c).opacity) })),
            markShown: !!mark && mark.getClientRects().length > 0,
          };
        }, row, which);
        if (deck.solo) continue;
        const at = `/featured ${width}px row ${row + 1}, ${which} hub`;
        assert.ok(Math.abs(deck.cards[0].left - deck.stack.left) <= 2, `${at}: the front card starts ${Math.round(deck.cards[0].left - deck.stack.left)}px off the gutter`);
        assert.ok(Math.abs(deck.cards.at(-1).right - deck.stack.right) <= 2, `${at}: the last card ends ${Math.round(deck.cards.at(-1).right - deck.stack.right)}px off the gutter`);
        deck.cards.forEach((c, i) => {
          assert.equal(c.opacity, 1, `${at}: card ${i + 1} is solid`);
          assert.ok(Math.abs(c.ratio - 16 / 9) < 0.03, `${at}: card ${i + 1} is a whole 16:9`);
          if (i) assert.ok(c.left >= deck.cards[i - 1].right, `${at}: card ${i + 1} stands clear of the one before it`);
        });
        assert.equal(deck.markShown, false, `${at}: no mark between the cards`);
      }
    }
    ok(`/featured at ${width}px: whole cards, side by side, gutter to gutter`);
  }

  /* On a phone the next cards only peek, and each name fits what shows. */
  await open('/featured', 390, 844);
  const peeks = await page.$$eval('.accordion-section.expanded .deck-stack', ([stack]) => {
    const cards = ['active', 'next-1', 'next-2'].map((c) => stack.querySelector(`.deck-card.${c}`)).filter(Boolean);
    return cards.slice(1).map((c, i) => c.querySelector('.spine-text').getBoundingClientRect().left - cards[i].getBoundingClientRect().right);
  });
  for (const gap of peeks) assert.ok(gap >= -1, `a name on a peeking card is cut by ${Math.round(-gap)}px`);
  ok('/featured on a phone: the peeking names are whole');

  /* Empty space is measured as a share of the window, so it holds at any size. */
  for (const width of WIDTHS) {
    await open('/about', width);
    const about = await page.evaluate(() => {
      const r = (s) => document.querySelector(s).getBoundingClientRect();
      const logo = r('.about-profile-img');
      const text = r('.about-text');
      return { between: text.left - logo.right, after: document.documentElement.clientWidth - text.right, logo: logo.width };
    });
    assert.ok(about.between / width <= 0.13, `/about ${width}px: ${Math.round(about.between)}px of nothing between the logo and the copy`);
    assert.ok(about.after / width <= 0.1, `/about ${width}px: ${Math.round(about.after)}px of nothing right of the copy`);
    assert.ok(about.logo / width >= 0.35, `/about ${width}px: the logo is only ${Math.round(about.logo)}px wide`);
  }
  ok('/about: the logo and the copy fill the row at every width');

  for (const path of ['/about', '/author/andrew-baxter']) {
    for (const width of WIDTHS.slice(1)) {
      await open(path, width);
      const box = await page.evaluate(() => {
        const r = (s) => document.querySelector(s).getBoundingClientRect();
        return {
          after: r('.masthead-container').right - Math.max(...[...document.querySelectorAll('.founder-text p')].map((p) => p.getBoundingClientRect().right)),
          button: Math.max(...[...document.querySelectorAll('.masthead-link')].map((l) => l.getBoundingClientRect().height)),
        };
      });
      assert.ok(box.after / width <= 0.12, `${path} ${width}px: ${Math.round(box.after)}px of nothing right of the bio`);
      assert.ok(box.button <= 70, `${path} ${width}px: a button stretched to ${Math.round(box.button)}px tall`);
    }
  }
  ok("the founder's box is full on /about and the author page");

  for (const width of [390, ...WIDTHS]) {
    await open('/featured/harry-potter', width, 900);
    const gap = await page.evaluate(() => {
      const guide = document.querySelector('#hub-episodes');
      return guide.nextElementSibling.getBoundingClientRect().top - guide.querySelector('.eg-grid').getBoundingClientRect().bottom;
    });
    assert.ok(gap >= 24, `episode guide ${width}px: the next section starts ${Math.round(gap)}px under it`);
  }
  ok('the episode guide keeps its distance from the next section');

  console.log(`\n✅ ${passed} passed, 0 failed.`);
} catch (error) {
  console.error('\n❌', error.message);
  exitCode = 1;
} finally {
  await browser.close();
  await stop();
}
process.exit(exitCode);
