# Handoff: finish the typography pass on `feat/condensed-tiles-intel-featured`

**Read this whole file before you touch anything.** It is a work order for the
next agent on this branch (Antigravity, or a later Claude session). When every
item below is done and on the preview, delete this file AND the two pointer
lines that send you here (top of `CLAUDE.md`, top of `GEMINI.md`) in your final
commit. While this file exists, the work is not finished.

Written 2026-12-14 by the Claude session that did the work so far, at the
owner's request, because that session was about to hit its usage cooldown.

---

## 0. Ground rules (non-negotiable)

- **Branch:** `feat/condensed-tiles-intel-featured` (PR #319, base `main`).
  `git fetch` before every push: two agents commit here, both as "Andrew Baxter".
- **Never merge to `main` and never deploy production** without the owner's
  written approval. The Featured section additionally needs his physical
  iPhone check (portrait AND landscape) before any merge.
- **Preview deploys only:**
  ```
  gh api -X POST repos/HeyThisIsAndrew/BeUnconventionalHQ/actions/workflows/branch-preview.yml/dispatches -f ref=feat/condensed-tiles-intel-featured
  gh api "repos/HeyThisIsAndrew/BeUnconventionalHQ/actions/workflows/branch-preview.yml/runs?branch=feat/condensed-tiles-intel-featured&per_page=1" --jq '.workflow_runs[0] | "\(.status) \(.conclusion) \(.head_sha[0:8])"'
  ```
  A Cloudflare 524 during the asset upload is transient: dispatch once more.
  Preview URL: https://feat-condensed-tiles-intel-featured-beunconventionalhq.heythisisandrewb.workers.dev
- **CLAUDE.md hard rules 1-15 apply to every change.** The ones this work is
  most likely to trip: 3 (no clipping ancestor on a YouTube iframe), 6 (no
  `filter: drop-shadow` on `<img>`), 11 (the players; do not touch Featured
  playback as part of typography), 14 (close X), 15 (no `viewport-fit=cover`).
- **Do not weaken or delete a valid test assertion to get green.** If a test
  encodes the old design, update it to assert the NEW contract (stronger, not
  absent), and say so in the commit message.
- **No em dashes in visitor copy.** No invented credentials, affiliations,
  audience figures, awards or experience. Never imply CCA membership.
- **Permanent brand lines:** the tagline "Where Nerd Culture Gets Cinematic."
  and the motto BE YOURSELF. / BE PASSIONATE. / BE UNCONVENTIONAL. (last line
  HQ red). Restyle, never reword. The publication is "BE Unconventional HQ":
  capital B, capital E, then "Unconventional", then "HQ".
- **Never** flip `LIVE_PLATFORMS`, `CREATE_DRAFTS`, `PERSONALIZE`,
  `KIT_SYNC_SIGNUPS`; never set `featured` or `"approved": true`; never add
  FYC `picks`; never run `scripts/send-dispatch-test.mjs`.
- Separate, reviewable commits per workstream. `npx astro check` stays at
  0 errors; `npm test` and `npm run test:dist` stay green.

## 1. What the owner asked for

The owner approved "Direction C: Hybrid Cinematic Editorial" typography,
based on a Meta Muse browser audit and ChatGPT's recommendations. The owner
holds the full brief (29 sections). It is NOT copied here because this
repository is public; **ask the owner to paste it to you if you need the
original wording.** The parts still open are restated in section 3.

One change from the brief, the owner's decision: **the brief says Barlow
Condensed; it was never installed. The owner chose Oswald** (already the
site's story face). Wherever the brief says Barlow Condensed, read Oswald,
through the `--type-cinematic` token. Do not add a font family.

## 2. Already done on this branch (do not redo)

| Commit | What |
|---|---|
| `baaba6bd` | Central role and size tokens in `src/styles/global-base.css` (`--type-cinematic` Oswald, `--type-editorial` Syne, `--type-ui` Inter, `--type-serif` Cinzel for FYC, `--type-data` JetBrains Mono, and `--fs-*` sizes with phone and desktop values; read the comment block at the top of that file). Syne restored as `--font-display`; Saira Condensed retired. **HOME** replaces the brand text beside the logo (Syne 800, H in red). Desktop nav Syne 700 at 14.5px. |
| `90dd9f8e` | Permanent, page-aware Contents menu (see CLAUDE.md Conventions). |
| `fce2fb07` | /links compact spotlight layout. |
| `d8e2e4bc`, `2b71569c` | Homepage Featured restored to the approved condensed design, with a full-width red "Watch on YouTube" bar under the spotlight media. |
| `de8f3e6c` | Bug fix: Featured played in the site's video modal after home to /feed to home. A press now always plays in the box (`startInPlace()` in `FeaturedHighlights.astro`, via `playWhenReady`). |
| `6833662d` | About/Links YouTube button reads just "Subscribe" beside the YouTube mark, square, Inter, one line (owner's request). |

**The tokens exist but most components do not read them yet.** Applying them
is the bulk of what is left.

## 3. Remaining work, in priority order

Verify each problem in the BUILT site before fixing it, and inspect the
rendered result after. Measured findings so far are marked **(measured)**.

### P0: professional presentation (do first)

1. **Press kit** (`src/pages/collaborations/press-kit.astro`) and **media
   kit** (`src/pages/media-kit.astro`). Both are standalone print sheets
   (8.5in x 11in, sized in inches, no Layout; below 820px they go fluid).
   They must still print to ONE letter page.
   - **(measured)** The masthead's red "HQ" overlaps "UNCONVENTIONAL" on both
     kits, at every width (`.word-hq` has `margin-top: -0.7rem` and
     `line-height: 0.85`). Fix the collision.
   - **(measured)** The intro paragraph (`.pitch`) is Syne, uppercase,
     0.1em tracking, justified: hard to read, and it renders the name as
     "BE UNCONVENTIONAL HQ". Make it Inter, sentence case, no tracking,
     left aligned, about 16-17px (~0.17in), line-height ~1.5. Let its box
     grow (`min-height` instead of a fixed `height: 1.4in`) and confirm the
     sheet still fits one page.
   - In these files `--font-body` is redefined to Syne in `:root`. Load
     Inter with `<Font cssVariable="--font-body" />` beside the existing
     `--font-display` one and drop that override, so functional text is
     Inter and only headings and values stay on Syne.
   - The red "What we cover" values (`.data-value`) are Syne 800 and very
     wide; make them Inter 700.
   - **Buttons:** `.action-fab` is a pill (`border-radius: 50px`) with a red
     glow and Syne labels. The site's buttons are square: make them square,
     Inter 600 labels, no glow, and keep the fixed-width stack on desktop
     and the bottom bar on phones.
   - Audit the downloadable PDF path (the "Download PDF" button prints the
     page) after the changes.
2. **Newsletter** (`src/pages/newsletter.astro`). **(measured)** The H1
   "THE HQ / DISPATCH" lines overlap at 390px and 1440px (line-height too
   tight). Fix the overlap and the heading proportions; keep the HQ Dispatch
   identity; Oswald for the display heading, Inter for the description, form
   and controls. Do not touch subscription behaviour, topics or consent.
3. **Visible editorial H1s.** Audit /feed, /intel, /events, /featured,
   hub pages (including A24), /links, /newsletter and 404. Several have an
   sr-only H1 only. Where a page has no visible heading that says what it
   is, add one without duplicating a logo or hero. Exactly one `<h1>` per
   page (the QA sweep enforces it).

### P1: editorial typography

4. Homepage hero descriptions: Inter, sentence case, `--fs-hero-desc`.
5. Tile headlines on `--type-cinematic` / `--fs-tile` (19-22px desktop);
   metadata `--fs-meta` Inter 500; badges `--fs-badge` Inter 600-700. Keep
   the condensed tile layout exactly; reserved metadata rows so a selection
   change never makes metadata jump.
6. Spotlights: Intel headline `--fs-spotlight-intel` (36-40px), Featured
   `--fs-spotlight-featured` (24-28px); descriptions Inter. Do not touch the
   Featured player.
7. Article H1: render the SAME article with Syne 700 and with Oswald, side by
   side, desktop and phone; keep the stronger and record why. Do not change
   the article body.
8. Search (input 16px Inter, results, badges), footer (Inter 13-14px; make
   the Ethics Policy link easy to find), and map remaining `--font-display`
   uses to the right role token.

### P2 and P3: consistency and validation

9. About, masthead, author profile, Links: typography only, no redesign.
   Check the reported Links spacing typo.
10. Empty collection states (no fabricated content); review discoverability
    through existing filters and links only. No new global nav links.
11. Remove the 404 page's red glow; other gimmicks only where confirmed.
12. Font audit: JetBrains Mono for data only, Syncopate for brand only;
    remove a font only after proving nothing uses it.
13. Validate at 1920x1080, 1519x1080, 1440x900, 1366x768, 1280x720, 1024,
    768, 440, 430, 390, 320, and landscape 956x440, 932x430, 844x390,
    667x375: no overlap, clipping or horizontal overflow, no console errors.
    Chromium is not an iPhone: never claim a physical-device result.
14. Before/after screenshots, computed font values, perf comparison, final
    report for the owner, preview deploy.

## 4. Still open from before this work

- Delete the `/lab/player-test*` routes once the owner has finished the
  iPhone check.
- About copy changes (an earlier request whose spec was cut off): ask the
  owner for it again.

## 5. How to verify locally

```
npm run build && npm test && npm run test:dist && npx astro check
```
The e2e suites (`scripts/e2e-*.test.mjs`) start their own preview server.
`npm run build` and the unit suites are fully offline. Sanity, Substack,
YouTube and image hosts may be unreachable in a sandbox: missing artwork
there is not a bug.
