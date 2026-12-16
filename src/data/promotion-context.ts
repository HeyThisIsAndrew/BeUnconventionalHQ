/**
 * The site's promotion context: src/data/promotion.json plus today's event
 * statuses, bound once for every promotional surface (CONTENT-001/002).
 * The rules themselves live in src/lib/promotion.ts, which stays store-free
 * so plain `node` can test them.
 */
import promotionConfig from './promotion.json';
import { getEventsLocal } from '../lib/local-content';
import { getEventStatus, toYMD } from '../lib/events';
import { isPromotable, type PromotionConfig, type PromotionContext } from '../lib/promotion';

export const promotion = promotionConfig as PromotionConfig;

let cached: PromotionContext | null = null;
export function promotionContext(): PromotionContext {
  if (cached) return cached;
  const statuses = new Map<string, ReturnType<typeof getEventStatus>>();
  for (const e of getEventsLocal() as any[]) {
    const slug = e?.slug?.current;
    if (slug) statuses.set(slug, getEventStatus(e));
  }
  cached = { cfg: promotion, today: toYMD(), eventStatus: (slug) => statuses.get(slug) };
  return cached;
}

export const promotable = (item: any): boolean => isPromotable(item, promotionContext());

/** /intel/<slug> paths of articles retired from promotion, for posts that link to them. */
export function retiredArticlePaths(articles: any[]): string[] {
  return articles
    .filter((a) => a?.slug && !promotable(a))
    .map((a) => `/intel/${a.slug}`);
}
