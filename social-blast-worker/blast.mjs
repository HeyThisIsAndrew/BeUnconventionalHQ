/**
 * The distribution run (issues #282 and #284). Reads /dispatch.json, finds
 * stories it has not handled, writes each platform's copy (copy-engine.mjs),
 * posts to the platforms that are live, records every result, and emails one
 * report. Everything it touches comes in through `deps`, so
 * scripts/social-blast.test.mjs drives it with fakes.
 *
 * ─── ONE STORY, ONE POST PER PLATFORM ────────────────────────────────────
 * State lives in a Durable Object (worker.mjs), not KV: KV is eventually
 * consistent, so a cron run and a deploy trigger landing together could both
 * read "not posted" and both post. The object runs one blast at a time, and
 * a platform is marked IN-FLIGHT in storage before its publishing request
 * goes out. A run that finds an in-flight mark (the previous one died
 * mid-post) does not retry it: the post may exist. It reports "unknown"
 * instead. Only a failure that certainly did not post is retried, at most
 * MAX_ATTEMPTS times, and each attempt is reported.
 *
 * ─── WHAT COUNTS AS NEW ──────────────────────────────────────────────────
 * The very first run records every story already in the feed WITHOUT
 * announcing it, so switching the engine on never blasts the back catalogue.
 * After that, a story is new when it has no record. A new story older than
 * MAX_AGE_HOURS (a backfill, a re-dated post) is recorded as skipped and
 * reported, never posted.
 *
 * ─── A FILM REVIEW WAITS FOR ITS SCORE ───────────────────────────────────
 * Owner, 2026-12-23: a film review is posted only once its Letterboxd score is
 * on the article, however long that takes. The site marks one `awaitingScore`
 * (src/lib/dispatch-feed.ts; TV and games never are). Holding it picks no
 * copy, takes no queue slot, and stops it ageing out. The owner is emailed
 * when the wait starts and once a day after. While anything waits, every run
 * reads his Letterboxd feed and asks for an article sync when it has changed
 * (checkLetterboxd). A story already posted anywhere is never held.
 *
 * ─── DRY RUN IS THE DEFAULT, PER PLATFORM ────────────────────────────────
 * LIVE_PLATFORMS lists the platforms allowed to post for real
 * ("bluesky,threads"). Empty, the default, means every platform is a
 * preview: the report shows exactly what would have gone out. A preview is
 * final for that story, so switching a platform live later never posts old
 * stories. X and Substack Notes are emailed as drafts until they are live;
 * YouTube Community is always a draft (it has no posting API).
 *
 * ─── A PLATFORM ADDED LATER NEVER REACHES BACK ───────────────────────────
 * Each record lists the platforms it was planned for when the story was
 * first seen. A platform added to the engine afterwards (Instagram and
 * Substack, 2026-11) applies to new stories only, so a deploy never sends a
 * batch of last week's stories to it. Records from before `planned` existed
 * carry the original five.
 */
import { ALL_PLATFORMS, CARD_PLATFORMS, DRAFT_PLATFORMS, LIVE_PLATFORMS, SAME_TEXT_AS, threadsTopic, contentTypeOf, pickVariant, sharedVariant, trackedLink, validateTemplates } from './copy-engine.mjs';
import { PLATFORM_SECRETS, PostError, blueskySession, instagramPicture, scrub } from './platforms.mjs';
import { buildReport, buildWaitingEmail, isProblem } from './report.mjs';
import { parseLetterboxdFeed } from '../src/lib/letterboxd.ts';

export const MAX_ATTEMPTS = 3;
const DEFAULTS = { MAX_AGE_HOURS: 72, MAX_ITEMS_PER_RUN: 3 };

const REMIND_EVERY_MS = 24 * 3600 * 1000;
/** With Letterboxd unreadable from here, a sync is asked for at most this often. */
const BLIND_SYNC_EVERY_MS = 3600 * 1000;

