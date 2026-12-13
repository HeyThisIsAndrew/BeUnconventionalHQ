// Both preview builders (the Branch preview workflow and Cloudflare Workers
// Builds) upload to one alias; whichever finishes last is served. They must
// therefore build the same page. src/lib/preview-origin.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { previewAlias, previewOrigin, previewBuildEnv } from '../src/lib/preview-origin.mjs';

const ORIGIN = 'https://feat-fyc-hub-beunconventionalhq.heythisisandrewb.workers.dev';

test('the alias is the one branch-preview.yml and Workers Builds serve', () => {
  assert.equal(previewAlias('feat/fyc-hub'), 'feat-fyc-hub');
  assert.equal(previewAlias('Claude/Fix_Thing--'), 'claude-fix-thing');
  assert.equal(previewOrigin('feat/fyc-hub'), ORIGIN);
});

test('Workers Builds and the workflow derive the same preview values', () => {
  const sha = '2f23aff540a46e7f04aaa2582818bc4dc43a635d';
  const workers = previewBuildEnv({ WORKERS_CI: '1', WORKERS_CI_BRANCH: 'feat/fyc-hub', WORKERS_CI_COMMIT_SHA: sha });
  const actions = previewBuildEnv({ GITHUB_ACTIONS: 'true', GITHUB_REF_NAME: 'feat/fyc-hub', PUBLIC_BUILD_SHA: sha });
  assert.equal(workers.PUBLIC_BUILD_SHA, sha);
  assert.equal(actions.PUBLIC_BUILD_SHA, sha);
  assert.equal(workers.PUBLIC_PREVIEW_ORIGIN, ORIGIN);
  assert.equal(actions.PUBLIC_PREVIEW_ORIGIN, ORIGIN);
  assert.equal(workers.PUBLIC_BUILD_SOURCE, 'workers-builds');
  assert.equal(actions.PUBLIC_BUILD_SOURCE, 'github-actions');
});

test('production is never given a preview origin', () => {
  assert.deepEqual(previewBuildEnv({ WORKERS_CI_BRANCH: 'main', WORKERS_CI_COMMIT_SHA: 'abc' }), {});
  assert.deepEqual(previewBuildEnv({ GITHUB_REF_NAME: 'main', PUBLIC_BUILD_SHA: 'abc' }), {});
  assert.deepEqual(previewBuildEnv({}), {});
  const deploy = readFileSync(new URL('../.github/workflows/deploy.yml', import.meta.url), 'utf8');
  assert.doesNotMatch(deploy, /PUBLIC_PREVIEW_ORIGIN/);
});

test('astro.config applies it to every build', () => {
  const config = readFileSync(new URL('../astro.config.mjs', import.meta.url), 'utf8');
  assert.match(config, /Object\.assign\(process\.env, previewBuildEnv\(process\.env\)\);/);
  const layout = readFileSync(new URL('../src/layouts/Layout.astro', import.meta.url), 'utf8');
  assert.match(layout, /<meta name="build-sha" content=\{import\.meta\.env\.PUBLIC_BUILD_SHA\} \/>/);
  assert.match(layout, /<meta name="build-source" content=\{import\.meta\.env\.PUBLIC_BUILD_SOURCE\} \/>/);
});
