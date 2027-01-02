/**
 * JSON twin of /dispatch.xml (issue #273). Read through service bindings by
 * the social distribution Worker (social-blast-worker/, issue #282) and the
 * Kit draft Worker (dispatch-kit-worker/, issue #272); readers never see it.
 * Same selection, same images, same order as the RSS route, because both go
 * through selectDispatchEntries(). Item shape: dispatchJsonItem() in
 * src/lib/dispatch-feed.ts.
 *
 * Each item also carries its newsletter story boxes, rendered here at build
 * time from email/hq-dispatch/post-template.liquid.html, so the Kit Worker
 * only ever joins them (src/lib/dispatch-boxes.ts explains how).
 */
import { getPublishedArticles, getArticleFeedItems, RESERVED_SLUGS } from '../lib/articles.ts';
import { getVideosUnified } from '../lib/videos-source.ts';
import {
  selectDispatchEntries,
  dispatchImageUrl,
  dispatchJsonItem,
  dispatchKitPost,
  type DispatchImageManifest,
} from '../lib/dispatch-feed.ts';
import { createBoxRenderer } from '../lib/dispatch-boxes.ts';
import { topicOf, selectUpcomingEvent, eventImageSource, eventFactsLine } from '../lib/dispatch-topics.ts';
import { getEventsLocal, getFeaturedBrandsLocal } from '../lib/local-content.ts';
import { extraHashtags, workContext, workTitleOf } from '../lib/work-title.ts';
import postTemplate from '../../email/hq-dispatch/post-template.liquid.html?raw';
import alsoTemplate from '../../email/hq-dispatch/also-this-week.liquid.html?raw';
import issueMarkerTemplate from '../../email/hq-dispatch/issue-marker.liquid.html?raw';
import editorNoteTemplate from '../../email/hq-dispatch/editor-note.liquid.html?raw';
import fycTemplate from '../../email/hq-dispatch/fyc-module.liquid.html?raw';
import fycConfig from '../data/fyc.json';
import titleRegistry from '../data/title-registry.json';
import { collectSeasonCoverage, sortNewestFirst, fycPreviewText, seasonInfo, seasonLineup, type FycSeason, type FycConfig } from '../lib/fyc.ts';
import { refMatches } from '../lib/awards.ts';
import { newsletterSeason, type FycDispatchBlock } from '../lib/dispatch-fyc.ts';
import { toYMD } from '../lib/events.ts';
import manifest from '../data/dispatch-images.json';
import instagramCards from '../data/instagram-images.json';
import renditions from '../data/article-images.json';
import { cardArtSrc, instagramCardUrl, type InstagramCardManifest } from '../lib/instagram-card.ts';
import { site } from '../data/site.js';

