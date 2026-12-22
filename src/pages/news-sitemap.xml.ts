import type { APIRoute } from 'astro';
import { getPublishedArticles, articleHref, RESERVED_SLUGS } from '../lib/articles';
import { buildNewsSitemapXml } from '../lib/news-sitemap';
import { site } from '../data/site.js';

export const prerender = false;

export const GET: APIRoute = () => {
  const articles = getPublishedArticles()
    .filter((article) => !RESERVED_SLUGS.has(article.slug))
    .map((article) => ({
      slug: article.slug,
      title: article.title,
      isoDate: article.isoDate,
      href: articleHref(article),
      hidden: Boolean(article.editorial?.hidden),
      isMock: Boolean(article.editorial?.isMock),
    }));

  const xml = buildNewsSitemapXml(articles, { siteUrl: site.url });

  return new Response(xml, {
    headers: {
      'Content-Type': 'application/xml; charset=utf-8',
      'Cache-Control': 'public, max-age=300, s-maxage=900',
    },
  });
};
