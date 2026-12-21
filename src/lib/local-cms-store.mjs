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
