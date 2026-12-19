#!/usr/bin/env node
/**
 * FYC classification report (pipeline brief, 2026-12-16). Read-only: it
 * writes nothing. For every season with dates, it lists each piece the hub
 * shows and HOW it was classified, then everything that needs a decision:
 *
 *   - film decided from the headline (no `titles` alias or `fycFilm` claims it)
 *   - no studio (files under Independent & Other)
 *   - a studio with no logo file (renders as text, by design)
 *   - FYC playlist videos no season window holds (claimed by nothing)
 *   - two dossiers whose titles normalise to the same words
 *
 * Usage: node scripts/fyc-classify.mjs [--season oscars-2026] [--json]
 * Fix a finding with data, never code: an alias or studioKey in fyc.json
 * `titles`, or an editor's fycFilm / fycOutlet / fycFormat in the Local CMS.
 */
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { collectSeasonCoverage, buildFilmCollection, seasonLineup, ymdInSeason, fycPlaylistIds } from '../src/lib/fyc.ts';
import { mapSanityVideo } from '../src/lib/videos.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => JSON.parse(readFileSync(join(ROOT, p), 'utf8'));
const fyc = read('src/data/fyc.json');
const store = read('src/data/videos.json');
const articles = read('src/data/articles.json')
  .filter((a) => !a.editorial?.hidden)
  .map((a) => ({ ...a, link: a.link?.startsWith('http') && !a.slug ? a.link : `/intel/${a.slug}` }));

const args = process.argv.slice(2);
const only = args.includes('--season') ? args[args.indexOf('--season') + 1] : null;
const asJson = args.includes('--json');

const published = store.filter((d) => ['video', 'short'].includes(d._type) && (d.contentStatus ?? 'published') === 'published');
const mapped = published.map((d) => { try { return mapSanityVideo(d); } catch { return null; } }).filter(Boolean);
const videos = mapped.filter((v) => !v.isShort && !v.isLive);
const shorts = mapped.filter((v) => v.isShort);

const report = [];
const playlistIds = new Set(fycPlaylistIds(fyc.playlists));
const dated = fyc.seasons.filter((s) => s.startDate && s.endDate && (!only || s.slug === only));

for (const season of dated) {
  const lineup = seasonLineup(fyc, season);
  const items = collectSeasonCoverage(season, { articles, videos, shorts, ...lineup, allowMock: false });
  const films = buildFilmCollection(items, season, lineup.companies);
  const issues = [];
  for (const it of items) {
    if (it.filmResolvedBy === 'headline') issues.push({ id: it.id, issue: 'film-from-headline', detail: `"${it.filmTitle}" (add a titles alias or an editor's fycFilm)` });
    if (!it.company && !it.brandName) issues.push({ id: it.id, issue: 'no-studio', detail: 'files under Independent & Other' });
    if (it.brandName && !it.brandLogo) issues.push({ id: it.id, issue: 'no-logo', detail: `${it.brandName} renders as text until an approved logo ships` });
    if (it.brandLogo && !existsSync(join(ROOT, 'public', it.brandLogo))) issues.push({ id: it.id, issue: 'broken-logo', detail: it.brandLogo });
  }
  const norm = (t) => t.toLowerCase().replace(/^the\s+/, '').replace(/[^a-z0-9]+/g, ' ').trim();
  const seen = new Map();
  for (const d of films) {
    const k = norm(d.filmTitle);
    if (seen.has(k)) issues.push({ id: d.filmKey, issue: 'duplicate-dossier', detail: `same title as ${seen.get(k)}` });
    else seen.set(k, d.filmKey);
  }
  report.push({
    season: season.slug,
    items: items.map((it) => ({
      id: it.id, title: it.title, type: it.typeLabel, film: it.filmKey, filmBy: it.filmResolvedBy,
      studio: it.company?.key ?? it.brandName ?? null, studioBy: it.companyResolvedBy,
    })),
    issues,
  });
}

const orphans = mapped
  .filter((v) => (v.playlists ?? []).some((id) => playlistIds.has(id)))
  .filter((v) => !fyc.seasons.some((s) => ymdInSeason(String(v.publishedAt ?? '').slice(0, 10), s)))
  .map((v) => ({ id: `video:${v.youtubeId}`, title: v.title, issue: 'playlist-no-season', detail: 'in the FYC playlist, but no season holds its publish date (set an editor fycSeason)' }));

if (asJson) {
  console.log(JSON.stringify({ seasons: report, playlistOrphans: orphans }, null, 2));
} else {
  for (const s of report) {
    console.log(`\n${s.season}: ${s.items.length} piece(s)`);
    for (const it of s.items) console.log(`  ${it.type.padEnd(10)} ${String(it.film).padEnd(22)} [${it.filmBy}]  ${String(it.studio).padEnd(16)} [${it.studioBy}]  ${it.title.slice(0, 60)}`);
    console.log(s.issues.length ? `  needs a decision (${s.issues.length}):` : '  nothing needs a decision.');
    for (const i of s.issues) console.log(`    - ${i.issue}: ${i.id} ${i.detail}`);
  }
  if (orphans.length) {
    console.log(`\nFYC playlist videos outside every season (${orphans.length}):`);
    for (const o of orphans) console.log(`  - ${o.id} ${o.title}`);
  }
}
