# BE Unconventional HQ — Full Site Taxonomy & AI Agent Tagging Guide

The canonical, machine-verified reference for every section, category, editorial
format, featured brand hub, event hub, FYC awards season/studio/distributor, and
title registry entry on **beunconventionalhq.com**.

Generated directly from the live repo data (`src/data/videos.json`,
`src/data/constants.js`, `src/data/categories.js`, `src/data/sections.js`,
`src/data/site.js`, `src/data/fyc.json`, `src/data/title-registry.json`,
`src/data/hub-badges.json`, `src/lib/story-type.ts`, `src/lib/hub-labels.ts`,
`src/lib/hub-coverage.ts`, `src/lib/tags.ts`, `src/lib/articles-transform.ts`,
and `scripts/sync-youtube.mjs`).

> For Substack-only quick notes and sync behavior, see
> `scripts/article-tagging-guide.md`. For YouTube sync mechanics, see
> `scripts/youtube-sync.md`. (`docs/` is gitignored; operator references live in
> `scripts/*.md`.)

---

## 1. The Golden Rules of Tagging (Exact Match Contract)

1. **Matching is exact and normalized — NEVER substring.**
   - Both the YouTube sync (`scripts/sync-youtube.mjs`: `normalizeTag()`) and
     site coverage matching (`src/lib/hub-coverage.ts`: `normalizeTag()` /
     `compactTag()`) normalize case and punctuation, and convert `+` → `plus`
     (so `Disney+` becomes `disney plus` and never leaks into bare `Disney`).
   - Article & event tag matching additionally closes up spaces
     (`SDCC 2026` == `sdcc-2026` == `SDCC2026`).
   - **YouTube sync hub matching (`matchVideoTags`) does NOT do substring
     matching.** Always emit the **bare canonical tag** first (e.g.,
     `Harry Potter`, `Marvel`, `Warner Bros`, `HBO Max`) BEFORE adding
     descriptive SEO phrases like `Harry Potter HBO series` or
     `Marvel Studios Avengers Doomsday`.
   - *Concrete example (Dec 2026 production bug)*: The video
     *“Harry Potter HBO Series: Why 2 Hours Already Beats the Movies”*
     (`youtube-RqaB36H9q-4`) carried compound phrases like
     `Harry Potter HBO series` and `Harry Potter HBO Max` without bare
     `Harry Potter`, so `/featured/harry-potter` stayed empty until the hub’s
     keyword list was expanded.
2. **Never put unrelated or rival franchise/studio names in tags.**
   - The card brand badge resolver (`src/lib/tags.ts`: `BRAND_PATTERNS`) reads
     tags directly. Including a comparison SEO phrase like
     `Lanterns vs Superman HBO Max` on a Harry Potter video caused cards to
     render **`DC | REACTION`** instead of **`HARRY POTTER | REACTION`**.
   - Naming two rival studio companies (e.g., `Warner Bros` + `Marvel`) clears
     the card’s brand slot entirely (the “house piece” rule in
     `src/lib/tags.ts`).
3. **Always include at least one Tier-1 category tag.**
   - On YouTube, omitting a Tier-1 tag sends the video to `uncategorized`
     with `requiresReview: true` and `contentStatus: "needs-review"`, blocking
     it from promotional surfaces (homepage hero, Featured rotation, Intel
     shelf).
   - On Substack, untagged posts fall back to `General` (no `/intel/topic/*`
     page).
4. **Always include exactly one Format / Story Type tag.**
   - Avoid stacking two format tags (e.g., `Review` + `Analysis`). On Substack
     the sync warns when multiple formats are present.
5. **Never tag `General`, `Uncategorized`, or `Movies` as the primary category.**
   - Use **`Film`** (not `Movies`) and **`Games`** (not `Gaming`). Aliases are
     kept for backwards compatibility only.
6. **Recurring events must include the year.**
   - Tag `SDCC 2027`, `WonderCon 2027`, `TGA 2026`, etc. — never bare `SDCC`
     or `PAX`. One-off premieres (e.g., `Avengers Doomsday`) do not need a year.

---

## 2. Complete Site Sections & Routes Map

### Primary Navigation & Content Surfaces

