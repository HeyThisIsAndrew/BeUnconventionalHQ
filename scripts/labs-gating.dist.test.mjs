/**
 * SECURITY-009, built output: a production build has no lab pages and no
 * ?typo boot script; a preview build has the labs. Decided by the same
 * labsEnabled() the config used, from the same environment.
 */
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { labsEnabled, LAB_ROUTES } from '../src/lib/preview-origin.mjs';

const DIST = 'dist/client';
assert.ok(existsSync(DIST), 'no dist/client: run npm run build first');
let n = 0;
const check = (name, fn) => { fn(); n++; console.log(`  ✓ ${name}`); };
const labs = process.env.PUBLIC_ENABLE_LABS
  ? process.env.PUBLIC_ENABLE_LABS === 'true'
  : labsEnabled(process.env, 'build');
const walk = (d) => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : [p]; });
const html = walk(DIST).filter((f) => f.endsWith('.html'));
const labPages = html.filter((f) => /\/(lab|design-lab)\//.test(f.slice(DIST.length)));
const withBoot = html.filter((f) => readFileSync(f, 'utf8').includes('hq_typo_preview'));
if (labs) {
  check(`this build is a preview: ${labPages.length} lab page(s) built`, () => assert.ok(labPages.length >= LAB_ROUTES.length));
} else {
  check('this production build has no lab pages (they 404)', () => assert.deepEqual(labPages, []));
  check(`no production page ships the ?typo boot script (${html.length} pages)`, () => assert.deepEqual(withBoot, []));
}
console.log(`\n✅ labs gating (dist): ${n} checks passed.`);
