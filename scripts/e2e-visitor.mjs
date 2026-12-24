/*
  A VISITOR THE CONSENT AND ACCESSIBILITY SUITES SHARE.

  ─── NOTHING REAL IS CONTACTED ────────────────────────────────────────────
  Every request that leaves localhost is answered here, and the browser cannot
  resolve any other host (--host-resolver-rules), so a request this file misses
  dies instead of reaching Google. The Tag Manager stand-in sets the same
  cookies, brings in a pixel, and reports each page_view, so a page counted
  twice shows up as two.

  ─── WHY THE PAGE'S TRACKER LIST IS SWAPPED IN ────────────────────────────
  CI builds with PUBLIC_DISABLE_ANALYTICS=true, which empties the list, so the
  bar would never show. The served HTML gets the REAL list from
  src/data/trackers.ts put back on its way to the browser. A build made with
  analytics on already carries it and is left alone.
*/
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launchTestBrowser } from './e2e-browser.mjs';
import { startPreviewServer } from './e2e-server.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist/client');
export const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const container = fs.readFileSync(path.join(ROOT, 'wrangler.jsonc'), 'utf8').match(/"PUBLIC_GTM_ID":\s*"([^"]+)"/)[1];
const { TRACKERS } = await import(`data:text/javascript,${encodeURIComponent(
  stripTypeScriptTypes(fs.readFileSync(path.join(ROOT, 'src/data/trackers.ts'), 'utf8'))
    .replace(/import\.meta\.env\.PUBLIC_DISABLE_ANALYTICS/g, "'false'")
    .replace(/import\.meta\.env\.PUBLIC_GTM_ID/g, JSON.stringify(container)),
)}`);
assert.equal(TRACKERS.length, 1, 'the list has changed: teach this file about the new tracker');
const LIST = JSON.stringify(TRACKERS).replace(/&/g, '&amp;').replace(/"/g, '&quot;');

const GTM = `(() => {
  document.cookie = '_ga=1; path=/'; document.cookie = '_ga_X=1; path=/'; document.cookie = '_fbp=1; path=/';
  localStorage.setItem('_ga_store', '1');
  (window.google_tag_manager ||= {})['${container}'] = {};
  const pixel = document.createElement('script'); pixel.src = 'https://connect.facebook.net/en_US/fbevents.js'; document.head.append(pixel);
  const hit = (item) => { if (item.event === 'page_view') fetch('https://www.google-analytics.com/g/collect?p=' + encodeURIComponent(item.page_path), { mode: 'no-cors' }); };
  window.dataLayer.forEach(hit);
  const push = window.dataLayer.push; window.dataLayer.push = (...items) => { items.forEach(hit); return push.apply(window.dataLayer, items); };
  addEventListener('pagehide', () => navigator.sendBeacon('https://www.google-analytics.com/g/collect?p=leaving'));
})();`;
/* YouTube's embed, as far as the site can tell: it answers the handshake with
   onReady and playVideo with PLAYING (src/lib/youtube-start.ts). */
const PLAYER = `<!doctype html><title>player</title><script>
  addEventListener('message', (e) => {
    let m; try { m = JSON.parse(e.data); } catch { return; }
    const say = (o) => e.source.postMessage(JSON.stringify(o), '*');
    if (m.event === 'listening') say({ event: 'onReady', id: 1 });
    if (m.func === 'playVideo') say({ event: 'onStateChange', info: 1, id: 1 });
  });
</script>`;
const PIXEL = '<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="900"/>';

const isYouTube = (host) => /(^|\.)(youtube(-nocookie)?\.com|googlevideo\.com|doubleclick\.net)$/.test(host);
export const LOADED = ['/en_US/fbevents.js', '/gtm.js'];
export const VIEWS = { phone: { width: 390, height: 844, isMobile: true, hasTouch: true }, desktop: { width: 1366, height: 900 }, narrow: { width: 320, height: 640, isMobile: true, hasTouch: true } };

export const first = (dir) => fs.readdirSync(path.join(DIST, dir), { withFileTypes: true })
  .find((d) => d.isDirectory() && !/^\d+$/.test(d.name) && fs.existsSync(path.join(DIST, dir, d.name, 'index.html')))?.name;
/* One of every kind of page the site builds. */
export const PAGES = [
  '/', '/about', '/intel', `/intel/${first('intel')}`, '/events', '/events/avengers-doomsday-premiere', '/events/sdcc-2026',
  '/featured', '/featured/marvel-comics', '/feed', `/category/${first('category')}`, `/videos/${first('videos')}`,
  '/fyc', '/fyc/oscars-2026', '/titles', `/titles/${first('titles')}`, '/newsletter', '/links', '/privacy', '/accessibility', '/ethics', '/author/andrew-baxter', '/404', '/media-kit', '/press/kit',
];

/* E2E_BASE points both suites at a server that is already running. */
const { base, stop } = process.env.E2E_BASE
  ? { base: process.env.E2E_BASE, stop: () => {} }
  : await startPreviewServer();
const origin = new URL(base).origin;
const browser = await launchTestBrowser({
  args: ['--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE localhost', '--disable-features=IsolateOrigins,site-per-process', '--disable-site-isolation-trials'],
});

/** A new visitor: empty storage, every outside request answered and written down. */
export async function visitor({ view = 'desktop', gpc = false, reduce = false, saveData = false, slow = false } = {}) {
  const context = await browser.createBrowserContext();
  const page = await context.newPage();
  await page.setViewport(VIEWS[view]);
  if (reduce) await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
  if (gpc) await page.evaluateOnNewDocument(() => Object.defineProperty(Navigator.prototype, 'globalPrivacyControl', { get: () => true }));
  if (saveData) await page.evaluateOnNewDocument(() => Object.defineProperty(Navigator.prototype, 'connection', { get: () => ({ saveData: true }) }));
  /* hits: asked of a tracker. youtube: asked of YouTube. other: any other outside address that is not a picture. */
  const seen = { hits: [], youtube: [], other: [] };
  /* slow: the site's own script files wait until release() is called, as on a bad connection. */
  let release = () => {};
  const scripts = slow ? new Promise((r) => { release = r; }) : null;
  await page.setRequestInterception(true);
  page.on('request', async (request) => {
    const url = new URL(request.url());
    try {
      if (!/^https?:$/.test(url.protocol)) return await request.continue();
      if (url.origin === origin) {
        const html = request.method() === 'GET' && ['document', 'fetch'].includes(request.resourceType()) && !/\.\w+$/.test(url.pathname) && !url.pathname.startsWith('/api/');
        if (!html) {
          if (scripts && url.pathname.endsWith('.js')) await scripts;
          return await request.continue();
        }
        const res = await fetch(url, { headers: { accept: 'text/html' } });
        const headers = Object.fromEntries(res.headers);
        for (const name of ['content-encoding', 'content-length', 'transfer-encoding', 'connection', 'keep-alive', 'strict-transport-security']) delete headers[name];
        /* The kits and pages keep the site's real policy, minus the line that
           would send this http test server to https. */
        if (headers['content-security-policy']) headers['content-security-policy'] = headers['content-security-policy'].replace('upgrade-insecure-requests; ', '');
        const body = (await res.text()).replace('data-trackers="[]"', `data-trackers="${LIST}"`);
        return await request.respond({ status: res.status, headers, body });
      }
      const respond = (contentType, body) => request.respond({ status: 200, contentType, headers: { 'access-control-allow-origin': '*' }, body });
      if (TRACKERS.some((t) => t.hosts.includes(url.hostname)) || /google-analytics|googletagmanager|facebook|tiktok|clarity|cloudflareinsights/.test(url.hostname)) {
        seen.hits.push(url.pathname === '/g/collect' ? `page_view ${url.searchParams.get('p')}` : url.pathname);
        return await respond('text/javascript', url.pathname === '/gtm.js' ? GTM : '');
      }
      if (isYouTube(url.hostname)) {
        seen.youtube.push(url.pathname);
        return url.pathname.startsWith('/embed/') ? await respond('text/html', PLAYER) : await respond('text/javascript', '');
      }
      if (request.resourceType() === 'image') return await respond('image/svg+xml', PIXEL);
      seen.other.push(url.href);
      return await request.abort();
    } catch { /* the page moved on while this was being answered */ }
  });
  const go = async (to) => {
    await page.goto(`${base}${to}`, { waitUntil: 'load', timeout: 45_000 });
    await settle();
  };
  /* The loader waits for an idle moment, so give the page room to misbehave. */
  const settle = (ms = 1400) => wait(ms);
  const bar = () => page.$eval('[data-consent]', (el) => ({ shown: !el.hidden && el.getBoundingClientRect().height > 0, text: el.querySelector('[data-consent-text]').textContent }));
  const press = async (selector) => {
    const el = await page.waitForSelector(selector, { visible: true, timeout: 5000 });
    await el.evaluate((n) => n.scrollIntoView({ block: 'center', behavior: 'instant' }));
    await el.click();
  };
  const left = async () => [
    ...(await context.cookies()).map((c) => c.name),
    ...await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('_ga'))),
  ];
  return {
    page, seen, go, settle, bar, press, left, release, base,
    answer: (a) => press(`[data-consent-answer="${a}"]`),
    clear: () => { for (const list of Object.values(seen)) list.length = 0; },
    close: () => context.close(),
  };
}
export async function until(what, fn, ms = 6000) {
  const end = Date.now() + ms;
  let value;
  while (Date.now() < end) { value = await fn(); if (value) return value; await wait(100); }
  throw new Error(`waited ${ms}ms for ${what}`);
}
export const views = (v) => v.seen.hits.filter((h) => h.startsWith('page_view'));

let failures = 0;
/** One check with a visitor of its own. */
export async function check(name, options, fn) {
  const v = await visitor(options);
  try { await fn(v); console.log(`  ✓ ${name}`); }
  catch (error) { failures += 1; console.error(`  ✗ ${name}\n      ${error.message}`); }
  finally { await v.close().catch(() => {}); }
}
/** Run a suite, then always take the browser and the server down. */
export async function suite(run) {
  try { await run(); }
  catch (error) { failures += 1; console.error(error); }
  finally {
    await browser.close();
    stop();
  }
  console[failures ? 'error' : 'log'](failures ? `\n${failures} check(s) failed` : '\nall checks passed');
  process.exit(failures ? 1 : 0);
}
