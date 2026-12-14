/**
 * Does an item belong to a hub (a featuredBrand or an event)? The Feed's
 * matcher, shared so the homepage Featured rotation (src/data/homepage-featured.ts)
 * answers exactly as the Feed rows do. The reasoning for each step is in
 * src/components/FeedGrid.astro ("A HUB ROW HOLDS EVERYTHING ABOUT THAT HUB").
 */
import { getFeaturedBrandsLocal, getEventsLocal } from './local-content';
import { getHubMatchTags, matchVideosByTags } from './hub-coverage';

const slugOfDoc = (doc: any) =>
  typeof doc?.slug === 'string' ? doc.slug : doc?.slug?.current ?? null;

let docs: any[] | null = null;
const allHubDocs = () => (docs ??= [...getFeaturedBrandsLocal(), ...getEventsLocal()]);

export function matchesHub(item: any, slug: string): boolean {
  /* 1. The sync's explicit taxonomy (videos). */
  if (Array.isArray(item?.hubs) && item.hubs.includes(slug)) return true;
  /* 2. An editor naming the hub outright. */
  if (item?.relatedBrandSlug === slug) return true;
  /* 3. The hub's own tag vocabulary (articles, and videos the sync missed). */
  const hub = allHubDocs().find((doc) => slugOfDoc(doc) === slug);
  if (!hub) return false;
  return matchVideosByTags([item], getHubMatchTags(hub)).length > 0;
}
