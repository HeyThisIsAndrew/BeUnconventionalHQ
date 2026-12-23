/**
 * The Instagram image for one story: a 1080x1350 (4:5) branded card, unique
 * to the HQ (owner, 2026-12). Instagram shows a 16:9 picture small in the
 * feed, and its profile grid cuts every post to a 3:4 tile from the middle,
 * which took the words off the left of a thumbnail. A 4:5 card fills the
 * feed and loses only 34px a side in the grid, inside the margins.
 *
 * Layout, top to bottom:
 *   the original logo on the left and the crown on the right (owner,
 *     2026-12-22: never the name set large across the top, and no kind label);
 *   Film, TV, Games or Events beside the red rule, from the story's category;
 *   the story's picture, ALL of it (the newsletter rule: never cropped), in
 *     a framed 16:9 window;
 *   the headline in the site's story face (Oswald SemiBold), sized to fit;
 *     the part after a " | " sits under it, smaller;
 *   the address, because an Instagram caption cannot carry a link.
 * Behind it all: the same picture, blurred and darkened past any detail,
 * with the site's red glow from the top right, so every card has its own
 * colour and still reads as one series.
 *
 * Drawn as a small page in headless Chrome, as build-dispatch-art.mjs does,
 * so the card carries the site's real fonts and logo. Each card is a JPEG
 * built once and committed (sync-instagram-images.mjs), never at post time.
 * Which card is current is decided in src/lib/instagram-card.ts.
 */
import fs from 'node:fs/promises';
import sharp from 'sharp';
import { INSTAGRAM_CARD_WIDTH, INSTAGRAM_CARD_HEIGHT, headlineOf, sectionOf } from '../src/lib/instagram-card.ts';

export const IG_WIDTH = INSTAGRAM_CARD_WIDTH;
export const IG_HEIGHT = INSTAGRAM_CARD_HEIGHT;

const ROOT = new URL('../', import.meta.url);
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

let assets;
async function loadAssets() {
  if (assets) return assets;
  const b64 = async (path) => (await fs.readFile(new URL(path, ROOT))).toString('base64');
  assets = {
    oswald: await b64('public/fonts/oswald-latin.woff2'),
    inter: await b64('public/fonts/inter.woff2'),
    logo: (await sharp(new URL('src/assets/logo-mark.webp', ROOT).pathname).trim().resize(900).png().toBuffer()).toString('base64'),
    /* The header's red: #CC0000 disappears into the card's own red glow. */
    crown: Buffer.from((await fs.readFile(new URL('src/assets/brand/beu-crown-a1-color.svg', ROOT), 'utf8')).replace('#CC0000', '#FF1F1F')).toString('base64'),
  };
  return assets;
}

/**
 * The card as a page. `art` is the story's picture as a data URL (any shape;
 * it is shown whole).
 */
