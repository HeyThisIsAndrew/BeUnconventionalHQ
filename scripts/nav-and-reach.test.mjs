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
  assert.match(css, /background:\s*rgba\(8,\s*8,\s*8,\s*0\.97\)/, 'mobile drawer restores production transparency');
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

test('news-sitemap.xml uses request-time 48h window, excludes future dates, and sets bounded cache', () => {
  const src = read('src/pages/news-sitemap.xml.ts');
  assert.match(src, /export const prerender = false;/);
  assert.match(src, /t >= cutoff && t <= now/);
  assert.match(src, /Cache-Control/);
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
