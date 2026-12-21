import type { APIRoute } from 'astro';
import { getPublishedArticles, articleHref } from '../lib/articles';
import { buildNewsSitemapXml } from '../lib/news-sitemap';
import { site } from '../data/site.js';

export const prerender = false;

export const GET: APIRoute = () => {
  const articles = getPublishedArticles().map((article) => ({
    slug: article.slug,
    title: article.title,
    isoDate: article.isoDate,
    href: articleHref(article),
  }));

  const xml = buildNewsSitemapXml(articles, { siteUrl: site.url });

  return new Response(xml, {
    headers: {
      'Content-Type': 'application/xml; charset=utf-8',
      'Cache-Control': 'public, max-age=300, s-maxage=900',
    },
  });
};
