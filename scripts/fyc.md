# FYC season hub

The For Your Consideration hub: one page per awards season that collects the
HQ's own coverage of it, plus two active-season entry points (`/featured` and
a full-bleed rotating slide inside the homepage `HomeSpotlightBar` carousel).

| Where | What |
|---|---|
| `/fyc` | Forwards to the running season, or to `/fyc/archive` outside one. |
| `/fyc/oscars-2026` | The 2026–2027 awards-season hub (the slug and its tag `FYC Oscars 2026` are kept for stable URLs; the eligibility year is 2026). Dark palette, HQ red the only accent, upright `Cinzel` via `--font-fyc-display`. Hero: `OSCARS 2026`, `2026–2027 SEASON`, eyebrow THE ROAD TO THE OSCARS, the owner's deck, CTAs, and the season tracker (current stage, a segmented bar of every dated stage, the full timeline in a sheet) read from the season's schedule. Then, in order: studio carousel, Cover Story (`FycCoverStory.astro`), Best Picture Race and Major Categories (both `FycAwardsDesk.astro`, each only when it has something honest to show; Category Spotlights was removed on 2026-12-12, owner's call, and its approved entries stay in `fyc.json`), Inside Awards Season (`FycBehindTheFilm.astro`, anchor `#behind-the-film` kept), Film Collection (`FycFilmCollection.astro`), Shorts (`FycShorts.astro`, the titles pages' row, only when the season has one), Season Archive (`FycSeasonArchive.astro`, with film, category and type filters), Press & Publicity (`FycPressDesk.astro`), then the closing bridge to `/events/oscars-2027`. |
| `/fyc/archive` | A plain list of ended seasons. Noindex and out of the sitemap until one has ended. |
| `/featured` | While a season runs, the top `Awards Season` row (labelled `FYC` until 2026-12-12, the owner renamed it) opens on a full-width 16:9 `Hexed` key-art card with Concept 3 season mark (`heroMark`, `FYC/26`) centerpiece and links to `/fyc/<season>`. |
| Homepage carousel | While a season runs, the FYC/26 slide rotates inside `HomeSpotlightBar` alongside Lanterns and the other featured tiles using the exact same full-bleed `keyart` slide treatment (`Hexed` background, inline Concept 3 monogram from `heroMark`, and outlined `See the coverage` button). No separate FYC bar or strip. |

Config: `src/data/fyc.json`. Logic: `src/lib/fyc.ts`. Open editorial decisions and the press readiness assessment: `scripts/fyc-editorial-review.md`. Brand marks: `public/assets/fyc/*.svg` (`Syne` via `--font-cinema-wide`). Self-hosted monochrome white SVG outlet marks: `public/logos/fyc/*.svg`. Tests: `scripts/fyc.test.mjs`.

## It is a coverage hub, not a calendar

No private FYC screening dates, screenings, venues, RSVP links or eligibility
claims. FYC events are not open to the public. Only the HQ's own published
coverage appears, plus a direct bridge to the public awards ceremony page
(`/events/oscars-2027`). **Live data only** (owner, 2026-12-11): there is
no `mockCoverage` and no Coming Soon strip, on the preview or in production.
An empty season renders the empty notice, nothing invented.

## Putting real coverage on the hub

Either of these, per piece:

1. **Tag it** `FYC Oscars 2026`, exactly that tag, on the Substack post or the
   YouTube video. Case, spaces and punctuation don't matter; the words do
   (`FYC` alone or `FYC season` does not count). The next sync picks it up.
2. **Pick it** by adding its id to the season's `picks` in `src/data/fyc.json`:
   an article slug (`hexed-how-walt-disney-animation-studios`) or a YouTube id
   (`hKdEutqFLT0`).
