/**
 * The site's search index, built once and read by three consumers.
 *
 * ─── WHY THIS IS A LIB AND NOT JUST A ROUTE ───────────────────────────────
 * It started as the body of `src/pages/api/search-index.json.ts`, which the
 * command palette fetches. Two more consumers now need the same rows: the
 * WebMCP tools in the browser (src/lib/webmcp.ts, via that same endpoint) and
 * the MCP endpoint at `/api/mcp`, which runs on the server and would
 * otherwise have to HTTP-fetch its own origin to read data it already has in
 * memory. Extracting the builder keeps ONE definition of what a searchable
 * row is; three copies of this mapping would drift within a release.
 *
 * The route is unchanged in behaviour: it calls this and serialises it.
 */

import { getVideosUnified } from './videos-source.ts';
import { getArticleItems } from './feed-items.ts';
import { getEventsLocal, getFeaturedBrandsLocal, urlFor } from './local-content.ts';
import { site } from '../data/site.js';
import { parseVideoId } from './platforms/youtube.ts';
import { getFycBadgeSeason } from './fyc-badge';
import { fycBadgeFor } from './fyc.ts';
import { getDisplayTagSlots } from './tags.ts';
import { matchesHub } from './hub-match';
import { dedupeEntries, isValidEntry, type RankableEntry } from './search-rank.ts';
import { getTitlePages } from './title-pages.ts';
import { isTitlesEnabled } from './titles-flag.ts';
import { getTitleArt, getTitleExtras } from '../components/titles/title-hub-helpers';
import { getVideoPages } from './video-pages.ts';

/**
 * One row of the palette's index.
 *
 * `date` is OPTIONAL and that is the point. Videos and articles are dated
 * content and sort by it. Hubs and section pages are places, not posts: they
 * were stamped with `new Date()` (the build time), which floated all 18 hubs
 * above every real article and made the palette open on nothing but hubs.
 * Undated rows sort last here and the default view curates a mix instead.
 */
/* FYC-006 (audit 2026-12-16): the awards body's words come from the season,
   never a hardcoded "Oscars", so an Emmys season is not found as the Oscars. */
function fycBodyKeywords(href: string, awardName: string): { tags: string[]; pins: string[] } {
  const key = `${href} ${awardName}`.toLowerCase();
  if (/emmy|television academy/.test(key)) return { tags: ['Emmys', 'Emmy Awards'], pins: ['emmys', 'emmy awards'] };
  if (/oscar|academy award/.test(key)) return { tags: ['Oscars', 'Academy Awards'], pins: ['oscars', 'academy awards'] };
  return { tags: [], pins: [] };
}

export interface SearchEntry extends RankableEntry {
  id: string;
  title: string;
  type: 'video' | 'article' | 'event' | 'hub' | 'page';
  url: string;
  image?: string | null;
  date?: string | null;
  /*
    Events only. The default view shows an event only while it is still ahead
    of us, and that decision has to be made in the BROWSER, not here: this
    file runs at build time, so an event that was upcoming when the site was
    built is still marked upcoming a month later. The client compares today
    against these two, so it needs the end as well as the start. A multi-day
    event is not over on its first morning.
  */
  endDate?: string | null;
  /*
    Kept out of the empty-query view, but still findable by typing. See the
    `pages` list below for why a given page is flagged.
  */
  excludeFromDefault?: boolean;
  /*
    Events only. The editorial override stored on the document, which
    `getEventStatus` honours over the calendar. Carried here because a
    consumer working from this index alone cannot otherwise tell a cancelled
    event from one that is still going ahead, and would happily present a
    cancelled event as upcoming. Added for the WebMCP `get_upcoming_events`
    tool (#192); the palette does not read it yet.
  */
  status?: 'scheduled' | 'cancelled' | 'postponed';
  tags?: string[];
  hubCategory?: string;
  /** The row's label when it is not its type, e.g. "AWARDS SEASON". */
  label?: string;
  /**
   * Queries (lowercase, whole) for which this row leads the results whatever
   * the fuzzy score says: "fyc" opens the awards season hub first (the
   * linking brief, 2026-12-13).
   */
  pinFor?: string[];
}

/**
 * Other names a hub answers to EXACTLY (search tier 1). Deliberately not the
 * hub's keyword list: Star Wars' keywords include "andor", and a reader
 * typing "Andor" wants Andor coverage first, not the franchise page. These
 * are spellings of the hub's own name.
 */
