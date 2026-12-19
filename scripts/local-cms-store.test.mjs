/*
  THE LOCAL CMS WRITE GUARD.

  Every case here is one that a running dev server accepted and wrote, before
  the guard existed. They were reproduced against `npm run dev` with curl, not
  imagined:

    POST 'null' to /api/local-cms/articles  -> {"success":true}, and
      src/data/articles.json became the four bytes `null`
    POST '[]'   to /api/local-cms/videos    -> {"success":true}, and
      src/data/videos.json lost all 211 documents

  The second is the one to keep in mind. `[]` is valid JSON AND the right type,
  and it is exactly what a React editor holds when a fetch failed and its state
  initialised to an empty list. The store it wipes carries editorial fields the
  YouTube sync seeds once and never rewrites (CLAUDE.md hard rule 5), so a wipe
  is not recoverable by re-running the syncs.
*/
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { validateStorePayload, serializeStore } from '../src/lib/local-cms-store.mjs';

let passed = 0;
let failed = 0;
function test(name, fn) {
  try { fn(); console.log(`  ✓ ${name}`); passed += 1; }
  catch (e) { console.log(`  ✗ ${name}\n    ${e.message}`); failed += 1; }
}

console.log('\nLocal CMS write guard:');

/* ── The writes that must be refused ─────────────────────────────────────── */

test('a syntactically broken body is refused', () => {
  const r = validateStorePayload('{"broken": ', 'articles.json');
  assert.equal(r.ok, false);
  assert.equal(r.status, 400);
  assert.match(r.error, /left untouched/);
});

test('an empty body is refused', () => {
  const r = validateStorePayload('', 'articles.json');
  assert.equal(r.ok, false);
  assert.equal(r.status, 400);
});

test('bare null is refused, though it parses', () => {
  const r = validateStorePayload('null', 'articles.json');
  assert.equal(r.ok, false, 'null parses as valid JSON and used to be written verbatim');
  assert.match(r.error, /got null/);
});

test('an EMPTY ARRAY is refused, though it parses AND is the right type', () => {
  const r = validateStorePayload('[]', 'videos.json');
  assert.equal(r.ok, false,
    'this is the one that wiped 211 documents: valid JSON, correct type, and ' +
    'exactly what a failed fetch leaves in an editor\'s state');
  assert.match(r.error, /blank videos\.json/);
  assert.match(r.error, /never restored by a sync/,
    'the message must say why this is unrecoverable, not just that it was refused');
});

test('an object is refused', () => {
  const r = validateStorePayload('{}', 'videos.json');
  assert.equal(r.ok, false);
  assert.match(r.error, /got an object/);
});

for (const [label, body, shape] of [['a string', '"hello"', 'a string'], ['a number', '7', 'a number']]) {
  test(`${label} is refused`, () => {
    const r = validateStorePayload(body, 'videos.json');
    assert.equal(r.ok, false);
    assert.match(r.error, new RegExp(`got ${shape}`));
  });
}

test('the store being written is named in every refusal', () => {
  for (const body of ['{"broken": ', 'null', '[]', '{}']) {
    const r = validateStorePayload(body, 'articles.json');
    assert.equal(r.ok, false);
    assert.match(r.error, /articles\.json/,
      `"${body}" was refused without saying which file was spared`);
  }
});

/* ── The writes that must still go through ───────────────────────────────── */

test('a normal array of documents is accepted', () => {
  const r = validateStorePayload('[{"_id":"a"},{"_id":"b"}]', 'videos.json');
  assert.equal(r.ok, true);
  assert.equal(r.parsed.length, 2);
});

test('a single remaining document is accepted', () => {
  /*
    The guard stops a store being BLANKED, not a store getting smaller.
    Deleting down to one article is a thing an editor legitimately does, and a
    rule that guessed at intent would block real edits to catch a case the
    empty check already covers.
  */
  const r = validateStorePayload('[{"_id":"only-one"}]', 'articles.json');
  assert.equal(r.ok, true);
});

test('shrinking a large store is still allowed', () => {
  const many = JSON.stringify(Array.from({ length: 211 }, (_, i) => ({ _id: `d${i}` })));
  const few = JSON.stringify([{ _id: 'd0' }, { _id: 'd1' }]);
  assert.equal(validateStorePayload(many, 'videos.json').ok, true);
  assert.equal(validateStorePayload(few, 'videos.json').ok, true,
    'going from 211 documents to 2 is a big delete, but it is the editor\'s call');
});

/* ── serializeStore: the store on disk stays mergeable ──────────────────── */

