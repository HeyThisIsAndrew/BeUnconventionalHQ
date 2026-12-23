/**
 * The HQ's Letterboxd ratings -> src/data/letterboxd-ratings.json, which the
 * site reads as review scores (src/lib/letterboxd.ts). The profile's public
 * RSS feed, no key. Dry run by default: pass --execute to write. An empty or
 * failed feed exits nonzero and leaves the file alone.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { mergeRatings, parseLetterboxdFeed } from '../src/lib/letterboxd.ts';

const FEED = 'https://letterboxd.com/beunconhq/rss/';
const FILE = new URL('../src/data/letterboxd-ratings.json', import.meta.url);

const res = await fetch(FEED, { signal: AbortSignal.timeout(20_000) });
if (!res.ok) throw new Error(`Letterboxd answered ${res.status}; ratings left as they are`);
const feed = parseLetterboxdFeed(await res.text());
if (!feed.length) throw new Error('No ratings in the Letterboxd feed; ratings left as they are');

const before = readFileSync(FILE, 'utf8');
const after = `${JSON.stringify(mergeRatings(JSON.parse(before), feed), null, 2)}\n`;
if (after === before) console.log(`Letterboxd: ${feed.length} ratings read, nothing new.`);
else if (process.argv.includes('--execute')) {
  writeFileSync(FILE, after);
  console.log(`Letterboxd: ratings updated from ${feed.length} feed entries.`);
} else console.log(`[dry-run] Letterboxd: ${feed.length} ratings read, the file would change. Pass --execute to write.`);
