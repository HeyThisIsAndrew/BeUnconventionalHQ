// The motto and the /links spotlight card, two mobile fixes from 2026-12-15.
//
// 1. BE YOURSELF. / BE PASSIONATE. / BE UNCONVENTIONAL. is ONE size on every
//    page that renders it. It drifted three times: /links and the homepage
//    each carried a larger size of their own while /about's was the one the
//    owner liked. Every rule that styles it must read the --motto-* tokens
//    and type no size, face or tracking of its own.
// 2. The compact spotlight (/links) has an explicit width. With aspect-ratio
//    and a winning min-height, iPhone Safari derives a min WIDTH from the
//    ratio (304 x 16/9 = 540px) and the card ran off a phone's right edge.
//    Chromium does not do this, so no e2e run can catch it; this can.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
let passed = 0;
const check = (name, fn) => { fn(); passed++; console.log(`  ✓ ${name}`); };

const ruleBody = (css, selector) => {
  const i = css.indexOf(`${selector} {`);
  assert.ok(i >= 0, `rule ${selector} not found`);
  return css.slice(i, css.indexOf('}', i));
};

const base = read('src/styles/global-base.css');
check('the motto tokens are defined once, in global-base.css', () => {
  for (const t of ['--motto-font:', '--motto-size:', '--motto-weight:', '--motto-tracking:', '--motto-leading:']) {
    assert.equal(base.split(t).length - 1, 1, `${t} defined exactly once`);
  }
});

const MOTTOS = [
  ['src/pages/about.astro', '.about-motto'],
  ['src/styles/modules/home.css', '.home-v4 .ihq-motto'],
  ['src/styles/links.css', '.links-motto'],
  ['src/styles/modules/footer-brand.css', '.footer-motto'],
];
for (const [file, sel] of MOTTOS) {
  check(`${sel} (${file}) reads the motto tokens`, () => {
    const css = read(file);
    const body = ruleBody(css, sel);
    for (const v of ['--motto-font', '--motto-size', '--motto-weight', '--motto-tracking', '--motto-leading']) {
      assert.match(body, new RegExp(`var\\(${v}\\)`), `${sel} uses ${v}`);
    }
    assert.doesNotMatch(body, /\bfont:\s/, `${sel} has no font shorthand`);
    // No later override anywhere in the file may resize it.
    const later = [...css.matchAll(new RegExp(`${sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\{([^}]*)\\}`, 'g'))].map((m) => m[1]);
    for (const b of later) {
      if (/font-size\s*:/.test(b)) assert.match(b, /font-size:\s*var\(--motto-size\)/, `${sel} is never resized`);
    }
  });
}

check('every page with the motto markup styles it through a checked rule', () => {
  const pages = {
    'src/components/home/InsideHQ.astro': 'ihq-motto',
    'src/pages/about.astro': 'about-motto',
    'src/pages/links.astro': 'links-motto',
    'src/components/Footer.astro': 'footer-motto',
  };
  for (const [file, cls] of Object.entries(pages)) {
    assert.match(read(file), new RegExp(`class="${cls}"`), `${file} renders .${cls}`);
  }
});

const spot = read('src/components/HomeSpotlightBar.astro');
check('the compact spotlight has an explicit width (no Safari width from aspect-ratio)', () => {
  const body = ruleBody(spot, '.spotlight--compact');
  assert.match(body, /width:\s*100%/);
  assert.match(body, /max-width:\s*100%/);
  assert.match(body, /min-width:\s*0/);
});
check('below 480px the compact card drops aspect-ratio (min-height decides)', () => {
  const m = spot.match(/@media \(max-width: 479px\) \{\s*\.spotlight--compact \{([^}]*)\}/);
  assert.ok(m, 'narrow compact rule found');
  assert.match(m[1], /aspect-ratio:\s*auto/);
});

console.log(`brand-motto: ${passed} checks passed`);