export async function GET(context: { site?: URL | string }) {
  const siteUrl = context.site?.toString() ?? site.url;

  /* Same eligibility as dispatch.xml.ts (and rss.xml.ts before it). */
  const articles = getPublishedArticles().filter((post) => !RESERVED_SLUGS.has(post.slug));
  const videos = await getVideosUnified();
  const entries = selectDispatchEntries(articles, videos, siteUrl);
  const images = manifest as DispatchImageManifest;
  const renderer = createBoxRenderer({
    post: postTemplate,
    also: alsoTemplate,
    issueMarker: issueMarkerTemplate,
    editorNote: editorNoteTemplate,
    fyc: fycTemplate,
  });

  /* The titles the site knows, and the names that must never become a hashtag:
     brands, companies, events and our own name. See src/lib/work-title.ts. */
  const works = workContext({
    hubs: getFeaturedBrandsLocal(), events: getEventsLocal(), fyc: fycConfig, registry: titleRegistry, siteName: site.name,
    stories: [...articles, ...videos],
  });

  const items = [];
  for (const entry of entries) {
    const imageUrl = dispatchImageUrl(entry, images, siteUrl);
    items.push({
      ...dispatchJsonItem(entry, imageUrl),
      workTitle: workTitleOf(entry.title, entry.tags, works),
      hashtags: extraHashtags(entry, works),
      instagramImageUrl: instagramCardUrl(
        { guid: entry.link, kind: entry.kind, title: entry.title, categories: entry.categories },
        cardArtSrc(entry.imageSource, { renditions, pictures: images }),
        instagramCards as InstagramCardManifest,
        siteUrl,
      ),
      topic: topicOf(entry.categories),
      ...(await renderer.boxes(dispatchKitPost(entry, imageUrl))),
    });
  }

  /* The newsletter's Events slot falls back to the next event on the
     calendar when no event story ran (dispatch-topics.ts). Its card says only
     what the event document says: name, dates, place. */
  const event = selectUpcomingEvent(getEventsLocal());
  let upcomingEvent: Record<string, unknown> | null = null;
  if (event) {
    const facts = eventFactsLine(event);
    const eventEntry = {
      kind: 'article' as const,
      title: String(event.title),
      link: new URL(`/events/${event.slug?.current}`, siteUrl).toString(),
      summary: facts,
      pubDate: new Date(0),
      categories: ['Upcoming', 'Events'],
      imageSource: eventImageSource(event),
      newsletter: { subtitle: facts, lede: null, blurb: facts, missing: [] },
    };
    const imageUrl = dispatchImageUrl(eventEntry, images, siteUrl);
    const { latestHtml } = await renderer.boxes(dispatchKitPost(eventEntry, imageUrl));
    upcomingEvent = {
      guid: eventEntry.link, title: eventEntry.title, link: eventEntry.link, topic: 'events',
      startDate: event.startDate, endDate: event.endDate ?? null, facts, imageUrl, latestHtml,
    };
  }
  /* THE FYC MODULE (src/lib/dispatch-fyc.ts): the season's REAL coverage only
     (never mock), each row pre-rendered; the Worker decides per issue whether
     the module runs and which rows it takes. */
  let fyc: FycDispatchBlock | null = null;
  const fycSeason = newsletterSeason(fycConfig.seasons as FycSeason[], toYMD());
  if (fycSeason?.newsletter) {
    const nl = fycSeason.newsletter;
    const info = seasonInfo(fycSeason);
    const hubUrl = new URL(`/fyc/${fycSeason.slug}`, siteUrl).toString();
    const pieces = await renderer.fycPieces({
      hub_url: hubUrl,
      banner_url: new URL('/dispatch/fyc/fyc-banner-1200x400.jpg', siteUrl).toString(),
      eyebrow: info.eyebrow || 'For Your Consideration',
      season_label: info.seasonLabel || fycSeason.title,
    });
    const coverage = sortNewestFirst(collectSeasonCoverage(fycSeason, {
      articles: getArticleFeedItems(),
      videos: videos.filter((v: any) => !v.isShort && !v.isLive),
      ...seasonLineup(fycConfig as FycConfig, fycSeason),
      allowMock: false,
    })).filter((i) => !i.isMock && !i.isPlaceholder);
    const stories = [];
    for (const item of coverage) {
      const isVideo = item.kind === 'video';
      stories.push({
        id: item.id,
        link: item.href,
        ymd: item.ymd,
        title: item.title,
        pick: (nl.picks ?? []).some((p) => refMatches(p, item)),
        html: await renderer.fycStory({
          label: [item.typeLabel === 'ARTICLE' ? 'Article' : item.typeLabel, item.filmTitle].filter(Boolean).join(' | '),
          title: item.title,
          url: item.href,
          summary: fycPreviewText(item),
          cta: isVideo ? 'Watch now' : 'Read the story',
        }),
      });
    }
    fyc = {
      season: fycSeason.slug,
      mode: nl.mode === 'on' || nl.mode === 'off' ? nl.mode : 'auto',
      activeFrom: nl.activeFrom ?? null,
      activeTo: nl.activeTo ?? null,
      maxStories: nl.maxStories ?? 3,
      exclude: nl.exclude ?? [],
      schedule: fycSeason.schedule ?? null,
      hubUrl,
      ...pieces,
      stories,
    };
  }

  const body = {
    version: 1,
    fyc,
    latestHeadingHtml: await renderer.latestHeading(),
    alsoHeadingHtml: await renderer.alsoHeading(),
    ...(await renderer.issuePieces()),
    upcomingEvent,
    items,
  };
  return new Response(JSON.stringify(body), {
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
}
