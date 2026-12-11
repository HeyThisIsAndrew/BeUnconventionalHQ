# FYC season hub

The For Your Consideration hub: one page per awards season that collects the
HQ's own coverage of it, plus two active-season entry points (`/featured` and
a full-bleed rotating slide inside the homepage `HomeSpotlightBar` carousel).

| Where | What |
|---|---|
| `/fyc` | Forwards to the running season, or to `/fyc/archive` outside one. |
| `/fyc/oscars-2026` | The 2026–2027 awards-season hub (the slug and its tag `FYC Oscars 2026` are kept for stable URLs; the eligibility year is 2026). Dark palette, HQ red the only accent, upright `Cinzel` via `--font-fyc-display`. Hero: `OSCARS 2027`, `2026–2027 SEASON`, eyebrow THE ROAD TO THE OSCARS, the owner's deck, CTAs, and a live ledger (CURRENT STAGE, NEXT MILESTONE, OSCAR NIGHT) read from the season's schedule. Then, in order: studio carousel, Cover Story (`FycCoverStory.astro`), Best Picture Race and Major Categories and Category Spotlights (all `FycAwardsDesk.astro`, each only when it has something honest to show), Inside Awards Season (`FycBehindTheFilm.astro`, anchor `#behind-the-film` kept), Film Collection (`FycFilmCollection.astro`), Season Archive (`FycSeasonArchive.astro`, with film, category and type filters), Press & Publicity (`FycPressDesk.astro`), then the closing bridge to `/events/oscars-2027`. |
| `/fyc/archive` | A plain list of ended seasons. Noindex and out of the sitemap until one has ended. |
| `/featured` | While a season runs, the top `For Your Consideration` row opens on a full-width 16:9 `Hexed` key-art card with Concept 3 `FYC/26` centerpiece and links to `/fyc/<season>`. |
| Homepage carousel | While a season runs, `FYC/26` rotates inside `HomeSpotlightBar` alongside Lanterns and the other featured tiles using the exact same full-bleed `keyart` slide treatment (`Hexed` background, inline Concept 3 `FYC/26` monogram, and outlined `See the coverage` button). No separate FYC bar or strip. |

Config: `src/data/fyc.json`. Logic: `src/lib/fyc.ts`. Open editorial decisions and the press readiness assessment: `scripts/fyc-editorial-review.md`. Brand marks: `public/assets/fyc/*.svg` (`Syne` via `--font-cinema-wide`). Self-hosted monochrome white SVG outlet marks: `public/logos/fyc/*.svg`. Tests: `scripts/fyc.test.mjs`.

## It is a coverage hub, not a calendar

No private FYC screening dates, screenings, venues, RSVP links or eligibility
claims. FYC events are not open to the public. Only the HQ's own published
coverage appears, plus a direct bridge to the public awards ceremony page
(`/events/oscars-2027`). When no real coverage is tagged yet, preview builds
surface the 5 real HQ contender articles from `mockCoverage` plus a slim
`COMING SOON` strip listing the remaining zero-coverage outlets.

## Putting real coverage on the hub

Either of these, per piece:

1. **Tag it** `FYC Oscars 2026`, exactly that tag, on the Substack post or the
   YouTube video. Case, spaces and punctuation don't matter; the words do
   (`FYC` alone or `FYC season` does not count). The next sync picks it up.
2. **Pick it** by adding its id to the season's `picks` in `src/data/fyc.json`:
   an article slug (`hexed-how-walt-disney-animation-studios`) or a YouTube id
   (`hKdEutqFLT0`). This is also the only way a Short gets in.

Once at least one real tagged or picked item exists, `/fyc/<season>` renders
the real coverage in priority order (owner's reviews and interviews first, then
newest) instead of `mockCoverage`.

## Company logos and filtering

The filter strip shows `ALL` followed by the 12 outlets in fixed order:
Warner Bros Pictures, Netflix, Apple TV+, Walt Disney Studios, Universal Pictures,
Focus Features, A24, Neon, Sony Pictures, Amazon MGM Studios, Paramount Pictures,
and MUBI. Outlets with zero tagged pieces render at 25% opacity with a `0`
indicator and clicking them displays a compact 1-row empty notice with a reset
button back to `ALL`.

## The season switch

A season shows between its `startDate` and `endDate` (YYYY-MM-DD, both days
included, Los Angeles time). It is decided when the site is built.
Production rebuilds every day at 07:05 UTC (`deploy.yml`), minutes after
midnight in Los Angeles, so the `/featured` row, the homepage strip and the
`/fyc` forward switch on and off within minutes of the dates.