| Section / Label | URL Pattern | Purpose |
|---|---|---|
| Home | `/` | Hero accordion, Featured World rotation, Intel shelf, Watching rail, Upcoming Events, Field Dispatches (Instagram). |
| Feed | `/feed` | Unified watch + read browse surface with category & hub-category rails (`#universes`, `#streaming`, `#studios`, `#games`, `#film`, `#tv`). |
| Feed — Videos | `/feed/videos`, `/feed/videos/page/[page]` | Paginated video archive. |
| Feed — Articles | `/feed/articles` | Article-focused feed view. |
| Intel (Articles) | `/intel`, `/intel/[...page]` | Magazine spread + paginated archive of Substack-synced long-form writing (`ARTICLE_SECTION` in `src/data/sections.js`). |
| Article Detail | `/intel/[slug]` | Full article page with `Review` / `NewsArticle` / `Article` schema, hub backlinks (`Official <Kind> Hub` + `Official Event Hub`). |
| Intel by Category | `/intel/topic/[category]/[...page]` | Category-filtered article hub (`film`, `tv`, `games`, `events`). `/intel/topic/gaming` 301-redirects to `/intel/topic/games`. |
| Category Browse | `/category/[category]/[...page]` | Combined videos + articles by Tier-1 category (`film`, `tv`, `games`, `events`). `/category/gaming` and `/feed/gaming` 301-redirect to `/category/games`. |
| Featured Directory | `/featured` | All 18 Featured Brand Hubs grouped into 4 rows: `Franchises`, `Streamers`, `Studios`, `Games` (plus active FYC card). |
| Featured Brand Hub | `/featured/[slug]` | Dedicated brand/franchise/streamer/studio/gaming hub (includes `Episode Guide` when `episodeGuide` is present, e.g., `harry-potter`). |
| Events Directory | `/events` | Upcoming events calendar & spotlights. |
| Event Hub | `/events/[slug]` | Dedicated event page (`convention-expo`, `festival`, `industry-awards`, `showcase`, or `premiere`). |
| Event Overflow Coverage | `/events/[slug]/coverage/[...page]` | Built only when an event exceeds 6 long-form coverage items. |
| Events Archive | `/events/archive/[...page]` | Paginated past events (visibility toggle `site.showPastEventArchive`). |
| FYC Hub | `/fyc`, `/fyc/[season]` | For Your Consideration awards-season hub (active season: `oscars-2026`). |
| FYC Archive | `/fyc/archive` | Historical seasons and distributor breakdown. |
| Video Pages | `/videos/[slug]` | Dedicated video pages where configured (`src/data/video-pages.json`). |

### Supporting Pages

| Page | URL |
|---|---|
| About | `/about` |
| Author Profile | `/author/[slug]` |
| Press / Press Kit | `/press`, `/press/kit` |
| Media Kit | `/media-kit` |
| Newsletter Preferences | `/newsletter` |
| Links Hub | `/links` |
| Ethics / Editorial Standards | `/ethics` |
| Privacy Policy | `/privacy` |
| Accessibility | `/accessibility` |

### Feeds, Sitemaps & Agent APIs

| Endpoint | Purpose |
|---|---|
| `/rss.xml` | Site RSS feed |
| `/events/rss.xml` | Events RSS feed |
| `/dispatch.xml`, `/dispatch.json` | THE HQ DISPATCH newsletter feeds |
| `/news-sitemap.xml` | Google News sitemap |
| `/api/search-index.json` | Full client/agent search index (title, type, url, date, tags, category, hubs) |
| `/api/latest-posts.json` | Most recent published posts |
| `/api/live-status.json` | Live stream status |
| `/api/mcp` | Read-only MCP server (`search_beunconventionalhq`, `get_upcoming_events`, `get_live_status`) |
| `/llms.txt`, `/llms-full.txt` | Agent site map and documentation |

---

## 3. Tier 1 — Canonical Categories (Mandatory: Pick 1 Primary)

Shared across `src/data/constants.js`, `src/data/categories.js`,
`scripts/sync-youtube.mjs` (`TIER1_TOPIC_SEEDS`), and
`src/lib/articles-transform.ts` (`CATEGORY_KEYWORDS`).

Resolution order when multiple matches exist on Substack: **Film → TV → Games → Events**.

| Canonical Tag (USE THIS) | URL Slug | YouTube `topic` Slug | YouTube Exact Match Keywords (`TIER1_TOPIC_SEEDS`) | Substack Keyword Fallback (`CATEGORY_KEYWORDS`) | Use When |
|---|---|---|---|---|---|
| **`Film`** | `film` | `film` | `film`, `movie`, `movies` | `film`, `films`, `movie`, `movies`, `cinema`, `boxoffice` | Theatrical & streaming movies, box office, movie trailers/reactions. **Use `Film`, NOT `Movies`.** |
| **`TV`** | `tv` | `tv` | `tv`, `television`, `tv show`, `series` | `tv`, `television`, `series`, `season`, `episode`, `streaming`, `show` | Series, seasons, episode breakdowns, streaming shows (e.g., HBO Harry Potter, Lanterns). |
| **`Games`** | `games` | `gaming` | `gaming`, `game`, `games`, `video game`, `video games` | `gaming`, `game`, `games`, `videogame`, `playstation`, `xbox`, `nintendo`, `steam` | Video games, consoles, gaming culture. **Use `Games`, NOT `Gaming`** (note: internal topic slug stays `gaming` for legacy compatibility). |
| **`Events`** | `events` | `events` | `event`, `events`, `convention` | `event`, `events`, `convention`, `con`, `comiccon`, `comic-con`, `sdcc`, `d23`, `premiere`, `expo` | Conventions, premieres, award shows, immersive experiences, on-location event coverage. |
| *(Fallback only)* `General` | *(none)* | `uncategorized` | *(none)* | *(none)* | **Never tag deliberately.** Assigned only when nothing matches. |

> **Words with NO category signal**: `review` and `trailer` never pick a
> category (movies, TV, and games all have reviews and trailers). `vlog` and
> `behind the scenes` do NOT automatically mean `Events` (`CONTENT-003`).

---

## 4. Format / Story Type Tags (Pick EXACTLY ONE)

