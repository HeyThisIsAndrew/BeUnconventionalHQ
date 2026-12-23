/**
 * The QR code on /links, drawn once and committed as src/assets/press-qr.svg.
 * It used to be a picture from api.qrserver.com, fetched only when a reader
 * opened the box, so it arrived late or not at all (Andrew, 2026-12-23).
 *
 * To point it somewhere else: change PRESS_QR_URL, then
 *   node scripts/press-qr.mjs --write
 */
import { writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const QRCode = require('qrcode-terminal/vendor/QRCode');
const Level = require('qrcode-terminal/vendor/QRCode/QRErrorCorrectLevel');

export const PRESS_QR_URL = 'https://beunconventionalhq.com/press';
export const PRESS_QR_FILE = fileURLToPath(new URL('../src/assets/press-qr.svg', import.meta.url));

export function qrSvg(url) {
  const qr = new QRCode(-1, Level.M);
  qr.addData(url);
  qr.make();
  const n = qr.getModuleCount();
  let d = '';
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      if (!qr.isDark(y, x)) continue;
      let w = 1;
      while (x + w < n && qr.isDark(y, x + w)) w++;
      d += `M${x + 4} ${y + 4}h${w}v1h-${w}z`;
      x += w;
    }
  }
  /* Four clear modules on every side: a scanner needs them. */
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n + 8} ${n + 8}" shape-rendering="crispEdges"><path fill="#fff" d="M0 0h${n + 8}v${n + 8}H0z"/><path fill="#000" d="${d}"/></svg>\n`;
}

if (process.argv.includes('--write')) writeFileSync(PRESS_QR_FILE, qrSvg(PRESS_QR_URL));
