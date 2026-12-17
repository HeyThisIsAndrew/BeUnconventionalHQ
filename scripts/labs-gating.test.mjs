/**
 * SECURITY-009: the typography and player labs are dev and branch-preview
 * only. Source checks; the built output is checked by
 * labs-gating.dist.test.mjs in `npm run test:dist`.
 */
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { labsEnabled, LAB_ROUTES } from '../src/lib/preview-origin.mjs';

let n = 0;
const check = (name, fn) => { fn(); n++; console.log(`  ✓ ${name}`); };

check('production builds have no labs; dev and branch previews do', () => {
  assert.equal(labsEnabled({}, 'build'), false, 'a local build with no branch is production-like');
  assert.equal(labsEnabled({ GITHUB_REF_NAME: 'main' }, 'build'), false);
  assert.equal(labsEnabled({ WORKERS_CI_BRANCH: 'main' }, 'build'), false);
  assert.equal(labsEnabled({ GITHUB_REF_NAME: 'fix/production-audit' }, 'build'), true);
  assert.equal(labsEnabled({ WORKERS_CI_BRANCH: 'feature-x' }, 'build'), true);
  assert.equal(labsEnabled({}, 'dev'), true);
  assert.equal(labsEnabled({ GITHUB_REF_NAME: 'main', PUBLIC_ENABLE_LABS: 'true' }, 'build'), true);
  assert.equal(labsEnabled({ GITHUB_REF_NAME: 'feature-x', PUBLIC_ENABLE_LABS: 'false' }, 'build'), false);
});

check('no lab page lives under src/pages (it would build everywhere)', () => {
  assert.ok(!existsSync('src/pages/lab'), 'src/pages/lab is back');
  assert.ok(!existsSync('src/pages/design-lab'), 'src/pages/design-lab is back');
  for (const r of LAB_ROUTES) assert.ok(existsSync(r.entrypoint), `${r.entrypoint} is missing`);
});

check('TypographyLabBoot renders only where labs are on', () => {
  const boot = readFileSync('src/components/TypographyLabBoot.astro', 'utf8');
  assert.match(boot, /const labs = import\.meta\.env\.PUBLIC_ENABLE_LABS === 'true';/);
  assert.match(boot, /\{labs && <script is:inline>/);
});

console.log(`\n✅ labs gating (source): ${n} checks passed.`);
