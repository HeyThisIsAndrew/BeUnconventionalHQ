/**
 * The audience figures /press, /press/kit, and /media-kit print, from one
 * shared place so numbers and as-of dates cannot drift across pages.
 *
 * Synced numbers only, never typed in: the Sanity `mediaKitStats` document
 * when the page has it, else its local copy (social-stats.json, written by
 * the same sync), else the YouTube Analytics cache (channel-stats.json). A
 * figure with no source is 0, which the kits print as "N/A", never a guess.
 * Each date is the day its numbers were read, formatted in America/Los_Angeles.
 */
import channelStats from '../data/cache/channel-stats.json';
import socialStats from '../data/cache/social-stats.json';

export interface AudienceStats {
  youtubeViews: number;
  youtubeSubscribers: number;
  instagramFollowers: number;
  tiktokFollowers: number;
  /** When the follower and view counts were read (ISO), or ''. */
  followersAsOf: string;
  /** When YouTube Analytics was read (ISO), or ''. */
  analyticsAsOf: string;
}

export interface LifetimeYoutubeViews {
  /** Raw integer view count from the verified source, or 0 if unavailable. */
  raw: number;
  /** Compact formatted count (e.g. "469.2K"), or "N/A" if unavailable. */
  formatted: string;
  /** ISO timestamp from the exact source that supplied `raw`, or ''. */
  asOfIso: string;
  /** Human-readable date in America/Los_Angeles (e.g. "Dec 20, 2026"), or ''. */
  asOfDate: string;
}

const compactFormatter = new Intl.NumberFormat('en-US', {
  notation: 'compact',
  compactDisplay: 'short',
  maximumFractionDigits: 1,
});

export function formatAudienceDate(iso: unknown): string {
  const d = typeof iso === 'string' && iso ? new Date(iso) : null;
  return d && !Number.isNaN(d.getTime())
    ? new Intl.DateTimeFormat('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
        timeZone: 'America/Los_Angeles',
      }).format(d)
    : '';
}

const num = (...values: unknown[]): number => {
  for (const v of values) if (typeof v === 'number' && v > 0) return v;
  return 0;
};

export function audienceStats(sanityStats: any = null): AudienceStats {
  const social: any = socialStats;
  const channel: any = channelStats;
  return {
    youtubeViews: num(sanityStats?.youtube?.viewCount, social?.youtube?.viewCount, channel?.totalViews),
    youtubeSubscribers: num(sanityStats?.youtube?.followerCount, social?.youtube?.followerCount, channel?.followers),
    instagramFollowers: num(sanityStats?.instagram?.followerCount, social?.instagram?.followerCount),
    tiktokFollowers: num(sanityStats?.tiktok?.followerCount, social?.tiktok?.followerCount),
    followersAsOf: String(sanityStats?.lastSyncedAt || social?.lastSyncedAt || ''),
    analyticsAsOf: String(channel?.fetchedAt || ''),
  };
}

/**
 * Single shared source for lifetime YouTube views and its verified as-of date.
 * Pairs `raw` with the exact timestamp of whichever source supplied it so the
 * number and its date can never disagree across /press, /press/kit, and /media-kit.
 */
export function lifetimeYoutubeViews(sanityStats: any = null): LifetimeYoutubeViews {
  const social: any = socialStats;
  const channel: any = channelStats;

  let raw = 0;
  let asOfIso = '';

  if (typeof sanityStats?.youtube?.viewCount === 'number' && sanityStats.youtube.viewCount > 0) {
    raw = sanityStats.youtube.viewCount;
    asOfIso = String(sanityStats?.lastSyncedAt || '');
  } else if (typeof social?.youtube?.viewCount === 'number' && social.youtube.viewCount > 0) {
    raw = social.youtube.viewCount;
    asOfIso = String(social?.lastSyncedAt || '');
  } else if (typeof channel?.totalViews === 'number' && channel.totalViews > 0) {
    raw = channel.totalViews;
    asOfIso = String(channel?.fetchedAt || '');
  }

  return {
    raw,
    formatted: raw > 0 ? compactFormatter.format(raw) : 'N/A',
    asOfIso,
    asOfDate: formatAudienceDate(asOfIso),
  };
}

/** Static shared value for /press, /press/kit, and local fallback on /media-kit. */
export const LIFETIME_YOUTUBE_VIEWS: LifetimeYoutubeViews = lifetimeYoutubeViews();
