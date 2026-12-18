/**
 * The Direction 1B-2 category marks (brief, 2026-12-16): five production
 * SVGs, one mapping, no legacy chalk art in use, the A1 crown untouched.
 * Offline. Run: node scripts/category-marks.test.mjs
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { dirname, join, relative } from 'node:path';
import sharp from 'sharp';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const KEYS = ['latest', 'film', 'tv', 'games', 'events'];
const svgPath = (k) => join(ROOT, `src/assets/brand/category-marks/beu-cat-${k}.svg`);
const pngPath = (k) => join(ROOT, `brand/category-marks/png/beu-cat-${k}.png`);

test('all five production SVGs exist, outlined: no font, raster, script or external reference', () => {
  for (const k of KEYS) {
    assert.ok(existsSync(svgPath(k)), k);
    const svg = readFileSync(svgPath(k), 'utf8');
    assert.doesNotMatch(svg, /<text|font-family|@font-face|<style/i, `${k}: label must be outlined`);
    assert.doesNotMatch(svg, /<image|data:|href=|<script|url\(|<foreignObject/i, `${k}: self-contained vector only`);
    assert.doesNotMatch(svg, /<\?xml|<metadata|inkscape|sodipodi/i, `${k}: no editor metadata`);
    assert.ok(svg.length < 6000, `${k}: minimal markup (${svg.length} bytes)`);
  }
});

test('palette is #FFFFFF and #CC0000 on a transparent ground, one shared tight frame', () => {
  for (const k of KEYS) {
    const svg = readFileSync(svgPath(k), 'utf8');
    const colours = new Set([...svg.matchAll(/(?:fill|stroke)="(#[0-9A-Fa-f]{3,6})"/g)].map((m) => m[1].toUpperCase()));
    for (const c of colours) assert.ok(['#FFFFFF', '#CC0000'].includes(c), `${k}: ${c} is off-palette`);
    assert.ok(colours.has('#CC0000') && colours.has('#FFFFFF'), k);
    assert.doesNotMatch(svg, /gradient|filter|<rect[^>]*width="(100%|260)"/i, `${k}: no gradient, glow or background`);
    const vb = svg.match(/viewBox="([^"]+)"/)[1].split(/\s+/).map(Number);
    assert.deepEqual(vb, [21, 33, 218, 55.5], `${k}: the shared frame`);
    assert.doesNotMatch(svg.match(/<svg[^>]*>/)[0], /\swidth=|\sheight=/, `${k}: no fixed size, so it scales without distortion`);
  }
});

test('the one mapping names every category, in hero order, with matching labels', () => {
  const src = readFileSync(join(ROOT, 'src/data/category-marks.ts'), 'utf8');
  for (const k of KEYS) assert.match(src, new RegExp(`category-marks/beu-cat-${k}\\.svg\\?url`), k);
  assert.match(src, /latest: \{ src: latest, label: 'Latest' \}/);
  assert.match(src, /tv: \{ src: tv, label: 'TV' \}/);
});

test('the accordion renders the mark decoratively and keeps the typed label as the accessible name', () => {
  const panel = readFileSync(join(ROOT, 'src/components/home/HeroAccordionPanel.astro'), 'utf8');
  assert.match(panel, /categoryMark\(panel\.key\)/);
  assert.match(panel, /class="acc-art acc-art--mark" aria-hidden="true"/);
  assert.match(panel, /<span class="acc-label">\{panel\.label\}<\/span>/, 'the label stays in the trigger');
  const css = readFileSync(join(ROOT, 'src/styles/modules/home.css'), 'utf8');
  assert.match(css, /\.acc-art--mark \+ \.acc-label \{[^}]*clip: rect\(0 0 0 0\)/, 'hidden visually, never display:none');
  assert.match(css, /\.acc-art(?:\.acc-art)?--mark img \{[^}]*object-fit: contain/, 'never cropped');
});

test('no active reference to the retired chalk category art anywhere in src/', () => {
  const offenders = [];
  const walk = (dir) => {
    for (const name of readdirSync(dir)) {
      const p = join(dir, name);
      if (statSync(p).isDirectory()) { walk(p); continue; }
      if (!/\.(astro|ts|tsx|js|mjs|css)$/.test(name)) continue;
      if (/(?:from\s*|import\s*\(?\s*|url\(\s*|src=)['"]?[^'"\s)]*(?:assets\/categories\/|legacy-category-marks\/|(?:movies|gaming)\.png)/.test(readFileSync(p, 'utf8'))) offenders.push(relative(ROOT, p));
    }
  };
  walk(join(ROOT, 'src'));
  assert.deepEqual(offenders, []);
  assert.ok(!existsSync(join(ROOT, 'src/assets/categories/movies.png')));
  for (const f of ['movies', 'tv', 'gaming', 'events']) assert.ok(existsSync(join(ROOT, `archive/brand/legacy-category-marks/${f}.png`)), `${f} is archived, not deleted`);
});

test('PNG exports: at least 2600px wide, transparent, the marks\' aspect', async () => {
  for (const k of KEYS) {
    const meta = await sharp(pngPath(k)).metadata();
    assert.ok(meta.width >= 2600, `${k}: ${meta.width}px`);
    assert.equal(meta.hasAlpha, true, k);
    assert.ok(Math.abs(meta.width / meta.height - 218 / 55.5) < 0.02, `${k}: aspect`);
    const { data } = await sharp(pngPath(k)).extract({ left: 0, top: 0, width: 8, height: 8 }).raw().toBuffer({ resolveWithObject: true });
    for (let i = 3; i < data.length; i += 4) assert.equal(data[i], 0, `${k}: corner is transparent`);
  }
});

test('the A1 master crown is byte-for-byte unchanged', () => {
  const expected = {
    'beu-crown-a1-black.svg': '95f3745edc10603e8c221820f343c4ef01509bbd34347e20e6bc664481e3d861',
    'beu-crown-a1-color.svg': '860be26cd6d752a0a20cd224b9e84d8709fcd8e829e1f478d22be74a0f7bf9c5',
    'beu-crown-a1-light.svg': '5c735c06e1d57530dd8c5c70b12edb8a21947e3f326cf0c790cb750c099a4bc7',
    'beu-crown-a1-white.svg': '8a18239f06009b88e7ef953e6e3ff18311927b9fc8ad477cceba318cc4eac6e1',
  };
  for (const [f, hash] of Object.entries(expected)) {
    assert.equal(createHash('sha256').update(readFileSync(join(ROOT, 'src/assets/brand', f))).digest('hex'), hash, f);
  }
});

test('phone landscape shows each closed row\'s mark whole, never the old tile crop', () => {
  // 2026-12-17, the owner's screenshot: in phone landscape the closed rows
  // still used the square tiles' crop (52x34 box, cover, scale 1.22), which
  // cut the wide wordmarks to "TEST", "MES" and "NTS".
  const css = readFileSync(join(ROOT, 'src/styles/modules/home.css'), 'utf8');
  const blocks = css.split('@media (orientation: landscape) and (max-height: 520px) {').slice(1);
  const fix = blocks.find((b) => b.includes('.acc-art.acc-art--mark img'));
  assert.ok(fix, 'a landscape rule targets the mark image');
  const rule = fix.slice(fix.indexOf('.acc-art.acc-art--mark img'));
  const body = rule.slice(rule.indexOf('{') + 1, rule.indexOf('}'));
  assert.match(body, /object-fit:\s*contain/);
  assert.match(body, /transform:\s*none/);
  assert.match(body, /height:\s*auto/);
});
