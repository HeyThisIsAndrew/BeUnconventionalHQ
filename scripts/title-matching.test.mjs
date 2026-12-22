import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  cleanDescription,
  evaluateTitleAssociation,
  evaluateItemAssociations,
  normalizeOverrideStore,
  buildReviewQueue,
  GENERIC_FRANCHISE_HUBS,
} from '../src/lib/title-matching.ts';

const ROOT = process.cwd();
const readJson = (rel) => JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8'));

const videosRaw = readJson('src/data/videos.json');
const articlesRaw = readJson('src/data/articles.json');
const fycRaw = readJson('src/data/fyc.json');
const overridesRaw = readJson('src/data/title-overrides.json');
const overrides = normalizeOverrideStore(overridesRaw);

function buildCatalog() {
  const seen = new Set();
  const defs = [];
  for (const season of fycRaw.seasons ?? []) {
    for (const t of season.titles ?? []) {
      if (!t?.key || !t?.title || seen.has(t.key)) continue;
      seen.add(t.key);
      defs.push({
        slug: t.key,
        title: t.title,
        kind: t.kind === 'tv' || t.kind === 'game' ? t.kind : 'film',
        match: t.match ? new RegExp(t.match, 'i') : undefined,
        aliases: Array.isArray(t.aliases) ? t.aliases : [],
        titleHubs: Array.from(overrides[t.key]?.titleHubs ?? []),
      });
    }
  }
  const extra = [
    { slug: 'lanterns', title: 'Lanterns', kind: 'tv', match: /\blanterns\b/i, aliases: ['lanterns'] },
    { slug: 'godzilla-minus-zero', title: 'Godzilla Minus Zero', kind: 'film', match: /godzilla\s*minus\s*zero/i, aliases: ['godzilla minus zero'] },
    { slug: 'clayface', title: 'Clayface', kind: 'film', match: /\bclayface\b/i, aliases: ['clayface'] },
    { slug: 'avengers-doomsday', title: 'Avengers: Doomsday', kind: 'film', match: /avengers:?\s*doomsday/i, aliases: ['avengers doomsday'], titleHubs: ['avengers-doomsday-premiere'] },
    { slug: 'spider-man-brand-new-day', title: 'Spider-Man: Brand New Day', kind: 'film', match: /brand\s*new\s*day/i, aliases: ['spider-man brand new day', 'spider-man: brand new day'] },
    { slug: 'spider-man-beyond-the-spider-verse', title: 'Spider-Man: Beyond the Spider-Verse', kind: 'film', match: /beyond\s*the\s*spider-?\s*verse/i, aliases: ['spider-man beyond the spider-verse', 'beyond the spider-verse'] },
    { slug: 'spider-noir', title: 'Spider-Noir', kind: 'tv', match: /spider-?noir/i, aliases: ['spider-noir', 'spider noir'] },
    { slug: 'mortal-kombat-2', title: 'Mortal Kombat II', kind: 'film', match: /mortal\s*kombat\s*(2|ii)\b/i, aliases: ['mortal kombat 2', 'mortal kombat ii'] },
    { slug: 'resident-evil', title: 'Resident Evil', kind: 'film', match: /resident\s*evil/i, aliases: ['resident evil'] },
    { slug: 'superman', title: 'Superman', kind: 'film', match: /\bsuperman\b/i, aliases: ['superman'] },
    { slug: 'deadpool-and-wolverine', title: 'Deadpool & Wolverine', kind: 'film', match: /deadpool\s*(?:&|and|\+)\s*wolverine/i, aliases: ['deadpool and wolverine', 'deadpool & wolverine'] },
    { slug: 'grand-theft-auto-vi', title: 'Grand Theft Auto VI', kind: 'game', match: /\bgta\s*(6|vi)\b|grand\s*theft\s*auto\s*(6|vi)/i, aliases: ['gta vi', 'gta 6', 'grand theft auto vi'] },
  ];
  for (const def of extra) {
    if (seen.has(def.slug)) continue;
    seen.add(def.slug);
    defs.push({
      ...def,
      titleHubs: Array.from(new Set([...(def.titleHubs ?? []), ...(overrides[def.slug]?.titleHubs ?? [])])),
    });
  }
  return defs;
}

