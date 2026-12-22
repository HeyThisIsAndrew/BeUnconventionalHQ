/**
 * Editorial description overrides for events, keyed by event slug.
 *
 * Lives outside src/data/videos.json so scripts/sync-youtube.mjs never
 * overwrites custom editorial copy. Applied in src/lib/local-content.ts
 * by getEventsLocal().
 *
 * Upcoming events without published coverage use concise factual descriptions
 * and never imply attendance, accreditation, or existing coverage.
 */
export const EVENT_DESCRIPTION_OVERRIDES = {
  'wondercon-2027':
    'WonderCon brings film, TV, comics, and games together at the Anaheim Convention Center in Anaheim, CA, featuring studio showcases, creator panels, and exhibition floor exclusives.',
  'sdcc-2026':
    'San Diego Comic-Con runs July 22 to 26, 2026 at the San Diego Convention Center in San Diego, CA, featuring film, television, comics, and gaming panels.',
  'd23-2026':
    'D23 runs August 14 to 16, 2026 at the Anaheim Convention Center in Anaheim, CA, spotlighting Disney film, television, parks, and studio announcements.',
  'avengers-doomsday-premiere':
    'The Avengers: Doomsday Premiere takes place on December 14, 2026 in Los Angeles, CA.',
  'new-york-comic-con-nycc-2026':
    'New York Comic Con runs October 8 to 11, 2026 at the Javits Center in New York, NY, featuring comics, film, TV, and gaming showcases.',
  'la-comic-con-2026':
    'L.A. Comic Con runs October 30 to November 1, 2026 at the Los Angeles Convention Center in Los Angeles, CA, bringing together pop culture, comics, gaming, and creator panels.',
  'blizzcon-2026':
    'BlizzCon runs September 12 to 13, 2026 at the Anaheim Convention Center in Anaheim, CA, featuring Blizzard Entertainment game announcements and community events.',
  'game-developers-conference-gdc-2027':
    'GDC Festival of Gaming runs March 1 to 5, 2027 at the Moscone Center in San Francisco, CA, gathering game developers, studios, and industry speakers.',
  'pax-west-2027':
    'PAX West runs September 3 to 6, 2027 at the Seattle Convention Center in Seattle, WA, celebrating video games, tabletop gaming, and developer showcases.',
  'sxsw-2027':
    'SXSW runs March 15 to 21, 2027 in Downtown Austin, Austin, TX, spanning film premieres, television screenings, music, and interactive media.',
  'summer-game-fest-2027':
    'Summer Game Fest runs June 6 to 7, 2027 at YouTube Theater in Inglewood, CA, showcasing upcoming video game premieres and studio announcements.',
  'anime-expo-2027':
    'Anime Expo runs July 1 to 4, 2027 at the Los Angeles Convention Center in Los Angeles, CA, featuring anime premieres, creator panels, and industry showcases.',
  'sdcc-2027':
    'San Diego Comic-Con runs July 21 to 25, 2027 at the San Diego Convention Center in San Diego, CA, featuring film, television, comics, and gaming panels.',
  'oscars-2027':
    'The 99th Academy Awards take place on March 14, 2027 at the Dolby Theatre in Los Angeles, CA, honoring films released in 2026.',
  'pax-east-2027':
    'PAX East runs April 22 to 25, 2027 at the Boston Convention and Exhibition Center in Boston, MA, featuring playable game demos, panels, and community tournaments.',
  'pax-aus-2026':
    'PAX AUS runs October 9 to 11, 2026 at the Melbourne Convention & Exhibition Centre in Melbourne, VIC, Australia, spotlighting video games and tabletop culture.',
  'pax-unplugged-2026':
    'PAX Unplugged runs December 4 to 6, 2026 at the Pennsylvania Convention Center in Philadelphia, PA, dedicated to tabletop, board, and roleplaying games.',
};