3. **Add it to the FYC playlist** on YouTube (videos and Shorts). The playlist
   is `PLU1mAdUdtCEc` ("FYC"), stored by id in fyc.json `playlists` and
   verified on 2026-12-16 as the channel's own through the Data API. The
   scheduled YouTube sync reads it every run (playlistItems, 1 quota unit per
   50 items) and writes the FACTUAL `playlists` field on each video. A video in
   the playlist counts as a pick for the season whose `startDate`/`endDate`
   hold its publish date; outside every season it claims nothing, and the
   report below lists it. Only the channel's OWN public uploads count, so a
   third-party or private entry never becomes HQ coverage. A failed or
   cut-short playlist read keeps every stored membership; only a complete
   read that omits a video removes it. WebSub does not fire when a video is
   added to a playlist, so a later addition shows on the next scheduled sync,
   not instantly.

### Film, studio and type: how a piece is classified (2026-12-16)

One resolver for the hub, the badge, every card and the newsletter
(`collectSeasonCoverage()` in src/lib/fyc.ts):

- **Film**: an editor's `editorial.fycFilm` (a `titles` key), else the one
  `titles` entry whose `match` the HEADLINE fits (a headline says what a piece
  is about, tags what it mentions), else a `titles` entry whose `aliases` match one of the piece's tags EXACTLY, or
  whose `match` pattern fits its tags, else the legacy list, else
  (flagged) the headline's first clause. Never substring-match a one-word
  title: Michael is recognised by "Michael movie", "Michael FYC screening" and
  the like, or a headline opening "Michael review", never by "Michael".
  `"titlePage": false` keeps an entry off /titles. No entry uses it now: The
  Odyssey got its page on 2027-01-02, at the owner's word.
- **Studio** (precedence): `editorial.fycOutlet`, then the title's
  `studioKey` (the studio the site DISPLAYS; the title's `distributors` keeps
  every verified distributor on record), then exactly one company in the
  piece's tags, or one hub among several, then none (Independent & Other).
  A studio decided by the first two also replaces a card's house rule (a
  piece naming both distributors of one film); an inferred one never does,
  so a real comparison (Dune vs. Doomsday) stays neutral
  (`fycStudioWins()`). A studio with no logo file renders as text; never
  substitute another company's mark.
- **Type**: `badge2`, then `editorial.fycFormat`, then the tag table in
  tags.ts. "FYC Q&A panel" and "Variety FYC Q&A" are Q&A; "Hexed Q&A" (an
  event name) is not.

Michael (vb4YjO1vWw8) is the reference: film Michael, studio Lionsgate
(`studioKey`, and the only company in `distributors`: owner, 2026-12-23; it
was filed under Universal Pictures until then), type Q&A. It also carries the explicit editorial
override, so it holds even if its tags change.

`node scripts/fyc-classify.mjs` prints how every piece of every dated season
was classified (`[override]`, `[title-data]`, `[metadata]`, `[headline]`,
`[none]`) and what needs a decision. Read-only; fix findings with data.

A season can also list `tagAliases` (for FYC Oscars 2026: `FYC 2026`,
`Oscars 99`), other exact tags the owner already uses for the same season;
they compare the same way as the main tag.

The current `picks` are the owner's live selection of 2026-12-11 (Hexed,
Dune: Part Three, Coyote vs. Acme; Resident Evil and The Last House are not
under consideration). Never add one without him.

A piece's coverage TYPE is its stored label (Review, Q&A, News, Analysis),
separate from its FORMAT (Article or Video). A video's type comes from
`editorial.fycFormat` in `videos.json` (the Local CMS "FYC Format" select,
Q&A included); a video with none takes the type its cards show, and plain
"Video" only when there is none. So the archive's
Videos filter catches video reviews and Q&As, and Review catches both
formats.

### Shorts have one place (owner, 2027-01-02)

A Short that belongs to the season shows in the Shorts row and nowhere else:
never the hero, the Cover Story, Inside Awards Season, a film or the archive.
`buildEditorialEdition()` and `buildFilmCollection()` split them out
(`splitShorts()`), so a new section cannot show one by accident. Getting one on
the hub is unchanged: the FYC playlist or `picks`, never its tag alone. The row
follows the studio picker, and a studio whose only coverage is a Short still
filters to it, with the season's own hero card left as it is.

## Company logos and filtering

