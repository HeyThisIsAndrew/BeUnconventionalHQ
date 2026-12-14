# Antigravity handoff: `feat/condensed-tiles-intel-featured` (2026-12-14)

Branch: `feat/condensed-tiles-intel-featured` (PR #319, open, NOT to be merged).
Preview: https://feat-condensed-tiles-intel-featured-beunconventionalhq.heythisisandrewb.workers.dev
Redeploy the preview after pushing: run the `branch-preview.yml` workflow on this
branch (Actions tab, "Run workflow"), then check `<meta name="build-sha">`.

Read `CLAUDE.md` first. Its hard rules (especially 3, 4, 6, 7, 11, 12, 13, 14)
and conventions are binding. Never merge into main, never deploy to production,
never set `featured`, never flip LIVE_PLATFORMS / CREATE_DRAFTS / PERSONALIZE /
KIT_SYNC_SIGNUPS, never set `"approved": true`, never add FYC `picks`, no em
dashes in visitor copy. Do not weaken or delete valid test assertions to get
green. Separate, reviewable commits per work stream.

## Checks every change must pass

```
npm test                 # offline unit suites
npx astro check          # must stay 0 errors
npm run build
npm run test:dist        # global QA sweep over dist (10 rules, ~1s)
```
E2E suites (Playwright, Chromium, port 4321; kill listeners first):
`scripts/e2e-tap-targets.test.mjs`, `e2e-hero-rotation`, `e2e-phantom-overlay`,
`e2e-featured-highlights`, `e2e-event-hero-layout`, `e2e-viewport-anchor`,
`e2e-corner-controls`, `e2e-filters`. Run them all once per stream.

## Recent commits on this branch (test these on the preview)

| Commit | What | Test |
|---|---|---|
| `e460ef21` | Homepage Inside the HQ redesign, uncropped portrait, one founder title (`DEFAULT_BYLINE.role`) | Homepage section at 1920x1080, 1440x900, 1280x720, 768, 440, 390, 320, 956x440, 844x390. No overflow, motto on 3 lines (last red), CTAs ABOUT THE HQ / PRESS & PUBLICITY. Title identical on /about, /author/andrew-baxter, article bylines |
| `590e130d` | `OFFICIAL_SOCIALS` (src/data/site.js) is the one list of official accounts | 9 accounts (YouTube, Instagram, TikTok, Bluesky, Threads, X, Facebook, Substack, Letterboxd) in the footer, /links, /about socials, /media-kit, /collaborations/press-kit, and Organization `sameAs` JSON-LD. Print layout of both kits still fits one page |
| `1c26563f` | /lab/player-test: fixed safe-area probe, `?config=B`, per-state geometry | See "iPhone Safari investigation" |

## Open work, in priority order

### 1. iPhone Safari player investigation (owner's physical iPhone is the only valid test)

Symptom: iPhone Safari landscape, playing YouTube inline, the picture shifts
right with a black vertical strip on the left. Brave on the same iPhone is fine.
Chromium/Playwright results prove NOTHING here; do not claim a fix from them.
No production workaround, no UA sniffing, no resize timers, no iframe offsets
or compensating transforms. Do NOT touch the homepage Featured section
(FeaturedHighlights) and keep inline playback out of any redesigned Featured
until it passes physical iPhone Safari validation. Keep the full-width
WATCH ON YOUTUBE bar.

Confirmed (from code/history):
- The first device report's `safe area 0px` was a diagnostic bug (script-made
  probe never matched the scoped CSS); fixed in `1c26563f`.
- That report's stage x = 62.0 with gutter `max(16px, env(safe-area-inset-left))`
  points to a 62px left inset being exposed by Safari (needs the fixed readout).
- `#app-wrapper { overflow-x: clip }` (global-base.css ~440) was moved there
  from html/body by `eaf7b198` (2026-09-18, Safari anchor jumping fix).
- Owner's "FINAL PASSING STATE" `195414fd` (2026-08-18) had the clip on html
  and body, AND removed `viewport-fit=cover` from the viewport meta.
- `viewport-fit=cover` returned in `576c9bbc` (2026-11-04, PR #299, article
  embed landscape overlay) and is on every page now.

Hypotheses (unconfirmed): (a) viewport-fit=cover exposes the notch inset and
YouTube's player inside the cross-origin iframe shifts by it (a third-party
report: github.com/steasdal/gridtube/pull/21, not device-verified);
(b) the #app-wrapper clip. A vs B tests (b).

