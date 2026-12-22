/**
 * Real-browser regression suite for /newsletter (NEWSLETTER-001..005).
 *
 * Covers:
 *   NEWSLETTER-001: Approved YouTube heading typography, no visible Follow the HQ header, sr-only h1.
 *   NEWSLETTER-002: No false interview claims.
 *   NEWSLETTER-003: Original left-aligned THE HQ DISPATCH email signup & Privacy Policy nowrap.
 *   NEWSLETTER-004: Zero navbar overlap on fresh load, after scroll & return, and after ClientRouter nav.
 *   NEWSLETTER-005: No mobile horizontal overflow or text clipping at 390x844 and 360x800.
 */
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { launchTestBrowser } from './e2e-browser.mjs';

const DIST = path.resolve('dist/client');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.jpg': 'image/jpeg',
  '.woff2': 'font/woff2',
  '.json': 'application/json',
  '.ico': 'image/x-icon',
};

function startDistServer() {
  if (!fs.existsSync(DIST)) {
    throw new Error(`Missing built site at ${DIST}. Run "npm run build" first.`);
  }
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
      let filePath = path.join(DIST, urlPath);
      if (fs.existsSync(filePath) && fs.statSync(filePath).isDirectory()) {
        filePath = path.join(filePath, 'index.html');
      } else if (!path.extname(filePath) && fs.existsSync(path.join(filePath, 'index.html'))) {
        filePath = path.join(filePath, 'index.html');
      } else if (!path.extname(filePath) && fs.existsSync(filePath + '.html')) {
        filePath = filePath + '.html';
      }
      if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
        res.statusCode = 404;
        res.end('Not found');
        return;
      }
      const ext = path.extname(filePath).toLowerCase();
      res.setHeader('Content-Type', MIME[ext] || 'application/octet-stream');
      fs.createReadStream(filePath).pipe(res);
    });
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolve({ server, base: `http://127.0.0.1:${port}` });
    });
  });
}

const ownServer = process.env.BASE_URL ? null : await startDistServer();
const BASE = process.env.BASE_URL || ownServer.base;
const browser = await launchTestBrowser();