const itemKey = (guid) => `item:${guid}`;
const LEGACY_PLATFORMS = ['bluesky', 'threads', 'facebook', 'x', 'youtube'];
const plannedFor = (record) => (record.planned ?? LEGACY_PLATFORMS).filter((p) => ALL_PLATFORMS.includes(p));
const rotationKey = (platform, type) => `rot:${platform}:${type}`;

/** The live platforms named in LIVE_PLATFORMS. Unknown names are ignored. */
export function livePlatforms(env) {
  return new Set(String(env.LIVE_PLATFORMS ?? '').split(',').map((s) => s.trim().toLowerCase()).filter((p) => LIVE_PLATFORMS.includes(p)));
}

function positive(value, fallback) {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

/** Checks the feed's shape. A malformed feed stops the run; it never posts half a story. */
export function validateFeed(feed) {
  if (!feed || !Array.isArray(feed.items)) throw new Error('dispatch.json: no items array');
  if (feed.olderFilmReviews !== undefined && !Array.isArray(feed.olderFilmReviews)) throw new Error('dispatch.json: olderFilmReviews is not a list');
  for (const item of [...feed.items, ...(feed.olderFilmReviews ?? [])]) {
    if (!item?.guid || !item.title || !/^https?:\/\//.test(item.link ?? '') || !Number.isFinite(Date.parse(item.pubDate))) {
      throw new Error(`dispatch.json: incomplete item ${JSON.stringify(item?.guid ?? item?.title ?? null)}`);
    }
  }
  return feed.items;
}

/**
 * Re-queue one story on the platforms that are live NOW (owner, 2026-12:
 * switching a platform on should not leave the story that was just previewed
 * there unposted). Only results that never went up are cleared: a preview, a
 * draft, a block, a missing key, and a FAILURE, which is always a refusal
 * the platform answered (a fix like a renewed token can then be retried with
 * fresh attempts; an answer that might have posted is 'unknown', never
 * 'failed'). Anything posted or of unknown outcome is kept, so this can never
 * post a story twice.
 */
export const REQUEUE_STATUSES = new Set(['previewed', 'drafted', 'blocked', 'not-configured', 'failed', 'failed-final']);
export function requeueForLive(record, live) {
  const platforms = { ...(record.platforms ?? {}) };
  for (const platform of live) if (REQUEUE_STATUSES.has(platforms[platform]?.status)) delete platforms[platform];
  const { skipped, seeded, ...rest } = record;
  return { ...rest, planned: [...new Set([...plannedFor(record), ...live])], platforms };
}

const retryable = (result) => result?.status === 'failed' && (result.attempts ?? 0) < MAX_ATTEMPTS;
const settled = (result) => result && !retryable(result) && result.status !== 'in-flight';

/** Does this record still have platforms to do? (A retry, or an in-flight mark to resolve.) */
function hasPending(record) {
  return !record.skipped && !record.seeded &&
    plannedFor(record).some((p) => !settled(record.platforms?.[p]));
}

/** Is this story waiting for its score? Never once any platform has a result for it. */
function isHeld(item, record) {
  return item.awaitingScore === true && item.noSocial !== true &&
    !record?.skipped && !record?.seeded && !Object.keys(record?.platforms ?? {}).length;
}

/** A store that reads through to `store` and keeps every write in memory: inspection mode. */
function overlay(store) {
  const writes = new Map();
  return {
    get: async (key) => (writes.has(key) ? writes.get(key) : store.get(key)),
    put: async (key, value) => { writes.set(key, value); },
    delete: async (key) => { writes.set(key, undefined); },
  };
}

/**
 * deps: {
 *   store       { get, put, delete } (Durable Object storage)
 *   env         vars and secrets
 *   templates   parsed templates.json
 *   fetchFeed   () => parsed /dispatch.json
 *   publishers  { bluesky, threads, facebook, instagram, x, substack } (platforms.mjs)
 *   fetchImpl   fetch for platform APIs
 *   getImage    (url) => { bytes, type } | null
 *   threadsToken () => current Threads token
 *   blueskySession  (env, fetch) => session; one per run (platforms.mjs)
 *   now         () => ms
 *   fetchLetterboxd () => the Letterboxd feed's XML (checkLetterboxd)
 *   requestSync (items) => asks GitHub for an article sync; throws if refused
 *   inspect     true: save nothing, post nothing, return the report
 *   repost      a story's guid: re-queue it on the platforms now live (see
 *               requeueForLive); never re-posts what already went up
 * }
 */
export async function runBlast(deps) {
  const { env, templates, fetchFeed, publishers, fetchImpl, getImage, threadsToken, inspect = false, repost = null } = deps;
  const now = deps.now ?? Date.now;
  const store = inspect ? overlay(deps.store) : deps.store;
  const doc = validateTemplates(templates);
  const feed = await fetchFeed();
  const items = validateFeed(feed);

  if (!await store.get('seeded')) {
    for (const item of items) {
      if (!await store.get(itemKey(item.guid))) {
        await store.put(itemKey(item.guid), { guid: item.guid, title: item.title, seeded: true, at: now() });
      }
    }
    await store.put('seeded', { at: now(), count: items.length });
    return { action: 'seeded', count: items.length, entries: [] };
  }

  if (repost) {
    const item = items.find((i) => i.guid === repost);
    if (!item) throw new Error(`repost: ${repost} is not in dispatch.json`);
    const record = await store.get(itemKey(item.guid));
    if (record) await store.put(itemKey(item.guid), requeueForLive(record, livePlatforms(env)));
  }

  const live = inspect ? new Set() : livePlatforms(env);
  const maxAgeMs = positive(env.MAX_AGE_HOURS, DEFAULTS.MAX_AGE_HOURS) * 3600 * 1000;
  const maxItems = positive(env.MAX_ITEMS_PER_RUN, DEFAULTS.MAX_ITEMS_PER_RUN);

  // Oldest first, so the posts land in the order the stories were published.
  const queue = [];
  const waiting = [];
  const older = new Set(feed.olderFilmReviews ?? []);
  for (const item of [...items, ...older].sort((a, b) => Date.parse(a.pubDate) - Date.parse(b.pubDate))) {
    let record = await store.get(itemKey(item.guid));
    // Off the end of the list: only a review that was being held is still ours.
    if (older.has(item) && !record?.waitingSince) continue;
    if (isHeld(item, record) && (record || now() - Date.parse(item.pubDate) <= maxAgeMs)) {
      record ??= { guid: item.guid, title: item.title, link: item.link, firstSeenAt: now(), planned: [...ALL_PLATFORMS], platforms: {} };
      record.waitingSince ??= now();
      const remind = now() - (record.remindedAt ?? 0) >= REMIND_EVERY_MS;
      if (remind) record.remindedAt = now();
      await store.put(itemKey(item.guid), record);
      waiting.push({ item, since: record.waitingSince, remind });
      continue;
    }
    if (queue.length < maxItems && (!record || hasPending(record))) queue.push({ item, record });
  }

  let bluesky = null;
  const entries = [];
  for (const { item, record: existing } of queue) {
    const record = existing ?? { guid: item.guid, title: item.title, link: item.link, firstSeenAt: now(), planned: [...ALL_PLATFORMS], platforms: {} };
    record.platforms ??= {};
    const type = contentTypeOf(item, doc);
    record.type = type;

    /* A channel original (the HQ's own vlog or channel update, owner's rule
       2026-12) is never posted: the site marks it `noSocial` in
       /dispatch.json (src/lib/channel-original.ts). This runs before any
       copy is picked, and on a story already partly handled it stops every
       platform still pending (a retry); what already went up is kept in the
       record. A repost cannot override it. */
    if (item.noSocial === true) {
      record.skipped = 'a channel original (tagged "channel vlog" or "channel update"), which never goes to social';
      await store.put(itemKey(item.guid), record);
      entries.push({ item, type, skipped: record.skipped, results: {} });
      continue;
    }

    if (!existing && now() - Date.parse(item.pubDate) > maxAgeMs) {
      record.skipped = `published more than ${maxAgeMs / 3600000} hours before it reached the feed`;
      await store.put(itemKey(item.guid), record);
      entries.push({ item, type, skipped: record.skipped, results: {} });
      continue;
    }

    const usedNow = new Set(Object.values(record.platforms).map((r) => r?.templateId).filter(Boolean));
    const results = {};
    for (const platform of plannedFor(record)) {
      const previous = record.platforms[platform];
      /* This platform's own copy of the story: its link carries the UTM tags
         that name the platform (trackedLink), in the text and the card. */
      const platformItem = { ...item, link: trackedLink(item.link, platform, env.SITE_URL) };
      if (previous?.status === 'in-flight') {
        record.platforms[platform] = results[platform] = {
          ...previous, status: 'unknown',
          error: 'the run posting this stopped before the platform answered; check whether it went up',
        };
        continue;
      }
      if (settled(previous)) continue;

      const mode = live.has(platform) ? 'live' : DRAFT_PLATFORMS.includes(platform) ? 'draft' : 'preview';
      // A retry posts the text it already chose, so rotation does not move on.
      let pick = previous?.text ? { text: previous.text, template: { id: previous.templateId } } : null;
      if (!pick && SAME_TEXT_AS[platform]) {
        // LinkedIn posts the Facebook text (owner, 2026-12), with its own link.
        const from = SAME_TEXT_AS[platform];
        pick = sharedVariant(doc, platformItem, platform, record.platforms[from], {
          sourceLink: trackedLink(item.link, from, env.SITE_URL),
          live: mode === 'live',
        });
        if (pick.blocked) {
          record.platforms[platform] = results[platform] = { status: 'blocked', reason: pick.blocked };
          continue;
        }
      }
      if (!pick) {
        pick = pickVariant(doc, platformItem, platform, {
          lastUsed: await store.get(rotationKey(platform, type)),
          usedNow,
          live: mode === 'live',
        });
        if (pick.blocked) {
          record.platforms[platform] = results[platform] = { status: 'blocked', reason: pick.blocked };
          continue;
        }
        await store.put(rotationKey(platform, type), pick.template.id);
      }
      usedNow.add(pick.template.id);
      const base = { templateId: pick.template.id, text: pick.text, at: now() };
      // What the report shows beside the text: the link a card platform
      // attaches (it is not in the text), and the Threads topic.
      if (CARD_PLATFORMS.has(platform)) base.card = platformItem.link;
      if (platform === 'threads' && threadsTopic(item.workTitle)) base.topic = threadsTopic(item.workTitle);
      if (platform === 'instagram' && instagramPicture(item)) base.picture = instagramPicture(item);

      if (mode === 'draft') { record.platforms[platform] = results[platform] = { ...base, status: 'drafted' }; continue; }
      if (mode === 'preview') { record.platforms[platform] = results[platform] = { ...base, status: 'previewed' }; continue; }

      const missing = PLATFORM_SECRETS[platform].filter((key) => !env[key]);
      if (missing.length) {
        record.platforms[platform] = results[platform] = { ...base, status: 'not-configured', reason: `missing ${missing.join(', ')}` };
        continue;
      }

      const attempts = (previous?.attempts ?? 0) + 1;
      record.platforms[platform] = { ...base, status: 'in-flight', attempts };
      await store.put(itemKey(item.guid), record);
      try {
        const extra = {};
        if (platform === 'bluesky') extra.session = await (bluesky ??= (deps.blueskySession ?? blueskySession)(env, fetchImpl));
        if (platform === 'threads') extra.token = await threadsToken?.();
        const posted = await publishers[platform]({ item: platformItem, text: pick.text, env, fetchImpl, getImage, ...extra });
        record.platforms[platform] = results[platform] = { ...base, status: 'posted', attempts, id: posted.id, url: posted.url, ...(posted.via ? { via: posted.via } : {}) };
      } catch (error) {
        const message = scrub(error?.message ?? error, env);
        const maybePosted = error instanceof PostError && error.maybePosted;
        record.platforms[platform] = results[platform] = {
          ...base, attempts, error: message,
          status: maybePosted ? 'unknown' : attempts >= MAX_ATTEMPTS ? 'failed-final' : 'failed',
        };
      }
      await store.put(itemKey(item.guid), record);
    }
    await store.put(itemKey(item.guid), record);
    entries.push({ item, type, results });
  }

  return { action: entries.length ? 'processed' : waiting.length ? 'waiting' : 'nothing-new', entries, waiting, problems: entries.reduce((n, e) => n + Object.values(e.results).filter(isProblem).length, 0) };
}

/**
 * Wraps runBlast with the report: builds it, sends it, and keeps an unsent
 * one in an outbox that the next run delivers first, so a Resend outage
 * never loses a draft. Returns the run summary.
 */
export async function runAndReport(deps) {
  const { store, env, send, inspect = false } = deps;
  if (!inspect) await flushOutbox(store, send);
  const result = await runBlast(deps);
  const waiting = result.waiting ?? [];
  if (inspect) {
    if (!result.entries.length && !waiting.length) return result;
    return { ...result, report: buildReport(result.entries, env, { inspect, waiting }) };
  }
  const deliver = async (email) => {
    try {
      await send(email);
    } catch (error) {
      const outbox = (await store.get('outbox')) ?? [];
      outbox.push(email);
      await store.put('outbox', outbox.slice(-10));
      result.reportError = String(error?.message ?? error);
    }
  };
  if (result.entries.length) {
    const key = await digest(JSON.stringify(result.entries.map((e) => [e.item.guid, e.results])));
    await deliver({ ...buildReport(result.entries, env), key });
  }
  const due = waiting.filter((w) => w.remind);
  if (due.length) {
    const now = (deps.now ?? Date.now)();
    const key = await digest(`waiting ${now} ${due.map((w) => w.item.guid).join(' ')}`);
    await deliver({ ...buildWaitingEmail(due, env, now), key });
  }
  // Last, and never fatal: whatever happens here, the next run looks again.
  if (waiting.length && deps.requestSync) {
    try { result.letterboxd = await checkLetterboxd(waiting, deps); }
    catch (error) { result.letterboxd = `failed: ${scrub(error?.message ?? error, env)}`; }
  }
  return result;
}

/**
 * While a review waits, see whether his Letterboxd ratings changed, and ask
 * for an article sync when they did: the sync puts the score on the article,
 * the deploy after it calls this Worker again. The first look always asks,
 * because the rating may have landed since the last sync. What was seen is
 * saved only after the request was accepted, so a refused one is tried again.
 */
export async function checkLetterboxd(waiting, { store, fetchLetterboxd, requestSync, now = Date.now }) {
  let seen = null;
  try {
    const ratings = parseLetterboxdFeed(await fetchLetterboxd());
    if (ratings.length) seen = await digest(JSON.stringify(ratings));
  } catch { /* unreadable from here: fall back to asking on a timer */ }
  const last = (await store.get('letterboxd:seen')) ?? {};
  const fresh = waiting.some((w) => !(last.guids ?? []).includes(w.item.guid));
  const ask = fresh || (seen ? seen !== last.seen : now() - (last.at ?? 0) >= BLIND_SYNC_EVERY_MS);
  if (!ask) return 'unchanged';
  await requestSync(waiting.map((w) => w.item));
  await store.put('letterboxd:seen', { seen: seen ?? last.seen ?? null, at: now(), guids: waiting.map((w) => w.item.guid) });
  return 'sync requested';
}

async function flushOutbox(store, send) {
  const outbox = (await store.get('outbox')) ?? [];
  if (!outbox.length) return;
  const left = [];
  for (const report of outbox) {
    try { await send(report); } catch { left.push(report); }
  }
  await store.put('outbox', left);
}

export async function digest(text) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(bytes)].map((n) => n.toString(16).padStart(2, '0')).join('').slice(0, 32);
}
