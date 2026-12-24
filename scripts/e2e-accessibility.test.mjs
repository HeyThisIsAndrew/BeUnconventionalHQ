/*
  THE ACCESSIBILITY CHECKER, ON EVERY KIND OF PAGE.

  axe-core reads the rendered page the way the steps in /accessibility promise:
  WCAG 2.2 A and AA, on a phone and a computer, with the cookie bar on screen.
  Two rules axe leaves off by default are on here:

    label-content-name-mismatch  a control's spoken name must contain the words
                                 on screen, or someone using their voice cannot
                                 press it. The logo, the About cards, the Oscars
                                 card, "Watch & read" and the FYC archive all
                                 failed this until 2026-12-24.
    target-size                  at least 24 by 24, or spaced as if it were.

  axe cannot see everything (focus order, what a screen reader really says), so
  a pass here is not proof that a page is accessible.
*/
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PAGES, check, suite } from './e2e-visitor.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const AXE = fs.readFileSync(path.join(ROOT, 'node_modules/axe-core/axe.min.js'), 'utf8');
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22a', 'wcag22aa'];

/** Bring the whole page in: art that waits for a scroll, sections that skip painting. */
const readThrough = (v) => v.page.evaluate(async () => {
  for (let y = 0; y < document.documentElement.scrollHeight; y += innerHeight) {
    scrollTo({ top: y, behavior: 'instant' });
    await new Promise((r) => setTimeout(r, 60));
  }
  scrollTo({ top: 0, behavior: 'instant' });
});

