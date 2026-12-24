/*
  THE /links COMPACT SPOTLIGHT: THREE AREAS THAT NEVER OVERLAP.

  Reported (owner, 2026-12-14): the previous / pause / next buttons sat over
  the event metadata and headline, and during a change the outgoing and
  incoming slides' text showed in the same place at once. Measured on the
  built page before the fix: 220ms into a change, both headlines were on
  screen at 0.32 and 0.68 opacity.

  The card is now art (A) under everything, the copy (B), and a RESERVED
  control row (C) that is a real grid row. This suite asserts, on every slide
  and at a desktop, a phone and a phone in landscape, with bounding rects:

    - the eyebrow, headline, detail and CTA never intersect a control;
    - no copy intersects the CTA, and nothing leaves the card;
    - the card is the same size on every slide;
    - mid-change, at most ONE headline is legible;
    - after rapid clicking, exactly one slide is current and its copy shows;
    - the CTA a reader can click is the current slide's, and it goes where
      that slide goes.

  And on the homepage banner as well as here: ONE MOVE PER PICTURE. Reported
  (owner, 2026-12-23): on an iPhone the banner's cards folded out twice. Two
  effects were moving the same pictures, and Safari ran them one after the
  other. Chrome drops one of them, so it never showed there.

  It reads whatever slides the build actually has (event eligibility is
  decided at build time), so it never hardcodes an event.
*/
import { launchTestBrowser } from './e2e-browser.mjs';
import { startPreviewServer } from './e2e-server.mjs';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const VIEWPORTS = [
  { width: 1440, height: 900 },
  { width: 390, height: 844, isMobile: true, hasTouch: true },
  { width: 844, height: 390, isMobile: true, hasTouch: true },
];