const CATALOG = buildCatalog();
const bySlug = (slug) => CATALOG.find((d) => d.slug === slug);

function isEligibleDoc(doc) {
  if (!doc) return false;
  const effectiveType = String(doc.manualTypeOverride || doc._type || '').trim();
  if (effectiveType !== 'video' && effectiveType !== 'short') return false;
  if (!doc.youtubeId || !String(doc.title || '').trim()) return false;
  if (doc.isMock || doc.hidden || doc.draft || doc.retired) return false;
  if (doc.contentStatus !== 'published') return false;
  if (doc.status && doc.status !== 'published') return false;
  if (doc.privacyStatus && doc.privacyStatus !== 'public') return false;
  return true;
}

function toVideoCandidate(v) {
  return {
    id: `video:${v.youtubeId}`,
    youtubeId: v.youtubeId,
    title: v.title,
    description: v.description,
    tags: v.tags,
    youtubeTags: v.youtubeTags,
    hubs: v.hubs,
    series: v.series,
    editorial: v.editorial,
  };
}

test('TITLE-006: recovers all 7 Avengers: Doomsday YouTube Shorts from live videos.json', () => {
  const targetShortIds = [
    'JlIiVw_kk1M',
    'pQL7cypOw24',
    '_OsbhaHOipg',
    'DcgCTBptFFQ',
    'Z8Dbohj9aUI',
    'sdoZrfcc9Wg',
    'e0YgCATyjSs',
  ];
  const doomsday = bySlug('avengers-doomsday');

  for (const id of targetShortIds) {
    const doc = videosRaw.find((v) => v.youtubeId === id);
    assert.ok(doc, `Short ${id} must exist in videos.json`);
    assert.equal(isEligibleDoc(doc), true, `Short ${id} must be eligible`);
    assert.equal(doc._type, 'short', `Short ${id} must be a short`);
    const ev = evaluateTitleAssociation(doomsday, toVideoCandidate(doc), CATALOG, overrides);
    assert.equal(ev.decision, 'include', `Short ${id} must be included on Avengers: Doomsday (got ${ev.decision}: ${ev.matchReason})`);
    assert.ok(ev.evidenceSource === 'title-hub' || ev.evidenceSource === 'cleaned-description', `Short ${id} matched via ${ev.evidenceSource}`);
  }
});

