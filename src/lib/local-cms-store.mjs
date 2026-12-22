/*
  ─── THE ONE RULE FOR A LOCAL CMS WRITE: NEVER BLANK THE STORE ──────────────

  `/api/local-cms/videos` and `/api/local-cms/articles` both POST a whole file
  and overwrite it. Their only guard was `JSON.parse(body)` inside a try/catch,
  which checks SYNTAX and nothing else - so every one of these was accepted and
  written verbatim:

      null      -> src/data/articles.json becomes the four bytes `null`
      []        -> src/data/videos.json loses all 211 documents
      {}        -> the store becomes an object the loaders cannot read
      "hi", 7   -> likewise

  All four were reproduced against a running dev server, not reasoned about.
  `[]` is the one that matters: it is valid JSON, it is the right TYPE, and it
  is exactly what a React editor holds when a fetch failed and its state
  initialised to an empty list. One POST and the store is gone.

  And gone is not recoverable by re-running the syncs. videos.json carries
  three classes of field (CLAUDE.md hard rule 5) and the EDITORIAL ones -
  featured, notes, hubCategory, brandColor, youtubeSyncKeywords - are seeded
  once and never overwritten by a sync, by design. A wipe takes them for good.

  So the contract this enforces is the same one the article sync already
  states: loud, non-fatal failure, and the store on disk is never the thing
  that pays for a bad request.

  Deliberately NOT enforced: how much a write may remove. Deleting an article
  is a thing an editor legitimately does, and a rule that guesses at intent
  would block real edits to catch a case the empty check already covers.
*/

/** @param {unknown} value */
function describe(value) {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'an array';
  if (typeof value === 'object') return 'an object';
  return `a ${typeof value}`;
}

/**
 * Decides whether a POSTed body may overwrite a local content store.
 *
 * @param {string} raw           the request body, verbatim
 * @param {string} storeName     the file being written, for the error message
 * @returns {{ ok: true, parsed: unknown[] } | { ok: false, status: number, error: string }}
 */
export function validateStorePayload(raw, storeName) {
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { ok: false, status: 400, error: `Invalid JSON, ${storeName} left untouched.` };
  }

  if (!Array.isArray(parsed)) {
    return {
      ok: false,
      status: 400,
      error: `Expected an array of documents, got ${describe(parsed)}. ${storeName} left untouched.`,
    };
  }

  if (parsed.length === 0) {
    return {
      ok: false,
      status: 400,
      error:
        `Refusing to write an empty array: that would blank ${storeName}, and the ` +
        'editorial fields in it are seeded once and never restored by a sync. ' +
        'Left untouched.',
    };
  }

  return { ok: true, parsed };
}

/*
  ─── A STORE ON DISK IS PRETTY-PRINTED, WHATEVER THE CLIENT SENT ────────────

  The middleware used to write the POST body VERBATIM. LocalCmsApp serialises
  its state with a plain `JSON.stringify(docs)`, so one "Save to videos.json"
  collapsed all 9,781 lines of the store onto a single line. Nothing broke at
  runtime — the loaders parse either form — and that is exactly why it went
  unnoticed until it reached a commit reading "9,782 deletions, 49 insertions".

  Two things depend on the file staying line-per-field, and both fail silently
  when it does not:

  1. THE MERGE DRIVER. `scripts/setup-git.mjs` registers a sync-json driver so
     videos.json merges per DOCUMENT instead of conflicting wholesale
     (CLAUDE.md, Data flow). Line-based git tooling cannot do anything useful
     with a one-line file, so every concurrent edit becomes a whole-file
     conflict that a human then has to resolve by hand — against 500 KB on one
     line.
  2. REVIEW. A store change is editorial content, and "1 file changed, 1
     insertion, 1 deletion" tells a reviewer nothing about what an editor
     actually changed.

  Serialising here rather than trusting the client also means the format is
  enforced at the only point every write passes through, so a future client —
  or a curl by hand — cannot reintroduce it.

  Two spaces and a trailing newline is what the file has always been, and what
  every sync script writes.
*/