Closed set defined in `src/lib/story-type.ts`, listed in **editorial priority
order** (highest first — when two format tags appear, the higher row wins and
`News` always loses).

| Format Tag (USE THIS) | Accepted Tag Variants (compacted) | When To Use |
|---|---|---|
| **`Q&A`** | `Q&A`, `QANDA`, `Q+A` | Panel Q&A or filmmaker Q&A session (must be exact tag `Q&A`, never just `"Hexed Q&A"`). |
| **`Interview`** | `INTERVIEW`, `INTERVIEWS` | One-on-one or structured Q&A where someone else answers questions. |
| **`First Impression`** | `FIRSTIMPRESSION`, `FIRSTIMPRESSIONS` | Immediate spoiler-free reaction right out of a screening/event. |
| **`Reaction`** | `REACTION`, `TRAILERREACTION` | Reaction piece (trailer reaction, episode first take, screening reaction). |
| **`Vlog`** | `VLOG`, `CHANNELVLOG` | On-location vlog or walkthrough video. |
| **`Review`** | `REVIEW`, `REVIEWS`, `MOVIEREVIEW`, `FILMREVIEW`, `TVREVIEW`, `GAMEREVIEW`, `EPISODEREVIEW`, `SERIESREVIEW` | Verdict after watching/playing a movie, show, episode, or game. |
| **`Editorial`** | `EDITORIAL`, `OPINION`, `OPED`, `ESSAY`, `COMMENTARY` | Opinion, personal take, or look-ahead essay (e.g., *“2027 Is the Year of Spider-Man”*). |
| **`Analysis`** | `ANALYSIS`, `BREAKDOWN`, `DEEPDIVE`, `EXPLAINER` | Deep dive explaining how or why something works. |
| **`Event`** *(Event Coverage)* | `EVENTCOVERAGE`, `DISPATCH` | On-location event report / field dispatch. |
| **`News`** | `NEWS`, `BREAKINGNEWS`, `ANNOUNCEMENT` | Straight reporting on news/announcements without an editorial take. |

### Surface Differences
- **Substack (Articles)**: Tag-first. If no format tag is set, the site defaults
  to **`Analysis`** (or **`Event`** for `Events` posts), and social posts say
  `"Story"`.
- **YouTube (Videos & Shorts)**: Title-first (looks for format words like
  `Review`, `Reaction`, `First Impression`, `Breakdown`, `Analysis`, `Q&A`,
  `Interview`, `Vlog`, `News` in the title), then YouTube tag phrases/exact tags.
- **Topic words that are NOT formats**: `Trailer`, `Premiere`, `Event` describe
  what the piece is *about* and never override the format label.

---

## 5. Tier 2 — All 18 Featured Brand Hubs (`/featured/[slug]`)

All 18 `featuredBrand` documents in `src/data/videos.json`, grouped by the 4
`/featured` rows (`HUB_CATEGORY_LABELS` in `src/lib/hub-labels.ts`).

### Row 1: Franchises (`hubCategory: "universes"` — singular: `Official Franchise Hub`)

| Hub Name | Slug | URL | Recommended Canonical Tag | Exact `youtubeSyncKeywords` | Notes |
|---|---|---|---|---|---|
| **DC** | `dc-comics` | `/featured/dc-comics` | `DC` | `dc`, `dc comics`, `dcu`, `dc universe`, `dc studios` | Parent company in `tags.ts`: `WBD`. |
| **Marvel** | `marvel-comics` | `/featured/marvel-comics` | `Marvel` | `marvel`, `mcu`, `marvel studios`, `marvel cinematic universe` | Parent company in `tags.ts`: `DISNEY`. Licensee: `SONY PICTURES` (e.g., Spider-Man films). |
| **Star Wars** | `star-wars` | `/featured/star-wars` | `Star Wars` | `star wars`, `mandalorian`, `andor`, `ahsoka`, `skywalker`, `jedi`, `sith`, `the acolyte`, `high republic`, `grogu`, `lucasfilm` | Parent company in `tags.ts`: `DISNEY`. |
| **Harry Potter** | `harry-potter` | `/featured/harry-potter` | `Harry Potter` | `harry potter`, `wizarding world`, `hogwarts`, `fantastic beasts`, `hbo harry potter`, `harry potter hbo`, `harry potter hbo series`, `harry potter hbo max`, `harry potter series`, `harry potter tv show`, `voldemort`, `dumbledore` | Parent company in `tags.ts`: `WBD`. Has **Episode Guide** (`episodeGuide`, 8 episodes Dec 25, 2026 – Feb 7, 2027) and **clickable hub badge** (`src/data/hub-badges.json`). |

### Row 2: Streamers (`hubCategory: "streaming"` — singular: `Official Streamer Hub`)

