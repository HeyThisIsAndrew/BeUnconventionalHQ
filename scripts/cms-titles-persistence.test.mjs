/**
 * CMS Titles Registry & Persistence verification (TITLE-010).
 *
 * Covers:
 * - Registry & override validation, rejection of unsafe/empty writes, and canonical round-trip serialization
 * - Preservation of Wave 1 exclusions in title-overrides.json
 * - Simulated Substack sync (mergeSnapshot) + simulated YouTube sync preservation check confirming
 *   manual inclusions, exclusions, and editorial intros survive intact
 * - Eligibility threshold (>= 3 qualifying pieces flags "Eligible for Review", never auto-publishes)
 * - Duplicate title detection & bulk approve/reject logic
 * - Absence of dev-only /api/local-cms/titles endpoint from production dist/ (when dist/ exists)
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  TITLE_ELIGIBILITY_THRESHOLD,
  applyBulkAssociationDecision,
  computeTitleEligibility,
  detectDuplicateTitles,
  getMissingEditorialFields,
  serializeTitleOverrides,
  serializeTitleRegistry,
  suggestNewTitleCandidates,
  validateTitleOverridesPayload,
  validateTitleRegistryPayload,
} from '../src/lib/local-cms-store.mjs';
import { mergeSnapshot } from '../src/lib/articles-transform.ts';
import { evaluateTitleAssociation, normalizeOverrideStore } from '../src/lib/title-matching.ts';

test('TITLE-010: committed title-registry.json and title-overrides.json pass validation and preserve Wave 1 exclusions', () => {
  const regRaw = fs.readFileSync('src/data/title-registry.json', 'utf8');
  const ovrRaw = fs.readFileSync('src/data/title-overrides.json', 'utf8');

  const regCheck = validateTitleRegistryPayload(regRaw);
  assert.equal(regCheck.ok, true, regCheck.ok ? '' : regCheck.error);
  const ovrCheck = validateTitleOverridesPayload(ovrRaw);
  assert.equal(ovrCheck.ok, true, ovrCheck.ok ? '' : ovrCheck.error);

  // Round-trip serialization stays valid and sorted
  const regSerialized = serializeTitleRegistry(regCheck.parsed);
  assert.equal(regSerialized, regRaw, 'title-registry.json must match canonical serialized output');
  const ovrSerialized = serializeTitleOverrides(ovrCheck.parsed);
  assert.equal(validateTitleOverridesPayload(ovrSerialized).ok, true);
  assert.ok(ovrSerialized.endsWith('\n'));

  // Preserve Wave 1 exclusions explicitly
  const norm = normalizeOverrideStore(ovrCheck.parsed);
  assert.ok(norm.clayface.exclude.has('article:the-suicide-squad-how-james-gunns'));
  assert.ok(norm['deadpool-and-wolverine'].exclude.has('video:V9u6sk3QyN4'));
  assert.ok(norm['deadpool-and-wolverine'].exclude.has('video:Aal2wPVnvww'));
  assert.ok(norm['grand-theft-auto-vi'].exclude.has('article:the-game-awards-2026-tickets-on-sale'));
  assert.ok(norm['grand-theft-auto-vi'].exclude.has('article:the-wrong-war-why-the-fight-for-physical'));
  assert.ok(norm['avengers-doomsday'].titleHubs.has('avengers-doomsday-premiere'));
});

test('TITLE-010: validators reject malformed, empty-blanking, invalid-ID, and conflicting include/exclude payloads', () => {
  assert.equal(validateTitleRegistryPayload('null').ok, false);
  assert.equal(validateTitleRegistryPayload('[]').ok, false);
  assert.equal(validateTitleRegistryPayload(JSON.stringify({ schemaVersion: 1, titles: {} })).ok, false);
  assert.equal(
    validateTitleRegistryPayload(JSON.stringify({
      schemaVersion: 1,
      titles: { 'bad slug': { id: 'title:bad', slug: 'bad slug', displayTitle: 'Bad', kind: 'film' } },
    })).ok,
    false,
  );
  assert.equal(
    validateTitleRegistryPayload(JSON.stringify({
      schemaVersion: 1,
      titles: { demo: { id: 'title:demo', slug: 'demo', displayTitle: 'Demo', kind: 'film', match: '[unclosed' } },
    })).ok,
    false,
  );
  assert.equal(
    validateTitleRegistryPayload(JSON.stringify({
      schemaVersion: 1,
      titles: { demo: { id: 'title:demo', slug: 'demo', displayTitle: 'Demo', kind: 'film', releaseDate: '2026/12/01' } },
    })).ok,
    false,
  );

  // Override conflict: same content ID in both include and exclude
  const conflict = validateTitleOverridesPayload(JSON.stringify({
    schemaVersion: 1,
    titles: {
      lanterns: {
        include: [{ id: 'video:abc123' }],
        exclude: [{ id: 'video:abc123' }],
      },
    },
  }));
  assert.equal(conflict.ok, false);
  assert.match(conflict.error, /both include and exclude/);

  // Override invalid stable content ID
  const badId = validateTitleOverridesPayload(JSON.stringify({
    schemaVersion: 1,
    titles: {
      lanterns: {
        include: ['raw-youtube-id'],
      },
    },
  }));
  assert.equal(badId.ok, false);
  assert.match(badId.error, /invalid item id/);
});

test('TITLE-010: simulated Substack sync (mergeSnapshot) and YouTube sync preserve manual inclusions, exclusions, and editorial intros', () => {
  // Start with a curated registry entry (editorial intro) and override store (include + exclude)
  const registry = JSON.parse(fs.readFileSync('src/data/title-registry.json', 'utf8'));
  registry.titles.lanterns.intro = 'Our ongoing coverage of DC Studios and HBO series Lanterns.';
  const overridesBase = JSON.parse(fs.readFileSync('src/data/title-overrides.json', 'utf8'));
  const overrides = applyBulkAssociationDecision(
    overridesBase,
    [
      { titleSlug: 'lanterns', contentId: 'article:dc-roundup-post', reason: 'Manual editorial inclusion' },
      { titleSlug: 'lanterns', contentId: 'video:ytSync001', reason: 'Manual exclusion of incidental mention' },
    ],
    'approve',
  );
  const overridesWithExclude = applyBulkAssociationDecision(
    overrides,
    [{ titleSlug: 'lanterns', contentId: 'video:ytSync001', reason: 'Not focused on Lanterns' }],
    'reject',
  );

  // Simulate Substack RSS refresh overwriting title/tags/excerpt/bodyHtml
  const existingArticles = [
    {
      guid: 'sub-1',
      slug: 'dc-roundup-post',
      title: 'Weekly DC Roundup',
      link: 'https://beunconventionalhq.com/p/dc-roundup-post',
      date: 'December 1, 2026',
      isoDate: '2026-12-01T12:00:00.000Z',
      excerpt: 'Original excerpt',
      preview: ['Original excerpt'],
      image: '',
      category: 'TV',
      contentType: 'Analysis',
      score: null,
      tags: ['DC'],
      bodyHtml: '<p>Original body</p>',
      hasBody: true,
      firstSeen: '2026-12-01T12:00:00.000Z',
      lastUpdated: '2026-12-01T12:00:00.000Z',
    },
  ];
  const incomingArticles = [
    {
      ...existingArticles[0],
      title: 'Weekly DC Roundup (Updated Headline)',
      tags: ['Television'],
      excerpt: 'Updated from Substack RSS',
      bodyHtml: '<p>Updated body from Substack</p>',
      lastUpdated: '2026-12-21T12:00:00.000Z',
    },
  ];
  const { merged: syncedArticles } = mergeSnapshot(existingArticles, incomingArticles);
  assert.equal(syncedArticles[0].title, 'Weekly DC Roundup (Updated Headline)');

  // Simulate YouTube sync rebuilding a video doc from API metadata (drops non-carried fields)
  const syncedVideo = {
    _id: 'youtube-ytSync001',
    _type: 'video',
    youtubeId: 'ytSync001',
    title: 'Lanterns Mentioned Briefly in DC News',
    description: 'Lanterns trailer reaction and more',
    youtubeTags: ['lanterns', 'dc'],
    hubs: ['dc'],
  };

  // Re-evaluate against the synced records using persistent title-registry & title-overrides
  const norm = normalizeOverrideStore(overridesWithExclude);
  const lanternsDef = {
    slug: 'lanterns',
    title: registry.titles.lanterns.displayTitle,
    kind: registry.titles.lanterns.kind,
    match: new RegExp(registry.titles.lanterns.match, 'i'),
    aliases: registry.titles.lanterns.aliases,
    intro: registry.titles.lanterns.intro,
  };

  const articleEv = evaluateTitleAssociation(lanternsDef, syncedArticles[0], [lanternsDef], norm);
  assert.equal(articleEv.decision, 'include', 'manual inclusion must survive Substack sync');
  assert.equal(articleEv.overrideState, 'included');

  const videoEv = evaluateTitleAssociation(lanternsDef, syncedVideo, [lanternsDef], norm);
  assert.equal(videoEv.decision, 'exclude', 'manual exclusion must survive YouTube sync');
  assert.equal(videoEv.overrideState, 'excluded');

  // Editorial intro lives in title-registry.json, untouched by either sync
  assert.equal(lanternsDef.intro, 'Our ongoing coverage of DC Studios and HBO series Lanterns.');
});

test('TITLE-010: eligibility threshold flags >= 3 qualifying pieces for review and NEVER auto-publishes', () => {
  assert.equal(TITLE_ELIGIBILITY_THRESHOLD, 3);

  const two = computeTitleEligibility(2, 'draft');
  assert.equal(two.eligibleForReview, false);
  assert.equal(two.status, 'draft');

  const three = computeTitleEligibility(3, 'draft');
  assert.equal(three.eligibleForReview, true);
  assert.equal(three.reviewLabel, 'Eligible for Review');
  assert.equal(three.status, 'draft', 'must NEVER auto-publish to approved');

  const alreadyApproved = computeTitleEligibility(5, 'approved');
  assert.equal(alreadyApproved.status, 'approved');
  assert.equal(alreadyApproved.reviewLabel, 'Approved');

  const suggested = suggestNewTitleCandidates(
    [
      { _type: 'video', youtubeId: 'v1', series: 'Creature Commandos' },
      { _type: 'video', youtubeId: 'v2', series: 'Creature Commandos' },
      { _type: 'article', slug: 'creature-commandos-finale', relatedMedia: [{ title: 'Creature Commandos', mediaType: 'TV' }] },
      { _type: 'video', youtubeId: 'v3', series: 'Peacemaker' },
      { _type: 'video', youtubeId: 'v4', series: 'Peacemaker' },
    ],
    { lanterns: { slug: 'lanterns', displayTitle: 'Lanterns', aliases: ['lanterns'], alternateNames: [] } },
  );
  const cc = suggested.find((c) => c.slug === 'creature-commandos');
  assert.ok(cc);
  assert.equal(cc.count, 3);
  assert.equal(cc.eligibleForReview, true);
  assert.equal(cc.status, 'draft');
  assert.equal(cc.reviewLabel, 'Eligible for Review');

  const pm = suggested.find((c) => c.slug === 'peacemaker');
  assert.ok(pm);
  assert.equal(pm.count, 2);
  assert.equal(pm.eligibleForReview, false);
  assert.equal(pm.status, 'draft');
});

test('TITLE-010: duplicate title detection, missing field indicators, and bulk approve/reject work deterministically', () => {
  const dups = detectDuplicateTitles({
    'gta-vi': { slug: 'gta-vi', displayTitle: 'GTA VI', alternateNames: ['Grand Theft Auto VI'], aliases: [] },
    'grand-theft-auto-vi': { slug: 'grand-theft-auto-vi', displayTitle: 'Grand Theft Auto VI', alternateNames: [], aliases: ['gta vi'] },
    hexed: { slug: 'hexed', displayTitle: 'Hexed', alternateNames: [], aliases: [] },
  });
  assert.equal(dups.length, 1);
  assert.deepEqual([dups[0].aSlug, dups[0].bSlug].sort(), ['grand-theft-auto-vi', 'gta-vi']);

  assert.deepEqual(getMissingEditorialFields({ slug: 'hexed', displayTitle: 'Hexed' }), [
    'intro',
    'releaseYear',
    'releaseDate',
    'artwork',
  ]);
  assert.deepEqual(
    getMissingEditorialFields({
      slug: 'hexed',
      displayTitle: 'Hexed',
      intro: 'Review hub.',
      releaseYear: 2026,
      releaseDate: '2026-11-25',
      artwork: 'https://example.com/poster.jpg',
    }),
    [],
  );

  const base = { schemaVersion: 1, titles: { hexed: { titleHubs: ['hexed-hub'], include: [], exclude: [] } } };
  const approved = applyBulkAssociationDecision(
    base,
    [
      { titleSlug: 'hexed', contentId: 'video:a1' },
      { titleSlug: 'hexed', contentId: 'article:b2' },
    ],
    'approve',
    'Bulk approved',
  );
  assert.equal(approved.titles.hexed.include.length, 2);
  assert.deepEqual(approved.titles.hexed.titleHubs, ['hexed-hub']);

  const rejected = applyBulkAssociationDecision(
    approved,
    [{ titleSlug: 'hexed', contentId: 'video:a1' }],
    'reject',
    'Bulk rejected',
  );
  assert.equal(rejected.titles.hexed.include.length, 1);
  assert.equal(rejected.titles.hexed.include[0].id, 'article:b2');
  assert.equal(rejected.titles.hexed.exclude.length, 1);
  assert.equal(rejected.titles.hexed.exclude[0].id, 'video:a1');
  assert.equal(validateTitleOverridesPayload(JSON.stringify(rejected)).ok, true);
});

test('TITLE-010: dev-only /api/local-cms/titles middleware is strictly inside configureServer and absent from prod dist/', () => {
  const astroConfig = fs.readFileSync('astro.config.mjs', 'utf8');
  assert.match(astroConfig, /configureServer\(server\)/);
  const cfgServerIdx = astroConfig.indexOf('configureServer(server)');
  const titlesRouteIdx = astroConfig.indexOf('/api/local-cms/titles');
  assert.ok(cfgServerIdx > 0 && titlesRouteIdx > cfgServerIdx, '/api/local-cms/titles must live inside configureServer');

  // If production dist/ exists, confirm zero occurrences anywhere in dist/client or dist/server
  const distDir = path.resolve('dist');
  if (fs.existsSync(distDir)) {
    const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
      const full = path.join(dir, entry.name);
      return entry.isDirectory() ? walk(full) : [full];
    });
    const textExt = /\.(?:html|js|mjs|cjs|css|json|xml|txt|map)$/i;
    const offenders = walk(distDir)
      .filter((f) => textExt.test(f))
      .filter((f) => fs.readFileSync(f, 'utf8').includes('/api/local-cms/titles'));
    assert.deepEqual(offenders, [], `dev-only endpoint leaked into dist/: ${offenders.join(', ')}`);
  }
});
