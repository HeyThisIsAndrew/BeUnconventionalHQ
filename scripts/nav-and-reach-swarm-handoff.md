# BE Unconventional HQ: `feat/nav-and-reach` Swarm Handoff

> Tracked operator copy of `docs/NAV-AND-REACH-SWARM-HANDOFF.md` (`docs/` is gitignored per `CLAUDE.md`).

See `feat/nav-and-reach` commit history for exact verified SHAs. Preview branch ONLY — never merged to `main`, never deployed to production.

- **Starting SHA:** `47c9f3064d11c9134e90ee777d4e27b71309cbc7`
- **`origin/main` SHA:** `6b4439c14132f4931008324dee8d65b20e164a92` (reconciled `videos.json` & `instagram.json` only via `2050c304`; no blind merge)
- **Live Preview URL:** `https://feat-nav-and-reach-beunconventionalhq.heythisisandrewb.workers.dev`
- **Production Isolation:** `/titles` moved to `src/dev-routes/titles/`, gated by `titlesEnabled()` / `isTitlesEnabled()` (`src/lib/preview-origin.mjs`, `src/lib/titles-flag.ts`). Prod-equiv build emits 0 `/titles` pages and 0 `/titles` references across HTML, `search-index.json`, `sitemap-*.xml`, and SSR MCP chunk.
- **Core Stabilization:**
  - `34ecd329` / `20caf230` — `--nav-h` decoupled from `--nav-visible-h` (`74px` -> stable `117px` post-scroll & across ClientRouter swaps); `NAV-001..006` + `NEWSLETTER-001..005`.
  - `ac29dcc7` / `a5d64ac0` / `51aa1b59` — FYC disclaimer expanded (`418px -> 1388px` at `1440px`), bounded Film/Series Collection (`6/4/3`) and Season Archive (`12/page`) pagination; `FYC-001..009`.
  - `0dbdb9a3` — Titles production isolation + hardened `news-sitemap.xml`; `TITLE-001..005`.
  - `bc66e439` / `93595bdd` — `isEligibleVideo()` tightened, 7 Avengers: Doomsday Shorts recovered, 9-tier deterministic matcher + persistent `title-overrides.json`, false positives removed (`SmboKGSX5Ug` retired dup, Aviation Gin, Mint Mobile boilerplate, `needs-review` leaks); `TITLE-006..011`.
- **Editorial & Experimental Expansion:**
  - `034381a5` / `33ceea5e` / `602e1c55` / `d7c21c57` / `0620ddd4` — Featured Hybrid A + C redesign (Desk Summary Strip, 61/39 Latest Coverage, headline-matched `In Focus`, dedicated `9:16` Shorts rail, `Explore` spokes gated by `isTitlesEnabled()` & `builtTitleSlugs`, deduped `12/page` All Coverage ledger with `data-slot="date"`, thin-hub matrix); `FEATURED-001..008`.
  - `f05569f8` / `f4d63bb0` — Dev-only Local CMS Title Registry (`src/data/title-registry.json`), `GET/POST /api/local-cms/titles` inside `configureServer`, `TitlesManager.tsx`, and per-item association drawer; `TITLE-010` sync safety verified.
  - `0403b9cf` — Preview-only `1088px` editorial Title Hub template (`src/dev-routes/titles/*`) anchored to the approved Hexed video companion page (9 built hubs, `deadpool-and-wolverine` cleanly omitted below `MIN_PIECES=3`).
  - `746d4fa0` / `b85c3720` — `prefers-reduced-motion` across all 6 Title Hub files + `FycAwardsDesk.astro`, `44px` mobile/touch targets on Featured & Title Hub controls, `TitleLeadMedia` label-mismatch fix.
  - Test wiring in `package.json`: `title-matching.test.mjs`, `cms-titles-persistence.test.mjs`, and `titles-isolation.dist.test.mjs`.
- **To launch Titles on production, two switches:** set `PUBLIC_ENABLE_TITLES` (read by `titlesEnabled()`, `src/lib/preview-origin.mjs`) and remove the `/titles` line from the sitemap `filter` in `astro.config.mjs`.
- **Owner Decisions Still Required:** Physical iPhone Safari test; approval of Featured Hybrid A+C before merging; Titles production release decision (currently safely isolated); review-queue triage in `/local-cms` -> `Titles` tab.