/**
 * Serialise validated store documents in the repository's canonical format.
 *
 * @param {unknown[]} docs  the parsed documents from validateStorePayload
 * @returns {string}        pretty-printed JSON, newline-terminated
 */
export function serializeStore(docs) {
  return `${JSON.stringify(docs, null, 2)}\n`;
}

/*
  ─── promotion.json (CMS-001) ───────────────────────────────────────────────

  The Promotion tab writes src/data/promotion.json through
  /api/local-cms/promotion. Same contract as the stores: a bad body never
  reaches the disk. Shape only; what an editor promotes is theirs.
*/
const LIFECYCLES = new Set(['evergreen', 'timely', 'event-bound', 'campaign-promo', 'retired']);
const YMD = /^\d{4}-\d{2}-\d{2}$/;
const ITEM_KEY = /^(article|video):[^\s]+$/;

/**
 * @param {string} raw
 * @returns {{ ok: true, parsed: Record<string, unknown> } | { ok: false, status: number, error: string }}
 */
export function validatePromotionPayload(raw) {
  const bad = (error) => ({ ok: false, status: 400, error: `${error} promotion.json left untouched.` });
  let parsed;
  try { parsed = JSON.parse(raw); } catch { return bad('Invalid JSON.'); }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return bad(`Expected an object, got ${describe(parsed)}.`);
  const strings = (v) => Array.isArray(v) && v.every((s) => typeof s === 'string');
  if (parsed.sunsetSeries !== undefined && !strings(parsed.sunsetSeries)) return bad('sunsetSeries must be a list of names.');
  if (parsed.skipLatest !== undefined && (!strings(parsed.skipLatest) || !parsed.skipLatest.every((k) => ITEM_KEY.test(k)))) {
    return bad('skipLatest entries must look like "article:<guid>" or "video:<youtubeId>".');
  }
  if (parsed.items !== undefined) {
    if (!parsed.items || typeof parsed.items !== 'object' || Array.isArray(parsed.items)) return bad('items must be an object.');
    for (const [key, meta] of Object.entries(parsed.items)) {
      if (!ITEM_KEY.test(key)) return bad(`"${key}" is not "article:<guid>" or "video:<youtubeId>".`);
      if (!meta || typeof meta !== 'object') return bad(`${key} must be an object.`);
      if (meta.lifecycle !== undefined && !LIFECYCLES.has(meta.lifecycle)) return bad(`${key}: unknown lifecycle "${meta.lifecycle}".`);
      for (const f of ['promoteUntil', 'pinUntil']) {
        if (meta[f] !== undefined && meta[f] !== '' && !YMD.test(String(meta[f]))) return bad(`${key}: ${f} must be YYYY-MM-DD.`);
      }
      if (meta.lifecycle === 'event-bound' && !meta.boundEventSlug) return bad(`${key}: an event-bound story needs its event.`);
    }
  }
  if (parsed.campaignPromoDays !== undefined && !(Number.isInteger(parsed.campaignPromoDays) && parsed.campaignPromoDays > 0)) {
    return bad('campaignPromoDays must be a whole number of days.');
  }
  return { ok: true, parsed };
}

/*
  ─── title-registry.json & title-overrides.json (TITLE-010) ─────────────────

  The Titles tab inside LocalCmsApp writes both files through the dev-only
  /api/local-cms/titles endpoint. Neither file is ever touched by Substack
  (sync-articles.mjs) or YouTube (sync-youtube.mjs), so manual editorial
  decisions survive every automated sync.
*/
const TITLE_KINDS = new Set(['film', 'tv', 'game']);
const TITLE_STATUSES = new Set(['draft', 'approved']);
const TITLE_ART_KINDS = new Set(['official-key-art', 'official-still', 'official-logo', 'article-art']);
const TITLE_REVIEW_STATUSES = new Set(['draft', 'eligible', 'needs-review', 'approved', 'rejected']);
const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** @param {unknown} value */
function isStringArray(value) {
  return Array.isArray(value) && value.every((s) => typeof s === 'string');
}