| Hub Name | Slug | URL | Recommended Canonical Tag | Exact `youtubeSyncKeywords` |
|---|---|---|---|---|
| **Netflix** | `netflix` | `/featured/netflix` | `Netflix` | `netflix`, `netflix film`, `netflix movie`, `netflix series`, `netflix original` |
| **Prime Video** | `prime-video` | `/featured/prime-video` | `Prime Video` | `prime video`, `amazon prime video`, `amazon original`, `amazon studios`, `amazon mgm`, `amazon mgm studios` |
| **Disney+** | `disney-plus` | `/featured/disney-plus` | `Disney+` | `disney plus`, `disney+`, `disney+ original` |
| **HBO Max** | `hbo-max` | `/featured/hbo-max` | `HBO Max` | `max`, `hbo max`, `hbo`, `hbo original`, `max original` |
| **Peacock** | `peacock` | `/featured/peacock` | `Peacock` | `peacock`, `peacock original`, `nbcuniversal`, `peacock tv` |
| **Apple TV+** | `apple-tv-plus` | `/featured/apple-tv-plus` | `Apple TV+` | `apple tv+`, `apple tv plus`, `apple original`, `apple original films`, `apple tv`, `apple studios` |

### Row 3: Studios (`hubCategory: "studios"` — singular: `Official Studio Hub`)

| Hub Name | Slug | URL | Recommended Canonical Tag | Exact `youtubeSyncKeywords` |
|---|---|---|---|---|
| **A24** | `a24` | `/featured/a24` | `A24` | `a24`, `a24 films`, `a24 studios` |
| **Warner Bros.** | `warner-bros` | `/featured/warner-bros` | `Warner Bros` | `warner bros`, `warner bros.`, `warner brothers`, `warner bros pictures`, `warner bros. discovery`, `wb pictures`, `wb` |
| **Universal Pictures** | `universal` | `/featured/universal` | `Universal Pictures` | `universal pictures`, `universal`, `illumination`, `dreamworks`, `dreamworks animation`, `illumination entertainment` |
| **Sony Pictures** | `sony-pictures` | `/featured/sony-pictures` | `Sony Pictures` | `sony pictures`, `columbia pictures`, `sony pictures animation`, `sony pictures entertainment`, `sony pictures classics` |
| **Disney** | `disney` | `/featured/disney` | `Walt Disney` / `Walt Disney Studios` | `walt disney`, `walt disney pictures`, `disney animation`, `walt disney animation`, `walt disney animation studios`, `disney studios`, `walt disney studios`, `disney live action`, `pixar`, `pixar animation studios`, `disney pixar`, `20th century studios`, `searchlight pictures` |

### Row 4: Games (`hubCategory: "gaming"` — singular: `Official Games Hub`)

| Hub Name | Slug | URL | Recommended Canonical Tag | Exact `youtubeSyncKeywords` |
|---|---|---|---|---|
| **PlayStation** | `playstation` | `/featured/playstation` | `PlayStation` | `playstation`, `ps5`, `playstation studios`, `sony interactive entertainment` |
| **Xbox** | `xbox` | `/featured/xbox` | `Xbox` | `xbox`, `xbox game studios`, `game pass`, `xbox series x` |
| **Nintendo** | `nintendo` | `/featured/nintendo` | `Nintendo` | `nintendo`, `nintendo switch`, `nintendo switch 2`, `nintendo direct` |

### Critical Hub Tagging Gotchas
- **`Disney` vs `Disney+`**: Bare tag `Disney` matches **neither** the `disney` studio hub nor the `disney-plus` streamer hub (it only matches display brand `DISNEY` and FYC company `disney`).
  - For **theatrical/animation studio** pieces: include `Walt Disney`, `Walt Disney Studios`, or `Walt Disney Animation Studios`.
  - For **streaming** pieces: include `Disney+` or `Disney Plus`.
- **`Sony Pictures` vs `PlayStation`**: Bare tag `Sony` displays as `SONY PICTURES` on cards, NOT `PLAYSTATION`, and matches **no hub** by itself. Always tag `Sony Pictures` and/or `PlayStation` explicitly.
- **Franchise + Studio + Streamer together**: Safe when they belong to the same parent company or platform role!
  - Example: `Harry Potter`, `HBO Max`, `Warner Bros` → lands on **all 3 hubs** (`harry-potter`, `hbo-max`, `warner-bros`) and displays **`HARRY POTTER`** on cards (because `HARRY POTTER` is placed ahead of `WARNER BROS` and `HBO` in `BRAND_PATTERNS`, and all three share parent company `WBD`).
  - Example: `Spider-Man` film with `Marvel` + `Sony Pictures` → displays **`SONY PICTURES`** (licensee rule) and lands on both hubs.