try {
  const page = await browser.newPage();
  const pageErrors = [];
  page.on('pageerror', (err) => pageErrors.push(err.message));

  await page.setViewport({ width: 1363, height: 900 });
  await page.goto(BASE + '/newsletter', { waitUntil: 'networkidle0' });
  await new Promise((r) => setTimeout(r, 200));

  // ── NEWSLETTER-001: Approved YouTube typography, no visible Follow the HQ, sr-only h1 ──
  const headingInfo = await page.evaluate(() => {
    const h1s = [...document.querySelectorAll('h1')];
    const h2 = document.getElementById('follow-youtube-heading');
    const kicker = h2?.querySelector('.page-title-kicker');
    const primary = h2?.querySelector('.word-unconventional');
    const secondary = h2?.querySelector('.page-title-secondary');
    const bodyText = document.body.innerText;
    return {
      h1Count: h1s.length,
      h1Text: h1s[0]?.textContent?.trim(),
      h1SrOnly: h1s[0]?.classList.contains('sr-only') || false,
      hasFollowTheHq: /follow the hq/i.test(bodyText),
      kickerText: kicker?.textContent?.trim() || '',
      primaryText: primary?.textContent?.trim() || '',
      secondaryText: secondary?.textContent?.trim() || '',
      primaryColor: primary ? getComputedStyle(primary).color : '',
      secondaryColor: secondary ? getComputedStyle(secondary).color : '',
    };
  });
  assert.equal(headingInfo.h1Count, 1, 'NEWSLETTER-001: exactly one h1');
  assert.equal(headingInfo.h1SrOnly, true, 'NEWSLETTER-001: h1 must be sr-only');
  assert.equal(headingInfo.h1Text, 'Subscribe to BE Unconventional HQ', 'NEWSLETTER-001: h1 text');
  assert.equal(headingInfo.hasFollowTheHq, false, 'NEWSLETTER-001: no visible FOLLOW THE HQ header');
  assert.match(headingInfo.kickerText, /^youtube$/i, `NEWSLETTER-001: YOUTUBE eyebrow visible, got "${headingInfo.kickerText}"`);
  assert.match(headingInfo.primaryText, /^subscribe$/i, `NEWSLETTER-001: primary Subscribe, got "${headingInfo.primaryText}"`);
  assert.match(headingInfo.secondaryText, /^to the channel$/i, `NEWSLETTER-001: secondary To the Channel, got "${headingInfo.secondaryText}"`);
  assert.match(headingInfo.primaryColor, /^rgb\((240, 240, 240|255, 255, 255)\)$/, `NEWSLETTER-001: SUBSCRIBE must be white (--color-white), got ${headingInfo.primaryColor}`);
  assert.match(headingInfo.secondaryColor, /^rgb\((239, 68, 68|230, 0, 0|204, 0, 0)\)$/, `NEWSLETTER-001: TO THE CHANNEL must be red, got ${headingInfo.secondaryColor}`);
  console.log('✓ NEWSLETTER-001: YouTube heading typography & sr-only h1 verified');

  // ── NEWSLETTER-002: No false interview claims ──
  const subText = await page.$eval('.follow-yt-sub', (el) => el.textContent.trim());
  const fullText = await page.evaluate(() => document.body.innerText);
  assert.doesNotMatch(fullText, /\binterviews?\b/i, 'NEWSLETTER-002: no interview claims on /newsletter');
  assert.equal(
    subText,
    'Watch our film and TV reviews, gaming commentary, premiere reactions and on-location event coverage.',
    'NEWSLETTER-002: locked YouTube description copy',
  );
  console.log('✓ NEWSLETTER-002: no false interview claims');

  // ── NEWSLETTER-003: Original left-aligned THE HQ DISPATCH email signup ──
  const dispatch = await page.evaluate(() => {
    const section = document.querySelector('.follow-dispatch');
    const label = document.getElementById('follow-dispatch-heading');
    const form = document.getElementById('newsletter-form');
    const input = document.getElementById('newsletter-email');
    const privacyLink = document.querySelector('.newsletter-fineprint a');
    const pageWrap = document.querySelector('.prefs-page');
    return {
      labelText: label?.textContent?.trim(),
      hasForm: !!form,
      hasInput: !!input,
      hasAccordion: !!document.getElementById('prefs-existing'),
      textAlign: getComputedStyle(pageWrap).textAlign,
      sectionAlign: getComputedStyle(section).textAlign,
      privacyLines: privacyLink ? privacyLink.getClientRects().length : 0,
      hasCardWrapper: !!document.querySelector('.follow-dispatch-card'),
    };
  });
  assert.equal(dispatch.labelText?.toUpperCase(), 'THE HQ DISPATCH', 'NEWSLETTER-003: dispatch label');
  assert.equal(dispatch.hasForm, true, 'NEWSLETTER-003: newsletter form present');
  assert.equal(dispatch.hasInput, true, 'NEWSLETTER-003: email input present');
  assert.equal(dispatch.hasAccordion, true, 'NEWSLETTER-003: preferences accordion present');
  assert.equal(dispatch.textAlign, 'left', 'NEWSLETTER-003: original left-aligned signup preserved');
  assert.equal(dispatch.hasCardWrapper, false, 'NEWSLETTER-003: no card wrapper on dispatch section');
  assert.equal(dispatch.privacyLines, 1, 'NEWSLETTER-003: Privacy Policy link stays on one line');
  console.log('✓ NEWSLETTER-003: original left-aligned THE HQ DISPATCH signup preserved');

  // ── NEWSLETTER-004: Zero navbar overlap (fresh, after scroll, after ClientRouter nav) ──
  for (const width of [1363, 1440]) {
    await page.setViewport({ width, height: 900 });
    await page.goto(BASE + '/newsletter', { waitUntil: 'networkidle0' });
    await new Promise((r) => setTimeout(r, 200));
    const fresh = await page.evaluate(() => ({
      navBottom: Math.round(document.getElementById('navbar').getBoundingClientRect().bottom),
      cardTop: Math.round(document.querySelector('.follow-yt-card').getBoundingClientRect().top),
      navH: parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--nav-h')),
    }));
    assert.ok(fresh.cardTop >= fresh.navBottom + 20, `NEWSLETTER-004 ${width}px fresh overlap: card=${fresh.cardTop}, nav=${fresh.navBottom}`);

    await page.evaluate(() => window.scrollTo({ top: 500, behavior: 'instant' }));
    await new Promise((r) => setTimeout(r, 250));
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
    await new Promise((r) => setTimeout(r, 280));
    const returned = await page.evaluate(() => ({
      navBottom: Math.round(document.getElementById('navbar').getBoundingClientRect().bottom),
      cardTop: Math.round(document.querySelector('.follow-yt-card').getBoundingClientRect().top),
      navH: parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--nav-h')),
    }));
    assert.equal(returned.navH, 117, `NEWSLETTER-004 ${width}px returned --nav-h`);
    assert.equal(returned.cardTop, fresh.cardTop, `NEWSLETTER-004 ${width}px returned cardTop shifted`);

    // Navigate from scrolled /feed via ClientRouter
    await page.goto(BASE + '/feed', { waitUntil: 'networkidle0' });
    await page.evaluate(() => window.scrollTo({ top: 600, behavior: 'instant' }));
    await new Promise((r) => setTimeout(r, 250));
    await page.click('#navbar .nav-subscribe-btn');
    await page.waitForFunction(() => location.pathname.startsWith('/newsletter'), { timeout: 10000 });
    await new Promise((r) => setTimeout(r, 280));
    const afterClientNav = await page.evaluate(() => ({
      navBottom: Math.round(document.getElementById('navbar').getBoundingClientRect().bottom),
      cardTop: Math.round(document.querySelector('.follow-yt-card').getBoundingClientRect().top),
      navH: parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--nav-h')),
    }));
    assert.equal(afterClientNav.navH, 117, `NEWSLETTER-004 ${width}px ClientRouter --nav-h`);
    assert.ok(afterClientNav.cardTop >= afterClientNav.navBottom + 20, `NEWSLETTER-004 ${width}px ClientRouter overlap`);
  }
  console.log('✓ NEWSLETTER-004: zero navbar overlap at 1363px & 1440px');

  // ── NEWSLETTER-005: No mobile horizontal overflow or text clipping ──
  for (const vp of [{ width: 390, height: 844 }, { width: 360, height: 800 }]) {
    await page.setViewport(vp);
    await page.goto(BASE + '/newsletter', { waitUntil: 'networkidle0' });
    await new Promise((r) => setTimeout(r, 200));
    const mobile = await page.evaluate(() => {
      const nav = document.getElementById('navbar');
      const card = document.querySelector('.follow-yt-card');
      const cta = document.querySelector('.follow-yt-cta');
      const privacy = document.querySelector('.newsletter-fineprint a');
      const vw = document.documentElement.clientWidth;
      return {
        vw,
        scrollWidth: document.documentElement.scrollWidth,
        navBottom: Math.round(nav.getBoundingClientRect().bottom),
        cardTop: Math.round(card.getBoundingClientRect().top),
        cardRight: Math.round(card.getBoundingClientRect().right),
        ctaRight: Math.round(cta.getBoundingClientRect().right),
        privacyLines: privacy ? privacy.getClientRects().length : 0,
      };
    });
    assert.ok(mobile.scrollWidth <= mobile.vw + 1, `NEWSLETTER-005 ${vp.width}px horizontal overflow (${mobile.scrollWidth} > ${mobile.vw})`);
    assert.ok(mobile.cardTop >= mobile.navBottom + 10, `NEWSLETTER-005 ${vp.width}px mobile navbar overlap`);
    assert.ok(mobile.cardRight <= mobile.vw + 1, `NEWSLETTER-005 ${vp.width}px YouTube card overflows`);
    assert.ok(mobile.ctaRight <= mobile.vw + 1, `NEWSLETTER-005 ${vp.width}px Subscribe CTA overflows`);
    assert.equal(mobile.privacyLines, 1, `NEWSLETTER-005 ${vp.width}px Privacy Policy wraps`);
  }
  console.log('✓ NEWSLETTER-005: zero mobile overflow or clipping at 390px & 360px');

  assert.equal(pageErrors.length, 0, `Unexpected page errors: ${pageErrors.join(' | ')}`);
  console.log('\n✅ All NEWSLETTER-001..005 browser regression checks passed.');
} finally {
  await browser.close();
  if (ownServer) ownServer.server.close();
}
