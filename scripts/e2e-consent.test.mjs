/*
  THE COOKIE BAR, IN A REAL BROWSER, ON REAL PAGES.

  gtm-single-loader.test.mjs runs the loader alone. This opens the built site
  and watches what the BROWSER asks for, because the promise on /privacy is
  about the whole page: nothing tracks before Accept, whichever component would
  have done it.

  The faked trackers, and why the page's own tracker list is swapped in, are in
  e2e-visitor.mjs.
*/
import assert from 'node:assert/strict';
import { LOADED, PAGES, VIEWS, check, first, suite, until, views } from './e2e-visitor.mjs';

await suite(async () => {
  console.log('\nBefore an answer, after No thanks, and with Global Privacy Control:');

  for (const view of ['phone', 'desktop']) {
    await check(`${view}: nothing is contacted before an answer, on any kind of page`, { view }, async (v) => {
      for (const to of PAGES) {
        v.clear();
        await v.go(to);
        assert.ok((await v.bar()).shown, `${to}: the bar is not asking`);
        /* Everything that used to count as "interacted", from top to bottom. */
        await v.page.mouse.move(200, 300);
        await v.page.evaluate(async () => {
          for (let y = 0; y < document.documentElement.scrollHeight; y += innerHeight) {
            scrollTo({ top: y, behavior: 'instant' });
            await new Promise((r) => setTimeout(r, 25));
          }
        });
        await v.page.mouse.click(2, 300);
        await v.page.keyboard.press('Shift');
        await v.settle(500);
        const { hits, youtube, other } = v.seen;
        assert.deepEqual({ to, hits, youtube, other }, { to, hits: [], youtube: [], other: [] });
        assert.equal(await v.page.evaluate(() => 'dataLayer' in window), false, `${to}: a dataLayer exists`);
        assert.deepEqual(await v.left(), [], `${to}: a cookie was set`);
      }
    });
  }

  /* On a slow phone the page shows long before its scripts arrive (2026-12-24). */
  const early = async (v, to) => {
    v.page.goto(new URL(to, v.base).href).catch(() => {});
    await v.page.waitForFunction((path) => location.pathname === path && document.readyState !== 'loading', { timeout: 20_000 }, to);
  };
  await check('the bar is there with the page, before any script file has arrived', { view: 'phone', slow: true }, async (v) => {
    for (const to of ['/', '/privacy', '/media-kit']) {
      await early(v, to);
      const bar = await v.bar();
      assert.ok(bar.shown, `${to}: no bar until the scripts load`);
      assert.match(bar.text, /Nothing is tracked unless you say yes/);
    }
  });
  for (const [said, loads] of [['yes', LOADED], ['no', []]]) {
    await check(`"${said}" tapped before the scripts arrive still counts, once`, { view: 'phone', slow: true }, async (v) => {
      await early(v, '/about');
      await v.answer(said);
      assert.equal((await v.bar()).shown, false, 'the tap did nothing');
      assert.deepEqual(v.seen.hits, []);
      v.release();
      await v.settle(4000);
      assert.equal((await v.bar()).shown, false, 'it asked again');
      assert.deepEqual(v.seen.hits.filter((h) => !h.startsWith('page_view')).sort(), loads);
      assert.equal(views(v).length, loads.length ? 1 : 0);
      await v.go('/privacy');
      assert.equal((await v.bar()).shown, false, 'the answer was not kept');
    });
  }
  await check('it never flashes up for someone who has answered, or whose browser says no', { view: 'phone' }, async (v) => {
    await v.page.evaluateOnNewDocument(() => {
      const look = () => { const b = document.querySelector('[data-consent]'); if (b && !b.hidden) window.flashed = true; };
      new MutationObserver(look).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ['hidden'] });
    });
    await v.go('/about');
    assert.equal(await v.page.evaluate(() => window.flashed), true, 'the watcher is not watching');
    await v.answer('no');
    await v.go('/privacy');
    assert.equal(await v.page.evaluate(() => window.flashed), undefined);
    await v.page.evaluate(() => localStorage.clear());
    await v.page.evaluateOnNewDocument(() => Object.defineProperty(Navigator.prototype, 'globalPrivacyControl', { get: () => true }));
    await v.go('/about');
    assert.equal(await v.page.evaluate(() => window.flashed), undefined, 'Global Privacy Control');
  });

  await check('waiting half a minute is not a yes', {}, async (v) => {
    await v.go('/');
    await v.settle(31_000);
    assert.deepEqual([...v.seen.hits, ...v.seen.youtube], []);
    assert.ok((await v.bar()).shown);
  });

  await check('No thanks: the bar goes, nothing loads, now or on the next pages', {}, async (v) => {
    await v.go('/');
    await v.answer('no');
    assert.equal((await v.bar()).shown, false);
    for (const to of ['/', '/events/avengers-doomsday-premiere', '/featured/marvel-comics', '/media-kit']) {
      await v.go(to);
      assert.equal((await v.bar()).shown, false, to);
    }
    assert.deepEqual([...v.seen.hits, ...v.seen.youtube], []);
    assert.deepEqual(await v.left(), []);
  });

  await check('Global Privacy Control is a no, with no bar', { gpc: true }, async (v) => {
    await v.go('/');
    assert.equal((await v.bar()).shown, false);
    await v.press('footer [data-consent-open]');
    assert.match((await v.bar()).text, /Global Privacy Control/);
    assert.equal(await v.page.$eval('[data-consent-answer="yes"]', (b) => b.hidden), true);
    await v.go('/events/avengers-doomsday-premiere');
    assert.deepEqual([...v.seen.hits, ...v.seen.youtube], []);
  });

  console.log('\nAccept, and changing it:');

  await check('Accept loads Tag Manager once and counts the page once, and each later page once', {}, async (v) => {
    await v.go('/about');
    await v.answer('yes');
    await until('the first page_view', () => views(v).length);
    await v.settle();
    assert.deepEqual([...v.seen.hits].sort(), [...LOADED, 'page_view /about'].sort());
    await v.press('footer a[href="/privacy"]');
    await until('/privacy', () => v.page.url().endsWith('/privacy'));
    await v.settle();
    assert.deepEqual(views(v), ['page_view /about', 'page_view /privacy']);
    assert.equal(v.seen.hits.filter((h) => h === '/gtm.js').length, 1);
    assert.equal(await v.page.$$eval('script[src*="gtm.js?id="]', (s) => s.length) <= 1, true);
  });

  await check('a yes is remembered: no bar on the next visit, one container, one page', {}, async (v) => {
    await v.go('/');
    await v.answer('yes');
    await until('the page_view', () => views(v).length);
    for (const to of ['/intel', '/media-kit', '/press/kit']) {
      await v.page.goto('about:blank');
      v.clear();
      await v.go(to);
      await until(`${to} to be counted`, () => views(v).length);
      await v.settle(500);
      assert.equal((await v.bar()).shown, false, to);
      /* 'leaving' is the last page's goodbye, which can land late. */
      assert.deepEqual(v.seen.hits.filter((h) => h !== 'page_view leaving').sort(), [...LOADED, `page_view ${to}`].sort());
    }
  });

  await check('Cookie settings, then No thanks: stops at once and deletes the cookies', {}, async (v) => {
    await v.go('/about');
    await v.answer('yes');
    await until('the page_view', () => views(v).length);
    assert.ok((await v.left()).includes('_ga'));
    v.clear();
    await v.press('footer [data-consent-open]');
    assert.match((await v.bar()).text, /Tracking is on right now/);
    await Promise.all([v.page.waitForNavigation({ waitUntil: 'load' }), v.answer('no')]);
    await v.settle();
    assert.deepEqual(v.seen.hits, [], 'not even the beacon a tracker sends as the page closes');
    assert.deepEqual(await v.left(), []);
    assert.equal((await v.bar()).shown, false);
  });

  await check('an unanswered bar follows the reader to the next page', {}, async (v) => {
    await v.go('/about');
    await v.press('footer a[href="/privacy"]');
    await until('/privacy', () => v.page.url().endsWith('/privacy'));
    await v.settle();
    assert.ok((await v.bar()).shown);
    assert.deepEqual(v.seen.hits, []);
  });

  console.log('\nVideos:');

  const stage = (v) => v.page.$eval('.hub-stage', (s) => ({ playing: s.classList.contains('is-playing'), src: s.querySelector('iframe')?.src ?? '' }));
  const embeds = (v) => v.seen.youtube.filter((p) => p.startsWith('/embed/'));

  await check('the homepage player asks YouTube only after Accept', {}, async (v) => {
    await v.go('/');
    const near = () => v.page.$eval('.featured-highlights', (s) => s.scrollIntoView({ block: 'center', behavior: 'instant' }));
    const asked = () => v.seen.youtube.some((p) => p.includes('iframe_api'));
    await near();
    await v.settle();
    assert.deepEqual(v.seen.youtube, []);
    await v.answer('yes');
    await near();
    await until('the player script', asked);
    v.clear();
    await v.go('/');
    await near();
    await until('the player script on the next visit', asked);
  });

  for (const [how, options] of [['before any answer', {}], ['with Reduce motion on', { reduce: true }]]) {
    await check(`the homepage Featured video plays on a press, ${how}`, options, async (v) => {
      await v.go('/');
      await v.page.$eval('.featured-highlights', (s) => s.scrollIntoView({ block: 'center', behavior: 'instant' }));
      const row = await v.page.$('.fh-row.is-video');
      if (!row) return; // the owner's pick holds no video today
      await row.click();
      await v.settle();
      assert.deepEqual(v.seen.youtube, [], 'choosing a story is not a press on Play');
      await v.press('.fh-hero-card.active .play-button-wrapper');
      await until('the video', () => embeds(v).length);
      assert.equal(await v.page.$eval('#video-modal', (m) => m.inert), true, 'it plays in the box');
      assert.deepEqual(v.seen.hits, []);
    });
  }

  await check('with Reduce motion on, the homepage Featured shelf stays where it is, even after a yes', { reduce: true }, async (v) => {
    await v.go('/');
    await v.answer('yes');
    await v.page.$eval('.featured-highlights', (s) => s.scrollIntoView({ block: 'center', behavior: 'instant' }));
    const active = () => v.page.$$eval('.fh-row', (rows) => rows.findIndex((r) => r.classList.contains('is-active')));
    const before = await active();
    await v.settle(17_000); // a video row holds for 15 seconds, a story for 8
    assert.equal(await active(), before);
    assert.deepEqual(v.seen.youtube, []);
  });

  await check('a yes given on a later page does not start the homepage player behind it', {}, async (v) => {
    await v.go('/');
    await v.page.$eval('.featured-highlights', (s) => s.scrollIntoView({ block: 'center', behavior: 'instant' }));
    await v.settle(500);
    await v.press('footer a[href="/privacy"]');
    await until('/privacy', () => v.page.url().endsWith('/privacy'));
    await v.settle(); // the address changes before the page does
    await v.answer('yes');
    await until('the page_view', () => views(v).length);
    await v.settle();
    assert.deepEqual(v.seen.youtube, []);
  });

  await check('a video page shows a play button, and plays on a press with no yes needed', {}, async (v) => {
    await v.go(`/videos/${first('videos')}`);
    assert.equal(await v.page.$$eval('main iframe', (f) => f.length), 0);
    const tile = await v.page.waitForSelector('youtube-embed[role="button"]', { visible: true });
    assert.match(await tile.evaluate((el) => el.getAttribute('aria-label')), /^Play video: \S/);
    await tile.focus();
    await v.page.keyboard.press('Enter');
    await until('the video', () => embeds(v).length);
    assert.deepEqual(v.seen.hits, [], 'pressing play is not a yes to tracking');
  });

  /* EventFeatured, EventAnnouncement and /featured/<slug> hold three copies of
     the same stage, so each is tried. */
  const STAGES = ['/events/avengers-doomsday-premiere', '/events/sdcc-2026', '/featured/marvel-comics', '/featured/a24'];

  for (const to of STAGES) {
    for (const [how, options, yes] of [
      ['before any answer', {}, false],
      ['with Reduce motion on', { reduce: true }, false],
      ['with Reduce motion on, after a yes', { reduce: true }, true],
      ['with Save-Data on, after a yes', { saveData: true }, true],
    ]) {
      await check(`${to}: rests by itself, and Play trailer plays, ${how}`, options, async (v) => {
        if (yes) { await v.go('/about'); await v.answer('yes'); }
        v.clear();
        await v.go(to);
        await v.settle(5000);
        assert.deepEqual(embeds(v), [], 'a trailer started by itself');
        assert.equal((await stage(v)).playing, false);
        await v.press('.hub-stage-replay');
        await until('the trailer', async () => (await stage(v)).playing);
        assert.equal(embeds(v).length > 0, true);
        assert.match((await stage(v)).src, /\/embed\//);
      });
    }
    await check(`${to}: after a yes the trailer starts by itself, as before`, {}, async (v) => {
      await v.go('/about');
      await v.answer('yes');
      await v.go(to);
      await until('the trailer', async () => (await stage(v)).playing, 12_000);
    });
  }

  console.log('\nThe bar itself:');

  await check('keyboard: right after the skip link, Escape is a no, and focus goes back', {}, async (v) => {
    const focus = () => v.page.evaluate(() => { const el = document.activeElement; return { text: el.textContent.trim(), ring: getComputedStyle(el).outlineStyle }; });
    await v.go('/about');
    await v.page.keyboard.press('Tab');
    assert.match((await focus()).text, /skip/i);
    await v.page.keyboard.press('Tab');
    assert.deepEqual(await focus(), { text: 'Accept', ring: 'solid' });
    await v.page.keyboard.press('Tab');
    assert.deepEqual(await focus(), { text: 'No thanks', ring: 'solid' });
    await v.page.keyboard.press('Escape');
    assert.equal((await v.bar()).shown, false);
    assert.equal(await v.page.evaluate(() => JSON.parse(localStorage.getItem('cookie-choice')).answer), 'no');
    await v.page.$eval('footer [data-consent-open]', (b) => b.focus());
    await v.page.keyboard.press('Enter');
    assert.equal(await v.page.evaluate(() => document.activeElement.hasAttribute('data-consent-text')), true);
    await v.page.keyboard.press('Escape');
    assert.equal(await v.page.evaluate(() => document.activeElement.hasAttribute('data-consent-open')), true, 'focus went back to the footer link');
  });

  for (const view of Object.keys(VIEWS)) {
    await check(`${view}: small, two equal answers, nothing pushed sideways, footer reachable`, { view }, async (v) => {
      for (const to of ['/', '/about', '/links', '/media-kit', '/press/kit']) {
        await v.go(to);
        const m = await v.page.evaluate(() => {
          const el = document.querySelector('[data-consent]');
          const look = (a) => { const b = el.querySelector(`[data-consent-answer="${a}"]`); const c = getComputedStyle(b); const r = b.getBoundingClientRect(); return [c.fontSize, c.fontWeight, c.color, c.backgroundColor, c.borderColor, Math.round(r.width), Math.round(r.height)]; };
          const r = el.getBoundingClientRect();
          return { yes: look('yes'), no: look('no'), share: r.height / innerHeight, foot: Math.round(innerHeight - r.bottom), wide: document.documentElement.scrollWidth - innerWidth, solid: getComputedStyle(el).backgroundColor };
        });
        assert.deepEqual(m.yes, m.no, `${to}: one answer is made easier than the other`);
        assert.ok(m.yes[6] >= 44, `${to}: buttons are ${m.yes[6]}px tall`);
        assert.ok(m.share < (view === 'narrow' ? 0.4 : 0.25), `${to}: the bar takes ${Math.round(m.share * 100)}% of the screen`);
        assert.equal(m.foot, 0, to);
        if (!to.includes('kit')) assert.ok(m.wide <= 0, `${to}: ${m.wide}px of sideways scroll`);
        assert.ok(!/, 0(\.\d+)?\)$/.test(m.solid) || m.solid.startsWith('rgb('), `${to}: the page shows through the bar`);
        if (to === '/links' || to.includes('kit')) continue; // no site footer there
        const clear = await v.page.evaluate(async () => {
          scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' });
          await new Promise((r) => setTimeout(r, 500));
          scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' });
          await new Promise((r) => setTimeout(r, 200));
          return document.querySelector('[data-consent]').getBoundingClientRect().top - document.querySelector('footer [data-consent-open]').getBoundingClientRect().bottom;
        });
        assert.ok(clear >= -1, `${to}: the bar covers the footer's last links by ${-clear}px`);
      }
    });
  }

  /* While the bar was up, every click on the page counted as "Cookie settings":
     the bar took the focus, which shut the menu 4ms after it opened and took
     the typing out of a field (Andrew, 2026-12-24). Real clicks, because a
     scripted .click() on a menu link works on a menu that is already shut. */
  for (const view of ['phone', 'desktop']) {
    await check(`${view}: with the question unanswered, the menu opens and stays open, and leads somewhere`, { view }, async (v) => {
      for (const to of ['/', '/events']) {
        await v.go(to);
        const words = (await v.bar()).text;
        await v.press('#navbar .nav-toggle');
        await v.settle(700);
        const menu = await v.page.evaluate(() => ({ open: document.getElementById('navbar').classList.contains('menu-open'), height: document.getElementById('primary-nav-drawer').getBoundingClientRect().height, focus: document.activeElement.className }));
        assert.ok(menu.open && menu.height > 100, `${to}: the menu shut again (focus went to "${menu.focus}")`);
        assert.deepEqual(await v.bar(), { shown: true, text: words }, `${to}: opening the menu changed the cookie bar`);
      }
      await v.press('#primary-nav-drawer a[href="/about"]');
      await until('/about', () => v.page.url().endsWith('/about'));
      assert.ok((await v.bar()).shown, 'the question went away unanswered');
      assert.deepEqual(v.seen.hits, []);
    });
    await check(`${view}: with the question unanswered, a field can be clicked and typed in`, { view }, async (v) => {
      await v.go('/newsletter');
      const field = 'main input[type="email"]';
      await v.press(field);
      await v.settle(300);
      await v.page.keyboard.type('reader@example.com');
      assert.equal(await v.page.$eval(field, (i) => i.value), 'reader@example.com', 'the typing went somewhere else');
      await v.go('/about');
      /* On a phone, search is inside the menu. */
      if (view === 'phone') { await v.press('#navbar .nav-toggle'); await v.settle(700); }
      await v.press(view === 'phone' ? '#primary-nav-drawer [data-action="open-search"]' : '#navbar .nav-search-btn');
      await v.settle(700);
      await v.page.keyboard.type('marvel');
      assert.equal(await v.page.evaluate(() => document.activeElement.value), 'marvel', 'search did not get the typing');
      await v.page.keyboard.press('Escape');
      await v.settle(500);
      await v.page.mouse.click(5, 400);
      assert.equal(await v.page.evaluate(() => document.activeElement.hasAttribute('data-consent-text')), false, 'a click on nothing moved the focus to the bar');
      assert.ok((await v.bar()).shown);
    });
  }

  await check('it cannot be reached behind an open pop-up, and works again after', {}, async (v) => {
    await v.go('/about');
    await v.page.$eval('#app-wrapper', (el) => { el.inert = true; });
    const reached = await v.page.evaluate(() => { const b = document.querySelector('[data-consent-answer="yes"]'); b.focus(); return document.activeElement === b; });
    assert.equal(reached, false, 'the bar must sit inside #app-wrapper, which goes inert behind a dialog');
    await v.page.$eval('#app-wrapper', (el) => { el.inert = false; });
    await v.answer('no');
    assert.equal((await v.bar()).shown, false);
  });

  await check('it never prints on the two documents people print', {}, async (v) => {
    for (const to of ['/media-kit', '/press/kit']) {
      await v.go(to);
      await v.page.emulateMediaType('print');
      assert.equal((await v.bar()).shown, false, to);
      await v.page.emulateMediaType('screen');
      assert.equal((await v.bar()).shown, true, to);
    }
  });
});