When a season ends:

- the `/featured` row and the homepage carousel slide disappear;
- `/fyc` forwards to `/fyc/archive`, which lists the season and joins the
  sitemap;
- the season page stays up and keeps its coverage (its ledger stamp reads
  `ENDED …`), and the coverage keeps its tag, so nothing is deleted.

## Season facts, the schedule and the ledger (FYC-037 to FYC-039)

Three different things, never conflated: the ELIGIBILITY year (`eligibility`,
2026-01-01 to 2026-12-31), the SEASON (`seasonLabel`, "2026–2027 Season")
and the CEREMONY (the `ceremony` milestone, the 99th Academy Awards, March
14, 2027). There is no "season start" date: the Academy publishes none and
none is invented. `seasonInfo()` (`src/lib/fyc.ts`) is the ONE place pages,
`/featured`, the homepage slide and the newsletter read these from.

`schedule` holds every Academy date in Los Angeles time
(`src/lib/awards-schedule.ts`). The ledger: CURRENT STAGE is the shortest
open milestone (a voting window inside the eligibility year reads as
voting), else the last one finished (its `doneLabel`), else "Season ahead";
NEXT MILESTONE is the next one to start; OSCAR NIGHT is the ceremony. It is
rendered at build time and recomputed in the browser on load, so a page
built yesterday never shows a stale stage. **`schedule.verified` is true
since 2026-12-10**: the owner checked every date and time against the
Academy's own pages (oscars.org refuses the build session), and every
source is now one of those pages, `"kind": "official"`. The Academy says its
dates can change: when one does, correct it, re-check the rest, and keep
`verified` only if every milestone still cites an official page
(`scripts/fyc.test.mjs` fails otherwise). The shortlist and nominations
announcement TIMES are not published, so they have none; never add a guessed
one. The newsletter's milestone line appears only while `verified` is true.
`scripts/awards-schedule.test.mjs`.

## Awards model and statuses (FYC-048 to FYC-052)

`categories` (24, six `major`; Directing and the four acting categories are
`personFirst`) and `awards` entries, resolved by `src/lib/awards.ts`. Each
entry: `categoryId`, `filmTitle`, `person` (required where personFirst),
`status`, `approved`, `coverage` (item ids), `sources`, `analysis`.

| Status | Label | Who decides | Needs |
| --- | --- | --- | --- |
| `hq-spotlight` | HQ Spotlight | the owner | coverage |
| `editorial-contender` | Editorial Contender | the owner | his own `analysis` |
| `verified-campaign` | FYC Campaign | a studio's public FYC page | a source |
| `shortlisted` | Shortlisted | the Academy | a source |
| `nominated` | Nominee | the Academy | a source |
| `winner` | Winner | the Academy | a source |

Never inferred: a review is not a contender, a tag is not a category, and a
status only moves up when a source says so. **Only `approved: true` entries
render.** Unapproved ones are the review list (`awardsReview()`); the one
shipped is a PROPOSAL (Hexed for Animated Feature, as HQ Spotlight). With no
approved entries, Best Picture Race and Category Spotlights are not rendered
and Major Categories is one compact line pointing at nominations day.
`categoriesVerified` is true (2026-12-10, Rule One of the 99th rules: 24
categories, Casting included, Stunt Design from the 100th).

Layout fixture: `PUBLIC_FYC_AWARDS_FIXTURE=true npm run build` loads
`scripts/fixtures/fyc-awards-fixture.json` (fake "Fixture Person" names) so
the populated layouts can be checked locally. Never set it in a workflow;
`scripts/fyc-awards.test.mjs` fails if deploy.yml or branch-preview.yml does.

## Press & Publicity (FYC-054)

`FycPressDesk.astro`, the owner's copy verbatim, a mailto to the real
site-wide inbox press@beunconventionalhq.com, and ONE button, "View Press
Kit" (FYC-065): the shared `<Button />` (`.cta-button-primary`) to
`/collaborations/press-kit`, in a new tab, exactly as /collaborations links
it. The separate Media kit / Collaborations / Editorial standards links were
removed from the band; the pages themselves are untouched. No credentials,
partnerships, access, audience figures or endorsements are claimed anywhere
on /fyc.

## The newsletter

THE HQ DISPATCH carries an FYC module in awards season; its window and picks
live under `newsletter` on the season. See `scripts/hq-dispatch.md`, "The
FYC module".

