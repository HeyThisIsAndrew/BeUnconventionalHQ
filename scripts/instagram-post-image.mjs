/**
 * The 3:4 and 4:3 Instagram images, for LOCAL PREPARATION ONLY
 * (scripts/instagram-prepare.mjs, runbook scripts/social-blast.md).
 *
 * This is not the card the site publishes. That one is 1080x1350, drawn by
 * scripts/instagram-image.mjs, committed with its manifest and posted by the
 * social Worker. Nothing in src/, the Workers or the GitHub workflows may
 * import this file: scripts/instagram-prepare.test.mjs fails if one does.
 *
 * The composition follows the owner's four approved personal-site layouts,
 * in the HQ's own dress. The label rules are the live card's:
 *   - the crown on the left; on the right the SECTION only (FILM, TV, GAMES,
 *     EVENTS), never what kind of piece it is. A small page or play glyph
 *     beside it tells an article from a video without a word;
 *   - the picture, ALL of it, edge to edge with square corners on a red line,
 *     over a blurred, darkened copy of itself wherever it leaves a gap;
 *   - the headline in Oswald Bold, the part after " | " under it in Inter;
 *   - the address and "Link in bio" at the foot.
 * A portrait canvas always stacks. A landscape canvas stacks a wide still and
 * puts squarer or taller art beside the headline.
 *
 * No network: fonts, crown and picture are all inlined, and the page is offline.
 */
import fs from 'node:fs/promises';
import sharp from 'sharp';
import { headlineOf, sectionOf } from '../src/lib/instagram-card.ts';

export const SIZES = {
  '3:4': { width: 1080, height: 1440 },
  '4:3': { width: 1440, height: 1080 },
};

/** Smaller than this and a headline cannot be read in the feed: stop instead. */
export const MIN_HEADLINE = 44;
/** On a landscape canvas, art narrower than this sits beside the headline. */
const STACK_FROM = 1.5;

const ROOT = new URL('../', import.meta.url);

/** The headline and subtitle, whitespace tidied. Splits at a SPACED bar only. */
export function postHeadline(title) {
  const clean = String(title ?? '').replace(/\s+/g, ' ').trim();
  const { main, sub } = headlineOf(clean);
  if (!main) throw new Error('The story has no headline to draw.');
  return { main, sub };
}

/** Is the art beside the headline (true) or above it (false)? */
export function isSideBySide(ratio, art) {
  const { width, height } = SIZES[ratio];
  return width > height && art.width / art.height < STACK_FROM;
}

/** The picture band's height on a stacked canvas: the art's own, within reason. */
function bandHeight(ratio, art) {
  if (ratio === '4:3') return 604;
  return Math.min(878, Math.max(614, Math.round((1080 * art.height) / art.width) + 8));
}

let assets;
async function loadAssets() {
  if (assets) return assets;
  const b64 = async (path) => (await fs.readFile(new URL(path, ROOT))).toString('base64');
  const crown = await fs.readFile(new URL('src/assets/brand/beu-crown-a1-color.svg', ROOT), 'utf8');
  assets = {
    oswald: await b64('public/fonts/oswald-latin.woff2'),
    inter: await b64('public/fonts/inter.woff2'),
    // The live card's red: #CC0000 disappears into the glow.
    crown: Buffer.from(crown.replace('#CC0000', '#FF1F1F')).toString('base64'),
  };
  return assets;
}

const GLYPHS = {
  article: '<path d="M5 3h14v18H5zM8.5 8h7M8.5 12h7M8.5 16h4" fill="none" stroke="currentColor" stroke-width="1.8"/>',
  // The site's one play triangle (CLAUDE.md rule 16), never in a circle.
  video: '<path d="M8 5v14l11-7z" fill="currentColor"/>',
};

