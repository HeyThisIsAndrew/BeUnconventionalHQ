/**
 * Channel originals: the HQ's own vlogs and channel updates (behind the
 * scenes, side quests, "building BE Unconventional HQ"), as opposed to
 * coverage of somebody else's film, show, game or event.
 *
 * Owner's rule, 2026-12: a channel original NEVER triggers a social blast.
 * The first one (yVA4_YMuFgI, a WB studio store side quest) went out to
 * every live platform with DC/Warner branding because its first tags read
 * as Warner Bros coverage, and the social Worker had no way to tell it was
 * the channel talking about itself.
 *
 * The marker is a YouTube TAG the owner sets in YouTube Studio, so the
 * decision is his and needs no deploy: tag a video "channel vlog" or
 * "channel update" and it stays off social. These two were chosen because
 * they cannot describe coverage. "BE Unconventional HQ" is NOT a marker (33
 * coverage videos carry it), and neither are "behind the scenes" / "BTS",
 * which a film's own BTS featurette coverage would carry.
 *
 * The site decides; the Worker obeys. /dispatch.json carries `noSocial: true`
 * on such an item and social-blast-worker/blast.mjs records it as skipped.
 * The newsletter is unaffected. scripts/channel-original.test.mjs guards it.
 */

export const CHANNEL_ORIGINAL_TAGS = Object.freeze(['channel vlog', 'channel update']);

/** Case, spacing and punctuation never matter: "Channel-Vlog" and "channelvlog" both count. */
const compact = (value: unknown) => String(value ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '');

const MARKERS = new Set(CHANNEL_ORIGINAL_TAGS.map(compact));

export function isChannelOriginal(tags: readonly unknown[] | null | undefined): boolean {
  return Array.isArray(tags) && tags.some((tag) => MARKERS.has(compact(tag)));
}