/** @param {unknown} value */
function isPlainObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

/**
 * Validate a title-registry.json payload before atomic write.
 * Refuses malformed shapes and blank `titles: {}` writes to protect manual
 * editorial fields from accidental wipes.
 *
 * @param {string} raw
 * @returns {{ ok: true, parsed: Record<string, any> } | { ok: false, status: number, error: string }}
 */
export function validateTitleRegistryPayload(raw) {
  const bad = (error) => ({ ok: false, status: 400, error: `${error} title-registry.json left untouched.` });
  let parsed;
  try { parsed = JSON.parse(raw); } catch { return bad('Invalid JSON.'); }
  if (!isPlainObject(parsed)) return bad(`Expected an object, got ${describe(parsed)}.`);
  if (!isPlainObject(parsed.titles)) return bad('titles must be an object keyed by slug.');
  const entries = Object.entries(parsed.titles);
  if (entries.length === 0) {
    return bad('Refusing to write an empty titles registry: that would wipe manually curated title metadata.');
  }
  if (parsed.schemaVersion !== undefined && (!Number.isInteger(parsed.schemaVersion) || parsed.schemaVersion < 1)) {
    return bad('schemaVersion must be a positive integer.');
  }
  for (const [key, entry] of entries) {
    if (!SLUG_RE.test(key)) return bad(`Invalid title slug key "${key}". Use lowercase kebab-case.`);
    if (!isPlainObject(entry)) return bad(`Title "${key}" must be an object.`);
    if (entry.slug !== key) return bad(`Title "${key}" has mismatched slug "${entry.slug}".`);
    if (typeof entry.id !== 'string' || !entry.id.trim()) return bad(`Title "${key}" requires a stable non-empty id.`);
    if (typeof entry.displayTitle !== 'string' || !entry.displayTitle.trim()) {
      return bad(`Title "${key}" requires a non-empty displayTitle.`);
    }
    if (!TITLE_KINDS.has(entry.kind)) return bad(`Title "${key}" has invalid kind "${entry.kind}".`);
    if (entry.status !== undefined && !TITLE_STATUSES.has(entry.status)) {
      return bad(`Title "${key}" has invalid status "${entry.status}".`);
    }
    if (entry.reviewStatus !== undefined && !TITLE_REVIEW_STATUSES.has(entry.reviewStatus)) {
      return bad(`Title "${key}" has invalid reviewStatus "${entry.reviewStatus}".`);
    }
    if (entry.releaseYear !== undefined) {
      if (!Number.isInteger(entry.releaseYear) || entry.releaseYear < 1888 || entry.releaseYear > 2100) {
        return bad(`Title "${key}" releaseYear must be an integer between 1888 and 2100.`);
      }
    }
    if (entry.releaseDate !== undefined && entry.releaseDate !== '' && !YMD.test(String(entry.releaseDate))) {
      return bad(`Title "${key}" releaseDate must be YYYY-MM-DD.`);
    }
    for (const field of ['alternateNames', 'aliases', 'relatedHubs', 'relatedEvents']) {
      if (entry[field] !== undefined && !isStringArray(entry[field])) {
        return bad(`Title "${key}" ${field} must be an array of strings.`);
      }
    }
    for (const field of ['artwork', 'intro']) {
      if (entry[field] !== undefined && typeof entry[field] !== 'string') {
        return bad(`Title "${key}" ${field} must be a string.`);
      }
    }
    for (const field of ['art', 'logo']) {
      const value = entry[field];
      if (value === undefined) continue;
      if (!isPlainObject(value) || typeof value.src !== 'string' || !value.src.trim() || typeof value.credit !== 'string' || !value.credit.trim()) {
        return bad(`Title "${key}" ${field} must be {src, credit, kind}.`);
      }
      if (!TITLE_ART_KINDS.has(value.kind)) return bad(`Title "${key}" ${field} has invalid kind "${value.kind}".`);
    }
    if (entry.match !== undefined && entry.match !== '') {
      if (typeof entry.match !== 'string') return bad(`Title "${key}" match must be a regex pattern string.`);
      try { new RegExp(entry.match, 'i'); } catch { return bad(`Title "${key}" has an invalid match regex pattern.`); }
    }
  }
  return { ok: true, parsed };
}

