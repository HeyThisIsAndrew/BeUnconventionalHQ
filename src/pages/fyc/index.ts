/**
 * /fyc: the FYC hub's front door, decided per REQUEST (CMS-003 / FYC-004).
 *
 * It was a build-time entry in astro.config.mjs `redirects`, so the season
 * switched only when a build ran, and a static 301 is cached by browsers as
 * permanent: a reader who visited during a season kept being sent there after
 * it ended. Now it is a 302 worked out from src/data/fyc.json on the edge,
 * cached for five minutes, so a season opens and closes on its own date in
 * Los Angeles whether or not the daily rebuild has run.
 */
import type { APIRoute } from 'astro';
import fycConfig from '../../data/fyc.json';
import { fycRedirectTarget, type FycSeason } from '../../lib/fyc';

export const prerender = false;

export const GET: APIRoute = () => {
  const target = fycRedirectTarget((fycConfig as unknown as { seasons: FycSeason[] }).seasons);
  return new Response(null, {
    status: 302,
    headers: {
      Location: target,
      'Cache-Control': 'public, max-age=0, s-maxage=300, stale-while-revalidate=60',
    },
  });
};
