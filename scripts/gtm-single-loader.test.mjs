/*
  Google Tag Manager is loaded ONCE.

  ─── 2026-12-11: THE LOADER CAME BACK INTO THE LAYOUT ─────────────────────
  Cloudflare's Google tag gateway stopped injecting the loader: the live
  homepage carried only the <noscript> iframe, so GTM and GA4 never ran (0
  users). The gateway still SERVES the container at /nlsh/gtm.js. Layout.astro
  now loads it once, from /nlsh on beunconventionalhq.com and from
  googletagmanager.com elsewhere, and skips the load if a copy is already on
  the page. Everything below the original bug report still holds: no
  Partytown, no /api/proxy relay, one start push, page_view per navigation.

  ─── THE BUG THIS GUARDS ──────────────────────────────────────────────────
  Cloudflare's Google tag gateway injects GTM-PDDF3D6K into every production
  HTML response and serves it first-party from /nlsh. Layout.astro ALSO
  loaded the container, through Partytown, so every page ran two copies:
  TikTok logged "Duplicate Pixel ID", and the Partytown copy was fetched via
  /api/proxy, which went on serving a container version Google had already
  replaced. A GA4 measurement-ID fix was published in GTM and Realtime still
  showed zero, because half the site never received it.

  So, pinned here:
    1. Nothing in the layout loads gtm.js or runs Partytown.
    2. The integration is gone from the Astro config and package.json.
    3. /api/proxy no longer relays tag scripts.
    4. The page_view push the GTM container triggers on is still there,
       bound to astro:page-load, which fires on the first load AND after
       every ClientRouter navigation.
*/
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

/** Source with comments stripped, so prose about a pattern never trips a check. */
const code = (s) =>
  s.replace(/\{\/\*[\s\S]*?\*\/\}/g, '').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

let failures = 0;
function check(name, fn) {
  try { fn(); console.log(`  ✓ ${name}`); }
  catch (error) { failures += 1; console.error(`  ✗ ${name}\n      ${error.message}`); }
}

const layout = code(read('src/layouts/Layout.astro'));
const config = code(read('astro.config.mjs'));
const pkg = JSON.parse(read('package.json'));
const proxy = code(read('src/pages/api/proxy.js'));

console.log('\nGTM single loader');

