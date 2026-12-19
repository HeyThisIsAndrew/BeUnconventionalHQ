/**
 * The audience figures BOTH kits print, from one place (owner brief P11,
 * 2026-12-17: the press kit had none, and two hand-kept copies would drift).
 *
 * Synced numbers only, never typed in: the Sanity `mediaKitStats` document
 * when the page has it, else its local copy (social-stats.json, written by
 * the same sync), else the YouTube Analytics cache (channel-stats.json). A
 * figure with no source is 0, which the kits print as "N/A", never a guess.
 * Each date is the day its numbers were read.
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