await suite(async () => {
  console.log('\nNo WCAG A or AA error axe can find:');
  for (const view of ['phone', 'desktop']) {
    for (const to of PAGES) {
      /* Reduce motion shows everything at once. Text caught halfway through a
         fade reads as low contrast, and that is not what anyone is left with. */
      await check(`${view} ${to}`, { view, reduce: true }, async (v) => {
        await v.page.setBypassCSP(true);
        await v.go(to);
        await readThrough(v);
        await v.settle(400);
        await v.page.evaluate(AXE);
        const found = await v.page.evaluate(async (tags) => {
          const { violations } = await window.axe.run(document, {
            runOnly: { type: 'tag', values: tags },
            rules: { 'label-content-name-mismatch': { enabled: true }, 'target-size': { enabled: true } },
          });
          return violations.flatMap((x) => x.nodes.map((n) => `${x.id}: ${n.target.join(' ')} ${n.html.slice(0, 140)}`));
        }, TAGS);
        assert.deepEqual(found, []);
      });
    }
  }

  /* 320px is what a 1280px window is at 400 percent zoom (WCAG 1.4.10). The two
     kits are printed documents laid out in inches, and are left out. */
  await check('no page scrolls sideways at 320px', { view: 'narrow' }, async (v) => {
    for (const to of PAGES.filter((p) => !p.includes('kit'))) {
      await v.go(to);
      const wide = await v.page.evaluate(() => { scrollTo({ left: 500, behavior: 'instant' }); const x = scrollX; scrollTo({ left: 0, behavior: 'instant' }); return x; });
      assert.equal(wide, 0, `${to} moves ${wide}px sideways`);
    }
  });

  /* A card waiting to fade in, or a closed hero panel's chips, took the Tab key
     while nobody could see them (homepage, 2026-12-24). */
  for (const view of ['phone', 'desktop']) {
    await check(`${view}: whatever has keyboard focus can be seen`, { view }, async (v) => {
      for (const to of ['/', '/about', '/feed', '/fyc']) {
        await v.go(to);
        await v.answer('no');
        const seen = new Set();
        for (;;) {
          await v.page.keyboard.press('Tab');
          const look = () => v.page.evaluate(() => {
            const el = document.activeElement;
            if (!el || el === document.body) return null;
            el.dataset.tabbed ??= String(document.querySelectorAll('[data-tabbed]').length + 1);
            let opacity = 1;
            for (let n = el; n; n = n.parentElement) opacity *= Number(getComputedStyle(n).opacity);
            /* A control whose art is lifted out of it has no box: its art is what shows. */
            const face = [el, ...el.querySelectorAll('*')].find((n) => n.getBoundingClientRect().width > 0) ?? el;
            const { visibility, outlineStyle, boxShadow } = getComputedStyle(face);
            const box = face.getBoundingClientRect();
            return {
              id: el.dataset.tabbed,
              name: (el.getAttribute('aria-label') || el.textContent).trim().slice(0, 50),
              shown: visibility !== 'hidden' && box.width > 0 && opacity > 0.6 && box.right > 0 && box.left < innerWidth && !el.closest('[aria-hidden="true"]'),
              marked: outlineStyle !== 'none' || boxShadow !== 'none',
            };
          });
          let at = await look();
          if (!at || seen.has(at.id)) break;
          seen.add(at.id);
          /* A fade gets the time a fade takes. */
          for (let i = 0; i < 30 && at && !at.shown; i += 1) { await v.settle(100); at = await look(); }
          assert.ok(at?.shown, `${to}: "${at?.name}" has focus and cannot be seen`);
          assert.ok(at.marked, `${to}: "${at.name}" has focus and nothing shows it`);
        }
        assert.ok(seen.size > 20, `${to}: only ${seen.size} stops, so this did not walk the page`);
        await v.page.evaluate(() => localStorage.clear());
      }
    });
  }

  await check('the video pop-up keeps the Tab key, closes with Escape and gives focus back', { reduce: true }, async (v) => {
    await v.go('/intel');
    await v.answer('no');
    const here = () => v.page.evaluate(() => {
      const el = document.activeElement;
      return el === document.body || el.closest('#video-modal') ? 'pop-up' : el.dataset.opener ?? el.className;
    });
    await v.page.evaluate(() => {
      const el = [...document.querySelectorAll('button.card-hit')].find((b) => /^Play video/.test(b.getAttribute('aria-label') || b.textContent.trim()));
      el.dataset.opener = 'the card';
      el.focus();
    });
    await v.page.keyboard.press('Enter');
    await v.page.waitForFunction(() => !document.getElementById('video-modal').inert, { timeout: 5000 });
    await v.settle(500);
    for (let i = 0; i < 12; i += 1) {
      await v.page.keyboard.press('Tab');
      assert.equal(await here(), 'pop-up');
    }
    await v.page.keyboard.press('Escape');
    await v.page.waitForFunction(() => document.getElementById('video-modal').inert, { timeout: 5000 });
    await v.settle(500);
    assert.equal(await here(), 'the card');
  });

  await check('the three footer links share one line, close under the copyright, phone both ways up', {}, async (v) => {
    await v.go('/privacy');
    for (const [width, height] of [[320, 640], [390, 844], [430, 932], [740, 340], [852, 393], [932, 430]]) {
      await v.page.setViewport({ width, height, isMobile: true, hasTouch: true });
      await v.settle(250);
      const at = await v.page.$eval('.footer-copy', (copy) => {
        const middle = (el) => { const r = el.getBoundingClientRect(); return r.top + r.height / 2; };
        const links = [...copy.querySelectorAll('.footer-privacy-link')];
        return {
          rows: new Set(links.map((l) => Math.round(middle(l)))).size,
          gap: middle(links[0]) - middle(copy.firstElementChild),
          line: parseFloat(getComputedStyle(links[0]).fontSize),
          out: links.some((l) => l.getBoundingClientRect().left < 0 || l.getBoundingClientRect().right > innerWidth),
        };
      });
      assert.equal(at.rows, 1, `${width}px: the links broke onto ${at.rows} lines`);
      assert.equal(at.out, false, `${width}px: a link runs off the screen`);
      assert.ok(at.gap > at.line && at.gap < at.line * 2.2, `${width}px: ${at.gap}px between the two lines`);
    }
  });

  await check('"Cookie settings" looks like the links beside it', {}, async (v) => {
    for (const view of ['desktop', 'phone']) {
      await v.page.setViewport({ width: view === 'phone' ? 390 : 1366, height: 900 });
      await v.go('/about');
      const [privacy, , cookies] = await v.page.$$eval('.footer-copy .footer-privacy-link', (links) => links.map((el) => {
        const s = getComputedStyle(el);
        return [s.color, s.fontFamily, s.fontSize, s.fontWeight, s.letterSpacing, s.textTransform, s.textDecorationLine, s.transitionDuration, Math.round(el.getBoundingClientRect().height)];
      }));
      assert.deepEqual(cookies, privacy, view);
    }
  });
});