function pageHtml({ kind, section, ratio, art, info, a }) {
  const { width, height } = SIZES[ratio];
  const wide = width > height;
  const side = isSideBySide(ratio, info);
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><style>
  @font-face { font-family: Oswald; src: url(data:font/woff2;base64,${a.oswald}) format('woff2'); font-weight: 200 700; }
  @font-face { font-family: Inter; src: url(data:font/woff2;base64,${a.inter}) format('woff2'); font-weight: 100 900; }
  * { margin: 0; padding: 0; box-sizing: border-box; }
  html, body { width: ${width}px; height: ${height}px; overflow: hidden; background: #0a0a0a; color: #f2f2f2; }
  .wash { position: absolute; inset: -100px; background: url(${art}) center / cover; filter: blur(60px) saturate(1.1) brightness(0.36); }
  .glow { position: absolute; inset: 0; background:
    radial-gradient(circle at 100% 0%, rgba(204,0,0,0.26) 0%, rgba(204,0,0,0.08) 32%, rgba(204,0,0,0) 60%),
    linear-gradient(180deg, rgba(10,10,10,0.5) 0%, rgba(10,10,10,0.1) 30%, rgba(10,10,10,0.6) 62%, rgba(10,10,10,0.93) 100%); }
  .card { position: absolute; inset: 0; display: grid; grid-template-rows: ${wide ? 120 : 146}px minmax(0, 1fr) ${wide ? 92 : 112}px; }
  .top, .foot { margin: 0 64px; display: flex; align-items: center; justify-content: space-between; }
  .crown { height: ${wide ? 62 : 70}px; }
  .section { display: flex; align-items: center; gap: 16px; font: 700 28px/1 Inter, sans-serif; letter-spacing: 0.2em; }
  .section b { font-weight: 700; margin-right: -0.2em; }
  .section svg { width: 34px; height: 34px; }
  .body { display: grid; min-height: 0; grid-template-rows: ${bandHeight(ratio, info)}px minmax(0, 1fr); }
  .frame { position: relative; min-height: 0; overflow: hidden; background: #111; border-bottom: 8px solid #e00000; }
  .frame .wash { inset: -50px; filter: blur(30px) brightness(0.42); }
  .frame img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: contain; }
  .head { min-width: 0; min-height: 0; padding: 26px 64px; display: flex; align-items: center; }
  .words { width: 100%; }
  .main { font-family: Oswald, sans-serif; font-weight: 700; text-transform: uppercase; line-height: 1.06; letter-spacing: -0.005em; color: #fff; text-wrap: balance; }
  .sub { margin-top: 20px; font-family: Inter, sans-serif; font-weight: 500; line-height: 1.24; color: #dedede; text-wrap: balance; }
  .foot { border-top: 2px solid rgba(255,255,255,0.2); font: 700 22px/1 Inter, sans-serif; letter-spacing: 0.18em; text-transform: uppercase; color: #d8d8d8; }
  .foot .red { color: #ff5c5c; margin-right: -0.18em; }
  .side .body { grid-template-rows: minmax(0, 1fr); grid-template-columns: 52% 48%; padding-bottom: 34px; }
  .side .frame { border-bottom: 0; border-right: 8px solid #e00000; }
  .side .head { padding: 20px 64px 20px 48px; }
</style></head><body>
  <div class="wash"></div><div class="glow"></div>
  <div class="card${side ? ' side' : ''}">
    <div class="top"><img class="crown" src="data:image/svg+xml;base64,${a.crown}" alt="">
      <span class="section"><svg viewBox="0 0 24 24" aria-hidden="true">${GLYPHS[kind]}</svg>${section ? `<b>${section}</b>` : ''}</span></div>
    <div class="body">
      <div class="frame"><div class="wash"></div><img id="art" src="${art}" alt=""></div>
      <div class="head" id="head"><div class="words" id="words"><div class="main" id="main"></div><div class="sub" id="sub"></div></div></div>
    </div>
    <div class="foot"><span>beunconventionalhq.com</span><span class="red">Link in bio</span></div>
  </div>
</body></html>`;
}

/** Runs in the page: the largest headline whose MEASURED width and height fit. */
async function fitInPage({ main, sub, side, min }) {
  const el = (id) => document.getElementById(id);
  const h = el('main'), s = el('sub'), words = el('words'), head = el('head'), img = el('art');
  h.textContent = main; // textContent: a headline is never markup
  s.textContent = sub;
  if (!sub) s.remove();
  await Promise.all([document.fonts.load('700 40px Oswald'), document.fonts.load('500 40px Inter'), document.fonts.load('700 40px Inter')]);
  await document.fonts.ready;
  await Promise.all([...document.images].map((i) => i.decode()));
  const cs = getComputedStyle(head);
  const room = head.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
  for (let size = side && main.length > 45 ? 104 : 180; size >= min; size -= 2) {
    h.style.fontSize = `${size}px`;
    s.style.fontSize = `${Math.max(28, Math.min(46, Math.round(size * 0.42)))}px`;
    if (words.offsetHeight <= room && words.scrollWidth <= words.clientWidth) {
      const scale = Math.min(img.clientWidth / img.naturalWidth, img.clientHeight / img.naturalHeight);
      return {
        size,
        side,
        fit: getComputedStyle(img).objectFit,
        art: { width: img.naturalWidth * scale, height: img.naturalHeight * scale },
        frame: { width: img.clientWidth, height: img.clientHeight },
      };
    }
  }
  return null;
}

/** One Chrome for a batch. CHROME_PATH and PUPPETEER_NO_SANDBOX as the live card. */
export async function openPostRenderer() {
  const a = await loadAssets();
  const { default: puppeteer } = await import('puppeteer');
  const browser = await puppeteer.launch({
    headless: true,
    ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}),
    args: process.env.PUPPETEER_NO_SANDBOX || process.env.CI ? ['--no-sandbox', '--disable-dev-shm-usage'] : [],
  });
  const page = await browser.newPage();
  await page.setOfflineMode(true);
  return {
    /**
     * @param {{ kind: 'article'|'video', title: string, categories?: string[] }} story
     * @param {string|Buffer} input the whole original picture, any shape
     * @param {'3:4'|'4:3'} ratio
     */
    async render(story, input, ratio) {
      if (!Object.hasOwn(SIZES, ratio)) throw new Error('Choose 3:4 or 4:3.');
      if (!Object.hasOwn(GLYPHS, story.kind)) throw new Error(`An Instagram image is for an article or a video, not "${story.kind}".`);
      const { main, sub } = postHeadline(story.title);
      // rotate() applies the camera's EXIF turn before anything is measured.
      const { data, info } = await sharp(input).rotate().flatten({ background: '#111111' })
        .resize(2160, 2160, { fit: 'inside', withoutEnlargement: true }).png().toBuffer({ resolveWithObject: true });
      await page.setViewport({ ...SIZES[ratio], deviceScaleFactor: 1 });
      await page.setContent(pageHtml({
        kind: story.kind, section: sectionOf(story.categories), ratio, info, a,
        art: `data:image/png;base64,${data.toString('base64')}`,
      }), { waitUntil: 'load' });
      const layout = await page.evaluate(fitInPage, { main, sub, side: isSideBySide(ratio, info), min: MIN_HEADLINE });
      if (!layout) {
        throw new Error(`The headline is too long to read at ${ratio}. Shorten it for the picture with --title "Headline | Subtitle"${ratio === '4:3' ? ', or use --ratio 3:4' : ''}.`);
      }
      const shot = await page.screenshot({ type: 'png' });
      const jpeg = await sharp(shot).jpeg({ quality: 94, chromaSubsampling: '4:4:4', progressive: true }).toBuffer();
      return { jpeg, layout };
    },
    close: () => browser.close(),
  };
}
