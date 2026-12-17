/*
  The configurations of the iPhone Safari player investigation (owner,
  2026-12-14). Each differs from a neighbor in ONE variable, so a result that
  changes between two neighbors names its cause:

    A   the existing player inside the site Layout, #app-wrapper as shipped
        (overflow-x: clip, global-base.css), viewport-fit=cover.
    B   A, with #app-wrapper overflow visible on both axes. Nothing else.
    A0  A without viewport-fit=cover. Nothing else.
    C   the same player, frame URL, start helper and page CSS in a standalone
        document: no Layout, no #app-wrapper, no global CSS, no site scripts
        (no navbar, embed-pause, ClientRouter, GTM). Same viewport meta as A.
    C0  C without viewport-fit=cover. Nothing else.
    D   C's document with the standard YouTube embed: youtube.com/embed/<id>,
        no parameters, no iframe API, YouTube's own allow list + allowfullscreen.
        Started by YouTube's own play button, since there is no API to start it.
    E   D plus playsinline=1 and nothing else. Without it the iPhone embed may
        open its own fullscreen player, which would never show the strip.

  Lab only: noindex, out of the sitemap, linked from nowhere.
*/
export type PtConfigKey = 'A' | 'B' | 'A0' | 'C' | 'C0' | 'D' | 'E';

export type PtRouteKind = 'layout' | 'layout-nocover' | 'standalone' | 'standalone-nocover';

export interface PtConfig {
  key: PtConfigKey;
  shortLabel: string;
  label: string;
  /** The page that renders it. */
  page:
    | '/lab/player-test'
    | '/lab/player-test-nocover'
    | '/lab/player-test-standalone'
    | '/lab/player-test-standalone-nocover';
  /** Direct link target for full-reload switching. */
  href: string;
  /** Whether viewport-fit=cover is included. */
  viewport: 'cover' | 'no-cover';
  /** How the frame is built and started. */
  embed: 'site' | 'standard' | 'standard-inline';
}

export const PT_CONFIGS: PtConfig[] = [
  {
    key: 'A',
    shortLabel: 'A: Layout + cover + clip',
    label: 'Existing player, existing #app-wrapper (overflow-x: clip), viewport-fit=cover',
    page: '/lab/player-test',
    href: '/lab/player-test?config=A',
    viewport: 'cover',
    embed: 'site',
  },
  {
    key: 'B',
    shortLabel: 'B: Layout + cover + visible',
    label: 'A with #app-wrapper overflow visible on both axes',
    page: '/lab/player-test',
    href: '/lab/player-test?config=B',
    viewport: 'cover',
    embed: 'site',
  },
  {
    key: 'A0',
    shortLabel: 'A0: Layout, no cover',
    label: 'A without viewport-fit=cover',
    page: '/lab/player-test-nocover',
    href: '/lab/player-test-nocover',
    viewport: 'no-cover',
    embed: 'site',
  },
  {
    key: 'C',
    shortLabel: 'C: Standalone + cover',
    label: 'Same player in a standalone document (no Layout, wrapper, global CSS or site scripts), viewport-fit=cover',
    page: '/lab/player-test-standalone',
    href: '/lab/player-test-standalone?config=C',
    viewport: 'cover',
    embed: 'site',
  },
  {
    key: 'C0',
    shortLabel: 'C0: Standalone, no cover',
    label: 'C without viewport-fit=cover',
    page: '/lab/player-test-standalone-nocover',
    href: '/lab/player-test-standalone-nocover',
    viewport: 'no-cover',
    embed: 'site',
  },
  {
    key: 'D',
    shortLabel: 'D: Standard YT embed',
    label: 'Standard unmodified youtube.com/embed/KYrCx3vYPsY, no query params, no iframe API',
    page: '/lab/player-test-standalone',
    href: '/lab/player-test-standalone?config=D',
    viewport: 'cover',
    embed: 'standard',
  },
  {
    key: 'E',
    shortLabel: 'E: Standard YT + playsinline',
    label: 'D plus playsinline=1 only',
    page: '/lab/player-test-standalone',
    href: '/lab/player-test-standalone?config=E',
    viewport: 'cover',
    embed: 'standard-inline',
  },
];

export const PT_VIDEO_ID = 'KYrCx3vYPsY';

/** The viewport meta Layout.astro ships, copied so C, D and E match A. */
export const SITE_VIEWPORT =
  'width=device-width, initial-scale=1, viewport-fit=cover, interactive-widget=resizes-content';

/** Same viewport meta without viewport-fit=cover, for single-variable A0 and C0. */
export const SITE_VIEWPORT_NO_COVER =
  'width=device-width, initial-scale=1, interactive-widget=resizes-content';

export function getPtConfig(key: PtConfigKey): PtConfig {
  return PT_CONFIGS.find((c) => c.key === key) ?? PT_CONFIGS[0];
}

export function resolvePtConfig(routeKind: PtRouteKind, search: string): PtConfig {
  if (routeKind === 'layout-nocover') return getPtConfig('A0');
  if (routeKind === 'standalone-nocover') return getPtConfig('C0');
  const param = new URLSearchParams(search).get('config');
  if (routeKind === 'standalone') {
    if (param === 'D') return getPtConfig('D');
    if (param === 'E') return getPtConfig('E');
    return getPtConfig('C');
  }
  return param === 'B' ? getPtConfig('B') : getPtConfig('A');
}
