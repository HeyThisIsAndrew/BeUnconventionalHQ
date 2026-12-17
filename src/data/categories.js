/**
 * The category marks (Direction 1B-2) live in src/data/category-marks.ts; the
 * chalk illustrations these entries used to carry are archived in
 * archive/brand/legacy-category-marks/.
 *
 * Content pillars surfaced on the homepage. Each links to the Videos page
 * pre-filtered via a URL hash (e.g. /videos#games).
 */
export const categories = [
  {
    slug: 'film',
    label: 'Film',
    blurb: 'Reviews, reactions & deep dives',
    action: 'Read Reviews',
  },
  {
    slug: 'tv',
    label: 'TV',
    blurb: 'Episode breakdowns & season verdicts',
    action: 'Binge',
  },
  {
    slug: 'games',
    label: 'Games',
    blurb: 'Coverage, reviews & culture',
    action: 'Press Start',
  },
  {
    slug: 'events',
    label: 'Events',
    blurb: 'Premieres & live, on-location coverage',
    action: 'On Location',
  },
];
