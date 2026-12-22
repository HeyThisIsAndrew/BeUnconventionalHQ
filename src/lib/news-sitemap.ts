const TWO_DAYS_MS = 2 * 24 * 60 * 60 * 1000;
const MAX_NEWS_URLS = 1000;
const SITEMAP_NS = ['http', '://www.sitemaps.org/schemas/sitemap/0.9'].join('');
const NEWS_NS = ['http', '://www.google.com/schemas/sitemap-news/0.9'].join('');

export interface NewsSitemapArticle {
  slug: string;
  title: string;
  isoDate: string;
  href?: string;
  hidden?: boolean;
  draft?: boolean;
  isMock?: boolean;
}

export function escapeXml(value: string): string {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function buildNewsSitemapXml(
  articles: NewsSitemapArticle[],
  options: { nowMs?: number; siteUrl?: string } = {},
): string {
  const now = options.nowMs ?? Date.now();
  const siteUrl = options.siteUrl ?? 'https://beunconventionalhq.com';
  const baseOrigin = new URL(siteUrl).origin;
  const cutoff = now - TWO_DAYS_MS;

  const recent = articles
    .filter((article) => {
      if (!article || !article.slug || !article.title) return false;
      if (article.hidden || article.draft || article.isMock) return false;
      const t = Date.parse(article.isoDate);
      return !Number.isNaN(t) && t >= cutoff && t <= now;
    })
    .sort((a, b) => Date.parse(b.isoDate) - Date.parse(a.isoDate));

  const seenLocs = new Set<string>();
  const urlBlocks: string[] = [];

  for (const article of recent) {
    if (urlBlocks.length >= MAX_NEWS_URLS) break;
    const rawPath = article.href || `/intel/${article.slug}`;
    let resolved: URL;
    try {
      resolved = new URL(rawPath, siteUrl);
    } catch {
      continue;
    }
    // Enforce canonical origin so external links or preview domains never leak.
    if (resolved.origin !== baseOrigin) continue;
    if (resolved.pathname !== '/' && resolved.pathname.endsWith('/')) {
      resolved.pathname = resolved.pathname.slice(0, -1);
    }
    const loc = resolved.toString();
    if (seenLocs.has(loc)) continue;
    seenLocs.add(loc);
    const pubDate = new Date(article.isoDate).toISOString();
    const title = escapeXml(article.title);
    urlBlocks.push(
      [
        '  <url>',
        `    <loc>${escapeXml(loc)}</loc>`,
        '    <news:news>',
        '      <news:publication>',
        '        <news:name>BE Unconventional HQ</news:name>',
        '        <news:language>en</news:language>',
        '      </news:publication>',
        `      <news:publication_date>${escapeXml(pubDate)}</news:publication_date>`,
        `      <news:title>${title}</news:title>`,
        '    </news:news>',
        '  </url>',
      ].join('\n'),
    );
  }

  const urls = urlBlocks.join('\n');

  const lines = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<urlset xmlns="${SITEMAP_NS}" xmlns:news="${NEWS_NS}">`,
  ];
  if (urls) lines.push(urls);
  lines.push('</urlset>', '');

  return lines.join('\n');
}