test('TITLE-007: strict 9-tier deterministic precedence and explainable evidence records', () => {
  const doomsday = bySlug('avengers-doomsday');
  const clayface = bySlug('clayface');
  const lanterns = bySlug('lanterns');

  // Tier 1 beats Tier 2, 4, 6
  const t1 = evaluateTitleAssociation(
    doomsday,
    {
      id: 'article:test-t1',
      title: 'Avengers: Doomsday Review',
      hubs: ['avengers-doomsday-premiere'],
      editorial: { excludeTitles: ['avengers-doomsday'], titles: ['avengers-doomsday'], fycFilm: 'avengers-doomsday' },
    },
    CATALOG,
    overrides,
  );
  assert.equal(t1.tier, 1);
  assert.equal(t1.decision, 'exclude');
  assert.equal(t1.confidence, 'override');
  assert.equal(t1.overrideState, 'excluded');

  // Tier 2 beats missing headline/hub
  const t2 = evaluateTitleAssociation(
    clayface,
    { id: 'article:test-t2', title: 'Untitled Piece', editorial: { titles: ['clayface'] } },
    CATALOG,
    overrides,
  );
  assert.equal(t2.tier, 2);
  assert.equal(t2.decision, 'include');
  assert.equal(t2.confidence, 'override');
  assert.equal(t2.overrideState, 'included');

  // Tier 3 verified relationship (series exact match)
  const t3 = evaluateTitleAssociation(
    lanterns,
    { id: 'video:test-t3', title: 'Episode 4 Deep Dive', series: 'Lanterns' },
    CATALOG,
    overrides,
  );
  assert.equal(t3.tier, 3);
  assert.equal(t3.evidenceSource, 'verified-relationship');
  assert.equal(t3.confidence, 'high');

  // Tier 4 FYC film assignment
  const michael = bySlug('michael');
  const t4 = evaluateTitleAssociation(
    michael,
    { id: 'video:test-t4', title: 'Jaafar Jackson Q&A', editorial: { fycFilm: 'michael' } },
    CATALOG,
    overrides,
  );
  assert.equal(t4.tier, 4);
  assert.equal(t4.evidenceSource, 'fyc-assignment');

  // Tier 5 rejects generic franchise hubs even if mistakenly configured
  const badStore = normalizeOverrideStore({
    titles: { clayface: { titleHubs: ['dc-comics', 'warner-bros'] } },
  });
  assert.equal(badStore.clayface.titleHubs.size, 0, 'generic franchise hubs must be stripped');
  assert.ok(GENERIC_FRANCHISE_HUBS.has('dc-comics'));
  assert.ok(GENERIC_FRANCHISE_HUBS.has('marvel-comics'));

  // Tier 6 exact normalized headline match
  const t6 = evaluateTitleAssociation(
    doomsday,
    { id: 'article:test-t6', title: 'Avengers: Doomsday First Reactions' },
    CATALOG,
    overrides,
  );
  assert.equal(t6.tier, 6);
  assert.equal(t6.evidenceSource, 'headline-exact');

  // Tier 7 raw youtubeTags NEVER auto-include (surfaced as Tier 9 review)
  const t9 = evaluateTitleAssociation(
    clayface,
    { id: 'video:test-t9', title: 'Horror Movies in 2026', youtubeTags: ['Clayface', 'DCU'] },
    CATALOG,
    overrides,
  );
  assert.equal(t9.tier, 9);
  assert.equal(t9.decision, 'review');
  assert.equal(t9.confidence, 'review');
  assert.equal(t9.evidenceSource, 'ambiguous-metadata');
});

test('TITLE-008: multi-title assignment works for comparison pieces', () => {
  const dualArticle = articlesRaw.find((a) => a.slug === 'dune-part-three-vs-avengers-doomsday');
  assert.ok(dualArticle);
  const articleEv = evaluateItemAssociations(dualArticle, CATALOG, overrides).filter((e) => e.decision === 'include');
  const articleSlugs = articleEv.map((e) => e.matchedTitle).sort();
  assert.deepEqual(articleSlugs, ['avengers-doomsday', 'dune-part-three']);

  const dualShort = videosRaw.find((v) => v.youtubeId === 'JlIiVw_kk1M');
  assert.ok(dualShort);
  const shortEv = evaluateItemAssociations(toVideoCandidate(dualShort), CATALOG, overrides).filter((e) => e.decision === 'include');
  const shortSlugs = shortEv.map((e) => e.matchedTitle).sort();
  assert.deepEqual(shortSlugs, ['avengers-doomsday', 'dune-part-three']);
});

