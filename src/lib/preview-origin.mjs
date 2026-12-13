/**
 * The branch-preview address of a branch, and the build-time stamps a
 * preview carries (astro.config.mjs).
 *
 * TWO builders publish every branch push to the SAME preview alias: the
 * Branch preview workflow (.github/workflows/branch-preview.yml) and
 * Cloudflare's own Git integration (Workers Builds). Whichever finishes last
 * is what the alias serves. On 2026-12-13 Workers Builds finished a minute
 * after the workflow, without the workflow's environment, so the preview
 * served a page with no build stamp and a share card pointed at production
 * (a 404), and two reviewers reported different builds of one commit. Both
 * builders now derive the same values from the branch, so either upload is
 * the same page.
 */

/** The DNS label the preview alias uses for a branch (branch-preview.yml). */
export function previewAlias(branch) {
  return String(branch || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/-+$/, '');
}

export function previewOrigin(branch) {
  const alias = previewAlias(branch);
  return alias ? `https://${alias}-beunconventionalhq.heythisisandrewb.workers.dev` : '';
}

/**
 * The PUBLIC_* values a build should carry. Production (main) gets nothing
 * from here: deploy.yml stamps its own sha and production shares from
 * production.
 */
export function previewBuildEnv(env) {
  const branch = (env.WORKERS_CI_BRANCH || env.CF_PAGES_BRANCH || env.GITHUB_REF_NAME || '').trim();
  if (!branch || branch === 'main' || branch === 'master') return {};
  const out = {};
  const sha = env.PUBLIC_BUILD_SHA || env.WORKERS_CI_COMMIT_SHA || env.GITHUB_SHA || '';
  if (sha) out.PUBLIC_BUILD_SHA = sha;
  out.PUBLIC_PREVIEW_ORIGIN = env.PUBLIC_PREVIEW_ORIGIN || previewOrigin(branch);
  out.PUBLIC_BUILD_SOURCE = env.PUBLIC_BUILD_SOURCE || (env.WORKERS_CI ? 'workers-builds' : env.GITHUB_ACTIONS ? 'github-actions' : 'local');
  return out;
}
