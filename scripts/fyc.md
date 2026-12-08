# FYC season hub

The For Your Consideration hub: one page per awards season that collects the
HQ's own coverage of it, plus two pointers to it while the season runs.

| Where | What |
|---|---|
| `/fyc` | Forwards to the running season, or to `/fyc/archive` outside one. |
| `/fyc/oscars-2026` | The season page: header, intro, company filter, coverage grouped by company. |
| `/fyc/archive` | A plain list of ended seasons. Noindex and out of the sitemap until one has ended. |
| `/featured` | While a season runs, an FYC row at the top: one text card linking to the season. |
| Homepage bar | While a season runs, an FYC slide in the "More from the HQ" bar under the hero. |

Config: `src/data/fyc.json`. Logic: `src/lib/fyc.ts`. Tests:
`scripts/fyc.test.mjs`.

## It is a coverage hub, not a calendar

No FYC event dates, screenings, venues, RSVP links or eligibility claims.
FYC events are not open to the public. Only the HQ's own published coverage
appears. With nothing tagged, the page shows the season intro and an empty
company filter, never filler.

## Putting coverage on the hub

Either of these, per piece:

1. **Tag it** `FYC Oscars 2026`, exactly that tag, on the Substack post or the
   YouTube video. Case, spaces and punctuation don't matter; the words do
   (`FYC` alone or `FYC season` does not count). The next sync picks it up.
2. **Pick it** by adding its id to the season's `picks` in `src/data/fyc.json`:
   an article slug (`hexed-how-walt-disney-animation-studios`) or a YouTube id
   (`hKdEutqFLT0`). This is also the only way a Short gets in.

Long-form videos and articles count; Shorts only when picked. Inside each
company, reviews and interviews come first, then newest first.

## Company badges never guess

A card gets a company badge when the piece's own tags (or, for a video, the hub
the YouTube sync gave it) name exactly ONE company in `companies` in
`src/data/fyc.json`. None, or two different companies, means no badge, and the
piece sits under "More coverage". To badge a piece, tag it with the company
(`A24`, `Netflix`, `NEON`, `Warner Bros`, …). To add a company, add it to
`companies` with its label and the exact tags that name it. Badges are text,
never logos.

The filter chips are the companies that have at least one piece, plus ALL.

## The season switch

A season shows between its `startDate` and `endDate` (YYYY-MM-DD, both days
included, Los Angeles time). It is decided when the site is built.
Production rebuilds every day at 07:05 UTC (`deploy.yml`), minutes after
midnight in Los Angeles, so the FYC row, the homepage slide and the `/fyc`
forward switch on and off within minutes of the dates.

When a season ends:

- the /featured row and the homepage slide disappear;
- `/fyc` forwards to `/fyc/archive`, which lists the season and joins the
  sitemap;
- the season page stays up and keeps its coverage (its badge reads "Season
  ended"), and the coverage keeps its tag, so nothing is deleted.

## The next season

`FYC Emmys 2027` is a placeholder with `null` dates, which renders nowhere.
When the dates are known, set `startDate` and `endDate`, and write its
`intro`. Its page builds at `/fyc/emmys-2027`; its tag is `FYC Emmys 2027`.