const HUB_ALIASES: Record<string, string[]> = {
  'dc-comics': ['dc comics', 'dc studios', 'dcu', 'dc universe'],
  'marvel-comics': ['marvel studios', 'marvel comics', 'mcu'],
  'warner-bros': ['warner brothers', 'warner bros pictures', 'wb'],
  'hbo-max': ['hbo', 'max'],
  'playstation': ['ps5', 'sony playstation'],
  'prime-video': ['amazon prime video', 'amazon prime'],
  'disney-plus': ['disney plus'],
  'apple-tv-plus': ['apple tv plus', 'apple tv'],
  'universal': ['universal', 'universal studios'],
  'xbox': ['xbox game studios'],
  'sony-pictures': ['sony'],
  'harry-potter': ['wizarding world'],
};

/** Article/video categories, in the category route's own slugs. */
function categoryOf(raw: unknown): string | undefined {
  const c = String(raw ?? '').trim().toLowerCase();
  if (!c || c === 'general' || c === 'uncategorized') return undefined;
  if (c === 'gaming' || c === 'game') return 'games';
  if (c === 'event') return 'events';
  return c;
}

/** A title's own picture (the one its page and tile use), at the smallest size
    that is sharp in the palette's 96px box on a 3x phone. */
function titleImage(slug: string): string | null {
  const art = getTitleArt(slug);
  if (!art?.src) return null;
  const rungs = art.srcset
    .split(/,\s+/)
    .map((c) => c.trim().match(/^(\S+)\s+(\d+)w$/))
    .filter((m): m is RegExpMatchArray => m !== null)
    .map((m) => ({ src: m[1], w: Number(m[2]) }))
    .sort((a, b) => a.w - b.w);
  return rungs.find((r) => r.w >= 288)?.src ?? art.src;
}