test('a minified payload is written back pretty-printed', () => {
  /*
    The exact regression: LocalCmsApp posts `JSON.stringify(docs)` with no
    indent, which collapsed all 9,781 lines of videos.json onto one and left
    the sync-json merge driver with nothing to merge per document.
  */
  const minified = '[{"_id":"a","title":"One"},{"_id":"b","title":"Two"}]';
  const check = validateStorePayload(minified, 'videos.json');
  assert.equal(check.ok, true);
  const out = serializeStore(check.parsed);
  assert.ok(out.split('\n').length > 5, 'expected one field per line, got a single line');
  assert.match(out, /^\[\n {2}\{\n {4}"_id": "a"/, 'expected two-space indentation');
});

test('serializeStore ends the file with exactly one newline', () => {
  const out = serializeStore([{ _id: 'a' }]);
  assert.ok(out.endsWith('}\n]\n'), 'expected a trailing newline');
  assert.ok(!out.endsWith('\n\n'), 'expected exactly one trailing newline');
});

test('serializeStore round-trips the documents unchanged', () => {
  const docs = [{ _id: 'a', nested: { keep: [1, 2] }, empty: '' }, { _id: 'b' }];
  assert.deepEqual(JSON.parse(serializeStore(docs)), docs);
});

/* ── Every CMS write path re-serialises ─────────────────────────────────── */

test('no local-cms handler writes the raw request body', () => {
  /*
    THE FIX FOR ONE HANDLER IS NOT THE FIX FOR THE STORE.

    serializeStore was added to `/api/local-cms/videos` and described as
    enforcing the format "at the single point every write passes through".
    There are TWO points — `/api/local-cms/articles` has its own handler — and
    it kept writing the POST body verbatim, so one save flattened
    articles.json from 415 lines to a single line and the sync-json merge
    driver had nothing to merge per document.

    This reads astro.config.mjs rather than restating what it should contain,
    so a THIRD store handler cannot be added with the raw-body write and go
    unnoticed.
  */
  const config = fs.readFileSync(new URL('../astro.config.mjs', import.meta.url), 'utf8');

  const rawWrites = config.match(/fs\.writeFileSync\(\s*tmpPath\s*,\s*body\b/g) ?? [];
  assert.equal(
    rawWrites.length,
    0,
    'a local-cms handler still writes the raw POST body; it must write serializeStore(check.parsed) ' +
      'so the store stays line-per-field and mergeable',
  );

  const serialised = config.match(/fs\.writeFileSync\(\s*tmpPath\s*,\s*serializeStore\(/g) ?? [];
  assert.ok(
    serialised.length >= 2,
    `expected every store handler to re-serialise, found ${serialised.length} (videos and articles are both stores)`,
  );
});

// ─── CMS-001/002 (production audit 2026-12-16) ───────────────────────────
{
  const { validatePromotionPayload } = await import('../src/lib/local-cms-store.mjs');
  const fs = await import('node:fs');
  const read = (rel) => fs.readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');
  const assert = (await import('node:assert/strict')).default;
  let n = 0;
  const t = (name, fn) => { fn(); n += 1; console.log(`  ok  ${name}`); };

  t('promotion: the committed promotion.json passes its own validator', () => {
    const r = validatePromotionPayload(read('src/data/promotion.json'));
    assert.equal(r.ok, true, r.error);
  });
  t('promotion: bad bodies never reach the disk', () => {
    for (const body of ['null', '[]', '"x"', '{', JSON.stringify({ items: { 'foo': {} } }),
      JSON.stringify({ items: { 'article:1': { lifecycle: 'forever' } } }),
      JSON.stringify({ items: { 'article:1': { promoteUntil: '12/01/2026' } } }),
      JSON.stringify({ items: { 'article:1': { lifecycle: 'event-bound' } } }),
      JSON.stringify({ skipLatest: ['228746986'] }),
      JSON.stringify({ campaignPromoDays: 0 })]) {
      assert.equal(validatePromotionPayload(body).ok, false, body);
    }
  });
  t('promotion: the dev endpoint exists and validates before writing', () => {
    const cfg = read('astro.config.mjs');
    assert.match(cfg, /'\/api\/local-cms\/promotion'/);
    assert.match(cfg, /validatePromotionPayload\(Buffer\.concat\(chunks\)/);
  });
  t('promotion: the CMS has the Promotion tab and saves through the endpoint', () => {
    const app = read('src/components/admin/LocalCmsApp.tsx');
    assert.match(app, /Promotion: 'Promotion & Lifecycle'/);
    assert.match(app, /fetch\('\/api\/local-cms\/promotion', \{ method: 'POST'/);
  });
  t('schema parity: every field the store carries on event/featuredBrand/video is declared', () => {
    const docs = JSON.parse(read('src/data/videos.json'));
    for (const [type, file] of [['event', 'schema/event.ts'], ['featuredBrand', 'schema/featuredBrand.ts'], ['video', 'schema/video.ts']]) {
      const names = new Set([...read(file).matchAll(/name:\s*['"]([A-Za-z0-9_]+)['"]/g)].map((m) => m[1]));
      const used = new Set(docs.filter((d) => d._type === type).flatMap((d) => Object.keys(d)));
      const missing = [...used].filter((k) => !k.startsWith('_') && !names.has(k));
      assert.deepEqual(missing, [], `${file} lacks ${missing.join(', ')}`);
    }
  });
  t('schema parity: the new lifecycle fields are in the schema AND the CMS', () => {
    const app = read('src/components/admin/LocalCmsApp.tsx');
    const ev = read('schema/event.ts');
    for (const f of ['timeZone', 'isDateTbd', 'coverageMode', 'signUpLabel']) {
      assert.match(ev, new RegExp(`name: '${f}'`), `schema/event.ts: ${f}`);
      assert.match(app, new RegExp(`\\b${f}\\b`), `LocalCmsApp: ${f}`);
    }
  });
  t('homepage-featured-settings says what production does (rotation, no series)', () => {
    const s = JSON.parse(read('src/data/videos.json')).find((d) => d._id === 'homepage-featured-settings');
    assert.equal(s.mode, 'mixed');
    assert.equal(s.series, '');
  });
  console.log(`CMS-001/002: ${n} checks passed.`);
}

console.log(failed === 0 ? `\n✅ ${passed} passed, 0 failed.\n` : `\n❌ ${passed} passed, ${failed} failed.\n`);
process.exit(failed === 0 ? 0 : 1);
