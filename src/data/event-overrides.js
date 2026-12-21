/**
 * Editorial description overrides for events, keyed by event slug.
 *
 * Lives outside src/data/videos.json so scripts/sync-youtube.mjs never
 * overwrites custom editorial copy. Applied in src/lib/local-content.ts
 * by getEventsLocal().
 */
export const EVENT_DESCRIPTION_OVERRIDES = {
  'wondercon-2027':
    'Every spring, Anaheim turns into the unofficial kickoff to convention season. WonderCon brings film, TV, comics, and games under one roof at the Anaheim Convention Center. It is smaller and easier to navigate than San Diego, while still packed with studio showcases, creator panels, and floor exclusives. We cover WonderCon on the ground for the trailers, talent conversations, and breakout indie projects that set the tone for the rest of the year.',
};