/** Build the index. Async only because `getVideosUnified()` is. */
export async function buildSearchIndex(): Promise<SearchEntry[]> {
  const videos = await getVideosUnified();
  const articles = getArticleItems();
  const events = getEventsLocal();
  const hubs = getFeaturedBrandsLocal();

  const titlesEnabled = isTitlesEnabled();
  const resolveImage = (ref: any) => {
    if (!ref) return null;
    if (typeof ref === 'string') return ref;
    try {
      return urlFor(ref).width(200).auto('format').url();
    } catch {
      return null;
    }
  };

  /* Undated for the same reason as hubs: a section index is a place, not a
     post, and stamping it with the build time floated it above real content. */
  const pages: SearchEntry[] = [
    /*
      Intel is excluded from the empty-query view because the view already
      shows three articles, and Intel is the page those articles live on. It
      is not a result, it is the container of results that are already there.
      Still indexed, so typing "intel" finds it.
    */
    { id: 'intel', title: 'Intel', type: 'page', url: '/intel', excludeFromDefault: true },
    { id: 'featured', title: 'Featured Hubs', type: 'page', url: '/featured', excludeFromDefault: true },
    { id: 'events', title: 'Events', type: 'page', url: '/events', excludeFromDefault: true,
      aliases: ['upcoming events', 'event guides', 'conventions'] },
    /*
      The archive is a separate destination, not a tab of /events: it is the
      only route that lists every past event, and /events shows six of them
      behind a link. Without an entry here the palette could reach an
      individual past event by name but never the page that lists them all.
    */
    // Listed only while /events shows its archive (site.showPastEventArchive).
    ...(site.showPastEventArchive ? [{
      id: 'events-archive',
      title: 'Past Event Archive',
      type: 'page' as const,
      url: '/events/archive',
      excludeFromDefault: true,
    }] : []),
    { id: 'media-kit', title: 'Media Kit', type: 'page', url: '/media-kit', excludeFromDefault: true,
      aliases: ['advertise', 'advertising', 'sponsorship', 'audience'] },
    /*
      The rest of the site's own destinations, so a reader typing where they
      want to go gets there (the stabilization brief, 2026-12-15: "Press Kit",
      "About", "Newsletter" returned unrelated articles). Out of the empty
      view; findable by name.
    */
    { id: 'press-kit', title: 'Press Kit', type: 'page', url: '/press/kit', excludeFromDefault: true,
      label: 'Digital Press Kit', aliases: ['digital press kit', 'press'] },
    { id: 'press', title: 'Press & Partners', type: 'page', url: '/press', excludeFromDefault: true,
      aliases: ['collaborate', 'partnerships', 'partner', 'work with us', 'press and media', 'press media'] },
    { id: 'about', title: 'About', type: 'page', url: '/about', excludeFromDefault: true,
      aliases: ['about the hq', 'about us', 'masthead', 'founder'] },
    { id: 'newsletter', title: 'Newsletter', type: 'page', url: '/newsletter', excludeFromDefault: true,
      label: 'The HQ Dispatch', aliases: ['the hq dispatch', 'hq dispatch', 'dispatch', 'subscribe', 'email'] },
    { id: 'ethics', title: 'Ethics Policy', type: 'page', url: '/ethics', excludeFromDefault: true,
      aliases: ['ethics', 'editorial standards', 'standards', 'ethics and editorial standards'] },
    { id: 'privacy', title: 'Privacy Policy', type: 'page', url: '/privacy', excludeFromDefault: true,
      aliases: ['privacy'] },
    { id: 'accessibility', title: 'Accessibility', type: 'page', url: '/accessibility', excludeFromDefault: true,
      aliases: ['accessibility statement', 'a11y'] },
    { id: 'feed', title: 'Feed', type: 'page', url: '/feed', excludeFromDefault: true,
      aliases: ['latest', 'all coverage'] },
    { id: 'category-film', title: 'Film', type: 'page', url: '/category/film', excludeFromDefault: true, aliases: ['movies', 'films'] },
    { id: 'category-tv', title: 'TV', type: 'page', url: '/category/tv', excludeFromDefault: true, aliases: ['television', 'tv shows'] },
    { id: 'category-games', title: 'Games', type: 'page', url: '/category/games', excludeFromDefault: true, aliases: ['gaming', 'video games'] },
    ...(titlesEnabled ? [{ id: 'titles', title: 'Browse Titles', type: 'page' as const, url: '/titles', excludeFromDefault: true, aliases: ['titles', 'title hubs', 'coverage index'] }] : []),
  ];

  /* The active awards season's hub, while the season runs and only then
     (getFycBadgeSeason() is null outside it). Its film titles are tags, so
     typing a title finds the hub beside the piece. */
  const fycSeason = await getFycBadgeSeason();
  const fycEntries: SearchEntry[] = fycSeason
    ? [{
        id: `fyc-${fycSeason.href.split('/').pop()}`,
        title: fycSeason.title || 'For Your Consideration',
        type: 'hub',
        label: 'Awards Season',
        url: fycSeason.href,
        image: null,
        excludeFromDefault: true,
        hubCategory: 'awards',
        aliases: ['fyc', 'for your consideration', 'awards season'],
        tags: [
          'FYC', 'For Your Consideration', 'Awards Season', ...fycBodyKeywords(fycSeason.href, fycSeason.awardName).tags,
          fycSeason.awardName,
          ...[...fycSeason.index.byTitle.values()].map((f) => f.filmTitle),
        ].filter(Boolean),
        pinFor: ['fyc', 'for your consideration', 'awards season', 'awards', ...fycBodyKeywords(fycSeason.href, fycSeason.awardName).pins],
      }]
    : [];

  /*
    The authoritative metadata a search ranks on, from the site's own
    resolvers, never a second taxonomy:
      kind     getDisplayTagSlots(), the metadata line every card prints
      category the item's own category (the category route's slugs)
      hubs     src/lib/hub-match.ts, exactly as the Feed rows decide it
      fyc      src/lib/fyc-badge.ts, exactly as the FYC badge decides it
  */
  const hubSlugs = [...hubs, ...events].map((d: any) => d.slug?.current).filter(Boolean) as string[];
  const contentMeta = (item: any): Partial<SearchEntry> => {
    const kind = getDisplayTagSlots(item).type || undefined;
    const category = categoryOf(item.category);
    const memberOf = hubSlugs.filter((slug) => matchesHub(item, slug));
    const fyc = fycSeason ? fycBadgeFor(fycSeason.index, item) !== null : false;
    return {
      ...(kind ? { kind } : {}),
      ...(category ? { category } : {}),
      ...(memberOf.length ? { hubs: memberOf } : {}),
      ...(fyc ? { fyc: true } : {}),
    };
  };

  const entries: SearchEntry[] = [
    ...fycEntries,
    ...videos.map((v: any): SearchEntry => {
      /* A video with no link used to enter as "#", a row that opened the page
         it was on. Rebuilt from the id when there is one, else dropped below
         by isValidEntry(). */
      const id = v.youtubeId || parseVideoId(v.link);
      return {
        id,
        title: v.title,
        type: 'video',
        url: v.link || (id ? `https://www.youtube.com/watch?v=${id}` : ''),
        image: v.thumbnail || v.image || (id ? `https://i.ytimg.com/vi/${id}/mqdefault.jpg` : null),
        date: v.publishedAt || v.date,
        tags: [...(v.tags || []), ...(v.hubs || [])].filter(Boolean),
        ...contentMeta(v),
      };
    }),
    ...articles.map((a: any): SearchEntry => ({
      id: a.slug,
      title: a.title,
      type: 'article',
      url: a.link || `/intel/${a.slug}`,
      image: a.thumbnail || a.image,
      date: a.date,
      tags: a.tags || [],
      ...contentMeta(a),
    })),
    ...events.map((e: any): SearchEntry => ({
      id: e.slug?.current || e._id,
      title: e.title,
      type: 'event',
      url: `/events/${e.slug?.current}`,
      image: resolveImage(e.heroImage),
      date: e.startDate,
      endDate: e.endDate || e.startDate,
      status: e.status,
      slug: e.slug?.current,
      /* EVENTS-006: the event's own tags, city and organizer, so "comic-con",
         "anaheim" or "disney" finds the event a reader means. */
      tags: [...new Set(
        [...(Array.isArray(e.youtubeSyncKeywords) ? e.youtubeSyncKeywords : []), e.location?.city, e.organizer]
          .filter((t: unknown): t is string => typeof t === 'string' && t.trim() !== '')
          .map((t: string) => t.trim()),
      )],
    })),
    ...hubs.map((h: any): SearchEntry => ({
      id: h.slug?.current || h._id,
      title: `${h.title} Hub`,
      type: 'hub',
      url: `/featured/${h.slug?.current}`,
      image: resolveImage(h.logo || h.heroImage),
      /*
        NO DATE. Hubs were stamped `new Date()`, i.e. the build time, so all 18
        of them sorted above every article and video and the palette's default
        view was nothing but hubs. A hub is not dated content; it is a place.
        The default view curates a mix instead of taking the top of this sort.
      */
      /*
        The hub's own name first, then its tag list. A hub must outrank an
        article for its own brand name, and the tag list cannot be trusted to
        carry the bare name: Disney's did not, so on 2026-11-06 an Avengers
        article tagged "Disney" beat the Disney Hub for "disney"
        (scripts/e2e-search-relevance.test.mjs). Index only: hub coverage
        matching reads the hub docs, not this.
      */
      tags: [h.title, ...(h.youtubeSyncKeywords || [])].filter(Boolean),
      hubCategory: h.hubCategory || 'other',
      slug: h.slug?.current,
      aliases: HUB_ALIASES[h.slug?.current] ?? [],
    })),
    ...(titlesEnabled ? getTitlePages().map((t): SearchEntry => ({
      id: `title-${t.slug}`,
      title: `${t.title} Coverage`,
      type: 'hub',
      label: 'Title Hub',
      url: `/titles/${t.slug}`,
      image: titleImage(t.slug),
      releaseDate: getTitleExtras(t.slug).releaseDate || undefined,
      excludeFromDefault: true,
      tags: [t.title, t.kind],
      aliases: [t.title.toLowerCase()],
      pinFor: [t.title.toLowerCase()],
    })) : []),
    ...getVideoPages().map((vp): SearchEntry => ({
      id: `video-page-${vp.youtubeId}`,
      title: vp.title,
      type: 'article',
      label: 'Watch & Read',
      url: `/videos/${vp.slug}`,
      image: vp.thumbnailUrl || null,
      date: vp.publishedAt,
      excludeFromDefault: true,
      tags: [...vp.hubs, 'video coverage', 'watch and read'].filter(Boolean),
    })),
    ...pages
  ];

  /*
    Annotated on the literal above rather than on this chain: a type on the
    result of `.filter().sort()` does not flow backwards into the sort
    callback's parameters, so `a.date` would be checked against the inferred
    union instead — and that union has no `date` on the undated rows.

    Undated rows (hubs, section pages) fall to 0 and sort last. That is
    correct: they are places, not posts, and the palette's default view picks
    a mix rather than reading off the top of this sort.
  */
  /* Invalid destinations ("#", empty, javascript:) and a second row for the
     same canonical destination never reach a reader (search-rank.ts). */
  const index = dedupeEntries(entries.filter((item) => isValidEntry(item)))
    .sort((a, b) => {
      const dateA = a.date ? new Date(a.date).getTime() : 0;
      const dateB = b.date ? new Date(b.date).getTime() : 0;
      return dateB - dateA;
    });

  return index;
}
