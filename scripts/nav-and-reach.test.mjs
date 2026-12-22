import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('navbar.css fixes mobile drawer width, production transparency, masthead scale, and scrollbar gutter', () => {
  const css = read('src/styles/modules/navbar.css');
  assert.match(css, /scrollbar-gutter:\s*stable/, 'html must reserve stable scrollbar gutter');
  assert.match(css, /--nav-h:\s*116px/, 'desktop --nav-h default must match 72px + 44px');
  assert.match(css, /--nav-h:\s*64px/, 'mobile --nav-h default must match 64px');
  assert.match(css, /align-items:\s*stretch/, 'mobile .nav-drawer-columns must stretch children to full width');
  assert.match(css, /background:\s*rgba\(0,\s*0,\s*0,\s*0\.94\)/, 'mobile navbar restores production transparency');
  /* Owner, 2026-12-21: the open drawer let hero art and card text through its
     links, so the drawer is opaque and the page behind it is dimmed. The bar
     itself keeps its transparency (above). */
  assert.match(css, /#navbar \.nav-container \{\s*top: 64px;[^}]*background:\s*#080808;/, 'the open phone drawer must be opaque');
  assert.match(css, /0 0 0 200vmax rgba\(0,\s*0,\s*0,\s*0\.72\)/, 'the page behind the open drawer must be dimmed');
  assert.match(css, /\.nav-logo-crown svg\s*\{[^}]*height:\s*clamp\(24px,\s*1\.8vw,\s*28px\)/s, 'desktop crown height is restrained to 24-28px');
  assert.match(css, /\.nav-logo-text\s*\{[^}]*font-size:\s*clamp\(20px,\s*1\.55vw,\s*24px\)/s, 'desktop wordmark is restrained to 20-24px');
  assert.match(css, /height:\s*clamp\(17\.5px,\s*4\.7vw,\s*20px\)/, 'mobile crown height is restrained to 17.5-20px');
  assert.match(css, /font-size:\s*clamp\(13\.5px,\s*3\.6vw,\s*15\.5px\)/, 'mobile wordmark is restrained to 13.5-15.5px');
  assert.match(css, /\.nav-subscribe-text::after\s*\{[^}]*transform:\s*scaleX\(0\)/s, 'navbar subscribe has no underline at rest');
  assert.match(css, /\.nav-subscribe-btn:active \.nav-subscribe-text::after[\s\S]*?transform:\s*scaleX\(1\)/, 'navbar subscribe draws red underline on tap/active');
});

test('desktop opened drawer displays HOME while permanent Row 2 omits it', () => {
  const identityCss = read('src/styles/modules/nav-identity.css');
  assert.match(identityCss, /#navbar \.nav-list--drawer \.nav-item--home\s*\{\s*display:\s*list-item;\s*\}/);
});

test('hero overlays and top-padded pages clear the expanded desktop navbar via --nav-h', () => {
  const files = [
    'src/components/FeedSpotlightHero.astro',
    'src/components/EventHero.astro',
    'src/components/EventFeatured.astro',
    'src/components/EventAnnouncement.astro',
    'src/pages/fyc/[season].astro',
    'src/pages/featured/[slug].astro',
    'src/styles/modules/about.css',
    'src/styles/modules/events.css',
    'src/pages/404.astro',
    'src/styles/modules/article.css',
    'src/pages/press.astro',
    'src/pages/ethics.astro',
    'src/pages/privacy.astro',
    'src/pages/fyc/archive.astro',
    'src/pages/feed/videos/page/[page].astro',
    'src/pages/author/[slug].astro',
  ];
  for (const rel of files) {
    const content = read(rel).replace(/\/\*[\s\S]*?\*\//g, '');
    assert.match(content, /padding(?:-top)?:\s*calc\(var\(--nav-h/, `${rel} must clear expanded navbar via --nav-h`);
    assert.doesNotMatch(content, /padding-top:\s*(?:clamp\(6rem|120px)/, `${rel} must not use legacy hardcoded top padding`);
  }
});

test('/newsletter removes Follow the HQ intro, restores original email section, and uses Prototype E YouTube typography', () => {
  const nl = read('src/pages/newsletter.astro');
  const nlCss = read('src/styles/modules/newsletter.css');
  assert.doesNotMatch(nl, /follow-header|Follow the HQ/);
  assert.equal((nl.match(/<h1\b/g) || []).length, 1, 'exactly one accessible H1 on /newsletter');
  assert.match(nl, /<h1 class="sr-only">Subscribe to BE Unconventional HQ<\/h1>/);
  // Original email newsletter section restored (no card wrapper, no SECTIONS.subscribe)
  assert.doesNotMatch(nl, /follow-dispatch-card|SECTIONS\.subscribe/);
  assert.match(nl, /<p class="follow-section-label" id="follow-dispatch-heading">The HQ Dispatch<\/p>/);
  assert.match(nl, /<NewsletterForm layout="page" \/>/);
  // YouTube box inherits Prototype E .prefs-lockup + PageTitle typography with locked copy
  assert.match(nl, /class="follow-yt-header prefs-lockup section-header"/);
  assert.match(nl, /<PageTitle[\s\S]*?kicker="YouTube"[\s\S]*?primary="Subscribe"[\s\S]*?secondary="To the Channel"[\s\S]*?scale="secondary"[\s\S]*?as="h2"[\s\S]*?id="follow-youtube-heading"/);
  assert.doesNotMatch(nl, /--type-cinematic|follow-yt-heading|Interviews/i);
  assert.match(nl, /Watch our film and TV reviews, gaming commentary, premiere reactions and on-location event coverage\./);
  assert.match(nl, /aria-label="Subscribe on YouTube"/);
  assert.match(nlCss, /\.newsletter-fineprint a\s*\{[^}]*white-space:\s*nowrap;/s, 'Privacy Policy link must not split across lines');
});

test('Hexed companion page title matches embedded early reaction and filmmaker Q&A video', () => {
  const videoPages = JSON.parse(read('src/data/video-pages.json'));
  assert.ok(videoPages.hKdEutqFLT0, 'hKdEutqFLT0 companion entry exists');
  assert.match(videoPages.hKdEutqFLT0.title, /Early Reaction & Filmmaker Q&A/i);
  assert.equal(videoPages.hKdEutqFLT0.slug, 'disneys-hexed-review-an-original-story-that-earns-its-magic');
});

test('news-sitemap.xml behavioral filtering: 48h window, future/expired/draft exclusion, XML escaping, and 1000-entry cap', async () => {
  const routeSrc = read('src/pages/news-sitemap.xml.ts');
  assert.match(routeSrc, /export const prerender = false;/);
  assert.match(routeSrc, /Cache-Control/);
  const { buildNewsSitemapXml } = await import('../src/lib/news-sitemap.ts');
  const { site } = await import('../src/data/site.js');
  const now = Date.parse('2026-12-21T12:00:00Z');
  const xml = buildNewsSitemapXml(
    [
      { slug: 'recent-ok', title: 'Film & TV: "Best" <2026>', isoDate: '2026-12-20T18:00:00Z' },
      { slug: 'expired-old', title: 'Expired Piece', isoDate: '2026-12-18T11:59:59Z' },
      { slug: 'future-post', title: 'Future Piece', isoDate: '2026-12-22T00:00:00Z' },
      { slug: 'draft-post', title: 'Draft Piece', isoDate: '2026-12-21T08:00:00Z', draft: true },
      { slug: 'hidden-post', title: 'Hidden Piece', isoDate: '2026-12-21T08:00:00Z', hidden: true },
      { slug: 'bad-date', title: 'Bad Date', isoDate: 'not-a-date' },
    ],
    { nowMs: now, siteUrl: site.url },
  );
  assert.match(xml, /\/intel\/recent-ok<\/loc>/);
  assert.match(xml, /Film &amp; TV: &quot;Best&quot; &lt;2026&gt;/);
  assert.doesNotMatch(xml, /expired-old|future-post|draft-post|hidden-post|bad-date/);

  // 1000-entry cap check
  const many = Array.from({ length: 1005 }, (_, i) => ({
    slug: `post-${i}`,
    title: `Post ${i}`,
    isoDate: '2026-12-21T10:00:00Z',
  }));
  const capped = buildNewsSitemapXml(many, { nowMs: now, siteUrl: site.url });
  assert.equal((capped.match(/<url>/g) || []).length, 1000, 'news sitemap caps at 1000 URLs');
});

test('event-overrides.js uses factual descriptions without implying unverified coverage', () => {
  const src = read('src/data/event-overrides.js');
  assert.doesNotMatch(src, /This page (tracks|collects|gathers) BE Unconventional HQ coverage/i);
});

test('title-pages matching rejects raw YouTube tags, sponsored Deadpool videos, and excluded broad commentary', () => {
  const titleLib = read('src/lib/title-pages.ts');
  const videoLib = read('src/lib/video-pages.ts');
  assert.match(titleLib, /deadpool\\s\*\(\?:&\|and\|\\\+\)\\s\*wolverine\/i/, 'Deadpool & Wolverine requires full title, never bare deadpool');
  assert.doesNotMatch(titleLib, /\.\.\.\(item\.youtubeTags/, 'raw YouTube tags must never establish a title association');
  assert.match(titleLib, /TITLE_EXCLUSIONS/, 'explicit editorial exclusion map exists');
  assert.match(titleLib, /the-game-awards-2026-tickets-on-sale/, 'Game Awards ticket announcement excluded from GTA VI');
  assert.match(titleLib, /the-suicide-squad-how-james-gunns/, 'broad Suicide Squad DCU commentary excluded from Clayface');
  assert.match(videoLib, /export function isEligibleVideo/, 'shared video eligibility filter exported');
  assert.match(videoLib, /export function validateVideoPages/, 'companion page config validator exported');
});

test('navbar drawer inertness, landscape 44px targets, redundancy removal, and Search focus restoration', () => {
  const navAstro = read('src/components/Navbar.astro');
  const navCss = read('src/styles/modules/navbar.css');
  const paletteAstro = read('src/components/CommandPalette.astro');
  const fpnAstro = read('src/components/FloatingPageNav.astro');
  const landscape = read('src/styles/modules/landscape.css');

  assert.match(navAstro, /syncSubrowInert/, 'Navbar manages subrow inert state');
  assert.match(navAstro, /menu-open/, 'Navbar hides/inerts subrow when desktop drawer is open');
  assert.match(navAstro, /setBackgroundInert/, 'Navbar inerts background main/footer when mobile drawer is open');
  assert.match(navAstro, /href="\/titles"/, 'Navbar drawer exposes preview-only Browse Titles utility link');
  assert.doesNotMatch(landscape, /#navbar\s*\{[^}]*padding-top:/s, 'landscape.css does not override navbar top padding');

  // Redundancy removal invariants
  assert.doesNotMatch(navAstro, /id="nav-contents-btn"|nav-contents-btn/, 'standalone desktop Contents button must be removed');
  assert.doesNotMatch(navAstro, /nav-right-divider/, 'obsolete vertical divider beside Subscribe must be removed');
  assert.doesNotMatch(navAstro, /nav-menu-newsletter|The HQ Dispatch/, 'duplicate newsletter promotional column must be removed from drawer');
  assert.doesNotMatch(fpnAstro, /id="floating-page-nav"/, 'obsolete floating Contents panel must be removed');
  assert.equal((navAstro.match(/href="\/newsletter"/g) || []).length, 1, 'exactly one Subscribe link exists in Navbar');
  assert.match(navAstro, /class="nav-search-btn"/, 'persistent desktop Search trigger remains in Row 1');
  assert.match(navAstro, /class="nav-menu-search-box"/, 'mobile drawer keeps Search box first');

  // Landscape 44px minimum target invariants
  assert.match(navCss, /@media \(orientation: landscape\) and \(max-height: 500px\) and \(min-width: 561px\)[\s\S]*?--nav-sub-h:\s*44px;/, 'landscape secondary row height is 44px');
  assert.match(navCss, /@media \(orientation: landscape\) and \(max-height: 500px\) and \(min-width: 561px\)[\s\S]*?--nav-h:\s*97px;/, 'landscape total navbar height is 97px');
  assert.match(navCss, /@media \(orientation: landscape\) and \(max-height: 500px\) and \(min-width: 561px\)[\s\S]*?\.nav-list--drawer \.nav-item a\s*\{[^}]*min-height:\s*44px;/, 'landscape drawer links meet 44px minimum');
  assert.match(navCss, /\.nav-drawer-columns:has\(#nav-menu-contents\[hidden\]\) \.nav-list--drawer/, 'desktop drawer reflows horizontally when page Contents is absent');

  // Search focus restoration & overlay mutual exclusion
  assert.match(paletteAstro, /hq:close-nav-menu/, 'opening Search dismisses any open navigation drawer');
  assert.match(paletteAstro, /resolveFocusFallback/, 'closing Search resolves a visible, focusable fallback control');
  assert.match(paletteAstro, /#navbar \.nav-toggle/, 'mobile Search dismissal restores focus to visible hamburger button');
});

test('/titles directory, /titles/[slug] breadcrumbs and piece cues, and companion card/search wiring', async () => {
  const titlesIndex = read('src/dev-routes/titles/index.astro');
  const titleDetail = read('src/dev-routes/titles/[slug].astro');
  const card = read('src/components/ContentCard.astro');
  const searchIndex = read('src/lib/search-index.ts');

  assert.match(titlesIndex, /Browse Titles/i);
  assert.match(titlesIndex, /Film|TV|Games/);
  assert.match(titleDetail, /href="\/titles"/, 'title hub breadcrumb links back to /titles');
  assert.match(titleDetail, /data-stage-companion/, 'title hub integrates companion content inside interactive stage');
  assert.match(titleDetail, /companionSummary/, 'title hub wires companion summaries into stage payload');
  assert.match(titleDetail, /companionRelated/, 'title hub wires related reading into stage payload');
  /* replaceChildren() with the new item's paragraphs drops the old ones, and
     drops them all when the new item has none. */
  assert.match(titleDetail, /companionSummary\?\.replaceChildren\(\s*\.\.\.item\.companionSummary\.map/, 'switching stage items clears stale companion summary');
  assert.match(titleDetail, /companionList\?\.replaceChildren\(\s*\.\.\.item\.companionRelated\.map/, 'and its stale related reading');
  assert.match(titleDetail, /data-stage-player-slot/, 'title hub plays videos inline in the stage');
  assert.match(titleDetail, /data-stage-read-link/, 'title hub exposes article CTA when an article is selected');
  assert.doesNotMatch(titleDetail, /data-action="open-video"/, 'title hub never hijacks content selection with #video-modal');
  assert.ok(fs.existsSync(path.join(ROOT, 'src/pages/videos/[slug].astro')), 'standalone /videos/[slug] companion route remains intact');
  assert.match(card, /card-companion-link/, 'ContentCard exposes non-nested companion link');
  assert.match(card, /Watch &amp; read|Watch & read/, 'ContentCard uses clear Watch & read label');
  assert.match(searchIndex, /url:\s*'\/titles'/, 'search index includes /titles directory');
  assert.match(searchIndex, /video-page-/, 'search index includes distinct Watch & Read video companion entries');

  // Verify live video-pages.json integrity against videos.json
  const videoPages = JSON.parse(read('src/data/video-pages.json'));
  const rawDocs = JSON.parse(read('src/data/videos.json'));
  const videoIds = new Set(rawDocs.filter((d) => d._type === 'video').map((d) => d.videoId || d.youtubeId));
  const seenSlugs = new Set();
  for (const [vid, cfg] of Object.entries(videoPages)) {
    if (vid.startsWith('_')) continue;
    assert.ok(videoIds.has(vid), `video-pages.json entry ${vid} must exist in videos.json`);
    assert.ok(cfg.slug && !seenSlugs.has(cfg.slug), `video-pages.json slug must be non-empty and unique: ${cfg.slug}`);
    seenSlugs.add(cfg.slug);
    const hasSummary = Array.isArray(cfg.summary) ? cfg.summary.some((p) => String(p).trim().length > 0) : String(cfg.summary || '').trim().length > 0;
    assert.ok(hasSummary, `video-pages.json ${vid} requires non-empty summary`);
    assert.ok(cfg.title && cfg.title.trim().length > 0, `video-pages.json ${vid} requires non-empty title`);
  }
});

