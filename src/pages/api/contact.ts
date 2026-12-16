/**
 * The retired contact relay (SECURITY-001 / PRESS-007, owner's call 2026-12-16).
 *
 * This URL used to relay any JSON POST to press@ through Resend. No form on
 * the site has called it since /collaborations moved to `mailto:` links, so it
 * was an open, unauthenticated mail relay into the owner's inbox. POST now
 * answers 410 Gone and sends nothing. GET keeps its 301 to /collaborations so
 * a crawler that once found this URL lands somewhere useful.
 */
import type { APIRoute } from 'astro';

// On-demand like the other /api routes: there is no page to prerender.
export const prerender = false;

export const GET: APIRoute = () => {
  return new Response(null, {
    status: 301,
    headers: {
      Location: '/collaborations',
      'X-Robots-Tag': 'noindex',
      'Cache-Control': 'public, max-age=86400',
    },
  });
};

export const POST: APIRoute = () => {
  return new Response(
    JSON.stringify({ error: 'This contact form is retired. Email press@beunconventionalhq.com instead.' }),
    {
      status: 410,
      headers: { 'Content-Type': 'application/json', 'X-Robots-Tag': 'noindex', 'Cache-Control': 'no-store' },
    },
  );
};