## The next season

`FYC Emmys 2027` is a placeholder with `null` dates, which renders nowhere.
When the dates are known, set `startDate` and `endDate`, and write its
`intro`. Its page builds at `/fyc/emmys-2027`; its tag is `FYC Emmys 2027`.

## Playback, metadata and leads (2026-12 refinement)

- **Every video on /fyc plays in place.** Cover Story, Inside Awards Season
  and the Film Collection each own one STAGE and play through
  `src/lib/fyc-stage.ts` (iframe created on press, `playWhenReady`, one video
  at a time across the page, always-rendered Watch on YouTube link, refused-
  embed note). The Screening Room was removed in the 2026-12 architecture pass: a video
  row in the Season Archive or the awards sections plays in the Film
  Collection's stage (`fyc:collection-play`). Nothing on /fyc uses `#video-modal`;
  `scripts/embed-escape.test.mjs` and `scripts/e2e-tap-targets.test.mjs`
  (`noModal`) fail if it comes back.
- **Metadata** is `fycMeta()` in `src/lib/fyc.ts`, rendered by
  `FycMeta.astro` (and `renderFycMeta()` on the client): STUDIO | TYPE |
  DATE for an article, STUDIO | TYPE | DURATION for a video (FYC-024). The
  studio is its logo when it has one, else its name, never both. No byline.
- **Previews are one short string** (FYC-023): `fycPreviewText()` takes the
  standfirst (`deck`) first, then the first paragraph, and clips it with the
  homepage's `clipPreview()` to `FYC_PREVIEW_CAPS` (article 260 characters,
  about 45 words; video 200; the Cover 340). CSS `.fyc-clamp` then caps the
  lines (4 on desktop, 3 on a phone; the Cover 5). The stored text is never
  changed and the Desk no longer prints tag chips (the tags still filter).

## Metadata and selectors (FYC-059 to FYC-067, 2026-12-10)

- **One tile strip, two uses.** The studio carousel and the Major Categories
  / Category Spotlights selector are the same strip,
  `src/styles/modules/fyc-strip.css` (`.fyc-strip` + `.fyc-outlet`): same
  tiles, borders, scroll-snap, edge fades and states. The red bottom rule
  marks the SELECTED tile (`aria-pressed` on a studio, `aria-selected` on a
  category); it is not a progress bar, neither strip auto-advances, and a
  reader's category never changes by itself. The category tiles are text
  in the wordmark style; the Major Categories read "Best ..." (`bestPrefix`,
  display only). Arrow keys, Home and End move between categories.
- **No counts on any tile** (FYC-060), the Other / Independent toggle
  included.
- **Film Collection meta** (FYC-061) is the studio (its logo, else its name)
  and ONE date: the newest HQ piece's publish date, the date every HQ card
  shows. No piece counts. The line under a film (FYC-062) is
  `fycFilmSummary()`: the owner's `summary` on a visible awards entry for the
  film, else the newest article's standfirst, else a video's; never a
  sentence made from counts. 25 to 45 words, clamped to 4 lines (3 stacked).
  No copy, no line: list the film in `scripts/fyc-editorial-review.md`.
- **Display labels** go through `fycDisplayLabel()` (FYC-064), sentence case
  that keeps Q&A, FYC, HQ, VFX, DGA, WGA, PGA, SAG-AFTRA, BAFTA whole. The
  stored value, which is also the filter value, is untouched.
