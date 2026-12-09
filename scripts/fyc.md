# FYC season hub

The For Your Consideration hub: one page per awards season that collects the
HQ's own coverage of it, plus two active-season entry points (`/featured` and
a full-bleed rotating slide inside the homepage `HomeSpotlightBar` carousel).

| Where | What |
|---|---|
| `/fyc` | Forwards to the running season, or to `/fyc/archive` outside one. |
| `/fyc/oscars-2026` | Limited-edition awards digital magazine on BE Unconventional HQ's dark palette (`#0A0A0A` / `#111111` / `#070708` / `#0E0E10`, HQ red primary accent `#CC0000`/`#990000`/`#EF4444`, restrained champagne gold `#CBB58D` for awards metadata and hairline rules, upright bundled `Cinzel` via `--font-fyc-display` ready for a 1-line Trajan Pro 3 swap). Preserves the black-to-red hero (`OSCARS 2026` + `DEC 7, 2026 - MAR 14, 2027`, shrunk `FYC/26`, ledger, CTAs) and 12-outlet monochrome sliding carousel (zero counts hidden, no `ALL`, no header line), followed by six distinct editorial sections: `I. The Cover Story` (`FycCoverStory.astro`), `II. The Editorial Desk` (`FycEditorialDesk.astro`), `III. The Screening Room` (`FycScreeningRoom.astro` with inline YouTube player + `playWhenReady`), `IV. Behind the Film` (`FycBehindTheFilm.astro`), `V. The Film Collection` (`FycFilmCollection.astro`), and `VI. The Season Archive` (`FycSeasonArchive.astro`), plus the tightened closing Awards Dossier bridge to `/events/oscars-2027`. |
| `/fyc/archive` | A plain list of ended seasons. Noindex and out of the sitemap until one has ended. |
| `/featured` | While a season runs, the top `For Your Consideration` row opens on a full-width 16:9 `Hexed` key-art card with Concept 3 `FYC/26` centerpiece and links to `/fyc/<season>`. |
| Homepage carousel | While a season runs, `FYC/26` rotates inside `HomeSpotlightBar` alongside Lanterns and the other featured tiles using the exact same full-bleed `keyart` slide treatment (`Hexed` background, inline Concept 3 `FYC/26` monogram, and outlined `See the coverage` button). No separate FYC bar or strip. |

Config: `src/data/fyc.json`. Logic: `src/lib/fyc.ts`. Brand marks: `public/assets/fyc/*.svg` (`Syne` via `--font-cinema-wide`). Self-hosted monochrome white SVG outlet marks: `public/logos/fyc/*.svg`. Tests: `scripts/fyc.test.mjs`.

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

## The next season

`FYC Emmys 2027` is a placeholder with `null` dates, which renders nowhere.
When the dates are known, set `startDate` and `endDate`, and write its
`intro`. Its page builds at `/fyc/emmys-2027`; its tag is `FYC Emmys 2027`.