/**
 * Serialise validated title-registry.json with sorted slug keys for clean git diffs.
 *
 * @param {Record<string, any>} doc
 * @returns {string}
 */
export function serializeTitleRegistry(doc) {
  /** @type {Record<string, any>} */
  const sortedTitles = {};
  for (const key of Object.keys(doc.titles ?? {}).sort()) {
    sortedTitles[key] = doc.titles[key];
  }
  /** @type {Record<string, any>} */
  const out = {};
  if (typeof doc._comment === 'string') out._comment = doc._comment;
  out.schemaVersion = doc.schemaVersion ?? 1;
  out.titles = sortedTitles;
  return `${JSON.stringify(out, null, 2)}\n`;
}

/**
 * Validate a title-overrides.json payload before atomic write.
 * Enforces stable item IDs (`article:<slug>` or `video:<youtubeId>`) and
 * prevents an item from being simultaneously included and excluded for the
 * same title.
 *
 * @param {string} raw
 * @returns {{ ok: true, parsed: Record<string, any> } | { ok: false, status: number, error: string }}
 */
export function validateTitleOverridesPayload(raw) {
  const bad = (error) => ({ ok: false, status: 400, error: `${error} title-overrides.json left untouched.` });
  let parsed;
  try { parsed = JSON.parse(raw); } catch { return bad('Invalid JSON.'); }
  if (!isPlainObject(parsed)) return bad(`Expected an object, got ${describe(parsed)}.`);
  if (!isPlainObject(parsed.titles)) return bad('titles must be an object keyed by title slug.');
  if (parsed.schemaVersion !== undefined && (!Number.isInteger(parsed.schemaVersion) || parsed.schemaVersion < 1)) {
    return bad('schemaVersion must be a positive integer.');
  }
  for (const [slug, cfg] of Object.entries(parsed.titles)) {
    if (!SLUG_RE.test(slug)) return bad(`Invalid title slug key "${slug}". Use lowercase kebab-case.`);
    if (!isPlainObject(cfg)) return bad(`Override entry "${slug}" must be an object.`);
    if (cfg.titleHubs !== undefined && !isStringArray(cfg.titleHubs)) {
      return bad(`Override entry "${slug}" titleHubs must be an array of strings.`);
    }
    const seenInclude = new Set();
    const seenExclude = new Set();
    for (const [bucket, seen] of [['include', seenInclude], ['exclude', seenExclude]]) {
      const list = cfg[bucket];
      if (list === undefined) continue;
      if (!Array.isArray(list)) return bad(`Override entry "${slug}" ${bucket} must be an array.`);
      for (const item of list) {
        const id = typeof item === 'string' ? item : isPlainObject(item) ? item.id : null;
        if (typeof id !== 'string' || !ITEM_KEY.test(id)) {
          return bad(`Override entry "${slug}" ${bucket} contains invalid item id "${String(id)}". Expected "article:<slug>" or "video:<youtubeId>".`);
        }
        if (isPlainObject(item) && item.reason !== undefined && typeof item.reason !== 'string') {
          return bad(`Override entry "${slug}" ${bucket} reason for "${id}" must be a string.`);
        }
        seen.add(id);
      }
    }
    for (const id of seenInclude) {
      if (seenExclude.has(id)) {
        return bad(`Override entry "${slug}" lists "${id}" in both include and exclude.`);
      }
    }
  }
  return { ok: true, parsed };
}

/**
 * Serialise validated title-overrides.json with sorted slug keys for clean git diffs.
 *
 * @param {Record<string, any>} doc
 * @returns {string}
 */