/* Zero, one and many are decided in the component's markup. The states are
   only reachable through props, so they are asserted at the source. */
{
  const src = readFileSync(new URL('../src/components/HomeSpotlightBar.astro', import.meta.url), 'utf8');
  assert.match(src, /\{slides\.length > 0 && \(/, 'zero eligible slides must render nothing');
  assert.match(src, /'spotlight--static': !rotates/, 'one slide must render the static card');
  assert.match(src, /grid-template-rows: minmax\(0, 1fr\) var\(--spot-ctl-row\)/, 'the control row must be a reserved grid row');
  assert.doesNotMatch(
    src.slice(src.indexOf('.spotlight--compact .spotlight-controls {'), src.indexOf('.spotlight--compact .spotlight-controls {') + 400),
    /position:\s*absolute/,
    'the compact control row must not be absolutely positioned over the copy'
  );
  console.log('  ✓ source: zero renders nothing, one is static, controls are a grid row');
}

async function measure(page) {
  return page.evaluate(() => {
    const root = document.querySelector('.links-spotlight');
    const R = (e) => {
      if (!e) return null;
      const r = e.getBoundingClientRect();
      return r.width && r.height ? { l: r.left, t: r.top, r: r.right, b: r.bottom } : null;
    };
    const cur = root.querySelector('.spotlight-slide.is-current');
    const parts = {
      eyebrow: R(cur.querySelector('.spotlight-eyebrow')),
      title: R(cur.querySelector('.spotlight-title')),
      detail: R(cur.querySelector('.spotlight-detail')),
      cta: R(cur.querySelector('.spotlight-cta')),
    };
    const controls = [...root.querySelectorAll('.spotlight-controls button:not([hidden]), .spotlight-progress')]
      .map(R)
      .filter(Boolean);
    const hit = (a, c) => a && c && a.l < c.r - 0.5 && c.l < a.r - 0.5 && a.t < c.b - 0.5 && c.t < a.b - 0.5;
    const problems = [];
    for (const [k, a] of Object.entries(parts)) for (const c of controls) if (hit(a, c)) problems.push(`${k} overlaps a control`);
    for (const k of ['eyebrow', 'title', 'detail']) if (hit(parts[k], parts.cta)) problems.push(`${k} overlaps the CTA`);
    const card = R(root);
    for (const [k, a] of Object.entries(parts)) {
      if (a && (a.t < card.t - 0.5 || a.b > card.b + 0.5 || a.l < card.l - 0.5 || a.r > card.r + 0.5)) problems.push(`${k} leaves the card`);
    }
    /* The CTA a reader clicks: whatever is on top at its centre. */
    let ctaHref = null;
    if (parts.cta) {
      const el = document.elementFromPoint((parts.cta.l + parts.cta.r) / 2, (parts.cta.t + parts.cta.b) / 2);
      ctaHref = el?.closest('a')?.getAttribute('href') ?? null;
    }
    return {
      title: cur.querySelector('.spotlight-title')?.textContent.trim(),
      slideHref: cur.getAttribute('href'),
      ctaHref,
      problems,
      size: `${Math.round(card.r - card.l)}x${Math.round(card.b - card.t)}`,
      count: root.querySelectorAll('.spotlight-slide').length,
    };
  });
}

const legibleTitles = (page) =>
  page.evaluate(() =>
    [...document.querySelectorAll('.links-spotlight .spotlight-slide')].filter((s) => {
      let o = 1;
      for (let e = s.querySelector('.spotlight-title'); e && e !== document.body; e = e.parentElement) {
        o *= Number(getComputedStyle(e).opacity);
      }
      return o > 0.15;
    }).length
  );

/* Every picture a slide change moves, and the slides whose pictures carry two
   movers: a transform transition of their own AND a keyframe animation that
   also moves them. Read from the styles, because Chrome drops one of the two
   and leaves nothing running to count. */
const picturesMovedTwice = (page) =>
  page.evaluate(() => {
    const root = document.querySelector('[data-spotlight]');
    const moved = new Set();
    const twice = new Set();
    for (const a of root.getAnimations({ subtree: true })) {
      const el = a.effect?.target;
      if (el?.tagName !== 'IMG' || !a.effect.getKeyframes().some((k) => k.transform)) continue;
      moved.add(el);
      const c = getComputedStyle(el);
      const fans = /transform|all/.test(c.transitionProperty) && c.transitionDuration.split(',').some((d) => parseFloat(d) > 0);
      if (a instanceof CSSAnimation && fans) twice.add(el.closest('[data-slide]').dataset.slideKey);
    }
    return { moved: moved.size, twice: [...twice] };
  });

async function run() {
  const { stop } = await startPreviewServer();
  const browser = await launchTestBrowser();
  let code = 0;
  try {
    for (const vp of VIEWPORTS) {
      const page = await browser.newPage();
      await page.setViewport(vp);
      await page.goto('http://localhost:4321/links', { waitUntil: 'networkidle2' });
      const present = await page.$('.links-spotlight');
      if (!present) {
        console.log(`  - ${vp.width}x${vp.height}: no eligible promotions in this build, nothing renders (allowed)`);
        await page.close();
        continue;
      }
      await page.evaluate(() => document.querySelector('.links-spotlight').scrollIntoView({ block: 'center' }));
      await new Promise((r) => setTimeout(r, 500));

      const first = await measure(page);
      const sizes = new Set();
      for (let i = 0; i < first.count; i++) {
        const m = await measure(page);
        assert.deepEqual(m.problems, [], `${vp.width}x${vp.height} slide ${i} "${m.title}": ${m.problems.join('; ')}`);
        assert.equal(m.ctaHref, m.slideHref, `${vp.width}x${vp.height} slide ${i}: the CTA on screen goes to ${m.ctaHref}, the slide is ${m.slideHref}`);
        sizes.add(m.size);
        if (first.count > 1) {
          await page.click('.links-spotlight [data-next]');
          await new Promise((r) => setTimeout(r, 220));
          const legible = await legibleTitles(page);
          assert.ok(legible <= 1, `${vp.width}x${vp.height}: ${legible} headlines legible at once mid-change`);
          await new Promise((r) => setTimeout(r, 700));
        }
      }
      assert.equal(sizes.size, 1, `${vp.width}x${vp.height}: the card changes size between slides (${[...sizes].join(', ')})`);

      if (first.count > 1) {
        for (let i = 0; i < 6; i++) await page.click('.links-spotlight [data-next]');
        await new Promise((r) => setTimeout(r, 900));
        const settled = await page.evaluate(() => ({
          current: document.querySelectorAll('.links-spotlight .spotlight-slide.is-current').length,
          legible: [...document.querySelectorAll('.links-spotlight .spotlight-slide.is-current .spotlight-inner')].map((e) => getComputedStyle(e).opacity),
        }));
        assert.equal(settled.current, 1, `${vp.width}x${vp.height}: ${settled.current} slides current after rapid clicks`);
        assert.deepEqual(settled.legible, ['1'], `${vp.width}x${vp.height}: the current slide's copy is not showing after rapid clicks`);
        const after = await measure(page);
        assert.deepEqual(after.problems, [], `${vp.width}x${vp.height} after rapid clicks: ${after.problems.join('; ')}`);
      }
      console.log(`  ✓ ${vp.width}x${vp.height}: ${first.count} slide(s), no overlaps, one headline at a time, card ${[...sizes][0]}`);
      await page.close();
    }
    for (const path of ['/', '/links']) {
      for (const vp of VIEWPORTS) {
        const page = await browser.newPage();
        await page.setViewport(vp);
        await page.goto(`http://localhost:4321${path}`, { waitUntil: 'networkidle2' });
        const count = await page.evaluate(() => {
          const root = document.querySelector('[data-spotlight]');
          root?.scrollIntoView({ block: 'center' });
          return root?.querySelectorAll('[data-slide]').length ?? 0;
        });
        await new Promise((r) => setTimeout(r, 1500));
        let moved = 0;
        for (let i = 0; count > 1 && i < count; i++) {
          await page.evaluate(() => document.querySelector('[data-spotlight] [data-next]').click());
          await new Promise((r) => setTimeout(r, 60));
          const m = await picturesMovedTwice(page);
          moved += m.moved;
          assert.deepEqual(m.twice, [], `${path} ${vp.width}x${vp.height}: two effects move the same pictures on "${m.twice.join(', ')}"`);
          await new Promise((r) => setTimeout(r, 1500));
        }
        console.log(`  ✓ ${path} ${vp.width}x${vp.height}: ${count} slide(s), ${moved} pictures moved, each by one effect`);
        await page.close();
      }
    }
    console.log('\n✅ Links spotlight E2E passed.');
  } catch (e) {
    console.error('\n❌ Links spotlight E2E failed:', e.message);
    code = 1;
  } finally {
    await browser.close();
    stop();
    process.exit(code);
  }
}

run();