- **The awards meta row** drops the category where the category is already on
  screen (the selected tile, or the Race's own heading).
- **The archive row** reads FORMAT (and a video's running time); the old
  "ARTICLE | REVIEW" lead was the internal kind. Its three filters are one
  grid: one a row with a fixed label column on phones, one equal row from
  640px.
- **The bottom band is centred** at every width (FYC-066), one date a line on
  a phone.

## Carousels (FYC-031 to FYC-034)

- **One clock, the homepage's.** `src/lib/auto-advance.ts` is the rAF clock
  lifted out of `HeroAccordion.astro` (which now runs on it): named holds
  (hover, focus until it leaves the section, touch, a manual pause, a manual
  selection, a playing video, off screen), a 100ms frame cap so a hidden tab
  stops it, a live reduced-motion listener, and nothing at all for one item.
  `scripts/auto-advance.test.mjs` guards it.
- **Five sections rotate, each on its own clock** through
  `src/lib/fyc-rotator.ts`: Cover Story (its related coverage), the awards
  sections (their pick lists), Inside Awards Season and the Film Collection. The Season
  Archive does not. Media lists step every 7s (the homepage's); the Cover and
  the awards sections step every 10s, because a 40-word preview takes about that long to
  read.
- **An automatic step never plays anything** and never replaces a video the
  reader started: pressing play holds that section until the reader picks
  something else. A manual pick stops the rotation; the pause button resumes
  it.
- **Progress** is `.hq-progress` (`src/styles/modules/auto-progress.css`),
  the homepage bar's spec (3px, #9b0000), written from the clock each frame,
  so it cannot drift from the timer. Controls (`FycRotatorControls.astro`)
  and the bar are hidden when a filter leaves one item.
- **No layout shift on advance**: media are fixed-ratio, titles and previews
  reserve their clamped lines, and the selection lists are `contain: size`
  so the preview column sets the row height.
- **Leads (FYC-018).** `buildEditorialEdition()` keeps the configured cover
  film (`coverStoryId`) on the Cover Story and moves a different film to the
  front of Inside Awards Season and the Film Collection when
  one exists. Order is otherwise unchanged, so nothing is dropped.
- **Preview coverage (FYC-017).** Real season-tagged coverage and preview
  mock coverage are MERGED. As of 2026-12-09 there is no published Wicked:
  For Good piece anywhere (`articles.json`, `videos.json` on this branch and
  `main`, and the live Substack feed), which is why Universal is empty. Tag a
  published piece `FYC Oscars 2026` (or add it to `picks`) and the next sync
  puts it under Universal; nothing is hardcoded.

## Cinematic layer (2026-12-11)

- **Section reveal is opt-in by script.** `bindFycReveal()` in
  `src/pages/fyc/[season].astro` marks only the sections that start BELOW the
  fold with `data-fyc-reveal` and fades them up as they enter. Without JS,
  under `prefers-reduced-motion`, or without IntersectionObserver nothing is
  marked, so nothing is ever hidden. The reveal ends at `transform: none`, so
  no stage iframe gets a transformed or clipping ancestor (hard rule 3).
- **Slate markers**: each section title carries a short red bar and a
  hairline (`.fyc-ed-folio::before/::after`); the dark sections get a soft
  stage-light glow. Both are CSS only, no assets.
- **Hero motion**: film grain steps and the studio wall drifts (a slow Ken
  Burns push). Both stop under reduced motion.
- **Heights stay reserved**: Cover, Inside Awards and the awards reader keep
  3 title lines, so a long headline never clips and a rotation never moves
  the page.

## Artwork (FYC-001, FYC-015, FYC-016; refined 2026-12-09)

One studio wall in three places: Gemini's variation-B field of the 12 real
studio marks (no AI art) on 45-degree rows, turned in perspective (the "DVE").

- **`src/styles/modules/fyc-wall.css` is the one definition** of the turn, the
  surface and the light. The /fyc hero uses it live and the bake script reads
  the same file, so after changing it, RE-BAKE or the homepage and /featured
  will not match.
- **There is one red light**, `--fyc-red` (0.28, "subtle"; the owner asked for
  an accent, not a wash). It sits on the wall's surface behind the marks. v1
  stacked the plate's three red gradients, a 1.7x brightness boost and two
  hero gradients. Turn the value, never add an overlay.
- **The marks** are transparent white from the LAYERED SVG, so they carry no
  lighting. Opacity is set per diagonal row and a hairline runs between rows,
  which is what makes the 45 degrees read. The same lattice is continued past
  Gemini's 3840px artboard so wide screens have wall to show.
- **The lockup** (1280px up) is opaque and painted last; the marks clear a
  space behind it. Copy is protected by the wall fading out before it, not by
  darkening the wall. On a phone the wall shows beside the pills and across
  the foot of the hero, which is 80px taller to make room for it.
- **Homepage slide** (`fyc-home-*`, 3:1) and **/featured card**
  (`fyc-featured-*`, 16:9) have no lettering baked in, because each sets its
  own FYC/26. Both replace their house scrim with a local one. The homepage
  eyebrow is "Awards Season" ("Limited-time hub" is banned).
- Season-neutral: a new season changes copy only.

Re-bake, from this repo's root (4K masters land beside the script, outside
the repo; the source SVG is in `~/Desktop/FYC-Hero-Artwork/`; v1 is kept in
`archive-v1-98c08cfb/`):

    node ~/Documents/UpSkill_Projects/fyc-hero-concepts/final/bake-fyc.mjs
