import type { APIRoute } from 'astro';
import { getPublishedArticles, articleHref } from '../lib/articles';
import { site } from '../data/site.js';

export const prerender = false;

const TWO_DAYS_MS = 2 * 24 * 60 * 60 * 1000;
const SITEMAP_NS = ['http', '://www.sitemaps.org/schemas/sitemap/0.9'].join('');
const NEWS_NS = ['http', '://www.google.com/schemas/sitemap-news/0.9'].join('');

function escapeXml(value: string): string {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export const GET: APIRoute = () => {
  const now = Date.now();
  const cutoff = now - TWO_DAYS_MS;
  const recent = getPublishedArticles().filter((article) => {
    const t = Date.parse(article.isoDate);
    return !Number.isNaN(t) && t >= cutoff && t <= now;
  });

  const urls = recent
    .map((article) => {
      const loc = new URL(articleHref(article), site.url).toString();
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

  return new Response(lines.join('\n'), {
    headers: {
      'Content-Type': 'application/xml; charset=utf-8',
      'Cache-Control': 'public, max-age=300, s-maxage=900',
    },
  });
};
