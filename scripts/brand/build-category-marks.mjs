#!/usr/bin/env node
/**
 * Builds the Direction 1B-2 category marks (LABEL | EMBLEM), approved by the
 * owner (brief, 2026-12-16), from the editable sources in
 * src/assets/brand/categories/*.svg (live <text>, Inter ExtraBold).
 *
 * Output (one run, deterministic):
 *   src/assets/brand/category-marks/beu-cat-<key>.svg   production: label
 *     converted to outlines, no font, no raster, no external reference,
 *     tight viewBox, transparent. These are what the site renders.
 *   brand/category-marks/png/beu-cat-<key>.png          2700px wide, transparent
 *   brand/category-marks/previews/*.png                 sheets for sign-off
 *
 * The emblem geometry, palette (#FFFFFF, #CC0000), pipe, hairline and
 * foot-slash are copied from the source unchanged. The only refinements are
 * typographic: the label is outlined from the real Inter ExtraBold glyphs
 * with Inter's own kerning (the "AT" in LATEST, "GA" in GAMES), the
 * trailing tracking SVG adds after the last letter is not counted, and the
 * label's ink is set the same 15 units from the pipe on every mark, so all
 * five sit identically against the divider.
 *
 * Needs /Library/Fonts/Inter-ExtraBold.ttf (or INTER_EXTRABOLD=path).
 * Run: node scripts/brand/build-category-marks.mjs
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { create } from 'fontkitten';
import sharp from 'sharp';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const SRC = join(ROOT, 'src/assets/brand/categories');
const OUT = join(ROOT, 'src/assets/brand/category-marks');
const BRAND = join(ROOT, 'brand/category-marks');
const FONT = process.env.INTER_EXTRABOLD || '/Library/Fonts/Inter-ExtraBold.ttf';

export const MARKS = [
  { key: 'latest', label: 'LATEST' },
  { key: 'film', label: 'FILM' },
  { key: 'tv', label: 'TV' },
  { key: 'games', label: 'GAMES' },
  { key: 'events', label: 'EVENTS' },
];

/* Inter ExtraBold GPOS `kern` pair adjustments (font units, 2816/em) for the
   five labels, read with fontTools from the same file. Pairs not listed are 0. */
const KERN = { AT: -256, LA: 26, GA: -64 };

const FONT_SIZE = 25;
const TRACKING = 3.4;
const PIPE_X = 178;
const INK_GAP = 15;      // label ink to pipe, every mark
const BASELINE_Y = 62;
/* Tight box around every mark's shared frame: hairline start (22) to the
   foot-slash tip (238), pipe top (34) to the slash's lowest point (87.2),
   plus a hair of room so antialiasing never clips. */
const VIEW = { x: 21, y: 33, w: 218, h: 55.5 };

const n = (v) => Number(v.toFixed(2));

function outlineLabel(font, label) {
  const scale = FONT_SIZE / font.unitsPerEm;
  const glyphs = font.glyphsForString(label);
  let pen = 0;
  const placed = [];
  glyphs.forEach((g, i) => {
    placed.push({ g, x: pen });
    const pair = label.slice(i, i + 2);
    pen += g.advanceWidth * scale + (i < glyphs.length - 1 ? TRACKING + (KERN[pair] ?? 0) * scale : 0);
  });
  const last = placed[placed.length - 1];
  const inkRight = last.x + last.g.bbox.maxX * scale;
  const shift = PIPE_X - INK_GAP - inkRight;
  const parts = placed.map(({ g, x }) => {
    const ox = x + shift;
    return g.path.commands.map(({ command, args }) => {
      const pts = [];
      for (let k = 0; k < args.length; k += 2) pts.push(`${n(ox + args[k] * scale)} ${n(BASELINE_Y - args[k + 1] * scale)}`);
      const c = { moveTo: 'M', lineTo: 'L', quadraticCurveTo: 'Q', bezierCurveTo: 'C', closePath: 'Z' }[command];
      return c + pts.join(' ');
    }).join('');
  });
  return { d: parts.join(''), inkLeft: n(placed[0].x + shift + placed[0].g.bbox.minX * scale) };
}

