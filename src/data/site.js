export const site = {
  name: 'BE Unconventional HQ',
  short: 'Unconventional HQ',
  tagline: 'Where nerd culture gets cinematic',
  description:
    'A cinematic creator hub for film, TV, games, and live events: reviews, reactions, and deep dives from BE Unconventional HQ.',
  url: 'https://beunconventionalhq.com/',
  image: 'https://beunconventionalhq.com/og-image.png',
  /* Reference only: nothing reads this. GA4 runs inside the GTM container
     (GTM-PDDF3D6K), whose tag G-FWG8KL9Z5M reports to property 555912893.
     It held a stale id (G-CF16HJW04T) until the 2026-12 audit (SEO-008). */
  ga4: 'G-FWG8KL9Z5M',

  /**
   * Google AdSense publisher ID, as AdSense shows it ("ca-pub-" followed by
   * digits), or '' until the account exists. Setting it is the ONLY step
   * needed to connect the site: the next build emits Google's site-ownership
   * tag (<meta name="google-adsense-account">, Layout.astro) and the matching
   * seller line in /ads.txt (src/pages/ads.txt.ts).
   *
   * It loads no ad script. Where ads appear is a separate decision; the CSP
   * in public/_headers already allows Google's ad hosts for when it is made.
   */
  adsensePublisherId: '',

  /**
   * Show the "Past Event Archive" section on /events (owner, 2026-12-17:
   * default OFF). Off hides only the section and every link to it (the
   * /events section and the search palette entry). Past events keep their
   * records, their own URLs and coverage, /events/archive still builds, and
   * they still appear in feeds and hubs.
   */
  showPastEventArchive: false,

  /**
   * Primary navigation — the single source for BOTH the navbar and the footer.
   *
   * These two used to hardcode their own copies of this list, which is why
   * adding a section meant editing two files and hoping you found both.
   *
   * `href` is the path WITHOUT a leading slash; the navbar adds it and uses
   * the bare value for active-state matching.
   *
   * Order is deliberate: Feed and Intel are the two content surfaces (watch
   * and read) and sit together at the front; Events and Featured are the
   * editorial hubs; About closes.
   */
  nav: [
    { label: 'Feed', href: 'feed' },
    { label: 'Intel', href: 'intel' },
    { label: 'Events', href: 'events' },
    { label: 'Featured', href: 'featured' },
    { label: 'About', href: 'about' },
  ],

  /*
   * ─── THE CHANNEL HAS TWO URLs, AND BOTH BELONG HERE ──────────────────────
   *
   * `youtube` is the channel. `youtubeSubscribe` is the same channel with
   * `?sub_confirmation=1`, which makes YouTube open its one-click subscribe
   * dialog over the page instead of dropping the visitor on the channel and
   * leaving them to find the button. Any CTA whose ASK is "subscribe" wants
   * the second one; a link that merely points at the channel wants the first.
   *
   * Derived here rather than written out, and derived rather than assembled
   * at each call site. It had been assembled at call sites: CommercialRotator
   * carried the full URL with the parameter typed into it, and the /feed
   * hero's SUBSCRIBE button pointed at the bare channel. Two copies of one
   * handle, and the one place it mattered most was the one that lost the
   * parameter. Neither file spells the handle out now.
   */
  socials: {
    youtube: 'https://www.youtube.com/@BeUnconventionalHQ',
    get youtubeSubscribe() {
      return `${this.youtube}?sub_confirmation=1`;
    },
    instagram: 'https://www.instagram.com/beunconventionalhq',
    tiktok: 'https://www.tiktok.com/@beunconventionalhq',
    threads: 'https://www.threads.com/@beunconventionalhq',
    facebook: 'https://www.facebook.com/profile.php?id=61557980693320',
    substack: 'https://beunconventionalhq.substack.com/',
    twitter: 'https://x.com/beunconhq',
    letterboxd: 'https://letterboxd.com/beunconhq/',
    amazon: 'https://www.amazon.com/shop/influencer-0931c541',
    bluesky: 'https://bsky.app/profile/beunconventionalhq.com',
  },
};

/*
 * ─── THE OFFICIAL SOCIAL ACCOUNTS, IN ONE ORDERED LIST ────────────────────
 *
 * Every public list of the HQ's accounts reads this: the footer, /links,
 * /about's socials, the media and press kits, and the Organization `sameAs`
 * in Layout. Each used to keep its own hand-typed copy, and they drifted:
 * on 2026-12-14 the footer had nine, /links eight (no Bluesky), /about six
 * (no Bluesky, Facebook or X, and a TikTok handle that was not the account
 * it linked to), the kits six and Google's `sameAs` eight. Add a platform
 * HERE and it appears everywhere at once. `scripts/socials.test.mjs` fails
 * if any of those files goes back to a list of its own.
 *
 * `icon` keys SOCIAL_ICONS (src/data/icons.js). Official HQ accounts only:
 * the founder's personal accounts live in about.astro and the author page,
 * and must never be mixed into this list.
 */
export const OFFICIAL_SOCIALS = [
  { key: 'youtube', label: 'YouTube', icon: 'YouTube', handle: '@BeUnconventionalHQ', href: site.socials.youtube },
  { key: 'instagram', label: 'Instagram', icon: 'Instagram', handle: '@beunconventionalhq', href: site.socials.instagram },
  { key: 'tiktok', label: 'TikTok', icon: 'TikTok', handle: '@beunconventionalhq', href: site.socials.tiktok },
  { key: 'bluesky', label: 'Bluesky', icon: 'Bluesky', handle: '@beunconventionalhq.com', href: site.socials.bluesky },
  { key: 'threads', label: 'Threads', icon: 'Threads', handle: '@beunconventionalhq', href: site.socials.threads },
  { key: 'x', label: 'X', icon: 'Twitter', handle: '@beunconhq', href: site.socials.twitter },
  { key: 'facebook', label: 'Facebook', icon: 'Facebook', handle: 'BE Unconventional HQ', href: site.socials.facebook },
  { key: 'substack', label: 'Substack', icon: 'Substack', handle: 'The HQ on Substack', href: site.socials.substack },
  { key: 'letterboxd', label: 'Letterboxd', icon: 'Letterboxd', handle: '@beunconhq', href: site.socials.letterboxd },
];
