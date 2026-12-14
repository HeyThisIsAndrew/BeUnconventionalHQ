/*
  The homepage Featured shelf's YouTube frame is sized by CSS alone.

  The recurring iOS landscape bug (the picture shoved right, a black band
  down the left) is YouTube laying its video out for a canvas wider than the
  frame it sits in. On 2026-08-16 it was measured on an iPhone as the
  frame's width/height ATTRIBUTES (YT.Player's 640x360 default) disagreeing
  with its rendered size. Three fixes since tried to keep those attributes
  correct at particular moments; this one removes them, as the /feed hero's
  frame (which does not band) never had them. Each check below is one of the
  ways the attributes, or a second source of geometry, could come back.
  Source-level, because the bug only shows on a real iPhone and YouTube is
  not reachable from CI.
*/
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
/** Source with comments stripped, so prose about a pattern never trips a check. */
const code = (s) =>
  s.replace(/\{\/\*[\s\S]*?\*\/\}/g, '').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

const FH = code(read('src/components/FeaturedHighlights.astro'));
const script = FH.slice(FH.indexOf('<script>'));
const style = FH.slice(FH.indexOf('<style>'), FH.indexOf('</style>'));

let passed = 0;
let failed = 0;
function test(name, fn) {
  try {
    fn();
    console.log(`  ✓ ${name}`);
    passed++;
  } catch (err) {
    console.error(`  ✗ ${name}\n    ${err.message}`);
    failed++;
  }
}

console.log('The Featured shelf\'s player frame has one size, the CSS one:');

test('the shelf builds its own frame and hands it to YT.Player', () => {
  assert.match(script, /createElement\('iframe'\)/, 'the frame must be ours, not one YT.Player creates with size attributes');
  assert.match(script, /new win\.YT\.Player\(frame,/, 'YT.Player must be given the frame, not a placeholder div');
  assert.doesNotMatch(script, /fh-player-target/, 'the placeholder YT.Player replaced (and sized) is back');
});

test('YT.Player is never given a width or height', () => {
  const ctor = script.slice(script.indexOf('new win.YT.Player('), script.indexOf('onStateChange: onPlayerStateChange'));
  assert.doesNotMatch(ctor, /\bwidth\s*:|\bheight\s*:/, 'a width/height option writes size attributes onto the frame');
});

test('nothing writes a size onto the frame afterwards', () => {
  assert.doesNotMatch(script, /\.setSize\(/, 'setSize() writes width/height attributes; the frame is sized by CSS');
  assert.doesNotMatch(script, /setAttribute\('(width|height)'/, 'a size attribute set by hand');
  assert.doesNotMatch(script, /frame\.(width|height)\s*=/, 'a size attribute set by property');
  assert.match(script, /removeAttribute\('width'\)[\s\S]*?removeAttribute\('height'\)/, 'the strip guard is gone');
  assert.match(script, /onReady:[\s\S]*?stripFrameSize\(/, 'the frame must be stripped again once the player is ready');
});

test('the layer is placed by CSS, not measured by script', () => {
  assert.doesNotMatch(script, /placePlayerLayer|playerLayer\.style\./, 'the layer is positioned by script again');
  assert.doesNotMatch(script, /ResizeObserver/, 'a resize re-measure is back for a frame CSS already sizes');
  const layer = style.match(/\.fh-player-layer\)\s*\{([^}]*)\}/)?.[1] ?? '';
  assert.match(layer, /aspect-ratio:\s*16\s*\/\s*9/, 'the layer must be a 16:9 box in CSS');
  assert.match(layer, /width:\s*calc\(100% - 2px\)/, 'the layer must span the card inside its 1px border');
});

test('the frame fills its box with no transform (hard rule 3 neighbourhood)', () => {
  const frame = style.match(/\.fh-player-layer iframe\)\s*\{([^}]*)\}/)?.[1] ?? '';
  assert.match(frame, /inset:\s*0/);
  assert.match(frame, /width:\s*100%/);
  assert.match(frame, /height:\s*100%/);
  assert.doesNotMatch(frame, /transform/, 'a transform on the frame puts it on its own compositing layer');
});

test('no autoplay=1, and the frame can go fullscreen (hard rule 11)', () => {
  assert.doesNotMatch(script, /autoplay[=:]\s*'?1/, 'the embed must be started by command after onReady');
  assert.match(script, /enablejsapi:\s*'1'/, 'YT.Player can only drive a frame that enables the JS API');
  assert.match(script, /allowFullscreen = true/);
});

/*
  Reported 2026-12-14: home, then /feed, then home again, and a press on
  Featured opened the site's modal instead of playing in the box. The press
  went to the modal whenever YT.Player had not reported onReady, which after
  a client-side navigation it may not. Featured plays in place, always.
*/
test('a press plays in the box even when the player is not ready (never the modal)', () => {
  const handler = script.slice(script.indexOf("const inlineVideoButtons"), script.indexOf('NO RE-MEASURE ON ROTATION'));
  assert.ok(handler.length > 200, 'could not find the inline-video handler');
  assert.doesNotMatch(handler, /if \(!player \|\| !playerReady[^)]*\)\s*\{[\s\S]{0,200}hqOpenVideo/,
    'an unready player must not send the press to the modal');
  assert.match(handler, /startInPlace\(videoId, mediaContainer\)/, 'the unready path must start the video in place');
  const modalCalls = handler.match(/hqOpenVideo/g) || [];
  assert.ok(modalCalls.length <= 2, 'the modal is only for a card with no media box (or no frame at all)');
  assert.match(handler, /if \(!mediaContainer \|\| !videoId\)/, 'the modal guard must be the missing media box only');
});

test('startInPlace drives the frame through playWhenReady, with sound, and adopts it later', () => {
  assert.match(script, /import \{ playWhenReady \} from '\.\.\/lib\/youtube-start'/);
  const fn = script.slice(script.indexOf('function startInPlace('), script.indexOf('function stopInPlace('));
  assert.match(fn, /playWhenReady\(frame, \{ alreadyLoaded, unmute: true \}\)/, 'the press must unmute and wait for the player');
  assert.match(fn, /buildPlayerFrame\(videoId\)/, 'with no frame yet, one is built in the box');
  const create = script.slice(script.indexOf('function createPlayer('), script.indexOf('function showVideo('));
  assert.match(create, /querySelector\('iframe\.fh-player-frame'\)/, 'createPlayer must adopt a frame a press already built, not add a second');
  assert.match(create, /if \(startedInPlace\) return;/, 'a late onReady must not restart or re-mute the reader\'s video');
  assert.match(script, /function resetInlineState\(\) \{\s*stopInPlace\(\);/, 'a slide change must stop an in-place video');
  assert.match(script, /if \(startedInPlace\) \{[\s\S]{0,200}createPlayer\(playerVideoId\)/, 'the API arriving after a press must not re-run the slide');
});

console.log(`\n${passed} passed, ${failed} failed`);
if (failed) process.exit(1);