/* Everything in the source except its <text>, the XML prolog and the
   fixed width/height, which a responsive mark must not carry. */
function sourceShapes(svg) {
  const body = svg.replace(/<\?xml[^>]*>\s*/, '').replace(/^<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '');
  return body.replace(/\s*<text[\s\S]*?<\/text>/, '').replace(/\s*id="[^"]*"/g, '').trim();
}

export function buildMark(font, { key, label }) {
  const src = readFileSync(join(SRC, `beu-cat-${key}.svg`), 'utf8');
  if (/<image|href=|<script|@import|url\(/i.test(src)) throw new Error(`${key}: source carries an external or raster reference`);
  const { d } = outlineLabel(font, label);
  const shapes = sourceShapes(src).split('\n').map((l) => '  ' + l.trim()).join('\n');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${VIEW.x} ${VIEW.y} ${VIEW.w} ${VIEW.h}" fill="none" role="img" aria-label="${label[0] + label.slice(1).toLowerCase()}">
  <path d="${d}" fill="#FFFFFF"/>
${shapes}
</svg>
`;
}

async function main() {
  if (!existsSync(FONT)) throw new Error(`Inter ExtraBold not found at ${FONT}`);
  const font = create(readFileSync(FONT));
  mkdirSync(OUT, { recursive: true });
  mkdirSync(join(BRAND, 'png'), { recursive: true });
  mkdirSync(join(BRAND, 'previews'), { recursive: true });

  const svgs = {};
  for (const m of MARKS) {
    const svg = buildMark(font, m);
    svgs[m.key] = svg;
    writeFileSync(join(OUT, `beu-cat-${m.key}.svg`), svg);
    const png = await sharp(Buffer.from(svg), { density: 72 * 13 }).resize({ width: 2700 }).png().toBuffer();
    writeFileSync(join(BRAND, 'png', `beu-cat-${m.key}.png`), png);
  }

  const inner = (key) => svgs[key].replace(/^<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '');
  const markAt = (key, x, y, h) => {
    const s = h / VIEW.h;
    return `<g transform="translate(${x} ${y}) scale(${s}) translate(${-VIEW.x} ${-VIEW.y})">${inner(key)}</g>`;
  };
  const sheet = (w, h, body) => sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="100%" height="100%" fill="#09090B"/>${body}</svg>`)).png().toBuffer();

  // 1. Side-by-side on #09090B.
  {
    const h = 120, gap = 60, w = MARKS.length * (VIEW.w * h / VIEW.h) + (MARKS.length + 1) * gap;
    let x = gap;
    const body = MARKS.map((m) => { const g = markAt(m.key, x, 90, h); x += VIEW.w * h / VIEW.h + gap; return g; }).join('');
    writeFileSync(join(BRAND, 'previews', 'side-by-side.png'), await sheet(Math.round(w), 300, body));
  }
  // 2. Small sizes: 28, 32 and 40px tall, at 1x and 2x density.
  for (const dpr of [1, 2]) {
    const rows = [28, 32, 40];
    let y = 20 * dpr;
    const body = rows.map((h) => {
      let x = 20 * dpr;
      const row = MARKS.map((m) => { const g = markAt(m.key, x, y, h * dpr); x += (VIEW.w * h / VIEW.h + 24) * dpr; return g; }).join('');
      y += (h + 24) * dpr;
      return row;
    }).join('');
    writeFileSync(join(BRAND, 'previews', `small-sizes@${dpr}x.png`), await sheet(Math.round((5 * (VIEW.w * 40 / VIEW.h + 24) + 40) * dpr), y + 20 * dpr, body));
  }
  // 3. Large: one mark per row at 400px tall.
  {
    const h = 400;
    const body = MARKS.map((m, i) => markAt(m.key, 80, 60 + i * (h + 60), h)).join('');
    writeFileSync(join(BRAND, 'previews', 'large.png'), await sheet(Math.round(VIEW.w * h / VIEW.h + 160), 60 + MARKS.length * (h + 60), body));
  }
  console.log(`Built ${MARKS.length} marks into ${OUT} and PNGs/previews into ${BRAND}.`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch((err) => { console.error(err); process.exit(1); });
}
