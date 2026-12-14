/*
  The configurations of the iPhone Safari player investigation (owner,
  2026-12-14). Each differs from the one before it in ONE variable, so a
  result that changes between two neighbours names its cause:

    A  the existing player inside the site Layout, #app-wrapper as shipped
       (overflow-x: clip, global-base.css).
    B  A, with #app-wrapper overflow visible on both axes. Nothing else.
    C  the same player, frame URL, start helper and page CSS in a standalone
       document: no Layout, no #app-wrapper, no global CSS, no site scripts
       (no navbar, embed-pause, ClientRouter, GTM). Same viewport meta.
    D  C's document with the standard YouTube embed: youtube.com/embed/<id>,
       no parameters, no iframe API, YouTube's own allow list. Started by
       YouTube's own play button, since there is no API to start it.
    E  D plus playsinline=1 and nothing else. Without it the iPhone embed may
       open its own fullscreen player, which would never show the strip.

  Lab only: noindex, out of the sitemap, linked from nowhere.
*/
export type PtConfigKey = 'A' | 'B' | 'C' | 'D' | 'E';

export interface PtConfig {
  key: PtConfigKey;
  label: string;
  /** The page that renders it. */
  page: '/lab/player-test' | '/lab/player-test-standalone';
  /** How the frame is built and started. */
  embed: 'site' | 'standard' | 'standard-inline';
}

export const PT_CONFIGS: PtConfig[] = [
  { key: 'A', label: 'Existing player, existing app wrapper', page: '/lab/player-test', embed: 'site' },
  { key: 'B', label: 'A with the app wrapper overflow visible on both axes', page: '/lab/player-test', embed: 'site' },
  { key: 'C', label: 'Same player in a standalone document (no Layout, wrapper, global CSS or site scripts)', page: '/lab/player-test-standalone', embed: 'site' },
  { key: 'D', label: 'Standard unmodified YouTube embed, no iframe API', page: '/lab/player-test-standalone', embed: 'standard' },
  { key: 'E', label: 'D plus playsinline=1 only', page: '/lab/player-test-standalone', embed: 'standard-inline' },
];

export const PT_VIDEO_ID = 'KYrCx3vYPsY';

/** The viewport meta Layout.astro ships, copied so C, D and E match A. */
export const SITE_VIEWPORT = 'width=device-width, initial-scale=1, viewport-fit=cover, interactive-widget=resizes-content';
