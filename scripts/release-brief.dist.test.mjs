// The owner's release brief (2026-12-17), checked over the BUILT site so a
// regression in any page shows up, not only in the component a fix touched.
// Run by `npm run test:dist` after a build.
//
//   P1  /events renders no Past Event Archive (the flag is off), and the
//       archive's own URL still builds (records and URLs are kept).
//   P2  every content card carries its publish date.
//   P9  each piece once on the video archive and the author page.
//   P6  no link anywhere points at "#"; an ended event's title does not say
//       "Event Guide"; an upcoming event never says "Explore coverage" or
//       "View Coverage"; /events has no second "Upcoming Events" heading.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'dist/client');
if (!fs.existsSync(path.join(dist, 'index.html'))) {
  console.error('release-brief: no dist/client. Run the build first.');
  process.exit(1);
}

const pages = [];
(function walk(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p);
    else if (e.name === 'index.html') pages.push(p);
  }
})(dist);
const rel = (p) => '/' + path.relative(dist, path.dirname(p)).replace(/\\/g, '/');
const read = (p) => fs.readFileSync(p, 'utf8');
const visible = (h) => h.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, '');
const failures = [];
const fail = (msg) => failures.push(msg);

/* P1 */
const eventsIndex = read(path.join(dist, 'events/index.html'));
if (/Past Event Archive/i.test(visible(eventsIndex))) fail('P1: /events still renders the Past Event Archive');
if (/href="\/events\/archive\/?"/.test(eventsIndex)) fail('P1: /events still links to /events/archive');
if (!fs.existsSync(path.join(dist, 'events/archive/index.html'))) fail('P1: /events/archive no longer builds (URLs must be kept)');

/* P6: the duplicate heading */
if (/<h2[^>]*>\s*UPCOMING EVENTS\s*<\/h2>/i.test(eventsIndex)) fail('P6: /events repeats its H1 as an "UPCOMING EVENTS" H2');

let cards = 0;
for (const p of pages) {
  const html = read(p);
  const where = rel(p);

  /* P6: no link to "#" */
  const hash = html.match(/<a\b[^>]*\shref="#"[^>]*>/g);
  if (hash) fail(`P6: ${where} has ${hash.length} link(s) to "#": ${hash[0].slice(0, 120)}`);

  /* P2: every content card is dated. Labs pages are exempt (not shipped to readers). */
  if (!where.startsWith('/lab') && !where.startsWith('/design-lab')) {
    for (const m of html.matchAll(/<(article|div)\b[^>]*class="[^"]*\bcontent-card\b(?![-\w])[^"]*"[^>]*>/g)) {
      if (/past-event-card/.test(m[0])) continue; // event cards carry the event's dates, not a publish date
      cards += 1;
      const rest = html.slice(m.index, m.index + 12000);
      if (!/data-slot="date"/.test(rest.slice(0, 9000))) {
        fail(`P2: ${where} has an undated content card`);
        break;
      }
    }
  }

  /* P6: event pages */
  if (/^\/events\/[^/]+$/.test(where) && where !== '/events/archive') {
    const status = (html.match(/data-event-status="([a-z]+)"/) || [])[1];
    const title = (html.match(/<title>([^<]*)<\/title>/) || [])[1] || '';
    if (status === 'completed' && /Event Guide/.test(title)) fail(`P6: ended event ${where} is titled "${title}"`);
    if (status === 'upcoming' && /Explore coverage|View Coverage/i.test(visible(html))) {
      fail(`P6: upcoming event ${where} promises coverage`);
    }
  }
}

/* P6: the /events hero for an upcoming event */
if (/Explore coverage/i.test(visible(eventsIndex)) && /data-event-status="upcoming"/.test(eventsIndex)) {
  const hero = eventsIndex.match(/class="[^"]*event-hero[^"]*"[\s\S]{0,6000}/);
  if (hero && /Explore coverage/i.test(hero[0])) fail('P6: the /events hero promises coverage for an upcoming event');
}

/* P9: each piece once on the video archive and the author page. The three
   feeds are shelves and DO repeat a piece across rows (owner, 2026-12-18:
   de-duplicating them halved /feed), so they are not checked here. A card's key is its video id or its article URL. The
   homepage is exempt: its "Watching" shelf is the newest-video shelf by the
   owner's rule, independent of Featured. */
const cardKeys = (html) => {
  const starts = [...html.matchAll(/<(?:article|div)\b[^>]*class="[^"]*\bcontent-card\b(?![-\w])[^"]*"[^>]*>/g)].map((m) => m.index);
  return starts.map((at, i) => {
    const chunk = html.slice(at, starts[i + 1] ?? at + 9000);
    return (chunk.match(/data-video-id="([^"]+)"/) || chunk.match(/href="(\/intel\/[^"#?]+)"/) || [])[1] || null;
  }).filter(Boolean);
};
for (const route of ['author/andrew-baxter', ...fs.readdirSync(path.join(dist, 'feed/videos/page')).map((n) => `feed/videos/page/${n}`)]) {
  const file = path.join(dist, route, 'index.html');
  if (!fs.existsSync(file)) { fail(`P9: /${route} did not build`); continue; }
  const keys = cardKeys(read(file));
  const dupes = [...new Set(keys.filter((k, i) => keys.indexOf(k) !== i))];
  if (dupes.length) fail(`P9: /${route} shows ${dupes.length} piece(s) more than once, e.g. ${dupes[0]}`);
}

/* P10: an article's sidebar "More From Intel" never repeats a piece from
   its "Suggested Reading", and /press's title matches its H1. */
for (const slug of fs.readdirSync(path.join(dist, 'intel'))) {
  const file = path.join(dist, 'intel', slug, 'index.html');
  if (!fs.existsSync(file)) continue;
  const html = read(file);
  const section = (cls) => {
    const at = html.indexOf(cls);
    if (at < 0) return [];
    const chunk = html.slice(at, html.indexOf('</ul>', at) + 5);
    return [...chunk.matchAll(/href="(\/intel\/[^"#?]+)"/g)].map((m) => m[1]);
  };
  const column = new Set(section('id="article-related"'));
  const rail = section('class="article-rail-related article-rail-more');
  const both = rail.filter((h) => column.has(h));
  if (both.length) fail(`P10: /intel/${slug} shows ${both[0]} in both Suggested Reading and More From Intel`);
}
{
  const press = read(path.join(dist, 'press', 'index.html'));
  const title = (press.match(/<title>([^<]*)<\/title>/) || [])[1] || '';
  if (!/^Press &amp; Partners \|/.test(title)) fail(`P10: /press title is "${title}", not its H1 "Press & Partners"`);
}

if (failures.length) {
  console.error(`release-brief: ${failures.length} problem(s):\n  ${failures.join('\n  ')}`);
  process.exit(1);
}
console.log(`release-brief: ${pages.length} pages, ${cards} content cards dated, no "#" links, event titles and CTAs match their status.`);
