/*
  Google Tag Manager is loaded ONCE, and only after the visitor taps Accept.

  ─── 2026-12-24: NOTHING TRACKS BEFORE A YES ──────────────────────────────
  Layout.astro used to load the container on the visitor's first tap, scroll
  or key, or 12 seconds after load, and carried a <noscript> frame as well.
  Both are gone. The one loader is now src/consent/consent.ts, started by the
  cookie bar (src/consent/CookieConsent.astro) and by nothing else. Before a
  yes there is no script, no frame, no start event and no dataLayer on the
  page: this is NOT Google's "consent mode", which loads Google first.

  ─── THE OLDER BUGS THIS STILL GUARDS ─────────────────────────────────────
  Cloudflare's Google tag gateway served the container first party from /nlsh
  and also injected it into every page, so on 2026-12-24 the live site tracked
  people who had said No thanks. The gateway is off, and the container comes
  from Google. Layout once loaded a
  second copy through Partytown: TikTok logged "Duplicate Pixel ID", and the
  Partytown copy came through /api/proxy, which served a container Google had
  already replaced. And without the gtm.js start event, sent BEFORE the
  container, GA4 never loads at all.

  So, pinned here:
    1. No page or component loads Tag Manager. Only consent.ts does.
    2. It starts on Accept, and on nothing else.
    3. The start event goes first, a second copy is refused, and each page
       is counted once.
    4. Partytown is gone, and /api/proxy does not relay tag scripts.
*/
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

/** Source with comments stripped, so prose about a pattern never trips a check. */
const code = (s) =>
  s
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '');

let failures = 0;
async function check(name, fn) {
  try { await fn(); console.log(`  ✓ ${name}`); }
  catch (error) { failures += 1; console.error(`  ✗ ${name}\n      ${error.message}`); }
}

const layout = code(read('src/layouts/Layout.astro'));
const standalone = code(read('src/components/analytics/GtmStandalone.astro'));
const config = code(read('astro.config.mjs'));
const pkg = JSON.parse(read('package.json'));
const proxy = code(read('src/pages/api/proxy.js'));

const walk = (dir) =>
  fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true }).flatMap((d) =>
    d.isDirectory() ? walk(path.join(dir, d.name)) : /\.(astro|ts|tsx|js|mjs)$/.test(d.name) ? [path.join(dir, d.name)] : [],
  ).map((rel) => rel.split(path.sep).join('/'));

console.log('\nTag Manager: one loader, after Accept only');

await check('Layout and the standalone documents load nothing themselves', () => {
  for (const [name, src] of [['Layout.astro', layout], ['GtmStandalone.astro', standalone]]) {
    for (const trace of ['gtm.js', 'gtm.start', 'ns.html', 'googletagmanager.com', 'gtag/js', 'dataLayer']) {
      assert.ok(!src.includes(trace), `${name} contains "${trace}": only the cookie bar may load Tag Manager`);
    }
  }
});

await check('no other file in src loads a tracker or sends the start event', () => {
  const traces = /gtm\.js\?id=|gtm\.start|ns\.html|gtag\/js|fbevents\.js|analytics\.tiktok\.com\/i18n|clarity\.ms\/tag|adsbygoogle\.js/;
  const loaders = walk('src').filter((rel) => traces.test(code(read(rel))));
  assert.deepEqual(loaders, ['src/consent/consent.ts'], 'exactly one file may load trackers');
});

await check('the cookie bar is on every page once, inside the wrapper that goes inert', () => {
  assert.equal((layout.match(/<CookieConsent trackers=\{TRACKERS\} \/>/g) ?? []).length, 1);
  const at = layout.indexOf('<CookieConsent');
  assert.ok(at > layout.indexOf('id="app-wrapper"') && at < layout.indexOf('<Navbar />'), 'first inside #app-wrapper, before the navbar');
  assert.equal((standalone.match(/<CookieConsent trackers=\{TRACKERS\} \/>/g) ?? []).length, 1);
  for (const rel of ['src/pages/media-kit.astro', 'src/pages/press/kit.astro']) {
    const page = read(rel);
    assert.ok(!/import Layout\b/.test(page), `${rel} renders Layout now: drop GtmStandalone, Layout already has the bar`);
    assert.equal((page.match(/<GtmStandalone\b[^>]*>/g) ?? []).length, 1, `${rel}: the bar once`);
    assert.ok(page.indexOf('<GtmStandalone />') > page.indexOf('<body'), `${rel}: the bar is content, so it belongs in <body>`);
  }
});

