import type { Tracker } from '../consent/trackers';

const off = import.meta.env.PUBLIC_DISABLE_ANALYTICS === 'true';
const container = off ? '' : import.meta.env.PUBLIC_GTM_ID;

/** Everything on this site that tracks a visitor. Nothing here loads before Accept. */
export const TRACKERS: Tracker[] = container ? [
  {
    id: 'gtm',
    name: 'Google Tag Manager',
    purpose: 'Loads Google Analytics, Meta Pixel, TikTok Pixel and Microsoft Clarity.',
    load: { kind: 'gtm', container, firstParty: { domain: 'beunconventionalhq.com', path: '/nlsh/gtm.js' } },
    hosts: ['www.googletagmanager.com', 'www.google-analytics.com', 'region1.google-analytics.com', 'connect.facebook.net', 'www.facebook.com', 'analytics.tiktok.com', 'www.clarity.ms', 'c.clarity.ms'],
    cookies: ['_ga', '_ga_*', '_gid', '_gcl_*', '_fbp', '_fbc', '_ttp', '_tt_*', 'ttcsid*', '_clck', '_clsk'],
    storage: ['_ga*', '_gcl_*', '_tt_*', 'tt_*', '_cl*'],
  },
] : [];
