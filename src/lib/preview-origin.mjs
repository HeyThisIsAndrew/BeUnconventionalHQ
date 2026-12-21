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

/**
 * Whether this build serves the internal lab routes (/design-lab/typography,
 * /lab/player-test*) and the `?typo=` boot script they depend on
 * (SECURITY-009). Dev and branch previews do; production (main, or a local
 * build with no branch) does not, so those URLs are 404 there and no
 * production page ships the lab's head script. PUBLIC_ENABLE_LABS forces it
 * either way ('true' / 'false').
 */
export function labsEnabled(env, command) {
  if (env.PUBLIC_ENABLE_LABS === 'true') return true;
  if (env.PUBLIC_ENABLE_LABS === 'false') return false;
  if (command === 'dev') return true;
  const branch = (env.WORKERS_CI_BRANCH || env.CF_PAGES_BRANCH || env.GITHUB_REF_NAME || '').trim();
  return !!branch && branch !== 'main' && branch !== 'master';
}

/** The lab routes, served only where labsEnabled() is true. */
export const LAB_ROUTES = [
  { pattern: '/design-lab/typography', entrypoint: 'src/dev-routes/design-lab/typography.astro' },
  { pattern: '/lab/player-test', entrypoint: 'src/dev-routes/lab/player-test.astro' },
  { pattern: '/lab/player-test-nocover', entrypoint: 'src/dev-routes/lab/player-test-nocover.astro' },
  { pattern: '/lab/player-test-standalone', entrypoint: 'src/dev-routes/lab/player-test-standalone.astro' },
  { pattern: '/lab/player-test-standalone-nocover', entrypoint: 'src/dev-routes/lab/player-test-standalone-nocover.astro' },
];

/**
 * Whether this build serves the experimental Titles directory (/titles) and
 * title hubs (/titles/[slug]), plus any links or search entries pointing at
 * them. Dev and non-main branch previews do; production (main, master, or an
 * unknown/unset branch) does not, so those URLs 404 there and zero production
 * pages, search entries, or structured data reference them.
 * PUBLIC_ENABLE_TITLES forces it either way ('true' / 'false').
 */
export function titlesEnabled(env, command) {
  if (env?.PUBLIC_ENABLE_TITLES === 'true') return true;
  if (env?.PUBLIC_ENABLE_TITLES === 'false') return false;
  if (command === 'dev') return true;
  const branch = (env?.WORKERS_CI_BRANCH || env?.CF_PAGES_BRANCH || env?.GITHUB_REF_NAME || '').trim();
  return !!branch && branch !== 'main' && branch !== 'master';
}

/** The experimental Titles routes, served only where titlesEnabled() is true. */
export const TITLE_ROUTES = [
  { pattern: '/titles', entrypoint: 'src/dev-routes/titles/index.astro' },
  { pattern: '/titles/[slug]', entrypoint: 'src/dev-routes/titles/[slug].astro' },
];
