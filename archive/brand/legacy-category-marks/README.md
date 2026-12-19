# Legacy category marks (retired 2026-12-16)

The hand-drawn chalk tile illustrations for Film, TV, Games and Events, used
by the homepage hero accordion strips and as the press kit's coverage-card
watermark until the owner approved the Direction 1B-2 category marks
(LABEL | EMBLEM). Kept here for reference only: nothing on the site imports
them, and `scripts/category-marks.test.mjs` fails if anything under `src/`
does again.

- movies.png (Film), tv.png, gaming.png (Games), events.png: 420x420 PNG.
- The LATEST strip used the BE wordmark (`src/assets/logo-mark.webp`). That
  file is NOT retired: it is the master brand mark and is still used across
  the site (navbar, /links, the command palette, the spotlight bar).

Their replacements: `src/data/category-marks.ts` (the one mapping), built by
`scripts/brand/build-category-marks.mjs`. The A1 crown
(`src/assets/brand/beu-crown-a1-*.svg`) was not touched.
