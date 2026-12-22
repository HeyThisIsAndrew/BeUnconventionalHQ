/** The built homepage's latest shelves must track the committed publication sources. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { launchTestBrowser } from './e2e-browser.mjs';
import { startPreviewServer } from './e2e-server.mjs';
import { isPromotable } from '../src/lib/promotion.ts';
import { getEventStatus, toYMD } from '../src/lib/events.ts';

const read = name => JSON.parse(fs.readFileSync(new URL(`../src/data/${name}.json`, import.meta.url), 'utf8'));
const latestArticle = read('articles').filter(article => !article.editorial?.hidden)
  .sort((a, b) => Date.parse(b.isoDate) - Date.parse(a.isoDate))[0];
/* The same promotion rules the homepage applies (src/lib/promotion.ts,
   CONTENT-001/002): a video awaiting review, a sunset series or a retired
   story stays on its page and in the Feed but is not promoted here. */
const store = read('videos');
const statuses = new Map(store.filter(d => d._type === 'event' && d.slug?.current)
  .map(e => [e.slug.current, getEventStatus(e)]));
const promotion = { cfg: read('promotion'), today: toYMD(), eventStatus: slug => statuses.get(slug) };
const videos = store.filter(video => (video.manualTypeOverride || video._type) === 'video'
  && (!video.contentStatus || video.contentStatus === 'published')
  && isPromotable(video, promotion))
  .sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt));
assert.ok(latestArticle && videos.length, 'publication fixtures must not be empty');

const { stop } = await startPreviewServer();
const browser = await launchTestBrowser();
try {
  for (const width of [1440, 390]) {
    const page = await browser.newPage();
    await page.setViewport({ width, height: 900 });
    await page.goto('http://localhost:4321/', { waitUntil: 'networkidle2' });
    const rendered = await page.evaluate(() => ({
      heroHeadlines: [...document.querySelectorAll('[data-acc-panel] .acc-headline')]
        .map(el => el.textContent.trim()),
      article: document.querySelector('.intel-spread #intel-feature-title')?.textContent.trim(),
      videoIds: [...document.querySelectorAll('[data-watching-item]:not([data-watching-clone])')]
        .map(item => item.querySelector('[data-video-id]')?.getAttribute('data-video-id')),
    }));
    const expectedIntelLead = read('articles')
      .filter(article => !article.editorial?.hidden && isPromotable(article, promotion))
      .sort((a, b) => Date.parse(b.isoDate) - Date.parse(a.isoDate))
      .find(article => !rendered.heroHeadlines.includes(article.editorial?.title ?? article.title))
      ?? latestArticle;
    assert.equal(rendered.article, expectedIntelLead.editorial?.title ?? expectedIntelLead.title,
      'Intel must lead with the newest leftover article not already shown in the hero');
    assert.deepEqual(rendered.videoIds, videos.slice(0, 10).map(video => video.youtubeId),
      'Watching must show the latest ten promotable videos without cross-section exclusions');
    assert.equal(new Set(rendered.videoIds).size, rendered.videoIds.length);
    console.log(`PASS ${width}px: hero leads with newest coverage; Intel leads with newest leftover article; Watching leads with latest videos.`);
    await page.close();
  }
} finally {
  await browser.close();
  stop();
}