test('TITLE-009: cleans boilerplate and blocks Mint Mobile, Aviation Gin, Spider-Verse, Superman, and general gaming false positives', () => {
  // Verify boilerplate cleaner strips Mint Mobile, Production Notes GL Corps, Chapters, hashtags, URLs
  const sampleRaw = [
    'Clayface looks incredible.',
    'Production Notes',
    'To match the tone of the series, this mirrors the visual language of the Green Lantern Corps.',
    'The BE Unconventional HQ Setup:',
    'Mic: @shure MV6',
    'Chapters:',
    '0:00 Intro',
    '@WarnerBros @dcofficial',
    '#Clayface #Lanterns #AvengersDoomsday',
    'https://beunconventionalhq.com',
    '━━━━━━━━━━━━',
    'Favorite Services',
    '⚬ Mint Mobile | $15 Renewal Credit: https://fbuy.me/rNADR',
  ].join('\n');
  const cleaned = cleanDescription(sampleRaw);
  assert.match(cleaned, /Clayface looks incredible/);
  assert.doesNotMatch(cleaned, /Green Lantern Corps|Mint Mobile|MV6|0:00|@WarnerBros|#AvengersDoomsday|beunconventionalhq\.com/i);

  // Aviation Gin & Jack-in-the-Box & Deadpool popcorn bucket & Wolverine game rejected from Deadpool & Wolverine
  const dp = bySlug('deadpool-and-wolverine');
  for (const id of ['V9u6sk3QyN4', 'Aal2wPVnvww', 'ebjdD9Uobts', 'eqnThENEtqw', '4rTMi6E5nrc']) {
    const doc = videosRaw.find((v) => v.youtubeId === id);
    assert.ok(doc, `Expected ${id} in videos.json`);
    const ev = evaluateTitleAssociation(dp, toVideoCandidate(doc), CATALOG, overrides);
    assert.notEqual(ev.decision, 'include', `Video ${id} must NOT be included on Deadpool & Wolverine (got ${ev.decision}: ${ev.matchReason})`);
  }

  // Spider-Verse trailer framing Shorts must NOT pollute Spider-Man: Brand New Day or Dune: Part Three
  const bnd = bySlug('spider-man-brand-new-day');
  const dune = bySlug('dune-part-three');
  for (const id of ['Ozsddu3_coE', 'QKFsmA83TWk']) {
    const doc = videosRaw.find((v) => v.youtubeId === id);
    assert.ok(doc);
    assert.notEqual(evaluateTitleAssociation(bnd, toVideoCandidate(doc), CATALOG, overrides).decision, 'include');
    assert.notEqual(evaluateTitleAssociation(dune, toVideoCandidate(doc), CATALOG, overrides).decision, 'include');
  }

  // Superman must have zero included published items (no Green Lantern ring / Lanterns / DCU comparison leaks)
  const superman = bySlug('superman');
  const eligibleVideos = videosRaw.filter(isEligibleDoc).map(toVideoCandidate);
  const supermanHits = [...articlesRaw, ...eligibleVideos].filter(
    (item) => evaluateTitleAssociation(superman, item, CATALOG, overrides).decision === 'include',
  );
  assert.equal(supermanHits.length, 0, `Superman must have 0 false positives, got: ${supermanHits.map((x) => x.id || x.slug).join(', ')}`);

  // General gaming & Suicide Squad exclusions hold
  const gta = bySlug('grand-theft-auto-vi');
  const clayface = bySlug('clayface');
  for (const slug of ['the-game-awards-2026-tickets-on-sale', 'the-wrong-war-why-the-fight-for-physical']) {
    const art = articlesRaw.find((a) => a.slug === slug);
    assert.equal(evaluateTitleAssociation(gta, art, CATALOG, overrides).decision, 'exclude');
  }
  const suicideSquad = articlesRaw.find((a) => a.slug === 'the-suicide-squad-how-james-gunns');
  assert.equal(evaluateTitleAssociation(clayface, suicideSquad, CATALOG, overrides).decision, 'exclude');

  // Review queue captures ambiguous mentions without auto-including them
  const queue = buildReviewQueue(eligibleVideos, CATALOG, overrides);
  assert.ok(queue.length > 0 && queue.every((q) => q.decision === 'review'));
  /* This trailer Short sat in the queue until its own film had a page. */
  const spiderVerse = bySlug('spider-man-beyond-the-spider-verse');
  const trailerShort = toVideoCandidate(videosRaw.find((v) => v.youtubeId === 'Ozsddu3_coE'));
  assert.equal(evaluateTitleAssociation(spiderVerse, trailerShort, CATALOG, overrides).decision, 'include');
});

test('TITLE-010: publication eligibility strictly excludes needs-review, retired, draft, hidden, mock, non-public, and live overrides', () => {
  const videoLib = fs.readFileSync(path.join(ROOT, 'src/lib/video-pages.ts'), 'utf8');
  assert.match(videoLib, /contentStatus\s*!==\s*'published'/);
  assert.match(videoLib, /manualTypeOverride/);

  // Real retired duplicate SmboKGSX5Ug and needs-review Shorts must be excluded
  for (const id of ['SmboKGSX5Ug', 'P_cXb0ICgko', 'm8tAGjluAc4', 'DboGvab16a4', 'TGOtRnYp5TA', 'b6uTSRStZQ0']) {
    const doc = videosRaw.find((v) => v.youtubeId === id);
    assert.ok(doc, `${id} should exist in videos.json`);
    assert.equal(isEligibleDoc(doc), false, `${id} (${doc.contentStatus}) must not be eligible`);
  }

  // Synthetic override checks
  assert.equal(isEligibleDoc({ _type: 'video', youtubeId: 'x', title: 'Live', contentStatus: 'published', manualTypeOverride: 'live' }), false);
  assert.equal(isEligibleDoc({ _type: 'short', youtubeId: 'x', title: 'Promoted', contentStatus: 'published', manualTypeOverride: 'video' }), true);
  assert.equal(isEligibleDoc({ _type: 'video', youtubeId: 'x', title: 'No status' }), false);
  assert.equal(isEligibleDoc({ _type: 'video', youtubeId: 'x', title: 'Unlisted', contentStatus: 'published', privacyStatus: 'unlisted' }), false);
});

test('TITLE-011: title-overrides.json persists across simulated sync and TitlePiece keeps compatibility fields', () => {
  // Simulated YouTube/Substack sync replaces raw records without touching title-overrides.json
  const syncedArticles = articlesRaw.map((a) =>
    a.slug === 'the-game-awards-2026-tickets-on-sale'
      ? { ...a, tags: [...a.tags, 'Grand Theft Auto VI'], editorial: undefined }
      : a,
  );
  const syncedVideos = videosRaw.map((v) =>
    v.youtubeId === 'V9u6sk3QyN4'
      ? { ...v, description: 'Deadpool & Wolverine Aviation Gin special!', editorial: undefined }
      : v,
  );

  const reLoadedOverrides = normalizeOverrideStore(readJson('src/data/title-overrides.json'));
  const tga = syncedArticles.find((a) => a.slug === 'the-game-awards-2026-tickets-on-sale');
  const gin = syncedVideos.find((v) => v.youtubeId === 'V9u6sk3QyN4');

  assert.equal(evaluateTitleAssociation(bySlug('grand-theft-auto-vi'), tga, CATALOG, reLoadedOverrides).decision, 'exclude');
  assert.equal(evaluateTitleAssociation(bySlug('deadpool-and-wolverine'), toVideoCandidate(gin), CATALOG, reLoadedOverrides).decision, 'exclude');

  // Verify title-pages.ts exposes isShort, contentType, description, thumbnail while preserving kind: 'article' | 'video'
  const titlePagesSrc = fs.readFileSync(path.join(ROOT, 'src/lib/title-pages.ts'), 'utf8');
  assert.match(titlePagesSrc, /kind:\s*'article'\s*\|\s*'video'/);
  assert.match(titlePagesSrc, /contentType:\s*'article'\s*\|\s*'video'\s*\|\s*'short'/);
  assert.match(titlePagesSrc, /isShort:\s*boolean/);
  assert.match(titlePagesSrc, /description\?:\s*string/);
  assert.match(titlePagesSrc, /thumbnail\?:\s*string/);
});
