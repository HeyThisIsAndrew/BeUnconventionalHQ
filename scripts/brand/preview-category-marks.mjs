/**
 * Sign-off previews for the 1B-2 category marks, beyond the sheets
 * build-category-marks.mjs writes:
 *   brand/category-marks/previews/on-photos.png    the five marks over a bright and a dark photo
 *   brand/category-marks/previews/carousel-<w>.png  the homepage hero at 390/768/1440/1920/3840
 *
 * The carousel shots need a running dev server: pass its origin.
 *   node scripts/brand/preview-category-marks.mjs http://127.0.0.1:4321
 * Without an origin only on-photos.png is written.
 */
import sharp from 'sharp';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const OUT = join(ROOT, 'brand/category-marks/previews');
const KEYS = ['latest', 'film', 'tv', 'games', 'events'];
// The brightest and the darkest site photos (mean luminance 182 and 15).
const PHOTOS = [
  ['bright', 'public/dispatch/images/f3353a6250bd8f07.jpg'],
  ['dark', 'public/dispatch/images/f7003fb76418d27b.jpg'],
];

async function onPhotos() {
  const W = 1200, H = 440, markW = 200, markH = Math.round(markW * 55.5 / 218);
  const panels = [];
  for (const [, file] of PHOTOS) {
    const layers = [];
    KEYS.forEach((k, i) => {
      layers.push({
        input: Buffer.from(readFileSync(join(ROOT, `src/assets/brand/category-marks/beu-cat-${k}.svg`), 'utf8')
          .replace('<svg ', `<svg width="${markW}" height="${markH}" `)),
        left: 30 + i * 232, top: H - markH - 40,
      });
    });
    panels.push(await sharp(join(ROOT, file)).resize(W, H, { fit: 'cover' }).composite(layers).png().toBuffer());
  }
  await sharp({ create: { width: W, height: H * 2 + 20, channels: 4, background: '#09090B' } })
    .composite(panels.map((input, i) => ({ input, left: 0, top: i * (H + 20) })))
    .png().toFile(join(OUT, 'on-photos.png'));
}

async function carousel(origin) {
  const { default: puppeteer } = await import('puppeteer');
  const browser = await puppeteer.launch();
  try {
    for (const [w, h] of [[390, 844], [768, 1024], [1440, 900], [1920, 1080], [3840, 2160]]) {
      const page = await browser.newPage();
      await page.setViewport({ width: w, height: h, deviceScaleFactor: w >= 3840 ? 1 : 2, isMobile: w < 768, hasTouch: w < 768 });
      await page.goto(`${origin}/`, { waitUntil: 'networkidle2', timeout: 60000 });
      await page.evaluate(() => document.querySelector('.acc-toggle')?.click()); // stop the rotation
      await new Promise((r) => setTimeout(r, 1200));
      const box = await page.evaluate(() => {
        const r = document.querySelector('.hero-acc, .hero-acc-track')?.getBoundingClientRect();
        return r && { x: 0, y: Math.max(0, r.top + scrollY), width: innerWidth, height: Math.min(r.height, 4000) };
      });
      await page.screenshot({ path: join(OUT, `carousel-${w}.png`), clip: box || undefined });
      await page.close();
    }
  } finally {
    await browser.close();
  }
}

await onPhotos();
if (process.argv[2]) await carousel(process.argv[2].replace(/\/$/, ''));
console.log('previews written to', OUT);