await check('the tracker list keeps the container id, the kill switch, and never the tag gateway', () => {
  const list = code(read('src/data/trackers.ts'));
  assert.match(list, /PUBLIC_DISABLE_ANALYTICS === 'true'/);
  assert.match(list, /import\.meta\.env\.PUBLIC_GTM_ID/);
  assert.ok(!/nlsh|firstParty/.test(list), 'the gateway injects the container before an answer, so nothing may depend on it');
});

/*
  The loader itself is RUN, not read. Everything it touches is a stand-in, and
  `log` is what a visitor's browser would have done, in order.
*/
let copies = 0;
async function boot({ saved = null, gpc = false, script = false, registered = false, host = 'beunconventionalhq.com', router = true } = {}) {
  const log = [];
  const idle = [];
  const timers = [];
  const on = { window: {}, document: {} };
  const listen = (where) => (type, fn) => (on[where][type] ||= []).push(fn);
  const node = () => ({ hidden: true, dataset: {}, style: { setProperty() {}, removeProperty() {} }, setAttribute() {}, focus() {}, contains: () => false, textContent: '' });
  const parts = {};
  const bar = {
    ...node(),
    dataset: { trackers: JSON.stringify([{ id: 'gtm', name: 'GTM', purpose: '', load: { kind: 'gtm', container: 'GTM-TEST' }, hosts: [], cookies: ['_ga'], storage: [] }]) },
    querySelectorAll: () => [node(), node()],
    querySelector: (s) => (parts[s] ||= node()),
    getBoundingClientRect: () => ({ height: 80 }),
  };
  const store = new Map(saved ? [['cookie-choice', saved]] : []);
  const location = { hostname: host, href: `https://${host}/`, pathname: '/', reload: () => log.push('reload') };
  const document = {
    title: 'Page', readyState: 'complete', cookie: '', scripts: [], activeElement: null,
    documentElement: node(),
    addEventListener: listen('document'),
    querySelector: (s) => {
      if (s === '[data-consent]') return bar;
      if (s.startsWith('meta[name="astro-view')) return router ? {} : null;
      if (s.startsWith('script[src*="gtm.js?id=')) return script ? {} : null;
      return null;
    },
    createElement: () => ({}),
    head: { appendChild: (tag) => log.push(tag.src), append: () => log.push('wall') },
  };
  const window = {
    addEventListener: listen('window'),
    requestIdleCallback: (fn) => idle.push(fn),
    localStorage: {}, sessionStorage: {},
  };
  if (registered) window.google_tag_manager = { 'GTM-TEST': {} };
  /* Any push is written down, whoever makes the array. */
  let layer;
  Object.defineProperty(window, 'dataLayer', {
    configurable: true,
    get: () => layer,
    set: (value) => { layer = value; layer.push = (item) => { log.push(item.event); return Array.prototype.push.call(layer, item); }; },
  });
  class ElementStandIn {}
  const globals = {
    window, document, location,
    navigator: { globalPrivacyControl: gpc },
    localStorage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) },
    requestIdleCallback: window.requestIdleCallback,
    ResizeObserver: class { observe() {} disconnect() {} },
    Element: ElementStandIn,
    setTimeout: (fn) => timers.push(fn),
  };
  const before = Object.fromEntries(Object.keys(globals).map((k) => [k, Object.getOwnPropertyDescriptor(globalThis, k)]));
  /* Imported BEFORE the stand-ins go in, so Node's own loader never sees them. */
  const mod = await import(`../src/consent/consent.ts?copy=${++copies}`);
  const inPage = (fn) => {
    for (const [k, value] of Object.entries(globals)) Object.defineProperty(globalThis, k, { value, configurable: true, writable: true });
    try { return fn(); }
    finally { for (const [k, d] of Object.entries(before)) { if (d) Object.defineProperty(globalThis, k, d); else delete globalThis[k]; } }
  };
  const settle = () => inPage(() => { for (let i = 0; i < 5; i += 1) { idle.splice(0).forEach((fn) => fn()); timers.splice(0).forEach((fn) => fn()); } });
  const fire = (where, type, event = {}) => inPage(() => (on[where][type] ?? []).forEach((fn) => fn({ type, ...event })));
  const press = (answer) => {
    const target = Object.assign(new ElementStandIn(), { closest: () => ({ dataset: { consentAnswer: answer }, hasAttribute: () => false }) });
    fire('document', 'click', { target });
    settle();
  };
  const show = (pathname = '/') => { location.pathname = pathname; fire('document', 'astro:page-load'); settle(); };
  inPage(() => mod.startConsent());
  settle();
  if (router) show('/');
  return { mod, log, bar, on, press, show, settle, fire, hasLayer: () => layer !== undefined, saved: () => JSON.parse(store.get('cookie-choice') ?? 'null') };
}
const SRC = 'https://www.googletagmanager.com/gtm.js?id=GTM-TEST';
const YES = JSON.stringify({ answer: 'yes', trackers: ['gtm'], until: Date.now() + 1e9 });

