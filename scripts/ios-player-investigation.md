# iPhone Safari Inline Player Investigation

**Status:** Root cause confirmed and default viewport fix applied on `feat/condensed-tiles-intel-featured` (2026-12-14). Awaiting owner physical iPhone Safari confirmation on `/` (Featured) and an article Instagram embed.

> **Validation rule:** Chromium, Playwright, and Puppeteer cannot reproduce or validate this WebKit/iPhone Safari issue. Never claim a fix or root cause from Chromium test results. Never ship production UA sniffing, resize timers, iframe offsets, or compensating transforms.

## Symptom

On a physical iPhone in **Safari landscape**, playing an inline YouTube embed causes the video picture to shift right, leaving a black vertical strip on the left side of the player box. **Brave** on the same iPhone does not exhibit the strip.

## CONFIRMED Facts (Code, Git History, Diagnostic Bug, and Device Matrix)

Only directly observed facts belong here:

1. **Physical iPhone Safari matrix confirmed `viewport-fit=cover` as the isolating cause (2026-12-14, preview `fd3c4ae1`).**
   - **PASSED (no black strip):** `A0` (`/lab/player-test-nocover`, full site `Layout` + `#app-wrapper { overflow-x: clip }` + site player, without `viewport-fit=cover`) and `C0` (`/lab/player-test-standalone-nocover`, standalone doc without `viewport-fit=cover`).
   - **FAILED (black left strip reproduced):** `A`, `B` (`#app-wrapper` `overflow: visible`), `C` (standalone + `viewport-fit=cover`), `D` (bare `youtube.com/embed/KYrCx3vYPsY` + `viewport-fit=cover`), and `E` (`D` + `playsinline=1` + `viewport-fit=cover`).
   - **Disproven hypotheses on device:**
     - Hypothesis (b) (`#app-wrapper { overflow-x: clip }`) is **disproven**: `B` (visible overflow) still failed, while `A0` (`#app-wrapper { overflow-x: clip }` intact, without `viewport-fit=cover`) passed.
     - Hypothesis (c) (site `Layout`, global CSS, site scripts, `youtube-nocookie.com`, `playWhenReady`, `enablejsapi=1`) is **disproven**: `C`, `D`, and `E` (standalone HTML + bare `youtube.com/embed/` with no site scripts) all failed when `viewport-fit=cover` was present, and `A0` (full site `Layout` + scripts) passed without `viewport-fit=cover`.
2. **Prior `safe area 0px` reading was a diagnostic bug (fixed in `1c26563f`).**
   - In `src/pages/lab/player-test.astro`, the script created `.pt-probe` via `document.createElement('div')`. Because Astro's scoped `<style>` adds `[data-astro-cid-*]` selectors, a dynamically created element without that attribute never matched the scoped `.pt-probe` rule, causing `getComputedStyle(probe).padding*` to read `0px`.
   - `1c26563f` moved the safe-area padding into inline `probe.style.cssText`. `_player-test-diag.ts` preserves this inline-style probe.
3. **Stage geometry in the first iPhone report pointed to a ~62px left inset.**
   - With `--pt-gutter-l: max(16px, env(safe-area-inset-left))`, the first device report recorded stage `x = 62.0`, matching an exposed ~62px safe-area left inset in Safari landscape.
4. **`#app-wrapper` carries `overflow-x: clip` (moved from `html`/`body` in `eaf7b198`).**
   - `eaf7b198` (2026-09-18, Safari anchor jumping fix) removed `overflow-x: clip` from `html` and `body` in `src/styles/global-base.css` and placed `overflow-x: clip` on `#app-wrapper`.
5. **Owner's `195414fd` ("FINAL PASSING STATE", 2026-08-18) differed on both root clip and `viewport-fit=cover`.**
   - At `195414fd`, `html` and `body` carried `overflow-x: clip`, and `src/layouts/Layout.astro` had `content="width=device-width, initial-scale=1"` (without `viewport-fit=cover`).
