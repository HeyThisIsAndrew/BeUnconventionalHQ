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

/*
  2026-12-22: the container waits for the visitor. Its tags cost 250-400ms of
  main thread on desktop, so it loads on the first real action or 12 seconds
  after window.load. RUN the shipped script rather than read it.
*/
function bootLayoutScript({ alreadyLoaded = false } = {}) {
  const source = read('src/layouts/Layout.astro');
  const body = source.match(/<script is:inline data-gtm-id=\{gtmId\}>([\s\S]*?)<\/script>/)?.[1];
  assert.ok(body, 'the GTM script is not where this test looks for it');
  const listeners = [];
  const timers = [];
  const idle = [];
  const log = [];
  const win = {
    dataLayer: { push: (e) => log.push(e.event) },
    location: { href: 'https://x/', pathname: '/', hostname: 'beunconventionalhq.com' },
    addEventListener: (type, fn, options) => listeners.push({ type, fn, options }),
    removeEventListener: (type, fn, options) => {
      const i = listeners.findIndex((l) => l.type === type && l.fn === fn && Boolean(l.options?.capture) === Boolean(options?.capture));
      if (i > -1) listeners.splice(i, 1);
    },
    requestIdleCallback: (fn, options) => idle.push({ fn, options }),
  };
  const doc = {
    currentScript: { getAttribute: () => 'GTM-TEST' },
    addEventListener: () => {},
    querySelector: () => (alreadyLoaded ? {} : null),
    createElement: () => ({}),
    head: { appendChild: (tag) => log.push(tag.src) },
  };
  new Function('window', 'document', 'location', 'requestIdleCallback', 'setTimeout', 'clearTimeout', body)(
    win, doc, win.location, win.requestIdleCallback,
    (fn, ms) => timers.push({ fn, ms }),
    (id) => { if (timers[id - 1]) timers[id - 1].cleared = true; },
  );
  const fire = (type) => listeners.filter((l) => l.type === type).forEach((l) => l.fn({ type }));
  const flushIdle = () => idle.splice(0).forEach((i) => i.fn());
  return { listeners, timers, idle, log, fire, flushIdle };
}
const SRC = '/nlsh/gtm.js?id=GTM-TEST';
const WAKE = ['pointermove', 'pointerdown', 'touchstart', 'wheel', 'keydown'];

check('window.load pushes gtm.start and loads nothing', () => {
  const t = bootLayoutScript();
  assert.deepEqual(t.log, [], 'nothing before window.load');
  t.fire('load');
  t.flushIdle();
  assert.deepEqual(t.log, ['gtm.js'], 'gtm.start goes out on load, and the container does not');
  const waiting = t.listeners.filter((l) => l.type !== 'load');
  assert.deepEqual(waiting.map((l) => l.type).sort(), [...WAKE].sort(), 'never `scroll`: the page can fire that by itself');
  assert.ok(waiting.every((l) => l.options?.passive === true), 'every listener is passive');
});

check('each first action loads the container once, in idle time, after gtm.start', () => {
  for (const type of WAKE) {
    const t = bootLayoutScript();
    t.fire('load');
    t.fire(type);
    assert.deepEqual(t.log, ['gtm.js'], `${type}: the load must not run inside the visitor's own tap`);
    assert.equal(t.idle[0].options.timeout, 1000);
    t.flushIdle();
    assert.deepEqual(t.log, ['gtm.js', SRC], type);
    assert.deepEqual(t.listeners.filter((l) => l.type !== 'load'), [], `${type}: every listener is removed`);
    assert.ok(t.timers[0].cleared, 'the fallback is cancelled');
    for (const again of WAKE) t.fire(again);
    t.timers[0].fn();
    t.flushIdle();
    assert.equal(t.log.filter((e) => e === SRC).length, 1, 'never a second copy');
  }
});

check('with no action at all the container loads 12 seconds after window.load', () => {
  const t = bootLayoutScript();
  t.fire('load');
  assert.equal(t.timers.length, 1);
  assert.equal(t.timers[0].ms, 12000);
  t.timers[0].fn();
  t.flushIdle();
  assert.deepEqual(t.log, ['gtm.js', SRC]);
  assert.deepEqual(t.listeners.filter((l) => l.type !== 'load'), []);
});

check('a container already on the page is never loaded again', () => {
  const t = bootLayoutScript({ alreadyLoaded: true });
  t.fire('load');
  t.fire('pointerdown');
  t.flushIdle();
  assert.deepEqual(t.log, ['gtm.js']);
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
  for (const rel of ['src/pages/media-kit.astro', 'src/pages/press/kit.astro']) {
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