- **Rival studio ("house piece") rule**: Two competing studio companies (e.g., `Warner Bros` + `Marvel` in *“Dune: Part Three vs. Avengers: Doomsday”*) intentionally clear the brand chip on cards so neither studio claims a comparative piece.
- **Supported Brand Display Badges (`src/lib/tags.ts`)**: `MARVEL`, `DC`, `HARRY POTTER`, `NETFLIX`, `APPLE TV+`, `DISNEY`, `SONY PICTURES`, `PLAYSTATION`, `KETCHUP ENTERTAINMENT`, `WARNER BROS`, `HBO`, `UNIVERSAL PICTURES`, `20TH CENTURY`, `ANIMATION`, `PRIME VIDEO`, `HULU`, `NINTENDO`, `XBOX`, `STAR WARS`, `INSOMNIAC`, `ROCKSTAR GAMES`, `LIONSGATE`, `A24`, `PARAMOUNT`, `PEACOCK`, `NEON`, `FOCUS FEATURES`, `MUBI`, `GKIDS`.
  - Parent-company groupings (never clash as rivals): `DISNEY` (`MARVEL`, `STAR WARS`, `DISNEY`, `20TH CENTURY`, `HULU`), `WBD` (`DC`, `WARNER BROS`, `HBO`, `HARRY POTTER`), `SONY` (`SONY PICTURES`, `PLAYSTATION`, `INSOMNIAC`), `MICROSOFT` (`XBOX`), `NBCU` (`UNIVERSAL PICTURES`, `PEACOCK`).
  - `PEACOCK` is a `platform` role alongside the other streamers (`NETFLIX`, `APPLE TV+`, `HBO`, `PRIME VIDEO`, `HULU`, `PLAYSTATION`, `XBOX`, `NINTENDO`), so `Universal Pictures` + `Peacock` resolves to `UNIVERSAL PICTURES` with no rivalry conflict.
- **Clickable Hub Badges (`src/data/hub-badges.json`)**: `harry-potter` and active `FYC` pieces automatically render clickable badge links on every tile, hero, search result, video modal, and article page.

---

## 6. Tier 3 — All 19 Event Hubs (`/events/[slug]`)

Always pair event tags with Tier-1 category **`Events`**. Sorted chronologically.

| Event | Slug | Dates | Type | Linked Brand | Exact `youtubeSyncKeywords` |
|---|---|---|---|---|---|
| San Diego Comic-Con | `sdcc-2026` | 2026-07-22 – 2026-07-26 | `convention-expo` | — | `sdcc 2026`, `san diego comic-con 2026`, `san diego comic con 2026`, `sdcc-2026`, `sdcc2026` |
| D23 | `d23-2026` | 2026-08-14 – 2026-08-16 | `convention-expo` | `disney` | `d23 2026`, `d23-2026`, `d232026` |
| BlizzCon | `blizzcon-2026` | 2026-09-12 – 2026-09-13 | `convention-expo` | — | `BlizzCon 2026` |
| New York Comic Con | `new-york-comic-con-nycc-2026` | 2026-10-08 – 2026-10-11 | `convention-expo` | — | `NYCC 2026`, `New York Comic Con 2026` |
| PAX AUS | `pax-aus-2026` | 2026-10-09 – 2026-10-11 | `convention-expo` | — | `paxaus26`, `paxaus2026`, `pax aus 26`, `pax aus 2026` |
| L.A. Comic Con | `la-comic-con-2026` | 2026-10-30 – 2026-11-01 | `convention-expo` | — | `lacc2026`, `lacc26`, `la comic con 2026`, `los angeles comic con 2026`, `lacc 2026`, `la 2026` |
| TwitchCon | `twitchcon-san-diego-2026` | 2026-11-13 – 2026-11-15 | `convention-expo` | — | `TwitchCon 2026`, `TwitchCon San Diego 2026` |
| PAX Unplugged | `pax-unplugged-2026` | 2026-12-04 – 2026-12-06 | `convention-expo` | — | `paxunplugged26`, `paxunplugged2026`, `pax unplugged 26`, `pax unplugged 2026` |
| The Game Awards | `the-game-awards-2026` | 2026-12-10 | `industry-awards` | — | `the game awards 2026`, `tga 2026`, `thegameawards2026`, `tga2026` |
| Avengers: Doomsday Premiere | `avengers-doomsday-premiere` | 2026-12-14 | `premiere` | `marvel-comics` | `AVENGERS DOOMSDAY`, `AVENGERS DOOMSDAY PREMIERE` *(excludes `Jb0NGIuYOAw` via `excludeCoverage`)* |
| GDC Festival of Gaming | `game-developers-conference-gdc-2027` | 2027-03-01 – 2027-03-05 | `convention-expo` | — | `GDC 2027`, `Game Developers Conference 2027` |
| The Oscars | `oscars-2027` | 2027-03-14 | `industry-awards` | — | `Oscars 2027`, `Academy Awards 2027`, `oscars2027` |
| SXSW | `sxsw-2027` | 2027-03-15 – 2027-03-21 | `festival` | — | `sxsw 2027`, `sxsw 27`, `south by southwest 2027`, `south by south west 2027`, `south by south west 27`, `sxsw27`, `sxsw2027` |
| WonderCon | `wondercon-2027` | 2027-03-26 – 2027-03-28 | `convention-expo` | — | `WonderCon 2027`, `wondercon27`, `wondercon2027` |
| PAX East | `pax-east-2027` | 2027-04-22 – 2027-04-25 | `convention-expo` | — | `paxeast27`, `paxeast2027`, `pax east 27`, `pax east 2027` |
| Summer Game Fest | `summer-game-fest-2027` | 2027-06-06 – 2027-06-07 | `showcase` | — | `Summer Game Fest 2027`, `sgf2027`, `summergamefest2027` |
| Anime Expo | `anime-expo-2027` | 2027-07-01 – 2027-07-04 | `convention-expo` | — | `Anime Expo 2027`, `ax2027`, `ax27` |
| San Diego Comic-Con | `sdcc-2027` | 2027-07-21 – 2027-07-25 | `convention-expo` | — | `SDCC 2027`, `San Diego Comic-Con 2027`, `sdcc2027`, `sdcc27` |
| PAX West | `pax-west-2027` | 2027-09-03 – 2027-09-06 | `convention-expo` | — | `paxwest27`, `paxwest2027`, `pax west 27`, `pax west 2027` |

