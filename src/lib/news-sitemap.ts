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
  const cutoff = now - TWO_DAYS_MS;

  const recent = articles
    .filter((article) => {
      if (!article || !article.slug || !article.title) return false;
      if (article.hidden || article.draft || article.isMock) return false;
      const t = Date.parse(article.isoDate);
      return !Number.isNaN(t) && t >= cutoff && t <= now;
    })
    .sort((a, b) => Date.parse(b.isoDate) - Date.parse(a.isoDate))
    .slice(0, MAX_NEWS_URLS);

  const urls = recent
    .map((article) => {
      const path = article.href || `/intel/${article.slug}`;
      const loc = new URL(path, siteUrl).toString();
      const pubDate = new Date(article.isoDate).toISOString();
      const title = escapeXml(article.title);
      return [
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
      ].join('\n');
    })
    .join('\n');

  const lines = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<urlset xmlns="${SITEMAP_NS}" xmlns:news="${NEWS_NS}">`,
  ];
  if (urls) lines.push(urls);
  lines.push('</urlset>', '');

  return lines.join('\n');
}