check('the layout loads the container exactly once, first party on production, and never twice', () => {
  const loaders = layout.match(/gtm\.js\?id=/g) ?? [];
  // One selector (the duplicate check) and the two halves of one src.
  assert.equal(loaders.length, 3, `expected the one loader's three gtm.js?id= references, found ${loaders.length}`);
  assert.ok(!/<script[^>]*src=[^>]*gtm\.js/.test(layout), 'no static <script src=gtm.js>: the guarded loader is the only one');
  assert.ok(/'\/nlsh\/gtm\.js\?id='/.test(layout), 'production loads the container first party, from the gateway path /nlsh');
  assert.ok(/'https:\/\/www\.googletagmanager\.com\/gtm\.js\?id='/.test(layout), 'previews load it from googletagmanager.com (no gateway there)');
  assert.ok(/script\[src\*="gtm\.js\?id='/.test(layout) && /window\.google_tag_manager\[gtmId\]/.test(layout) && /if \(loaded\) return;/.test(layout),
    'the loader must skip when a copy is already on the page (the gateway may inject again)');
  const start = layout.indexOf("'gtm.start'");
  const load = layout.indexOf("document.createElement('script')", start);
  assert.ok(start > -1 && load > start, 'the gtm.js start event is pushed BEFORE the container loads, as in Google\'s snippet');
  assert.ok(!/gtag\/js\?id=/.test(layout), 'one install only: GTM. No gtag.js beside it');
  assert.ok(/ns\.html\?id=\$\{gtmId\}/.test(layout), 'the <noscript> iframe stays for no-JS visitors');
});

check('nothing runs through Partytown', () => {
  assert.ok(!/text\/partytown/.test(layout), 'Layout.astro still has a text/partytown script');
  assert.ok(!/partytown/i.test(config), 'astro.config.mjs still configures Partytown');
  const deps = { ...pkg.dependencies, ...pkg.devDependencies };
  assert.ok(!('@astrojs/partytown' in deps), '@astrojs/partytown is still a dependency');
});

check('/api/proxy does not relay tag scripts', () => {
  for (const host of ['googletagmanager.com', 'google-analytics.com', 'connect.facebook.net', 'analytics.tiktok.com', 'clarity.ms']) {
    assert.ok(!proxy.includes(host), `/api/proxy still allows ${host}`);
  }
});

check('the gtm.js start event is pushed exactly once', () => {
  /* Without this push the Google tag never loads and GA4 records nothing,
     while TikTok and Meta look fine. */
  const pushes = layout.match(/'gtm\.start':\s*new Date\(\)\.getTime\(\),\s*event:\s*'gtm\.js'/g) ?? [];
  assert.equal(pushes.length, 1, `expected one gtm.js start push in Layout.astro, found ${pushes.length}`);
  const guard = layout.indexOf("window['setup'] = true");
  assert.ok(guard > -1 && layout.indexOf("'gtm.start'") > guard, 'the start push must sit inside the once-per-session guard');
});

check('page_view is pushed on astro:page-load with path and title', () => {
  const at = layout.indexOf("addEventListener('astro:page-load'");
  assert.ok(at > -1, 'no astro:page-load listener in Layout.astro');
  const body = layout.slice(at, at + 1200);
  for (const key of ["event: 'page_view'", 'page_location:', 'page_path:', 'page_title:']) {
    assert.ok(body.includes(key), `the page_view push is missing ${key}`);
  }
  assert.match(body, /requestIdleCallback\(pushGA,\s*\{\s*timeout:/, 'the idle callback needs a timeout, or a busy page never reports');
});

/*
  The two print documents render no <Layout>, so they got no GTM at all and
  their visits never reached GA4. GtmStandalone.astro is the same guarded
  loader for them; it must never sit on a page that also renders Layout.
*/
const standalone = code(read('src/components/analytics/GtmStandalone.astro'));
check('standalone documents load the same container through the same guard', () => {
  assert.ok(/'\/nlsh\/gtm\.js\?id='/.test(standalone), 'first party from /nlsh on production');
  assert.ok(/'https:\/\/www\.googletagmanager\.com\/gtm\.js\?id='/.test(standalone), 'googletagmanager.com on previews');
  assert.ok(/script\[src\*="gtm\.js\?id='/.test(standalone) && /window\.google_tag_manager\[gtmId\]/.test(standalone), 'it refuses a second copy');
  assert.ok(/import\.meta\.env\.PUBLIC_GTM_ID/.test(standalone) && /PUBLIC_DISABLE_ANALYTICS/.test(standalone), 'same container id and kill switch as Layout');
  assert.equal((standalone.match(/event: 'page_view'/g) ?? []).length, 1, 'exactly one page_view: a standalone document has no astro:page-load');
  assert.equal((standalone.match(/'gtm\.start'/g) ?? []).length, 1, 'exactly one start event');
  assert.ok(!/gtag\/js\?id=/.test(standalone), 'GTM only, no gtag.js');
  for (const rel of ['src/pages/media-kit.astro', 'src/pages/collaborations/press-kit.astro']) {
    const page = read(rel);
    assert.ok(!/import Layout\b/.test(page), `${rel} renders Layout now: drop GtmStandalone, Layout already loads GTM`);
    assert.equal((page.match(/<GtmStandalone \/>/g) ?? []).length, 1, `${rel}: one loader in <head>`);
    assert.equal((page.match(/<GtmStandalone noscript \/>/g) ?? []).length, 1, `${rel}: one noscript fallback in <body>`);
  }
});

if (failures) {
  console.error(`\n${failures} check(s) failed`);
  process.exit(1);
}
console.log('\nall checks passed');