---

## 7. FYC (For Your Consideration) Awards Taxonomy (`src/data/fyc.json`)

### Seasons

| Season Slug | Title | Active Window (LA) | Primary Tag | Accepted `tagAliases` | YouTube Playlist |
|---|---|---|---|---|---|
| `oscars-2026` | 99th Academy Awards (2026–27 season) | `2026-12-07` – `2027-03-14` | **`FYC Oscars 2026`** | `FYC 2026`, `Oscars 99` | `PLU1mAdUdtCEc` |
| `emmys-2027` | FYC Emmys 2027 | TBD (`null`) | **`FYC Emmys 2027`** | *(none yet)* | — |

### 12 Primary FYC Companies (and Subsidiaries)

| Key | Label | Linked Hub | Exact Tags | Subsidiaries (and tags) |
|---|---|---|---|---|
| `disney` | WALT DISNEY STUDIOS | `disney` | `disney`, `walt disney`, `walt disney pictures`, `disney animation`, `walt disney animation`, `walt disney animation studios`, `disney studios`, `walt disney studios`, `disney live action` | Pixar Animation Studios (`pixar`, `pixar animation studios`, `disney pixar`); 20th Century Studios (`20th century studios`); Searchlight Pictures (`searchlight pictures`, `fox searchlight`, `fox searchlight pictures`); Marvel Studios (`marvel studios`) |
| `warner-bros` | WARNER BROS PICTURES | `warner-bros` | `warner bros`, `warner bros.`, `warner brothers`, `warner bros pictures`, `warner bros. discovery`, `wb pictures` | — |
| `universal` | UNIVERSAL PICTURES | `universal` | `universal`, `universal pictures` | DreamWorks Animation (`dreamworks animation`); Illumination (`illumination`, `illumination entertainment`) |
| `sony` | SONY PICTURES | `sony-pictures` | `sony pictures`, `columbia pictures`, `sony pictures entertainment` | Sony Pictures Animation (`sony pictures animation`); Sony Pictures Classics (`sony pictures classics`) |
| `paramount` | PARAMOUNT PICTURES | — | `paramount`, `paramount pictures` | — |
| `netflix` | NETFLIX | `netflix` | `netflix`, `netflix film`, `netflix movie`, `netflix series`, `netflix original` | — |
| `amazon-mgm` | AMAZON MGM STUDIOS | `prime-video` | `amazon mgm`, `amazon mgm studios`, `amazon studios`, `prime video`, `amazon prime video` | — |
| `apple` | APPLE ORIGINAL FILMS | `apple-tv-plus` | `apple`, `apple tv`, `apple tv+`, `apple tv plus`, `apple original`, `apple original films`, `apple studios` | — |
| `a24` | A24 | `a24` | `a24`, `a24 films` | — |
| `neon` | NEON | — | `neon`, `neon films` | — |
| `focus-features` | FOCUS FEATURES | — | `focus features` | — |
| `lionsgate` | LIONSGATE | — | `lionsgate`, `lionsgate films`, `lionsgate entertainment` | — |

### 8 Independent & Other Distributors

| Key | Label | Exact Tags |
|---|---|---|
| `mubi` | MUBI | `mubi` |
| `ketchup-entertainment` | Ketchup Entertainment | `ketchup entertainment` |
| `gkids` | GKIDS | `gkids` |
| `bleecker-street` | Bleecker Street | `bleecker street` |
| `black-bear-pictures` | Black Bear Pictures | `black bear pictures` |
| `sumerian-pictures` | Sumerian Pictures | `sumerian pictures` |
| `fathom-entertainment` | Fathom Entertainment | `fathom entertainment`, `fathom events` |
| `1-2-special` | 1-2 Special | `1-2 special` |

---

## 8. Title Registry (`src/data/title-registry.json`) & Series Collections

All **17** registered titles used for title clustering, curated hubs, and series
badges. When tagging a piece about one of these titles, use the exact
`displayTitle` (or an approved alias below) in the headline and tags.