To implement (preview-only, lab pages, noindex, out of sitemap):
- `src/pages/lab/player-test-standalone.astro`: configs C, D, E from
  `src/pages/lab/_player-test-configs.ts` (C = same player, frame URL,
  playWhenReady and page CSS, standalone doc, same viewport meta as Layout;
  D = standard `youtube.com/embed/<id>`, no params, no API; E = D +
  `playsinline=1`). Add to the sitemap `excludedPaths` and to
  `IFRAME_FILES` in `scripts/embed-escape.test.mjs`. Switching configs = full
  page load (`data-astro-reload`), frame remounted fresh.
- Two more single-variable configs worth adding: A without `viewport-fit=cover`
  (needs Layout to accept a viewport override prop for lab pages only), and C
  without `viewport-fit=cover`.
- Shared diagnostics for every config: full computed overflow, rect (fractional
  and device px), position, transform, filter, contain, isolation, clip-path,
  will-change, content-visibility for EVERY ancestor of the frame; an
  IntersectionObserver line; scroll position; geometry at mount, ready,
  buffering, playing, paused; visualViewport changes with HH:MM:SS.mmm; a
  "Freeze snapshot" button placed beside the player (top of the rail) and an
  automatic snapshot on first `playing` and after each rotation while playing.
  Inline styles for any script-made probe (Astro scoping).
- A findings doc `scripts/ios-player-investigation.md` with CONFIRMED and
  HYPOTHESES kept apart, plus the owner's test matrix: Safari normal, Safari
  Private, Safari with content blockers off (aA menu), Brave; Dynamic Island
  on the left vs right; Safari Settings > Feature Flags reset; Page Zoom 100%;
  `https://www.youtube.com/embed/KYrCx3vYPsY` opened directly as the
  outside-our-site control.

### 2. Links page redesign (Task: "Links Page | Cinematic Editorial Gateway Redesign")

`src/pages/links.astro`, `src/styles/links.css`. Keep `/links` noindex (and not
robots-blocked). Order: compact brand header with the logo; Enter the HQ (/);
prominent FYC banner to `/fyc/<active season slug>` built from `src/data/fyc.json`
via `activeSeason()` + `seasonInfo()` (FYC/26 mark, "The Road to the Oscars",
"99th Academy Awards", 2026–2027 season, short deck; reuse `FYC_HOME_ART`; no
tracker or filters); full-width red "Watch & Subscribe on YouTube" to
`site.socials.youtubeSubscribe`; labeled social grid from `OFFICIAL_SOCIALS`
minus YouTube, with icons from `SOCIAL_ICONS`; latest coverage as condensed
tiles from `getAllFeedItems()` (newest first, about 4) with ARTICLE/VIDEO badge
and the FYC badge where `isOnFycHub()` (src/lib/fyc-badge.ts) says so; articles
go to the HQ article (`item.link`), videos go DIRECTLY to YouTube in a new tab
(no modal, no embed, no `data-action="open-video"`); View Feed link; the
`SubscribeCTA` newsletter unchanged; compact links to Press & Publicity
(/collaborations), Amazon Storefront, About; keep the affiliate disclosure and
the QR modal but make the QR minor (its close X must follow hard rule 14);
motto BE YOURSELF. / BE PASSIONATE. / BE UNCONVENTIONAL. (last line red) and
the legal footer. Mobile first, two-column composition on desktop, landscape
safe-area insets, visible keyboard focus, no new dependencies, no YouTube
scripts. Screenshots at desktop, phone portrait, phone landscape.

### 3. About, masthead and author profile (owner spec, sections 1–4 only)

Section 5 onward of the owner's spec was cut off; do not invent it. Do not
invent credentials, affiliations, audience figures, staff, awards or
experience; never imply Critics Choice Association membership, endorsement or
eligibility. Use `DEFAULT_BYLINE.role` for the title everywhere. Keep the
author identifiers and the canonical author URL. Personal accounts of the
founder stay separate from `OFFICIAL_SOCIALS`. The owner's verbatim mission
and bio copy is in the session; ask the owner for it rather than paraphrasing.

## Swarm testing suggestions

- Run the full check list above on a fresh clone of the branch.
- Crawl every built page at 390x844, 844x390 and 1440x900: horizontal
  overflow, console errors, broken images, failed requests (excluding hosts the
  sandbox blocks), focus visibility, one h1.
- axe-core on /, /links, /about, /author/andrew-baxter, /fyc/oscars-2026,
  /lab/player-test.
- Verify footer and /links social parity in the built HTML (9 each).
- Report findings as a list with page, viewport, steps and screenshot. Fix
  only what is clearly a bug; anything that changes the design goes to the
  owner first.