export function serializeTitleOverrides(doc) {
  /** @type {Record<string, any>} */
  const sortedTitles = {};
  for (const key of Object.keys(doc.titles ?? {}).sort()) {
    sortedTitles[key] = doc.titles[key];
  }
  /** @type {Record<string, any>} */
  const out = {};
  if (typeof doc._comment === 'string') out._comment = doc._comment;
  out.schemaVersion = doc.schemaVersion ?? 1;
  out.titles = sortedTitles;
  return `${JSON.stringify(out, null, 2)}\n`;
}

export const TITLE_ELIGIBILITY_THRESHOLD = 3;

/** @param {unknown} value */
export function normalizeTitleLookupKey(value) {
  return String(value ?? '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** @param {string} value */
export function slugifyTitle(value) {
  return String(value ?? '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/**
 * Compute eligibility without EVER auto-publishing.
 * >= 3 qualifying pieces flags a draft title as "Eligible for Review".
 *
 * @param {number} qualifyingCount
 * @param {'draft' | 'approved' | string | undefined} currentStatus
 * @returns {{ qualifyingCount: number, eligibleForReview: boolean, reviewStatus: string, reviewLabel: string, status: 'draft' | 'approved' }}
 */
export function computeTitleEligibility(qualifyingCount, currentStatus) {
  const count = Math.max(0, Number.isFinite(qualifyingCount) ? Math.floor(qualifyingCount) : 0);
  const status = currentStatus === 'approved' ? 'approved' : 'draft';
  const eligibleForReview = count >= TITLE_ELIGIBILITY_THRESHOLD;
  if (status === 'approved') {
    return {
      qualifyingCount: count,
      eligibleForReview,
      reviewStatus: 'approved',
      reviewLabel: 'Approved',
      status,
    };
  }
  return {
    qualifyingCount: count,
    eligibleForReview,
    reviewStatus: eligibleForReview ? 'eligible' : 'needs-review',
    reviewLabel: eligibleForReview ? 'Eligible for Review' : `${count}/${TITLE_ELIGIBILITY_THRESHOLD} qualifying`,
    status,
  };
}

/**
 * Identify missing optional editorial fields on a title registry entry.
 * Indicators only: none of these fields are mandatory for a draft.
 *
 * @param {Record<string, any> | undefined} entry
 * @returns {string[]}
 */
export function getMissingEditorialFields(entry) {
  if (!entry) return ['intro', 'releaseYear', 'releaseDate', 'artwork'];
  const missing = [];
  if (!String(entry.intro ?? '').trim()) missing.push('intro');
  if (!Number.isInteger(entry.releaseYear)) missing.push('releaseYear');
  if (!String(entry.releaseDate ?? '').trim()) missing.push('releaseDate');
  if (!String(entry.artwork ?? '').trim()) missing.push('artwork');
  return missing;
}

/**
 * Detect potential duplicate titles across the registry by comparing normalized
 * display titles, alternate names, aliases, and slugs.
 *
 * @param {Record<string, any>} titlesMap
 * @returns {Array<{ aSlug: string, bSlug: string, sharedValue: string, reason: string }>}
 */
export function detectDuplicateTitles(titlesMap) {
  const entries = Object.values(titlesMap ?? {}).filter((t) => t && typeof t.slug === 'string');
  /** @type {Array<{ aSlug: string, bSlug: string, sharedValue: string, reason: string }>} */
  const duplicates = [];
  const seenPairs = new Set();

  for (let i = 0; i < entries.length; i += 1) {
    const a = entries[i];
    const aTerms = new Map();
    const addTerm = (/** @type {Map<string, string>} */ map, /** @type {unknown} */ raw, /** @type {string} */ source) => {
      const norm = normalizeTitleLookupKey(raw);
      if (norm && !map.has(norm)) map.set(norm, source);
    };
    addTerm(aTerms, a.displayTitle, 'displayTitle');
    addTerm(aTerms, a.slug, 'slug');
    for (const v of a.alternateNames ?? []) addTerm(aTerms, v, 'alternateName');
    for (const v of a.aliases ?? []) addTerm(aTerms, v, 'alias');

    for (let j = i + 1; j < entries.length; j += 1) {
      const b = entries[j];
      const bCandidates = [
        [b.displayTitle, 'displayTitle'],
        [b.slug, 'slug'],
        ...(b.alternateNames ?? []).map((/** @type {string} */ v) => [v, 'alternateName']),
        ...(b.aliases ?? []).map((/** @type {string} */ v) => [v, 'alias']),
      ];
      for (const [raw, bSource] of bCandidates) {
        const norm = normalizeTitleLookupKey(raw);
        if (!norm || !aTerms.has(norm)) continue;
        const pairKey = [a.slug, b.slug].sort().join('::');
        if (seenPairs.has(pairKey)) break;
        seenPairs.add(pairKey);
        duplicates.push({
          aSlug: a.slug,
          bSlug: b.slug,
          sharedValue: norm,
          reason: `Shared normalized term "${norm}" (${aTerms.get(norm)} vs ${bSource})`,
        });
        break;
      }
    }
  }
  return duplicates;
}

/**
 * Pure immutable bulk approve/reject/clear transform for title-overrides.json.
 * Guarantees an item cannot sit in both include and exclude for the same title.
 *
 * @param {Record<string, any>} overridesDoc
 * @param {Array<{ titleSlug: string, contentId: string, reason?: string }>} selections
 * @param {'approve' | 'reject' | 'clear'} action
 * @param {string} [defaultReason]
 * @returns {Record<string, any>}
 */
export function applyBulkAssociationDecision(overridesDoc, selections, action, defaultReason = '') {
  /** @type {Record<string, any>} */
  const nextTitles = {};
  for (const [slug, cfg] of Object.entries(overridesDoc?.titles ?? {})) {
    nextTitles[slug] = {
      ...(Array.isArray(cfg?.titleHubs) ? { titleHubs: [...cfg.titleHubs] } : {}),
      include: Array.isArray(cfg?.include) ? cfg.include.map((/** @type {any} */ e) => (typeof e === 'string' ? e : { ...e })) : [],
      exclude: Array.isArray(cfg?.exclude) ? cfg.exclude.map((/** @type {any} */ e) => (typeof e === 'string' ? e : { ...e })) : [],
    };
  }

  const idOf = (/** @type {any} */ entry) => (typeof entry === 'string' ? entry : String(entry?.id ?? ''));

  for (const sel of selections ?? []) {
    const slug = String(sel?.titleSlug ?? '').trim();
    const contentId = String(sel?.contentId ?? '').trim();
    if (!slug || !contentId || !ITEM_KEY.test(contentId)) continue;
    if (!nextTitles[slug]) nextTitles[slug] = { include: [], exclude: [] };
    const bucket = nextTitles[slug];
    bucket.include = (bucket.include ?? []).filter((/** @type {any} */ e) => idOf(e) !== contentId);
    bucket.exclude = (bucket.exclude ?? []).filter((/** @type {any} */ e) => idOf(e) !== contentId);

    const reason = String(sel.reason ?? defaultReason ?? '').trim();
    const record = reason ? { id: contentId, reason } : { id: contentId };
    if (action === 'approve') bucket.include.push(record);
    else if (action === 'reject') bucket.exclude.push(record);
  }

  return {
    ...(typeof overridesDoc?._comment === 'string' ? { _comment: overridesDoc._comment } : {}),
    schemaVersion: overridesDoc?.schemaVersion ?? 1,
    titles: nextTitles,
  };
}

/**
 * Surface candidate new titles from structured content metadata (series,
 * editorial.fycFilm, relatedMedia) that are not yet in the title registry.
 * Candidates with >= minCount qualifying pieces are flagged "Eligible for Review"
 * and kept strictly in draft state (never auto-published).
 *
 * @param {Array<Record<string, any>>} items
 * @param {Record<string, any>} registryTitles
 * @param {number} [minCount]
 * @returns {Array<{ slug: string, displayTitle: string, kind: 'film' | 'tv' | 'game', contentIds: string[], count: number, eligibleForReview: boolean, status: 'draft', reviewLabel: string, sources: string[] }>}
 */
export function suggestNewTitleCandidates(items, registryTitles, minCount = TITLE_ELIGIBILITY_THRESHOLD) {
  const knownTerms = new Set();
  for (const entry of Object.values(registryTitles ?? {})) {
    if (!entry) continue;
    knownTerms.add(normalizeTitleLookupKey(entry.slug));
    knownTerms.add(normalizeTitleLookupKey(entry.displayTitle));
    for (const v of entry.alternateNames ?? []) knownTerms.add(normalizeTitleLookupKey(v));
    for (const v of entry.aliases ?? []) knownTerms.add(normalizeTitleLookupKey(v));
  }

  /** @type {Map<string, { slug: string, displayTitle: string, kind: 'film' | 'tv' | 'game', contentIds: Set<string>, sources: Set<string> }>} */
  const groups = new Map();

  const pushSignal = (/** @type {string} */ contentId, /** @type {unknown} */ rawLabel, /** @type {string} */ source, /** @type {string} */ rawKind = 'film') => {
    const label = String(rawLabel ?? '').trim();
    const norm = normalizeTitleLookupKey(label);
    const slug = slugifyTitle(label);
    if (!label || !norm || !slug || knownTerms.has(norm) || knownTerms.has(normalizeTitleLookupKey(slug))) return;
    if (!groups.has(slug)) {
      const kind = rawKind === 'tv' || rawKind === 'game' ? rawKind : 'film';
      groups.set(slug, { slug, displayTitle: label, kind, contentIds: new Set(), sources: new Set() });
    }
    const g = groups.get(slug);
    if (g) {
      g.contentIds.add(contentId);
      g.sources.add(source);
    }
  };

  for (const item of items ?? []) {
    if (!item) continue;
    const isArticle = item._type === 'article' || (typeof item.slug === 'string' && !item.youtubeId);
    const contentId = item.youtubeId
      ? `video:${item.youtubeId}`
      : isArticle && (typeof item.slug === 'string' ? item.slug : item.slug?.current)
        ? `article:${typeof item.slug === 'string' ? item.slug : item.slug.current}`
        : '';
    if (!contentId) continue;

    if (item.series && String(item.series).trim()) {
      pushSignal(contentId, item.series, 'series', 'tv');
    }
    if (item.editorial?.fycFilm && String(item.editorial.fycFilm).trim()) {
      pushSignal(contentId, item.editorial.fycFilm, 'fycFilm', 'film');
    }
    if (Array.isArray(item.relatedMedia)) {
      for (const rm of item.relatedMedia) {
        if (!rm?.title) continue;
        const mType = String(rm.mediaType ?? '').toLowerCase();
        const kind = mType.includes('tv') || mType.includes('series') || mType.includes('show')
          ? 'tv'
          : mType.includes('game')
            ? 'game'
            : 'film';
        pushSignal(contentId, rm.title, 'relatedMedia', kind);
      }
    }
  }

  return Array.from(groups.values())
    .map((g) => {
      const count = g.contentIds.size;
      const eligible = count >= minCount;
      return {
        slug: g.slug,
        displayTitle: g.displayTitle,
        kind: g.kind,
        contentIds: Array.from(g.contentIds).sort(),
        count,
        eligibleForReview: eligible,
        status: /** @type {'draft'} */ ('draft'),
        reviewLabel: eligible ? 'Eligible for Review' : `${count}/${minCount} qualifying`,
        sources: Array.from(g.sources).sort(),
      };
    })
    .filter((c) => c.count >= 2 || c.eligibleForReview)
    .sort((a, b) => Number(b.eligibleForReview) - Number(a.eligibleForReview) || b.count - a.count || a.displayTitle.localeCompare(b.displayTitle));
}