| Slug | Display Title | Kind | Release | Approved Aliases | Series Badge |
|---|---|---|---|---|---|
| `avengers-doomsday` | Avengers: Doomsday | `film` | `2026-12-18` | `avengers doomsday` | — |
| `clayface` | Clayface | `film` | `2026` | `clayface` | — |
| `coyote-vs-acme` | Coyote vs. Acme | `film` | `2026` | *(regex match)* | — |
| `deadpool-and-wolverine` | Deadpool & Wolverine | `film` | `2024` | `deadpool and wolverine`, `deadpool & wolverine` | — |
| `dune-part-three` | Dune: Part Three | `film` | `2026` | *(regex match)* | — |
| `godzilla-minus-zero` | Godzilla Minus Zero | `film` | `2026-11-06` | `godzilla minus zero` | — |
| `grand-theft-auto-vi` | Grand Theft Auto VI | `game` | `2026` | `gta vi`, `gta 6`, `grand theft auto vi` | — |
| `hexed` | Hexed | `film` | `2026-11-25` | *(regex match)* | — |
| `lanterns` | Lanterns | `tv` | `2026` | `lanterns` | *(sunset in `promotion.json`)* |
| `michael` | Michael | `film` | `2026` | `Michael movie`, `Michael 2026`, `Michael Jackson movie`, `Michael Jackson biopic`, `Michael FYC screening`, `Michael FYC` | — |
| `mortal-kombat-2` | Mortal Kombat II | `film` | `2026` | `mortal kombat 2`, `mortal kombat ii` | — |
| `resident-evil` | Resident Evil | `film` | `2026` | `resident evil` | — |
| `spider-man-beyond-the-spider-verse` | Spider-Man: Beyond the Spider-Verse | `film` | `2027-06-18` | `spider-man beyond the spider-verse`, `beyond the spider-verse` | `Road to Beyond the Spider-Verse` (`Spider-Verse`) |
| `spider-man-brand-new-day` | Spider-Man: Brand New Day | `film` | `2026` | `spider-man brand new day`, `spider-man: brand new day` | — |
| `spider-noir` | Spider-Noir | `tv` | `2026` | `spider-noir`, `spider noir` | — |
| `superman` | Superman | `film` | `2025` | `superman` | — |
| `the-invite` | The Invite | `film` | `2026` | *(regex match)* | — |

**Series collection matching (`inSeries()` in `src/lib/feed-rails.ts`)**:
Videos carry an editorial `series` field; articles join a series when they
carry an **exact tag** matching the series name (spaces/punctuation closed up).
Do not include a sunset series tag (currently `Lanterns`) on unrelated videos
unless the piece is genuinely about that show.

---

## 9. AI Agent Tagging Playbook & Worked Examples

### Mandatory Tag Formula (Use in This Exact Order)

1. **1 Tier-1 Category**: `Film` | `TV` | `Games` | `Events`
2. **1 Format / Story Type**: `Review` | `Analysis` | `Editorial` | `News` | `Interview` | `Q&A` | `Reaction` | `First Impression` | `Vlog` | `Event Coverage`
3. **Exact Brand / Franchise / Streamer / Studio Hub Tag(s)**: bare canonical names from Section 5 (never skip the bare name!)
4. **Exact Title Name** (from Section 8 if registered, e.g., `Dune: Part Three`, `Harry Potter`)
5. **Event Tag (with year)** if tied to an event from Section 6 (e.g., `SDCC 2027`, `WonderCon 2027`)
6. **FYC Tag** if genuinely awards-season coverage (`FYC Oscars 2026`, `FYC Emmys 2027`)
7. **Topic / SEO tags last** (never include unrelated franchise or rival studio names!)

### Ready-to-Use Worked Examples

- **Harry Potter HBO Max TV Episode Reaction / Breakdown (YouTube or Substack)**
  ```
  TV, Reaction, Harry Potter, HBO Max, Warner Bros, Harry Potter HBO Series, Hogwarts, Wizarding World, BE Unconventional HQ
  ```
  *(Lands on: `tv` category, `REACTION` format, hubs `harry-potter`, `hbo-max`, `warner-bros`, badge `HARRY POTTER`, clickable `Harry Potter` hub chip.)*
  *(Do NOT add `Lanterns`, `Superman`, or `DC` — even if you briefly compare them inside the video!)*

- **Weekly Harry Potter Episode Review**
  ```
  TV, Review, Harry Potter, HBO Max, Warner Bros, Harry Potter HBO Series, Episode 3, BE Unconventional HQ
  ```
  *(Put the episode in the HEADLINE, e.g. `Harry Potter Episode 3 Review: ...`, or `Episodes 3 & 4`. That is what links the review to its episode in the guide on `/featured/harry-potter`. The `Episode 3` tag does the same job when the headline leaves the number out.)*

- **Movie Review — Major Studio Release (e.g., Warner Bros. *Dune: Part Three*)**
  ```
  Film, Review, Warner Bros, WB Pictures, Dune: Part Three, IMAX, BE Unconventional HQ
  ```
  *(Add `FYC Oscars 2026` ONLY if intended for the active FYC Oscars hub.)*

- **Disney Animation Theatrical Movie Review (e.g., *Hexed*)**
  ```
  Film, Review, Walt Disney, Walt Disney Animation Studios, Walt Disney Studios, Hexed, Animation, BE Unconventional HQ
  ```
  *(Note: uses `Walt Disney` / `Walt Disney Studios` so it lands on `/featured/disney`, NOT `/featured/disney-plus`.)*

- **Sony Pictures / Marvel Co-Production (e.g., *Spider-Man: Beyond the Spider-Verse*)**
  ```
  Film, Analysis, Sony Pictures, Sony Pictures Animation, Marvel, Spider-Man: Beyond the Spider-Verse, Road to Beyond the Spider-Verse, IMAX, BE Unconventional HQ
  ```
  *(Lands on: `sony-pictures` + `marvel-comics` hubs; card badge shows `SONY PICTURES`.)*

