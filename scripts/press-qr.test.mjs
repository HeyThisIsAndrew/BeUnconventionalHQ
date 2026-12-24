/** The /links QR code is part of the page, and it is the code for /press. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PRESS_QR_FILE, PRESS_QR_URL, qrSvg } from './press-qr.mjs';

assert.equal(readFileSync(PRESS_QR_FILE, 'utf8'), qrSvg(PRESS_QR_URL), 'src/assets/press-qr.svg is stale: node scripts/press-qr.mjs --write');
const page = readFileSync('src/pages/links.astro', 'utf8');
assert.match(page, /<PressQr\b/, '/links draws the code inline');
assert.doesNotMatch(page, /src="https?:/, '/links waits on no other site for a picture');
console.log('press-qr: ok');