6. **`viewport-fit=cover` returned in `576c9bbc` (2026-11-04, PR #299) and ships on every page today.**
   - `src/layouts/Layout.astro` defaults `viewport` to `width=device-width, initial-scale=1, viewport-fit=cover, interactive-widget=resizes-content`.
7. **Lab pages remain excluded from indexing and the sitemap.**
   - All lab routes carry `<meta name="robots" content="noindex, nofollow" />`, are excluded from `sitemap` in `astro.config.mjs`, and are linked only from each other's config switcher (with `data-astro-reload` so every switch performs a full page load with a fresh iframe mount).

## Applied Fix and Acceptance Check

- **`Layout.astro` default `viewport` updated (2026-12-14):** Removed `viewport-fit=cover` from the default `viewport` prop in `src/layouts/Layout.astro` (`width=device-width, initial-scale=1, interactive-widget=resizes-content`).
- **`/lab/player-test` (`A`/`B`) keeps `SITE_VIEWPORT` (`viewport-fit=cover`) explicitly** so the reproduction control remains testable in the lab matrix.
- **Owner acceptance check on physical iPhone Safari:**
  1. Test the homepage Featured player (`/`) in Safari landscape (Dynamic Island left and right) to confirm the black left strip is gone.
  2. Test an article page with an Instagram embed (from PR #299 `576c9bbc`) in Safari landscape to confirm its overlay still behaves well without `viewport-fit=cover`.
  3. Keep `FeaturedHighlights` architecture untouched until verified on device.

## Evaluated Hypotheses (Historical Reference)

- **Hypothesis (a) `viewport-fit=cover` + cross-origin YouTube inset shift — CONFIRMED by `A0` / `C0` passing while `A` / `B` / `C` / `D` / `E` all failed:** `viewport-fit=cover` exposes the notch / Dynamic Island safe-area inset to the viewport, and YouTube's internal player inside the cross-origin `<iframe>` shifts its video layer by that inset (matching third-party report `github.com/steasdal/gridtube/pull/21`).
- **Hypothesis (b) `#app-wrapper { overflow-x: clip }` — DISPROVEN** (`B` failed; `A0` passed).
- **Hypothesis (c) Site `Layout` / global CSS / site scripts — DISPROVEN** (`C`, `D`, `E` failed; `A0` passed).

## Lab Configurations and Isolated Variables

Each configuration differs from a neighbor in **one variable**:

| Config | URL | Viewport meta | Wrapper & Global CSS / Site Scripts | Embed URL & Start | Single variable isolated |
|---|---|---|---|---|---|
| `A` | `/lab/player-test?config=A` | `SITE_VIEWPORT` (`viewport-fit=cover`) | Full `Layout` (`#app-wrapper` with `overflow-x: clip`, `global-base.css`, site scripts) | `youtube-nocookie.com/embed/...` (`getYouTubeEmbedUrl`), `playWhenReady` | Baseline inside site `Layout` |
| `B` | `/lab/player-test?config=B` | `SITE_VIEWPORT` (`viewport-fit=cover`) | Same as `A`, except `#app-wrapper` set to `overflow: visible` on both axes before mount | Same as `A` | `#app-wrapper` `overflow-x: clip` vs `visible` (`A` vs `B`) |
| `A0` | `/lab/player-test-nocover` | `SITE_VIEWPORT_NO_COVER` (no `viewport-fit=cover`) | Same as `A` | Same as `A` | `viewport-fit=cover` inside `Layout` (`A` vs `A0`) |
| `C` | `/lab/player-test-standalone?config=C` | `SITE_VIEWPORT` (`viewport-fit=cover`) | Standalone HTML doc (no `Layout`, no `#app-wrapper`, no global CSS, no navbar, no `embed-pause`, no `ClientRouter`, no GTM) | Same as `A` | Site `Layout`/global CSS/site scripts vs standalone doc (`A`/`B` vs `C`) |
| `C0` | `/lab/player-test-standalone-nocover` | `SITE_VIEWPORT_NO_COVER` (no `viewport-fit=cover`) | Same standalone HTML doc as `C` | Same as `C` | `viewport-fit=cover` in standalone doc (`C` vs `C0`) |
| `D` | `/lab/player-test-standalone?config=D` | `SITE_VIEWPORT` (`viewport-fit=cover`) | Same standalone HTML doc as `C` | Unmodified `https://www.youtube.com/embed/KYrCx3vYPsY` (no query params, no IFrame API, YouTube standard `allow` + `allowfullscreen`), started by YouTube's own play button | Site `youtube-nocookie` + `playsinline=1` + `enablejsapi=1` + `playWhenReady` vs bare YouTube embed (`C` vs `D`) |
| `E` | `/lab/player-test-standalone?config=E` | `SITE_VIEWPORT` (`viewport-fit=cover`) | Same standalone HTML doc as `C` | `https://www.youtube.com/embed/KYrCx3vYPsY?playsinline=1` only, no IFrame API, started by YouTube's own play button | Adding `playsinline=1` alone (`D` vs `E`) |

### Shared Diagnostics (`src/pages/lab/_player-test-diag.ts`)

All 7 configs share `_player-test-diag.ts`, which reports and makes copyable (`Copy report`):

- Computed `overflow` (`overflowX`/`overflowY`), `rect` (fractional CSS px and device px via `devicePixelRatio`), `position`, `transform`, `filter`, `contain`, `isolation`, `clip-path`, `will-change`, and `content-visibility` for **every** ancestor of the iframe (or stage before mount) up to `<html>`.
- Live `IntersectionObserver` readout (`intersectionRatio`, `boundingClientRect`, `intersectionRect`).
- Scroll position (`scrollX`, `scrollY`), `window` size, `visualViewport` (`width`, `height`, `offsetLeft`, `offsetTop`, `scale`), and inline-styled safe-area probe (`env(safe-area-inset-*)`).
- `visualViewport` `resize` and `scroll` events logged with `HH:MM:SS.mmm` timestamps.
- Captured geometry snapshots at `mount`, `ready`, `buffering`, `playing`, and `paused`, an automatic snapshot on first `playing` and after each `orientationchange` while `playing`, plus a manual **Freeze snapshot** button at the top of the rail beside the player.

## Owner Physical iPhone Test Matrix

Before recording results, reset/verify browser baseline on the physical iPhone:

1. **Safari Feature Flags reset:** Settings > Apps > Safari > Advanced > Feature Flags > Reset All to Defaults.
2. **Page Zoom 100%:** Verify Safari `aA` menu shows `100%` zoom.
3. **Outside-our-site control:** Open `https://www.youtube.com/embed/KYrCx3vYPsY` directly in a Safari tab (and rotate to landscape both directions) to observe raw YouTube embed behavior outside any host page.

Run each config (`A`, `B`, `A0`, `C`, `C0`, `D`, `E`) across these conditions and record **Strip? (Y/N)** + **Copy report**:

| Environment / Condition | Dynamic Island LEFT (landscape) | Dynamic Island RIGHT (landscape) | Notes |
|---|---|---|---|
| **Safari (Normal)** | Test `A`, `B`, `A0`, `C`, `C0`, `D`, `E` | Test `A`, `B`, `A0`, `C`, `C0`, `D`, `E` | Primary symptom browser |
| **Safari (Private Browsing)** | Test `A`, `C`, `C0`, `D`, `E` | Test `A`, `C`, `C0`, `D`, `E` | Rules out cookies / logged-in YouTube state / extensions |
| **Safari (Content Blockers OFF via `aA`)** | Test `A`, `C`, `D`, `E` | Test `A`, `C`, `D`, `E` | Rules out Safari content blocker interference |
| **Brave (Same iPhone)** | Test `A`, `C`, `D`, `E` | Test `A`, `C`, `D`, `E` | Control browser where symptom was absent |

### Per-Config Steps on Device

1. Tap the config link (`data-astro-reload` forces a full reload).
2. In portrait, start playback (artwork tap on `A/B/A0/C/C0`, YouTube's play button on `D/E`).
3. Rotate to landscape with Dynamic Island on the **left** while playing (wait for auto snapshot, or tap **Freeze snapshot**). Note whether a black left strip appears.
4. Rotate 180 degrees to landscape with Dynamic Island on the **right** while playing. Note whether the strip appears, flips side, or disappears.
5. Scroll to collapse/expand Safari's toolbar, toggle fullscreen, and tap **Copy report** if a strip appears.