- **Video Game Review / Analysis (e.g., PlayStation)**
  ```
  Games, Review, PlayStation, PS5, PlayStation Studios, <Exact Game Title>, BE Unconventional HQ
  ```

- **Convention / On-Location Event Coverage (e.g., WonderCon 2027)**
  ```
  Events, Vlog, WonderCon 2027, wondercon2027, BE Unconventional HQ
  ```
  *(Add a second Tier-1 category like `Film` or `Games` only if the post is primarily about that medium at the event.)*

- **FYC Awards-Season Independent Film Review (e.g., A24 *The Invite*)**
  ```
  Film, Review, A24, A24 Films, HBO Max, The Invite, FYC Oscars 2026, Oscars 99, BE Unconventional HQ
  ```

### Final Pre-Publish Checklist for the AI Agent
- [ ] At least one canonical Tier-1 tag (`Film`, `TV`, `Games`, `Events`)?
- [ ] Exactly ONE format tag (`Review`, `Analysis`, `Editorial`, `News`, `Interview`, `Q&A`, `Reaction`, `First Impression`, `Vlog`, `Event Coverage`)?
- [ ] Every relevant hub’s **bare canonical keyword** included (e.g., `Harry Potter`, `Walt Disney`, `Disney+`, `Sony Pictures`, `PlayStation`)?
- [ ] No stray rival studio or unrelated franchise names snuck into SEO tags?
- [ ] Event tags include the year (e.g., `SDCC 2027`, not bare `SDCC`)?
- [ ] Exact registered title spelling used (if in Section 8)?

---

## 10. AI Agent Remediation Backlog (Upstream YouTube & Substack Re-Tagging Checklist)

Live items identified during the **December 30, 2026 taxonomy audit** that need
upstream tag cleanup in **YouTube Studio** or **Substack** so automated syncs
continue to classify them cleanly without manual overrides.

### YouTube Long-Form Videos

| Video ID | Title | Action Required in YouTube Studio |
|---|---|---|
| `RqaB36H9q-4` | Harry Potter HBO Series: Why 2 Hours Already Beats the Movies | **Add** bare `Harry Potter`; **remove** comparison tag `Lanterns vs Superman HBO Max` (site already fixed via `badge1` + expanded `harry-potter` keywords). |
| `nQmI_zJkmAg` | RDJ Is Incredible as Doom, But Avengers: Doomsday Has One Huge Problem | **Add** bare `Marvel`, `MCU` (site currently holds `marvel-comics` via `manualTaxonomyOverride: true`; once bare tags are added, the override can be turned back off). |
| `Jb0NGIuYOAw` | I Went Back to IMAX HQ for The Odyssey in 70mm | **Remove** comparison tags `Avengers Doomsday`, `Dune Part Three`; **add** `Vlog` (site currently excludes `Jb0NGIuYOAw` from `avengers-doomsday-premiere` via `excludeCoverage`). |
| `LCWiH6a8L0M` | Dune: The Experience Full Walkthrough \| Every Room in Los Angeles 4K | **Add** `Warner Bros`, `WB Pictures`, `Vlog`. |
| `RQsja2Jk4tc` & `twsiOG7P1jk` | Godzilla Minus Zero (Premiere Breakdown & LA Premiere Reaction) | Ensure `GKIDS` is tagged on both (so brand chip resolves cleanly to `GKIDS`). |

### YouTube Shorts

| Short ID(s) | Subject | Action Required in YouTube Studio |
|---|---|---|
| `DAHYn52S7oU`, `ny7tBcQIPaQ`, `wBAChGRLFZI`, `at-toLCwGuw` | Dune: Part Three / Dune: The Experience | **Add** `Warner Bros` (and add `Film` on `at-toLCwGuw`). |
| `P_cXb0ICgko`, `m8tAGjluAc4`, `Zupd7apoU70` | Avengers: Doomsday | **Add** `Film` (and add `Marvel` on `Zupd7apoU70`). |
| `DboGvab16a4` | Disney’s *Hexed* | **Add** `Film`. |
| `ApQlZj_KUfU` | Grand Theft Auto VI | **Add** `Games`. |
| `EKcNWSCdXlE` | Star Wars: The Mandalorian & Grogu | **Add** `Star Wars`. |

### Substack Articles

| Article Slug | Action Required in Substack |
|---|---|
| `the-state-of-dc-studios-under-skydance` | **Add** `DC`, `DC Studios` so the piece also populates `/featured/dc-comics`. |
| `blue-eye-samurai-season-2-trailer` | **Add 1 format tag**: `Analysis` or `Reaction` (currently untagged; defaults to `Analysis` / social `"Story"`). |
| `the-game-awards-2026-my-top-three` | **Add 1 format tag**: `Editorial` or `Analysis`. |
| `grand-theft-auto-vi-the-worlds-biggest` | **Add 1 format tag**: `Analysis` or `News`. |
| `dune-part-three-final-trailer-denis` | **Add 1 format tag**: `Analysis` or `Editorial`. |
| `la-comic-con-2026` | **Add 1 format tag**: `Event Coverage` or `News`. |
| `the-wrong-war-why-the-fight-for-physical` | **Keep only 1 format tag** (currently carries both `Analysis` and `News`). |