export async function instagramCardHtml(story, art) {
  const a = await loadAssets();
  const { main, sub } = headlineOf(story.title);
  const section = sectionOf(story.categories);
  return `<!doctype html><html><head><meta charset="utf-8"><style>
  @font-face { font-family: Oswald; src: url(data:font/woff2;base64,${a.oswald}) format('woff2'); font-weight: 200 700; }
  @font-face { font-family: Inter; src: url(data:font/woff2;base64,${a.inter}) format('woff2'); font-weight: 100 900; }
  * { margin: 0; padding: 0; box-sizing: border-box; }
  html, body { width: ${IG_WIDTH}px; height: ${IG_HEIGHT}px; overflow: hidden; background: #0a0a0a; color: #f2f2f2; }
  .bg { position: absolute; inset: -80px; background: url(${art}) center / cover; filter: blur(48px) saturate(1.2) brightness(0.42); }
  .glow { position: absolute; inset: 0;
    background:
      radial-gradient(circle at 100% 0%, rgba(204,0,0,0.26) 0%, rgba(204,0,0,0.08) 32%, rgba(204,0,0,0) 60%),
      linear-gradient(180deg, rgba(10,10,10,0.35) 0%, rgba(10,10,10,0) 30%, rgba(10,10,10,0.55) 62%, rgba(10,10,10,0.92) 100%); }
  .card { position: absolute; inset: 0; padding: 64px 76px 60px; display: flex; flex-direction: column; }
  .top { display: flex; align-items: center; justify-content: space-between; height: 128px; }
  .logo { height: 128px; }
  .crown { height: 84px; }
  .frame { margin-top: 36px; width: 928px; height: 522px; border-radius: 14px; overflow: hidden; position: relative;
    box-shadow: 0 24px 60px rgba(0,0,0,0.6), 0 0 0 1px rgba(255,255,255,0.12); background: #111; }
  .frame .fill { position: absolute; inset: -40px; background: url(${art}) center / cover; filter: blur(24px) brightness(0.5); }
  .frame img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: contain; }
  .rule { flex: none; width: 120px; height: 6px; background: #cc0000; box-shadow: 0 0 24px rgba(204,0,0,0.7); }
  .tag { flex: none; display: flex; align-items: center; gap: 22px; font: 700 26px/1 Inter, sans-serif; letter-spacing: 0.24em; color: #f2f2f2; }
  .head { margin: 36px 0 28px; flex: 1; min-height: 0; display: flex; flex-direction: column; justify-content: center; gap: 0; overflow: hidden; }
  .main { margin-top: 26px; }
  .main { font-family: Oswald, sans-serif; font-weight: 600; text-transform: uppercase; line-height: 1.02; letter-spacing: 0.005em; }
  .sub { margin-top: 18px; font-family: Inter, sans-serif; font-weight: 500; line-height: 1.25; color: #c9c9c9; }
  .foot { display: flex; align-items: center; justify-content: space-between; padding-top: 28px; border-top: 1px solid rgba(255,255,255,0.16);
    font: 700 22px/1 Inter, sans-serif; letter-spacing: 0.2em; text-transform: uppercase; color: #d8d8d8; }
  .foot .red { color: #ff5c5c; }
</style></head><body>
  <div class="bg"></div><div class="glow"></div>
  <div class="card">
    <div class="top"><img class="logo" src="data:image/png;base64,${a.logo}" alt=""><img class="crown" src="data:image/svg+xml;base64,${a.crown}" alt=""></div>
    <div class="frame"><div class="fill"></div><img src="${art}" alt=""></div>
    <div class="head" id="head">
      <div class="tag"><span class="rule"></span>${section ? `<span class="section">${section}</span>` : ''}</div>
      <div class="main" id="main">${esc(main)}</div>
      ${sub ? `<div class="sub" id="sub">${esc(sub)}</div>` : ''}
    </div>
    <div class="foot"><span>beunconventionalhq.com</span><span class="red">Link in bio</span></div>
  </div>
  <script>
    /* Largest headline that fits its box: 120px down to 44px, the subtitle at
       ~42% of it. A long title shrinks rather than being cut. Wrapped so a
       reused page can run it again (setContent keeps the window). */
    (() => {
      const head = document.getElementById('head'), main = document.getElementById('main'), sub = document.getElementById('sub');
      for (let size = 120; size >= 44; size -= 2) {
        main.style.fontSize = size + 'px';
        if (sub) sub.style.fontSize = Math.max(26, Math.round(size * 0.42)) + 'px';
        if (head.scrollHeight <= head.clientHeight) break;
      }
      document.body.dataset.ready = '1';
    })();
  </script>
</body></html>`;
}

/** Launches Chrome once for a batch of cards. CHROME_PATH overrides. */
export async function openRenderer() {
  const { default: puppeteer } = await import('puppeteer');
  const browser = await puppeteer.launch({
    headless: true,
    ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}),
    args: process.env.PUPPETEER_NO_SANDBOX ? ['--no-sandbox', '--disable-setuid-sandbox'] : [],
  });
  const page = await browser.newPage();
  await page.setViewport({ width: IG_WIDTH, height: IG_HEIGHT, deviceScaleFactor: 1 });
  return {
    /** @returns {Promise<Buffer>} a 1080x1350 progressive JPEG */
    async render(story, artBuffer) {
      const png = await sharp(artBuffer, { failOn: 'none' }).rotate().flatten({ background: '#111111' }).resize(1600, 1600, { fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 90 }).toBuffer();
      const html = await instagramCardHtml(story, `data:image/jpeg;base64,${png.toString('base64')}`);
      await page.setContent(html, { waitUntil: 'load' });
      await page.waitForSelector('body[data-ready="1"]');
      await page.evaluate(() => document.fonts.ready);
      const shot = await page.screenshot({ type: 'png' });
      return sharp(shot).jpeg({ quality: 88, progressive: true, mozjpeg: true }).toBuffer();
    },
    close: () => browser.close(),
  };
}