await check('before an answer nothing is loaded or queued, whatever the visitor does', async () => {
  const t = await boot();
  for (const where of ['window', 'document']) {
    for (const type of ['load', 'pointermove', 'pointerdown', 'touchstart', 'wheel', 'scroll', 'mousemove']) t.fire(where, type);
  }
  t.fire('document', 'keydown', { key: 'a' });
  t.fire('document', 'click', { target: Object.assign({}, {}) });
  t.settle();
  t.show('/about');
  assert.deepEqual(t.log, []);
  assert.equal(t.hasLayer(), false, 'not even an empty dataLayer');
  assert.equal(t.bar.hidden, false, 'the bar is asking');
  /* The old loader listened for the first tap, move or key anywhere. */
  const heard = [...Object.keys(t.on.window), ...Object.keys(t.on.document)];
  assert.deepEqual(heard.filter((type) => /pointer|touch|wheel|scroll|mouse/.test(type)), [], 'nothing waits for a movement');
});

await check('Accept sends the start event, then loads one container, then counts the page', async () => {
  const t = await boot();
  t.press('yes');
  assert.deepEqual(t.log, ['gtm.js', SRC, 'page_view']);
  assert.equal(t.saved().answer, 'yes');
  t.press('yes');
  assert.equal(t.log.filter((e) => e === SRC).length, 1, 'never a second copy');
});

await check('each page is counted once after a client-side navigation, with no second container', async () => {
  const t = await boot();
  t.press('yes');
  t.show('/about');
  t.show('/intel');
  assert.deepEqual(t.log, ['gtm.js', SRC, 'page_view', 'page_view', 'page_view']);
});

await check('a saved yes loads it on the next visit, and a document without the router counts once', async () => {
  assert.deepEqual((await boot({ saved: YES })).log, ['gtm.js', SRC, 'page_view']);
  assert.deepEqual((await boot({ saved: YES, router: false })).log, ['gtm.js', SRC, 'page_view']);
});

await check('No thanks and Global Privacy Control load nothing, even over a saved yes', async () => {
  const no = await boot();
  no.press('no');
  no.show('/about');
  assert.deepEqual(no.log, []);
  const gpc = await boot({ gpc: true, saved: YES });
  gpc.show('/about');
  assert.deepEqual(gpc.log, []);
  assert.equal(gpc.bar.hidden, true, 'and the bar does not ask');
});

await check('a container already on the page is never loaded again', async () => {
  for (const already of [{ script: true }, { registered: true }]) {
    const t = await boot(already);
    t.press('yes');
    assert.deepEqual(t.log.filter((e) => /gtm\.js/.test(e)), [], JSON.stringify(already));
  }
});

await check('the live site and previews load it from the same place', async () => {
  for (const host of ['beunconventionalhq.com', 'www.beunconventionalhq.com', 'preview.workers.dev']) {
    const t = await boot({ host });
    t.press('yes');
    assert.equal(t.log[1], SRC, host);
  }
});

await check('changing yes to no blocks the page and reloads it', async () => {
  const t = await boot({ saved: YES });
  t.press('no');
  assert.deepEqual(t.log.slice(-2), ['wall', 'reload']);
});

await check('nothing runs through Partytown', () => {
  assert.ok(!/text\/partytown/.test(layout), 'Layout.astro still has a text/partytown script');
  assert.ok(!/partytown/i.test(config), 'astro.config.mjs still configures Partytown');
  const deps = { ...pkg.dependencies, ...pkg.devDependencies };
  assert.ok(!('@astrojs/partytown' in deps), '@astrojs/partytown is still a dependency');
});

await check('/api/proxy does not relay tag scripts', () => {
  for (const host of ['googletagmanager.com', 'google-analytics.com', 'connect.facebook.net', 'analytics.tiktok.com', 'clarity.ms']) {
    assert.ok(!proxy.includes(host), `/api/proxy still allows ${host}`);
  }
});

if (failures) {
  console.error(`\n${failures} check(s) failed`);
  process.exit(1);
}
console.log('\nall checks passed');