**Studio Navigation Amendment (the owner, 2026-12-13).** The brands row is a
curated PRIMARY lineup, `companies` in `fyc.json`, in this order: Walt Disney
Studios, Warner Bros., Universal Pictures, Sony Pictures, Paramount Pictures,
Netflix, Amazon MGM Studios, Apple Original Films, A24, NEON, Focus Features,
Lionsgate (the wordmark lionsgate.com uses; from Wikimedia Commons, "Lionsgate Logo.svg"). Then ONE tile,
"Independent & Other" (`otherGroup`), for every piece outside the lineup.

- **No tile is ever created by coverage.** A distributor that turns up in the
  season (Ketchup Entertainment, MUBI, GKIDS, Bleecker Street...) is reached
  through the group tile. Unconfigured ones qualify too: anything without a
  lineup company is in the group (`fycNavKey()`).
- **`distributors` only NAME a studio.** Exact tags, used when a piece names
  no lineup company, for attribution ("Coyote vs. Acme", Ketchup
  Entertainment, with its logo) and for the Season Archive. A piece is never
  labelled "Independent & Other".
- **`subsidiaries`** on a company (Disney: Pixar, 20th Century Studios,
  Searchlight; Universal: DreamWorks Animation, Illumination; Sony: Sony
  Pictures Animation, Sony Pictures Classics) file a piece under the parent's
  tile while it keeps its own name, and never the parent's logo. Walt Disney
  Animation Studios stays a Disney tag, so Hexed reads as Disney. Focus
  Features is its own tile. A tag belongs to one entry only (the tests fail
  otherwise); move a tag between entries to override.
- **Two keys on every filtered element.** `data-fyc-company` is the piece's
  own studio (granular: `ketchup-entertainment`), `data-fyc-nav` its tile (a
  lineup key or `independent-other`). Every filter matches either, so the
  brands row and the archive's granular Studio select drive one state, and a
  distributor picked in the archive presses the group tile.
- A tile with no coverage (the group included) is shown, `aria-disabled`, and
  never filters: pressing it leaves the page as it is and says "No X coverage
  yet this season." in the status line.
- **Per season:** a season may carry its own `companies`, `distributors` and
  `otherGroup` (an Emmys lineup of networks, "Other Networks").
  `seasonLineup()` is the one resolver; the page, the FYC badge and the
  newsletter all use it. No Emmys lineup is configured.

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

### The season tracker (final refinement pass, 2026-12-13)

The hero's three date tiles are gone. In their place is
`FycSeasonTracker.astro`, built by `buildSeasonTimeline()`
(`src/lib/awards-schedule.ts`). Its parts:

- **Current stage.** The same rule the ledger used.
- **A segmented bar.** It has one segment per dated stage:
  - grey: complete;
  - solid red: in progress;
  - red outline: next;
  - dim: upcoming.

  Standing periods such as the eligibility year stay off the bar.
- **A reserved detail line.** It names the next milestone. Hovering or
  focusing a segment names that stage instead, and nothing moves.
- **"Full timeline" and every segment** open a native `<dialog>` with every
  milestone, standing periods included. Each row states its state in words:
  - Complete;
  - In progress;
  - Open (a standing period, never red);
  - Next;
  - Upcoming.

The dialog is "The Road to Oscar Night" (the owner's cinematic brief,
2026-12-14):

- Its title and the ceremony phase come from the season: `timelineTitle`
  ("The Road to Oscar Night") and `ceremonyNight` ("Oscar Night"), through
  `seasonInfo()`. The component names no award.
- A last / next / progress summary, then the milestones in three phases,
  grouped by KIND (`timelinePhaseOf()`): period and deadline are Eligibility
  & Entries, voting and announcement are The Awards Race, the ceremony is
  its own phase, set as a large date panel. Each step shows its verified
  clock times (`formatMilestoneTimes()`), only those the schedule records.
