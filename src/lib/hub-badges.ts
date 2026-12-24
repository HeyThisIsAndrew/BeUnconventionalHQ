/**
 * The clickable badges a piece carries back to its hubs (2026-12-13, the
 * owner): "Every FYC title and brand must be linkable to the FYC page
 * everywhere it appears. Badge click goes to the hub, tile click goes to
 * the article or video. Never a decorative badge inside a larger tile
 * button." The same rule for the Harry Potter hub.
 *
 *   FYC   the active awards season (src/lib/fyc-badge.ts), deep-linked to
 *         the piece's film on the season hub
 *   hub   src/data/hub-badges.json (Harry Potter), linking to /featured/<slug>,
 *         and a title's own series (src/lib/title-series.ts), linking to its page
 *
 * Rendered by src/components/HubBadges.astro (server) and, where a script
 * repaints a hero or opens the video modal, from the `data-hub-badges` JSON
 * every badged card carries (src/lib/hub-badge-client.ts). One click guard
 * for all of them is mounted once from Layout.
 */
import hubBadgeConfig from '../data/hub-badges.json';
import { fycBadge } from './fyc-badge';
import { matchesHub } from './hub-match';
import { fycStudioWins, type FycBadgeInfo } from './fyc.ts';
import { titleSeriesFor } from './title-series';
import { getDisplayTagSlots, type DisplayTagSlots } from './tags';

export interface HubBadge {
  kind: 'fyc' | 'hub';
  /** 'fyc' or the hub slug. */
  key: string;
  /** The visible chip. */
  label: string;
  href: string;
  /** The name in full, where there is room for it (HubBadges `full`). */
  full?: string;
  /** Read after the label: "FYC: For Your Consideration. See the awards season hub". */
  name: string;
}

export const FYC_BADGE_NAME = ': For Your Consideration. See the awards season hub';

export interface ItemHubLinks {
  badges: HubBadge[];
  /** The FYC season's facts for this piece (film, studio, deep links), or null. */
  fyc: FycBadgeInfo | null;
}

export async function getItemHubLinks(item: unknown): Promise<ItemHubLinks> {
  const badges: HubBadge[] = [];
  const fyc = await fycBadge(item);
  if (fyc) badges.push({ kind: 'fyc', key: 'fyc', label: 'FYC', href: fyc.href, name: FYC_BADGE_NAME });
  for (const hub of hubBadgeConfig.hubs) {
    if (item && matchesHub(item, hub.slug)) {
      badges.push({ kind: 'hub', key: hub.slug, label: hub.label, href: `/featured/${hub.slug}`, name: `: ${hub.name}` });
    }
  }
  for (const series of titleSeriesFor(item)) {
    badges.push({ kind: 'hub', key: series.slug, label: series.badge, full: series.name, href: series.href, name: ': see everything on this film' });
  }
  return { badges, fyc };
}

export async function getHubBadges(item: unknown): Promise<HubBadge[]> {
  return (await getItemHubLinks(item)).badges;
}

/** For a script that rebuilds a badge (feed hero, Intel spread, video modal). */
export function hubBadgesAttr(badges: HubBadge[]): string | undefined {
  return badges.length ? JSON.stringify(badges.map(({ kind, key, label, href, name }) => ({ kind, key, label, href, name }))) : undefined;
}

/**
 * A piece's display tags with ONE brand per title everywhere (the linking
 * brief, 2026-12-13): an FYC title's studio is the hub's studio (A24 for
 * The Invite, Walt Disney Studios for Hexed), never a pattern-table guess
 * that disagrees with the hub it links to.
 */
export function tagSlotsFor(item: unknown, fyc: FycBadgeInfo | null): DisplayTagSlots {
  const slots = { ...getDisplayTagSlots(item) };
  /* A piece naming several companies stays the house's (tags.ts), FYC or not. */
  if (fyc && fycStudioWins(fyc, slots)) slots.brand = fyc.studioLabel.toUpperCase();
  return slots;
}
