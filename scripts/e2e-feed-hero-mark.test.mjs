/**
 * The /feed hero's studio mark follows the story on every path (2026-12-17).
 * Regression: Michael through /feed?play showed the HQ house mark under
 * EXPLORE UNIVERSAL PICTURES, because the client swap skipped the FYC studio
 * step the server render had (src/lib/hero-mark.ts now serves both).
 * Michael is Lionsgate's since 2026-12-23. The studio, and whether it has a
 * logo, are read from fyc.json: with a logo file the hero must show it, with
 * none it shows the house mark, and never another company's.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { launchTestBrowser } from './e2e-browser.mjs';
import { startPreviewServer } from './e2e-server.mjs';

const MICHAEL = 'vb4YjO1vWw8';
const fyc = JSON.parse(readFileSync(new URL('../src/data/fyc.json', import.meta.url), 'utf8'));
const { studioKey } = fyc.seasons.flatMap((s) => s.titles ?? []).find((t) => t.key === 'michael');
const STUDIO = fyc.companies.find((c) => c.key === studioKey);
assert.equal(STUDIO?.key, 'lionsgate', 'Michael is a Lionsgate film');
/* A studio with a hub of its own is what the button opens; without one, the FYC hub is. */
const CTA = STUDIO.hubs?.length ? `EXPLORE ${STUDIO.label}` : 'EXPLORE FYC';
const { base, stop } = await startPreviewServer();
const browser = await launchTestBrowser();
let passed = 0;
const pass = (m) => { passed++; console.log(`  ✓ ${m}`); };
const read = (page) => page.evaluate(() => {
  const l = document.querySelector('.hero-logo');
  const cta = [...document.querySelectorAll('a')].find((a) => /^EXPLORE /i.test(a.textContent.trim()));
  return { title: document.querySelector('#hero-title')?.textContent?.trim() || '', logo: l?.getAttribute('src') || '', alt: l?.alt || '', house: !!l?.classList.contains('hero-logo--house'), cta: cta?.textContent.trim() || '' };
});
/* Wait for the title, then for the swap's view transition to finish: a
   click while one is still running is a click no reader can make. */
const waitTitle = async (page, pred) => { await page.waitForFunction(pred, { timeout: 8000 }); await new Promise((r) => setTimeout(r, 1500)); };
const isMichael = (s) => /Jaafar Jackson/.test(s.title);
const assertMichael = (s, where) => {
  assert.ok(isMichael(s), `${where}: hero is not Michael (${s.title})`);
  if (STUDIO.logo) assert.ok(s.logo.endsWith(STUDIO.logo), `${where}: mark is ${s.logo}`);
  else assert.ok(!s.logo.includes('/logos/fyc/'), `${where}: another company's mark (${s.logo})`);
  assert.equal(s.alt.toUpperCase(), STUDIO.logo ? STUDIO.label : 'BE UNCONVENTIONAL HQ', `${where}: alt`);
  assert.equal(s.house, !STUDIO.logo, `${where}: house mark`);
  assert.equal(s.cta.toUpperCase(), CTA, `${where}: CTA`);
};
let code = 0;
try {
  for (const vp of [{ width: 390, height: 844, isMobile: true, hasTouch: true }, { width: 1440, height: 900 }]) {
    /* Own context per viewport: touch emulation from the phone pass otherwise
       leaks into the desktop page. */
    const context = await browser.createBrowserContext();
    const page = await context.newPage();
    await page.setViewport(vp);
    /* Desktop swaps inside startViewTransition(), whose callback waits for a
       rendered frame: a background tab paints none, so bring it forward. */
    await page.bringToFront();
    /* This suite checks WHICH mark wins, not the animation. Desktop swaps run
       inside startViewTransition(), whose update waits for a painted frame,
       and a headless tab opened after another context closed paints none
       (measured: the ?play transition never ran its update, and the next
       click flushed THAT one instead). Without the API the hero calls the
       same performDOMUpdate() directly, the path phones already take. */
    await page.evaluateOnNewDocument(() => { delete Document.prototype.startViewTransition; });
    await page.goto(`${base}/feed?play=${MICHAEL}`, { waitUntil: 'networkidle2' });
    await waitTitle(page, () => /Jaafar Jackson/.test(document.querySelector('#hero-title')?.textContent || ''));
    assertMichael(await read(page), `${vp.width}px ?play`);
    pass(`${vp.width}px: /feed?play shows the right mark and CTA`);

    const other = await page.evaluate((id) => {
      const c = [...document.querySelectorAll('[data-action^="spotlight-"][data-video-id][data-brand]')].find((e) => e.dataset.videoId !== id);
      c.scrollIntoView(); c.click(); return c.getAttribute('data-title');
    }, MICHAEL);
    await waitTitle(page, () => !/Jaafar Jackson/.test(document.querySelector('#hero-title')?.textContent || ''));
    const away = await read(page);
    assert.equal(away.house, false, 'a branded card swaps in its own mark');
    assert.ok(away.alt && away.cta.toUpperCase().includes(away.alt.toUpperCase()), `mark and CTA name the same company (${away.alt} / ${away.cta})`);
    pass(`${vp.width}px: swapping to "${String(other).slice(0, 30)}" shows its own mark (${away.alt})`);

    await page.evaluate((id) => { const c = document.querySelector(`[data-action^="spotlight-"][data-video-id="${id}"][data-brand]`); c.scrollIntoView(); c.click(); }, MICHAEL);
    await waitTitle(page, () => /Jaafar Jackson/.test(document.querySelector('#hero-title')?.textContent || ''));
    assertMichael(await read(page), `${vp.width}px swap back`);
    pass(`${vp.width}px: a client-side swap back to Michael restores ${STUDIO.label}`);

    await page.goto(`${base}/about`, { waitUntil: 'networkidle2' });
    await page.goBack({ waitUntil: 'networkidle2' });
    await waitTitle(page, () => /Jaafar Jackson/.test(document.querySelector('#hero-title')?.textContent || ''));
    assertMichael(await read(page), `${vp.width}px Back`);
    pass(`${vp.width}px: browser Back keeps ${STUDIO.label}`);
    await context.close();
  }
  console.log(`\n✅ Feed hero mark: ${passed} checks passed.`);
} catch (e) {
  console.error('\n❌ Feed hero mark failed:', e.message); code = 1;
} finally { await browser.close(); stop(); process.exit(code); }
