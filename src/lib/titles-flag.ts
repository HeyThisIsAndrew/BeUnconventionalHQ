/**
 * Build-time gate for the Titles directory (/titles) and title
 * hub pages (/titles/[slug]).
 *
 * astro.config.mjs resolves `titlesEnabled(process.env, command)` from
 * src/lib/preview-origin.mjs and propagates it into both
 * `process.env.PUBLIC_ENABLE_TITLES` and Vite's
 * `import.meta.env.PUBLIC_ENABLE_TITLES`, so prerendered pages, SSR routes
 * (such as /api/mcp), and route injection always agree.
 *
 * On unless the build set PUBLIC_ENABLE_TITLES=false. Reads only what the
 * config stamped, never NODE_ENV or a query parameter.
 */
export function isTitlesEnabled(): boolean {
  try {
    return import.meta.env.PUBLIC_ENABLE_TITLES === 'true';
  } catch {
    return typeof process !== 'undefined' && process.env?.PUBLIC_ENABLE_TITLES === 'true';
  }
}
