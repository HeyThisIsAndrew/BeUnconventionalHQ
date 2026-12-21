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
  'sdcc-2026':
    'San Diego Comic-Con runs July 22 to 26, 2026 at the San Diego Convention Center in San Diego, CA. This page tracks BE Unconventional HQ coverage from the convention.',
  'd23-2026':
    'D23 runs August 14 to 16, 2026 at the Anaheim Convention Center in Anaheim, CA. This page collects BE Unconventional HQ coverage from the event.',
  'avengers-doomsday-premiere':
    'The Avengers: Doomsday Premiere takes place on December 14, 2026 in Los Angeles, CA. This page gathers BE Unconventional HQ coverage from the premiere.',
  'new-york-comic-con-nycc-2026':
    'New York Comic Con runs October 8 to 11, 2026 at the Javits Center in New York, NY. This page tracks BE Unconventional HQ coverage from the convention.',
  'la-comic-con-2026':
    'L.A. Comic Con runs October 30 to November 1, 2026 at the Los Angeles Convention Center in Los Angeles, CA. This page gathers BE Unconventional HQ coverage from the convention.',
  'blizzcon-2026':
    'BlizzCon runs September 12 to 13, 2026 at the Anaheim Convention Center in Anaheim, CA. This page collects BE Unconventional HQ coverage from the event.',
  'game-developers-conference-gdc-2027':
    'GDC Festival of Gaming runs March 1 to 5, 2027 at the Moscone Center in San Francisco, CA. This page tracks BE Unconventional HQ coverage from the event.',
  'pax-west-2027':
    'PAX West runs September 3 to 6, 2027 at the Seattle Convention Center in Seattle, WA. This page gathers BE Unconventional HQ coverage from the convention.',
  'sxsw-2027':
    'SXSW runs March 15 to 21, 2027 in Downtown Austin, Austin, TX. This page collects BE Unconventional HQ coverage from the festival.',
  'summer-game-fest-2027':
    'Summer Game Fest runs June 6 to 7, 2027 at YouTube Theater in Inglewood, CA. This page tracks BE Unconventional HQ coverage from the showcase.',
  'anime-expo-2027':
    'Anime Expo runs July 1 to 4, 2027 at the Los Angeles Convention Center in Los Angeles, CA. This page gathers BE Unconventional HQ coverage from the convention.',
  'sdcc-2027':
    'San Diego Comic-Con runs July 21 to 25, 2027 at the San Diego Convention Center in San Diego, CA. This page tracks BE Unconventional HQ coverage from the convention.',
  'oscars-2027':
    'The Oscars take place on March 14, 2027 at the Dolby Theatre in Los Angeles, CA. This page collects BE Unconventional HQ coverage of the ceremony.',
  'pax-east-2027':
    'PAX East runs April 22 to 25, 2027 at the Boston Convention and Exhibition Center in Boston, MA. This page gathers BE Unconventional HQ coverage from the convention.',
  'pax-aus-2026':
    'PAX AUS runs October 9 to 11, 2026 at the Melbourne Convention & Exhibition Centre in Melbourne, VIC, Australia. This page tracks BE Unconventional HQ coverage from the convention.',
  'pax-unplugged-2026':
    'PAX Unplugged runs December 4 to 6, 2026 at the Pennsylvania Convention Center in Philadelphia, PA. This page collects BE Unconventional HQ coverage from the convention.',
};