- Type: the FYC display face (`--font-fyc-display`, the Cover Story's and
  the Film Collection's) on the title, phase headings and ceremony date;
  the HQ metadata type everywhere else. The next milestone is in HQ red.
- Size: a 1,120px panel on a desktop (never wider than 1,160) that shows
  everything with NO scrolling at 1920x1080, 1440x900, 1366x768 and
  1280x720; a short window tightens the spacing first. Two columns plus a
  full-width ceremony at 768 to 959px. Below 768px it is a bottom sheet
  (84% of the screen at most, with safe-area padding), phases stacked.
- The dialog itself is the ONE scroller, and only as a fallback (a phone,
  a very short window, zoom), with the dark thin scrollbar. It opens at the
  top, where the summary names the next milestone; opened from a stage on
  the bar, it brings that stage fully into view.
- Escape, the close button and a press outside all close it, and focus
  returns to whatever opened it.
- The page is never scroll-locked (hard rule 3: the hero holds a YouTube
  stage).
- The X is the site's X (CLAUDE.md hard rule 14): a bare white glyph that
  turns red a quarter turn on tap before the sheet closes. It is never the
  first focus; the dialog takes it.

On phones the wall's marks clear a small space where the FYC mark ends,
the same `--fyc-clear` the desktop lockup uses. Without it a mark sat flush
against "26" and read as part of it ("FYC/26NEON").
- The footer gives the zone in words ("Pacific Time", from the schedule's
  `timeZone`). It cites the first official source, and only while `verified`
  is true.

The tracker is generic:

- Nothing in the builder or the component names an award, a year or a date.
  The test fails if "Oscar", "Academy" or "Emmy" appears in the tracker code.
- Any number of milestones and any time zone works.
- The seasons it handles: before anything starts ("Season ahead"), mid-stage,
  between stages, and complete ("Season / Complete").
- A season with no usable schedule renders nothing.
- The tracker is recomputed in the browser on `astro:page-load`.

`buildLedger()` stays for the tests and any caller. Its ceremony cell is now
labelled "Ceremony", not "Oscar night".

### One template for every season (§3)

`/fyc/[season]` holds no award words of its own. These come from the season
entry in `fyc.json`:

- the hero button (`eventLabel`);
- the closing band's button (`eventBridgeLabel`);
- the event page (`eventHref`);
- the FYC/YY mark (`heroMark`, read by FycMonogram and the wall lockup);
- the hero deck (`heroDeck`), whose `{awardName}` token is filled from the
  season's `awardName` ("...shaping the road to the 99th Academy Awards."),
  so no deck names a ceremony or edition itself. A season without one gets
  the same sentence (`FYC_HERO_DECK` in `src/lib/fyc.ts`);
- everything else: `awardName`, `credentialBadge`, `seasonLabel`, `eyebrow`
  and the schedule.

If a season has no `eventHref`, neither event button renders. An Emmys
season needs a `fyc.json` entry with its own `schedule` and dates read from
the Television Academy. It must not be built from Oscars data. A season
without `startDate` is not built at all, so nothing is published early.

The homepage slide and the /featured card read the same mark through
`seasonInfo()`: `heroMark` (a season without one shows a year-less "FYC")
and `monogramSubline`, the line under it (falls back to "FOR YOUR
CONSIDERATION · <awardName>").

**Validated against two mock seasons (2026-12-13, never committed).**
The two mocks were a "79th Emmy Awards (MOCK)" season in America/New_York,
active and placed first so it took over the homepage and /featured, and a
"100th Academy Awards (MOCK)" season dated 2027-12 to 2028-03 (upcoming).
Both had unverified schedules and no coverage. Each was built from a
temporary `fyc.json` and the file was then restored from git. What held:

- The Emmys page carried no "Oscar" or "Academy" text.
- Its tracker read "Eastern Time"; the 2028 page read "Season ahead".
- Both marks were FYC/27, on the page, the homepage slide and /featured.
- No official-source link appeared while the schedule was unverified.
- With no `eventHref`, both event buttons were left out and the closing
  band still rendered (badge, copy, dates).
- An empty season renders the hero, the filter bar ("No FYC coverage
  published yet."), Press & Publicity and the closing band, with no
  horizontal overflow at 390 or 1440.

**Known limit:** the studio WALL art is film studios. A television season
can carry its own `companies` (the brands row, see "Company logos and
filtering"), but its wall image is still the film one until the owner picks
network art.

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
render.** Unapproved ones are the review list (`awardsReview()`). The owner
approved the first one on 2026-12-12 (Hexed for Animated Feature, as HQ
Spotlight); an approved entry carries `approvedOn`, and the test fails on one
without it. With no approved entries, Best Picture Race and Category
Spotlights are not rendered and Major Categories is one compact line
pointing at nominations day.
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
`/press/kit`, in a new tab, exactly as /press links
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
- **No counts on any tile** (FYC-060).
- **Film Collection meta** (owner's review, 2026-12-12) is `fycFilmMeta()`:
  the studio logo (else its name), a pipe, and the newest HQ piece's date:
  "[LOGO] | DEC 1, 2026". No "Latest Coverage", no counts of films or
  pieces; the date's meaning is a screen-reader-only word. The line under a
  film is `fycFilmSummary()`: a `synopsis` on the film's `titles` entry,
  else the owner's `summary` on an approved awards entry, else NOTHING.
  Never an article standfirst or a video description: those describe the
  piece, which is how a popcorn-bucket news story ended up under Dune. A
  film with no line is listed in `scripts/fyc-editorial-review.md`. 25 to
  45 words, clamped. A film's picture is its `titles` `image`, else the
  newest article's COVER (`fycFilmArtwork()`), never a body image by
  position (that put a red-carpet portrait on Hexed) or a video thumbnail.
- **Display labels** go through `fycDisplayLabel()` (FYC-064), **Title Case**
  (owner, 2026-12-11: "All Films", "Video Review"; minor words stay lower
  mid-label) that keeps Q&A, FYC, HQ, VFX, DGA, WGA, PGA, SAG-AFTRA, BAFTA,
  TV+, MGM, MUBI, NEON, A24 whole. The
  stored value, which is also the filter value, is untouched.
- **The awards meta row** drops the category where the category is already on
  screen (the selected tile, or the Race's own heading).
- **The archive** (superseded 2026-12-11, see "Titles, archive and
  nominees" below).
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
- **Live coverage only.** The preview renders exactly what production would.
  An outlet with no tagged or picked piece is simply empty; tag a published
  piece `FYC Oscars 2026` (or add it to `picks`) and the next sync puts it
  under its studio. Nothing is hardcoded.

## Titles, archive and nominees (2026-12-11)

- **Every title, no date cutoff.** `buildFilmCollection()` is the season's
  `titles` (optional dataset rows: key, title, kind, studioKey, brandName,
  brandLogo, categories, image) UNIONED with every title its coverage names,
  deduped by key or by normalised title, A to Z ignoring a leading
  The/A/An. A dataset title with no coverage still appears. `titleKind`
  ("film" or "show") names the section ("The Film Collection" or "The
  Series Collection"); there is no count. The featured title is marked "Now Showing" in its cell instead of being
  dropped from the grid.
- **Film Collection: one render path.** Every film's flagship body is
  rendered on the SERVER as a `.fyc-film-panel`; the script only moves
  `is-current` and swaps the one artwork `<img>`. It builds no markup
  (`scripts/fyc.test.mjs` fails on `createElement`/`innerHTML` there). It
  used to rebuild the rows on each advance, and Astro's scoped CSS does not
  match script-built nodes, so every film after the first auto-advance
  rendered with browser defaults: centred 16px rows, the meta run into the
  headline (the owner's iPhone, 2026-12-12). Not the `hidden` attribute
  either: Tailwind's base layer hides `[hidden]` with `!important`, which
  would pull a panel out of the shared cell. EVERY width stacks every
  panel in one grid cell (`visibility: hidden` on the rest, never
  `display: none`), so the section is as tall as its tallest film and
  switching films never moves the Season Archive below it (it moved up to
  204px on a phone while only the current panel rendered).
- **Two coverage rows per film, then View All Coverage** (owner, 2026-12-12).
  The flagship and each grid cell show at most `ROWS = 2` pieces and end
  with a "View All Coverage" button in the same place for every film. It
  dispatches `fyc:archive-film`; the Season Archive sets its Film filter,
  re-renders and scrolls itself into view, so every piece stays reachable
  there. No film pages, no placeholder cards: a film with one piece shows
  one row and the reserved space above the button.
- **Coverage rows are ONE component**, `FycCoverageRow.astro`, used by the
  flagship and the grid cells, styled globally in `[season].astro`
  (`.fyc-cov`): the site's SVG icon, a meta line "VIDEO REVIEW | 05:59" or
  "NEWS | NOV 2, 2026" (`fycCoverageMeta()`), then the headline on its own
  line. A video is a `<button>`, an article an `<a>`. No "Article",
  "Published" or "Runtime" on screen. `fycTypeLabel()` prints a video's
  editorial type as "VIDEO REVIEW" so it is told from a written review; Q&A
  stays "Q&A". `scripts/e2e-fyc-film-collection.test.mjs` measures it at
  320 to 1920px after load, auto-advance, manual choice, filter and play.
- **Scoped CSS only styles markup the file renders.** A rule in a parent
  naming a class FycMeta or FycCoverageRow renders matches nothing;
  `scripts/fyc.test.mjs` fails on one (it found two dead Behind the Film
  rules, removed so nothing on screen changed). Use the page's global
  `.fyc-page` rules.
- **Studio logos are sized optically** (`src/lib/fyc-logo.ts`): each mark's
  height is `--mark-base x sqrt(3.2 / aspect)`, clamped 0.75 to 1.7, so a
  tall Sony and a wide Disney read the same size. Add a logo, add its aspect
  there (the test checks the table against the files).
- **Season Archive: four filters** (Film or Show, Category, Studio, Type),
  equal columns on desktop, 2x2 under 1024px, 48px tall, each option with a
  faceted count, zero options disabled. "Showing X of N Pieces", Clear
  Filters (also inside the empty state) resets all four AND the brands row.
- **One studio state.** The archive's Studio select and the brands row are
  the same filter: the select asks the page (`fyc:studio-request`), the page
  answers every section (`fyc:filter-change`). A studio that the other three
  filters cannot match clears them and says so. The select is GRANULAR: the
  lineup, then "Independent & Other", then each studio outside the lineup
  the coverage names (Ketchup Entertainment) via `fycStudioKey()`. Filtering keeps the control under the
  reader's finger (a measured `scrollBy`; Safari has no scroll anchoring).
- **Major Categories render only with official nominees** (`nominated` or
  `winner`, each with a source; `nomineeGroups()` in `src/lib/awards.ts`).
  Before that the section is not in the page. Inside a category: nominees
  only, HQ prediction first (`predictionRank`, 1 = the HQ's pick; optional
  `predictionLabel`), then unranked A to Z. Coverage is listed ONCE per
  category under "Related HQ Coverage" (the entries' own coverage plus every
  piece on a nominated title), and the block is absent when there is none.
  Checked with nominee entries added to the local fixture
  (`PUBLIC_FYC_AWARDS_FIXTURE=true`) and removed afterwards.
- **Scroll trap, root cause (2026-12-11).** Mobile readers could not scroll
  the page with a finger on the Cover Story side list, the awards index or
  the Film Collection's piece list. Each was `overflow-y: auto` with
  `overscroll-behavior: contain` (the dossier list also `contain: size`):
  a scroll container that refuses to chain to the page even when it has
  nothing to scroll, so the gesture died there (measured: 0px moved).
  Below 960px those lists are now plain flow (`overflow: visible`, no max
  height, no containment) and `overscroll-behavior` is gone everywhere; the
  Film Collection never scrolls internally. Never put `overscroll-behavior:
  contain` on a list that is not a modal.
- **A video plays in the section it was tapped in, where that section has a
  picture.** The awards desks (Best Picture Race, Major Categories, Category
  Spotlights) play coverage on their own still, with their own Watch on
  YouTube row (2026-12-12). They used to hand the video to the Film
  Collection and scroll there. The Season Archive is a text list with no
  picture, so it still plays in the Film Collection.
- **One progress bar per auto-advance area.** The bar sits on the active
  card's bottom edge and that card drops its own bottom border while the bar
  shows, so there is never a bar over a grey line.

## The FYC badge on a piece (2026-12-11)

The owner's call: "during award season, content that is visible on the FYC
page needs to have a FYC badge."

- **Who gets one is the hub's own rule, not a second one.**
  `src/lib/fyc-badge.ts` takes the ACTIVE season (`activeSeason()`, by date
  at build time), runs it through `collectSeasonCoverage()` with the same
  live inputs `/fyc/[season]` uses, and keys the result
  (`fycCoverageKeys()` / `isFycCoverage()` in `src/lib/fyc.ts`). A tag or
  pick that puts a piece on the hub badges it everywhere in the same build.
- **It ends by itself.** Outside a season there are no keys, so the first
  build after `endDate` drops every badge. Nothing to clean up in data.
- **Cards match on any shape of the same piece:** YouTube id, article slug
  or guid, or link (`/intel/<slug>`, absolute or relative). A YouTube link is
  never matched by href, because its id is the query string.
- **Where it shows** (one component, `src/components/fyc/FycMark.astro`, one
  global style, `src/styles/modules/fyc-mark.css`):
  - every `ContentCard`, top left of the art (the format chip is bottom
    left), as a span, never a link inside the card link;
  - the Intel spread's rail thumbnails and its centre feature image (the
    swap script toggles `#intel-feature-fyc` from the rail item's `data-fyc`);
  - the /feed hero stage (`#hero-fyc`, server-rendered, shown when the
    hero's item carries `data-fyc`);
  - the homepage hero accordion, on the open panel's art (hidden on a
    closed or playing panel);
  - hub and event stage panes;
  - the article's own cover image, as a link to the season hub.
- **Always on the picture's top-left corner, never in a metadata row**
  (owner, 2026-12-12). `FycMark` has two variants, `overlay` (the default)
  and `page` (the article's link); the old `inline` chip is gone and
  `scripts/fyc.test.mjs` fails if it, or a script-built badge, comes back.
  A text-only list (Suggested Reading, More From) has no picture, so it
  carries no badge.
- **Inter, not Syne.** At chip size Syne's wide C closes up and the badge
  read "FYO".

## Cinematic layer (2026-12-11)

- **Section reveal is opt-in by script.** `bindFycReveal()` in
  `src/pages/fyc/[season].astro` marks only the sections that start BELOW the
  fold with `data-fyc-reveal` and fades them up as they enter. Without JS,
  under `prefers-reduced-motion`, or without IntersectionObserver nothing is
  marked, so nothing is ever hidden. The reveal ends at `transform: none`, so
  no stage iframe gets a transformed or clipping ancestor (hard rule 3).
- **Section rules**: each section title sits on a hairline that fades to the
  right (`.fyc-ed-folio::after`); the dark sections get a soft stage-light
  glow. Both are CSS only. There is NO red bar on the rule any more (owner,
  2026-12-12): on a phone it read as a progress bar stuck at ten percent.
- **Hero motion**: film grain steps and the studio wall drifts (a slow Ken
  Burns push). Both stop under reduced motion.
- **Heights stay reserved**: Cover, Inside Awards and the awards reader keep
  3 title lines, so a long headline never clips and a rotation never moves
  the page.

## Share card and wide screens (2026-12-13)

- **Share card.** `og:image` is the season's `ogImage` in `fyc.json`
  (1200x630 JPEG under `public/assets/fyc/`): the DVE studio wall with the
  season's mark and monogram line, rendered from the page's own
  FycMonogram so the fonts match. A season with none falls back to the plain
  wall, `fyc-og-1200x630.jpg`. Give a new card a NEW file name: iMessage,
  Slack and the social crawlers cache a card by URL.
  The address is absolute. A branch preview build sets
  `PUBLIC_PREVIEW_ORIGIN` (branch-preview.yml) so the card is fetched from
  the preview itself: pointed at production, a card that is new with the
  branch was a 404 and iMessage unfurled the link with a blank white card.
  Production (deploy.yml) never sets it. Canonicals are not affected.
- **Wide screens.** Section bodies are sized in `--fp` / `--fr`, defined on
  `.fyc-ed-wrap` (and the press desk's inner box) as a container: both equal
  1px / 1rem up to 1440, where a section is 1388.8px wide, and grow with
  the column beyond it, so a 4K screen gets the 1440 composition at 1.82x
  (same lines, same clamps). Before, px sizes did not grow at all and the
  Cover Story's 96px thumbnails sat beside a 1442px stage. Borders stay px.
  New section CSS: write `calc(N * var(--fr, 1rem))` and
  `calc(N * var(--fp, 1px))` for sizes. Never use them ON the wrapper (its
  own units would resolve against the viewport). Image `sizes` name the
  wide steps (`(min-width: 2560px) …, (min-width: 1441px) …vw`).
- **Alternating spreads.** Cover Story: image left, copy right. Inside Awards
  Season: copy left, stage right on a desktop, by grid areas. Both stack
  picture first on a phone (the markup's order).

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
  own FYC/YY mark. Both replace their house scrim with a local one. The homepage
  eyebrow is "Awards Season" ("Limited-time hub" is banned).
- Season-neutral: a new season changes copy only.

Re-bake, from this repo's root (4K masters land beside the script, outside
the repo; the source SVG is in `~/Desktop/FYC-Hero-Artwork/`; v1 is kept in
`archive-v1-98c08cfb/`):

    node ~/Documents/UpSkill_Projects/fyc-hero-concepts/final/bake-fyc.mjs

## Hero card, archive rows, play marks (2026-12-12, owner's brief)

- **The hero carries a card** (`[data-hero-card]` in `src/pages/fyc/[season].astro`):
  the season's newest piece on a 16:9 stage with the FYC badge, the meta
  line, the headline and Play (video, plays in place through `fyc-stage.ts`)
  or Read. Picking a studio in the brands row swaps it to that studio's newest
  piece and lays the studio's logo over the FYC/YY mark's own box (so nothing
  moves). A studio with no coverage yet keeps the season's newest piece under
  the line "No <studio> coverage yet", never someone else's piece passed
  off as theirs. On a phone the studio row sits below the card, so a pick
  that leaves the card off screen glides it up under the nav. The copy sits over the art's foot at
  every width, as on /feed's hero tile. On a phone the card sits INSIDE the
  lower studio-wall band (the band starts above it and shows around it), so
  the hero does not grow for it; the shade under the copy is near solid
  there because pale art with its own lettering reads through otherwise.
- **A video prints its category alone** everywhere on the page (REVIEW,
  REACTION, Q&A), never "VIDEO REVIEW" (`fycTypeLabel()`): the play mark and
  runtime already say it is a video. Bare VIDEO only when it has no category.
- **Season Archive rows** lead with the studio's logo (its name when there is
  none); the date takes the studio name's old place in the facts line; a
  video row prints its category (REACTION, REVIEW, Q&A) without the word
  VIDEO, since the duration already says it is one. The category comes from
  the site's own `getDisplayTagSlots().type`.
- **Every play mark on the page is the site's** (`.play-button-wrapper` +
  `.cinematic-play-button`, global-base.css, hover glow from
  `[data-play-hover]`): the stages and the video thumbnails alike. No square
  badges.
- **The mobile studio wall keeps its two bands leaning opposite ways.** It is
  one plane in perspective with its horizon across the middle of the hero, so
  the band by the nav rises and the band behind the buttons falls. A flat
  slant that made them agree was tried and rejected by the owner.

## Hero tiles: the type tag sits top left (2026-12-12, owner, site-wide)

`.hub-stage-item-kind` (VIDEO / ARTICLE on /feed, category pages, hub and
event stages) is a metadata plate in the TOP LEFT corner of the tile, not a
red word above the headline, where it landed on the thumbnail's own
lettering. Same rule in all four files that carry it: FeedSpotlightHero,
/featured/[slug], EventFeatured, EventAnnouncement. The copy block spans the
tile with `pointer-events: none` (its links and buttons take taps back), so a
tap on the art still reaches the pane's own handler (stage-item-tap.ts).
