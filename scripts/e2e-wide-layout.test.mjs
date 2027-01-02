/*
  WIDE SCREENS: A PAGE FILLS ITS ROW, NOT ONLY ITS GUTTERS.

  Reported from a 4K monitor on 2027-01-01: /about left its logo and copy at
  laptop size in a row twice as wide. A check on the gutters alone passed it, so
  this one measures what stands between them. /featured is not here: the owner
  kept its production layout (a centred card, the next two behind it).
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
