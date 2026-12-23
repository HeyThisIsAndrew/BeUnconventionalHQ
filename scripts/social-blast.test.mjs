/**
 * The social distribution engine (social-blast-worker/, issues #281, #282,
 * #284). Offline: every platform is a fake. Runbook: scripts/social-blast.md.
 *
 * ─── WHAT THIS IS GUARDING ──────────────────────────────────────────────────
 *   1. NOTHING POSTS BY DEFAULT. Dry run unless LIVE_PLATFORMS names the
 *      platform, and live posts use owner-approved templates only.
 *   2. ONE STORY, ONE POST PER PLATFORM. A re-run never reposts; a failure
 *      that might have posted is never retried; the first run announces
 *      nothing (it would blast the back catalogue).
 *   3. A failure on one platform never blocks the others.
 *   4. The copy engine never guesses: a missing variable blocks the template,
 *      rotation never repeats the last variant on a platform, one story gets
 *      different variants on different platforms.
 *   5. Platform limits and wire formats (Bluesky graphemes and byte-offset
 *      facets, X's 23-character links, Threads' link card).
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import {
  pickVariant, renderTemplate, validateTemplates, contentTypeOf, platformLength, graphemeLength,
  PLATFORM_LIMITS, ALL_PLATFORMS, trackedLink, titleHashtag, withHashtag, HASHTAG_PLATFORMS,
  LIVE_PLATFORMS, DRAFT_PLATFORMS, PARKED_PLATFORMS, SAME_TEXT_AS, sharedVariant, threadsTopic,
} from '../social-blast-worker/copy-engine.mjs';
import { runBlast, runAndReport, validateFeed, livePlatforms, MAX_ATTEMPTS, requeueForLive, checkLetterboxd } from '../social-blast-worker/blast.mjs';
import { blueskyFacets, postBluesky, postThreads, postFacebook, postInstagram, postBuffer, postX, postSubstack, postLinkedin, postTiktok, PostError, scrub, instagramPicture } from '../social-blast-worker/platforms.mjs';
import { signAutomationRequest } from '../src/lib/automation-auth.mjs';
import { handleAutomationRequest } from '../src/lib/automation-gateway.ts';
import { buildReport } from '../social-blast-worker/report.mjs';

const TEMPLATES = JSON.parse(readFileSync(new URL('../social-blast-worker/templates.json', import.meta.url), 'utf8'));
const NOW = Date.parse('2026-10-31T12:00:00Z');

const item = (over = {}) => ({
  guid: 'https://beunconventionalhq.com/intel/a-story',
  kind: 'article',
  title: 'A Story',
  link: 'https://beunconventionalhq.com/intel/a-story',
  summary: 'The standfirst, which says what the piece is about.',
  pubDate: '2026-10-31T10:00:00.000Z',
  categories: ['Review', 'TV'],
  imageUrl: 'https://beunconventionalhq.com/dispatch/images/abc.jpg',
  ...over,
});

/** templates.json with every template approved, for the live-path tests. */
const approved = () => {
  const doc = structuredClone(TEMPLATES);
  for (const list of Object.values(doc.templates)) for (const t of list) t.approved = true;
  return doc;
};

const memoryStore = () => {
  const map = new Map();
  return {
    map,
    get: async (k) => structuredClone(map.get(k)),
    put: async (k, v) => { map.set(k, structuredClone(v)); },
    delete: async (k) => { map.delete(k); },
  };
};

const SECRETS = {
  BLUESKY_IDENTIFIER: 'hq.example', BLUESKY_APP_PASSWORD: 'app-pass-123456',
  THREADS_USER_ID: '42', THREADS_ACCESS_TOKEN: 'threads-token-abcdef',
  FB_PAGE_ID: '99', FB_PAGE_ACCESS_TOKEN: 'fb-token-abcdef',
  IG_USER_ID: '77', IG_ACCESS_TOKEN: 'ig-token-abcdef',
  BUFFER_API_KEY: 'buffer-key-abcdef', BUFFER_X_CHANNEL_ID: 'chan-x', BUFFER_SUBSTACK_CHANNEL_ID: 'chan-substack',
  BUFFER_LINKEDIN_CHANNEL_ID: 'chan-linkedin',
  BUFFER_TIKTOK_CHANNEL_ID: 'chan-tiktok',
};

/** Fake publishers that record every call. `fail` maps platform -> error to throw. */
function fakePublishers(fail = {}) {
  const calls = [];
  const make = (platform) => async ({ item: story, text }) => {
    calls.push({ platform, guid: story.guid, link: story.link, text });
    if (fail[platform]) throw fail[platform]();
    return { id: `${platform}-1`, url: `https://${platform}.example/post/1` };
  };
  return { calls, publishers: Object.fromEntries(['bluesky', 'threads', 'facebook', 'instagram', 'x', 'substack', 'linkedin', 'tiktok'].map((p) => [p, make(p)])) };
}

async function seededStore(items = []) {
  const store = memoryStore();
  await store.put('seeded', { at: NOW, count: items.length });
  return store;
}

function deps({ store, items, env = {}, templates = TEMPLATES, publishers, now = NOW }) {
  return {
    store, env, templates, publishers, now: () => now,
    fetchFeed: async () => ({ version: 1, items }),
    fetchImpl: async () => { throw new Error('no network in tests'); },
    getImage: async () => null,
    threadsToken: async () => 'threads-token-abcdef',
    blueskySession: async () => ({ service: 'https://bsky.test', accessJwt: 'jwt', did: 'did:plc:abc' }),
  };
}

// ─── templates.json ──────────────────────────────────────────────────────

test('templates.json is valid and has enough approved templates per content type (#281)', () => {
  validateTemplates(TEMPLATES);
  for (const [type, list] of Object.entries(TEMPLATES.templates)) {
    /* The owner's set (2026-12-22): fewer, in his own words. Six platforms
       post a story, and two must fit a story that has no summary. */
    const general = list.filter((t) => !t.platforms && !t.retired && !t.paused && t.approved);
    assert.ok(general.length >= 6, `${type} has ${general.length}`);
    assert.ok(general.filter((t) => !t.text.includes('{{summary}}')).length >= 2, `${type}: too few without a summary`);
    const youtube = list.filter((t) => t.platforms?.includes('youtube') && !t.retired && !t.paused && t.approved);
    assert.ok(youtube.some((t) => !t.text.includes('{{summary}}')), `${type}: no YouTube text for a story with no summary`);
  }
});

test('only the owner approves templates: each approved one carries the date he ticked it', () => {
  // Approval is the owner's, per template (CLAUDE.md). He ticks templates on
  // the picking page and each one he ticked is installed with approvedOn.
  // An approved template without that date is a blanket approval nobody made.
  for (const list of Object.values(TEMPLATES.templates)) {
    for (const t of list) {
      if (t.approved !== true) continue;
      assert.match(t.approvedOn ?? '', /^\d{4}-\d{2}-\d{2}$/, `${t.id} is approved with no approvedOn date`);
      assert.notEqual(t.retired, true, `${t.id} is both retired and approved`);
    }
  }
});

test('a paused template keeps its approval but is never picked, and every type still posts everywhere', () => {
  const story = (type) => ({
    kind: type === 'video' ? 'video' : 'article', title: 'A Story | Its Second Line', summary: 'One plain sentence about it.',
    link: 'https://beunconventionalhq.com/intel/a-story',
    categories: { review: ['Review', 'Film'], analysis: ['Analysis', 'TV'], news: ['News', 'Games'], event: ['News', 'Events'], video: ['Video', 'Film'], story: ['Editorial', 'Film'] }[type],
  });
  for (const [type, list] of Object.entries(TEMPLATES.templates)) {
    for (const t of list.filter((x) => 'paused' in x)) assert.match(t.paused, /^\d{4}-\d{2}-\d{2}$/, t.id);
    for (const platform of ['bluesky', 'threads', 'facebook', 'instagram', 'x', 'substack']) {
      // A full lap of the rotation: every pick posts, none is paused, none repeats back to back.
      let lastUsed = null;
      for (let i = 0; i <= list.length; i++) {
        const pick = pickVariant(TEMPLATES, story(type), platform, { lastUsed, live: true });
        assert.equal(pick.type, type);
        assert.ok(pick.text, `${type} on ${platform}: ${pick.blocked}`);
        assert.ok(!pick.template.paused, `${pick.template.id} is paused`);
        assert.notEqual(pick.template.id, lastUsed);
        lastUsed = pick.template.id;
      }
    }
  }
  const only = { ...TEMPLATES, templates: { ...TEMPLATES.templates, review: [{ id: 'r', approved: true, approvedOn: '2026-12-22', paused: '2026-12-22', text: '{{title}}' }] } };
  assert.ok(pickVariant(only, story('review'), 'threads', { live: true }).blocked);
});

test('no em dash in any template (house style for visitor copy)', () => {
  for (const list of Object.values(TEMPLATES.templates)) {
    for (const t of list) assert.ok(!t.text.includes('—'), t.id);
  }
});

test('validation lists bad variables, platforms, duplicate ids and dangling maps', () => {
  const bad = {
    fallbackType: 'story', typeMap: { Review: 'nope' },
    templates: { story: [{ id: 'a', text: '{{titel}}' }, { id: 'a', text: 'x', platforms: ['myspace'] }] },
  };
  assert.throws(() => validateTemplates(bad), (e) =>
    /\{\{titel\}\}/.test(e.message) && /duplicate/.test(e.message) && /myspace/.test(e.message) && /"nope"/.test(e.message));
});

// ─── copy engine ─────────────────────────────────────────────────────────

test('content type: video is always video, Events section is event coverage, else by type', () => {
  assert.equal(contentTypeOf(item(), TEMPLATES), 'review');
  assert.equal(contentTypeOf(item({ categories: ['Editorial', 'Film'] }), TEMPLATES), 'story', 'an editorial never goes out in news wording');
  assert.equal(contentTypeOf(item({ categories: ['Story', 'Film'] }), TEMPLATES), 'story');
  assert.equal(contentTypeOf(item({ categories: ['Review', 'Events'] }), TEMPLATES), 'event');
  assert.equal(contentTypeOf(item({ kind: 'video', categories: ['Video', 'Events'] }), TEMPLATES), 'video');
  assert.equal(contentTypeOf(item({ categories: ['Mystery'] }), TEMPLATES), 'story');
});

test('a missing variable makes a template ineligible, never guessed', () => {
  const vars = { title: 'T', url: 'https://x.test/a' };
  assert.equal(renderTemplate({ id: 't', text: '{{title}}: {{section}}' }, vars, 'bluesky'), null);
  assert.equal(renderTemplate({ id: 't', text: 'New: {{title}}' }, vars, 'bluesky'), 'New: T');
  // With only templates that need a section, a story with none is BLOCKED.
  const doc = { fallbackType: 'story', templates: { story: [{ id: 's1', text: '{{section}}: {{title}}' }] } };
  const pick = pickVariant(doc, item({ categories: ['Story'] }), 'bluesky');
  assert.match(pick.blocked, /no section/);
});

test('card platforms leave the link to the card; X and YouTube drafts get it appended', () => {
  const vars = { title: 'T', url: 'https://x.test/a' };
  const t = { id: 't', text: 'New: {{title}}' };
  assert.equal(renderTemplate(t, vars, 'threads'), 'New: T');
  assert.equal(renderTemplate(t, vars, 'x'), 'New: T\n\nhttps://x.test/a');
  assert.equal(renderTemplate({ id: 'u', text: '{{title}} {{url}}' }, vars, 'x'), 'T https://x.test/a');
});

test('rotation: never the same variant twice in a row on one platform', () => {
  let last = null;
  for (let run = 0; run < 25; run++) {
    const pick = pickVariant(TEMPLATES, item({ title: `Story ${run}` }), 'threads', { lastUsed: last });
    assert.notEqual(pick.template.id, last);
    last = pick.template.id;
  }
});

test('one story gets a different variant on each platform', () => {
  const used = new Set();
  for (const platform of ALL_PLATFORMS) {
    const pick = pickVariant(TEMPLATES, item(), platform, { usedNow: used });
    assert.ok(!used.has(pick.template.id), `${platform} reused ${pick.template.id}`);
    used.add(pick.template.id);
  }
});

test('a platform with templates of its own uses only those (YouTube question variants)', () => {
  const pick = pickVariant(TEMPLATES, item({ kind: 'video', categories: ['Video', 'Film'] }), 'youtube');
  assert.ok(pick.template.platforms?.includes('youtube'), `${pick.template.id} is not a YouTube template`);
  const x = pickVariant(TEMPLATES, item({ kind: 'video', categories: ['Video', 'Film'] }), 'x');
  assert.equal(x.template.platforms, undefined);
});

test('YouTube: a story with no summary still gets text, whichever template was used last', () => {
  const categories = { review: ['Review', 'Film'], analysis: ['Analysis', 'TV'], news: ['News', 'Games'], event: ['News', 'Events'], video: ['Video', 'Film'], story: ['Editorial', 'Film'] };
  for (const [type, list] of Object.entries(TEMPLATES.templates)) {
    const story = item({ kind: type === 'video' ? 'video' : 'article', categories: categories[type], summary: '' });
    for (const last of [null, ...list.filter((t) => t.platforms).map((t) => t.id)]) {
      const pick = pickVariant(TEMPLATES, story, 'youtube', { lastUsed: last });
      assert.equal(pick.type, type);
      assert.ok(pick.text, `${type} after ${last}: ${pick.blocked}`);
      assert.ok(!pick.text.includes('{{'));
      assert.equal(pick.text.split(story.link).length, 2, 'one link');
    }
  }
});

test('live picks use approved templates only, and block when none are', () => {
  const doc = structuredClone(TEMPLATES);
  for (const list of Object.values(doc.templates)) for (const t of list) t.approved = false;
  assert.match(pickVariant(doc, item(), 'bluesky', { live: true }).blocked, /no approved "review" template/);
  const one = doc.templates.review.find((t) => !t.retired && !t.paused && !t.platforms);
  one.approved = true;
  assert.equal(pickVariant(doc, item(), 'bluesky', { live: true }).template.id, one.id);
});

test('lengths: Bluesky counts graphemes, X weighs a link as 23', () => {
  assert.equal(graphemeLength('👩‍👩‍👧‍👦 ok'), 4);
  assert.equal(platformLength('x', `hi https://example.com/${'a'.repeat(200)}`), 3 + 23);
});

test('a long summary is trimmed to fit, at a word, with an ellipsis', () => {
  const long = 'word '.repeat(200).trim();
  const vars = { title: 'T', url: 'https://x.test/a', summary: long };
  const text = renderTemplate({ id: 't', text: '{{title}}\n\n{{summary}}' }, vars, 'bluesky');
  assert.ok(graphemeLength(text) <= PLATFORM_LIMITS.bluesky);
  assert.match(text, /word…$/);
  // A title too long for the platform is never cut: the template is skipped.
  assert.equal(renderTemplate({ id: 't', text: '{{title}}' }, { ...vars, title: 'T'.repeat(400) }, 'bluesky'), null);
});

// ─── the run ─────────────────────────────────────────────────────────────

test('the first run records the feed and announces NOTHING', async () => {
  const store = memoryStore();
  const { calls, publishers } = fakePublishers();
  const result = await runBlast(deps({ store, items: [item(), item({ guid: 'g2', title: 'B' })], env: { ...SECRETS, LIVE_PLATFORMS: 'bluesky,threads,facebook' }, templates: approved(), publishers }));
  assert.equal(result.action, 'seeded');
  assert.equal(calls.length, 0);
  // ...and the next run finds nothing new.
  const again = await runBlast(deps({ store, items: [item(), item({ guid: 'g2', title: 'B' })], env: { ...SECRETS, LIVE_PLATFORMS: 'bluesky' }, templates: approved(), publishers }));
  assert.equal(again.action, 'nothing-new');
  assert.equal(calls.length, 0);
});

test('dry run by default: previews for live platforms, drafts for X and YouTube, no publisher called', async () => {
  const store = await seededStore();
  const { calls, publishers } = fakePublishers();
  const result = await runBlast(deps({ store, items: [item()], env: SECRETS, publishers }));
  assert.equal(calls.length, 0);
  const r = result.entries[0].results;
  for (const p of ['bluesky', 'threads', 'facebook', 'instagram']) assert.equal(r[p].status, 'previewed', p);
  for (const p of ['x', 'substack', 'linkedin', 'youtube']) assert.equal(r[p].status, 'drafted', p);
  // A preview is final: a later live switch does not post this old story.
  const live = await runBlast(deps({ store, items: [item()], env: { ...SECRETS, LIVE_PLATFORMS: 'bluesky' }, templates: approved(), publishers }));
  assert.equal(live.action, 'nothing-new');
  assert.equal(calls.length, 0);
});

test('live: one post per live platform, and a re-run posts nothing again', async () => {
  const store = await seededStore();
  const { calls, publishers } = fakePublishers();
  const env = { ...SECRETS, LIVE_PLATFORMS: 'bluesky,threads,facebook' };
  const result = await runBlast(deps({ store, items: [item()], env, templates: approved(), publishers }));
  assert.deepEqual(calls.map((c) => c.platform), ['bluesky', 'threads', 'facebook']);
  assert.equal(result.entries[0].results.threads.url, 'https://threads.example/post/1');
  assert.equal(new Set(calls.map((c) => c.text)).size, 3, 'three platforms, three different variants');
  await runBlast(deps({ store, items: [item()], env, templates: approved(), publishers }));
  assert.equal(calls.length, 3);
});

test('LIVE_PLATFORMS switches on only the platforms it names', async () => {
  const store = await seededStore();
  const { calls, publishers } = fakePublishers();
  const result = await runBlast(deps({ store, items: [item()], env: { ...SECRETS, LIVE_PLATFORMS: ' Bluesky , myspace' }, templates: approved(), publishers }));
  assert.deepEqual(calls.map((c) => c.platform), ['bluesky']);
  assert.equal(result.entries[0].results.threads.status, 'previewed');
  // YouTube Community has no posting API, so it can never be live.
  assert.deepEqual([...livePlatforms({ LIVE_PLATFORMS: 'x,youtube,facebook,instagram,substack' })], ['x', 'facebook', 'instagram', 'substack']);
});

test('Instagram, X and Substack go live like the others; the link is in the text on all three', async () => {
  const store = await seededStore();
  const { calls, publishers } = fakePublishers();
  const env = { ...SECRETS, LIVE_PLATFORMS: 'instagram,x,substack' };
  const result = await runBlast(deps({ store, items: [item()], env, templates: approved(), publishers }));
  assert.deepEqual(calls.map((c) => c.platform), ['instagram', 'x', 'substack']);
  for (const c of calls) assert.ok(c.text.includes(item().link), `${c.platform} text carries the link`);
  // Substack keeps its link card (Buffer's linkAttachment) AND has the link in
  // its text (owner, 2026-12: a Note with no link in it was reported).
  const vars = { title: 'T', url: 'https://x.test/a' };
  assert.equal(renderTemplate({ id: 't', text: 'New: {{title}}' }, vars, 'substack'), 'New: T\n\nhttps://x.test/a');
  assert.equal(renderTemplate({ id: 't', text: 'New: {{title}} {{url}}' }, vars, 'substack'), 'New: T https://x.test/a', 'never twice');
  assert.equal(renderTemplate({ id: 't', text: 'New: {{title}}' }, vars, 'instagram'), 'New: T\n\nhttps://x.test/a');
  const r = result.entries[0].results;
  assert.equal(r.youtube.status, 'drafted');
  assert.equal(r.bluesky.status, 'previewed');
});

test('a platform added later never reaches back to stories seen before it existed', async () => {
  const store = await seededStore();
  // A record written before `planned` existed: the original five, all settled.
  await store.put(`item:${item().guid}`, {
    guid: item().guid, platforms: {
      bluesky: { status: 'posted' }, threads: { status: 'previewed' }, facebook: { status: 'previewed' },
      x: { status: 'drafted' }, youtube: { status: 'drafted' },
    },
  });
  const { calls, publishers } = fakePublishers();
  const result = await runBlast(deps({ store, items: [item()], env: { ...SECRETS, LIVE_PLATFORMS: 'instagram,substack' }, templates: approved(), publishers }));
  assert.equal(result.action, 'nothing-new');
  assert.equal(calls.length, 0);
  // A new story plans every platform the engine knows today.
  const fresh = await runBlast(deps({ store, items: [item(), item({ guid: 'g2', title: 'B' })], env: SECRETS, publishers }));
  assert.deepEqual(Object.keys(fresh.entries[0].results), ALL_PLATFORMS);
});

test('a failure on one platform leaves the others posted, and retries with the same text', async () => {
  const store = await seededStore();
  const env = { ...SECRETS, LIVE_PLATFORMS: 'bluesky,threads,facebook' };
  const failing = fakePublishers({ threads: () => new PostError('Threads container: HTTP 500 oops', { status: 500 }) });
  const first = await runBlast(deps({ store, items: [item()], env, templates: approved(), publishers: failing.publishers }));
  const r = first.entries[0].results;
  assert.equal(r.bluesky.status, 'posted');
  assert.equal(r.facebook.status, 'posted');
  assert.equal(r.threads.status, 'failed');
  assert.equal(first.problems, 1);
  const failedText = failing.calls.find((c) => c.platform === 'threads').text;

  const healthy = fakePublishers();
  const second = await runBlast(deps({ store, items: [item()], env, templates: approved(), publishers: healthy.publishers }));
  assert.deepEqual(healthy.calls.map((c) => c.platform), ['threads'], 'only the failed platform is retried');
  assert.equal(healthy.calls[0].text, failedText);
  assert.equal(second.entries[0].results.threads.status, 'posted');
});

test(`retries stop after ${MAX_ATTEMPTS} attempts`, async () => {
  const store = await seededStore();
  const env = { ...SECRETS, LIVE_PLATFORMS: 'facebook' };
  const failing = fakePublishers({ facebook: () => new PostError('HTTP 400', { status: 400 }) });
  let last;
  for (let i = 0; i < MAX_ATTEMPTS + 2; i++) last = await runBlast(deps({ store, items: [item()], env, templates: approved(), publishers: failing.publishers }));
  assert.equal(failing.calls.length, MAX_ATTEMPTS);
  assert.equal(last.action, 'nothing-new');
  const record = await store.get(`item:${item().guid}`);
  assert.equal(record.platforms.facebook.status, 'failed-final');
});

test('a failure that MIGHT have posted is reported unknown and never retried', async () => {
  const store = await seededStore();
  const env = { ...SECRETS, LIVE_PLATFORMS: 'facebook' };
  const failing = fakePublishers({ facebook: () => new PostError('Facebook post: timed out', { maybePosted: true }) });
  const first = await runBlast(deps({ store, items: [item()], env, templates: approved(), publishers: failing.publishers }));
  assert.equal(first.entries[0].results.facebook.status, 'unknown');
  await runBlast(deps({ store, items: [item()], env, templates: approved(), publishers: failing.publishers }));
  assert.equal(failing.calls.length, 1);
});

test('an in-flight mark left by a dead run becomes unknown, not a second post', async () => {
  const store = await seededStore();
  await store.put(`item:${item().guid}`, {
    guid: item().guid, platforms: {
      bluesky: { status: 'in-flight', attempts: 1, text: 't', templateId: 'review-01' },
      threads: { status: 'posted' }, facebook: { status: 'posted' }, x: { status: 'drafted' }, youtube: { status: 'drafted' },
    },
  });
  const { calls, publishers } = fakePublishers();
  const result = await runBlast(deps({ store, items: [item()], env: { ...SECRETS, LIVE_PLATFORMS: 'bluesky' }, templates: approved(), publishers }));
  assert.equal(calls.length, 0);
  assert.equal(result.entries[0].results.bluesky.status, 'unknown');
});

test('a live platform with missing credentials is reported, never attempted', async () => {
  const store = await seededStore();
  const { calls, publishers } = fakePublishers();
  const env = { LIVE_PLATFORMS: 'threads' };
  const result = await runBlast(deps({ store, items: [item()], env, templates: approved(), publishers }));
  assert.equal(calls.length, 0);
  assert.match(result.entries[0].results.threads.reason, /THREADS_USER_ID, THREADS_ACCESS_TOKEN/);
});

test('a new story older than MAX_AGE_HOURS is skipped and reported, not posted', async () => {
  const store = await seededStore();
  const { calls, publishers } = fakePublishers();
  const old = item({ pubDate: '2026-10-20T00:00:00Z' });
  const result = await runBlast(deps({ store, items: [old], env: { ...SECRETS, LIVE_PLATFORMS: 'bluesky' }, templates: approved(), publishers }));
  assert.equal(calls.length, 0);
  assert.match(result.entries[0].skipped, /72 hours/);
});

test('MAX_ITEMS_PER_RUN caps a run, oldest first; the rest wait for the next run', async () => {
  const store = await seededStore();
  const { publishers } = fakePublishers();
  const items = [3, 1, 2].map((n) => item({ guid: `g${n}`, title: `S${n}`, pubDate: `2026-10-31T0${n}:00:00Z` }));
  const first = await runBlast(deps({ store, items, env: { MAX_ITEMS_PER_RUN: '2' }, publishers }));
  assert.deepEqual(first.entries.map((e) => e.item.guid), ['g1', 'g2']);
  const second = await runBlast(deps({ store, items, env: { MAX_ITEMS_PER_RUN: '2' }, publishers }));
  assert.deepEqual(second.entries.map((e) => e.item.guid), ['g3']);
});

test('inspect mode saves nothing and posts nothing', async () => {
  const store = await seededStore();
  const { calls, publishers } = fakePublishers();
  const before = [...store.map.keys()];
  const result = await runAndReport({ ...deps({ store, items: [item()], env: { ...SECRETS, LIVE_PLATFORMS: 'bluesky' }, templates: approved(), publishers }), inspect: true, send: async () => { throw new Error('must not send'); } });
  assert.equal(calls.length, 0);
  assert.deepEqual([...store.map.keys()], before);
  assert.match(result.report.text, /Inspection only/);
});

test('an unsent report waits in the outbox and goes out on the next run', async () => {
  const store = await seededStore();
  const { publishers } = fakePublishers();
  const sent = [];
  const base = deps({ store, items: [item()], env: { BRAND_NAME: 'HQ' }, publishers });
  const first = await runAndReport({ ...base, send: async () => { throw new Error('Resend is down'); } });
  assert.match(first.reportError, /Resend is down/);
  assert.equal((await store.get('outbox')).length, 1);
  await runAndReport({ ...base, send: async (r) => { sent.push(r); } });
  assert.equal(sent.length, 1);
  assert.match(sent[0].subject, /HQ social: 1 story \(dry run\)/);
  assert.deepEqual(await store.get('outbox'), []);
});

test('a malformed feed stops the run before anything is decided', async () => {
  assert.throws(() => validateFeed({ items: [{ guid: 'g', title: 'T', link: 'not a url', pubDate: '2026-10-31' }] }), /incomplete item/);
  assert.throws(() => validateFeed({}), /no items/);
});

// ─── report ──────────────────────────────────────────────────────────────

test('the report carries each draft with a one-tap X composer link', () => {
  const report = buildReport([{ item: item(), type: 'review', results: {
    x: { status: 'drafted', templateId: 'review-01', text: 'New review: A Story\n\nhttps://beunconventionalhq.com/intel/a-story' },
    threads: { status: 'failed', error: 'HTTP 500', templateId: 'review-02', text: 't' },
  } }], { BRAND_NAME: 'HQ', LIVE_PLATFORMS: 'threads' });
  assert.match(report.subject, /^HQ social: 1 story, 1 needs attention$/);
  assert.match(report.html, /https:\/\/x\.com\/intent\/post\?text=New%20review%3A%20A%20Story/);
  assert.doesNotMatch(report.html, /—/);
});

test('a post sent through Buffer says so and links to Buffer, not a post', () => {
  const report = buildReport([{ item: item(), type: 'review', results: {
    substack: { status: 'posted', via: 'buffer', url: 'https://publish.buffer.com', templateId: 'review-03', text: 't' },
  } }], { BRAND_NAME: 'HQ', LIVE_PLATFORMS: 'substack' });
  assert.match(report.html, /Substack Notes<\/strong>: Sent to Buffer, which posts it now/);
  assert.match(report.html, />Open Buffer</);
});

// ─── platform wire formats ───────────────────────────────────────────────

/** A fetch that answers each call from `answers` in order and records the requests. */
function scriptedFetch(answers) {
  const requests = [];
  const fetchImpl = async (url, init = {}) => {
    requests.push({ url: String(url), init });
    const answer = answers.shift() ?? { status: 500, body: {} };
    return new Response(JSON.stringify(answer.body ?? {}), { status: answer.status ?? 200 });
  };
  return { requests, fetchImpl };
}

test('Bluesky facets use UTF-8 byte offsets (emoji before the link)', () => {
  const text = '🎬 New: https://hq.test/a #Marvel';
  const [link, tag] = blueskyFacets(text);
  const bytes = new TextEncoder().encode(text);
  const slice = (f) => new TextDecoder().decode(bytes.slice(f.index.byteStart, f.index.byteEnd));
  assert.equal(slice(link), 'https://hq.test/a');
  assert.equal(link.features[0].uri, 'https://hq.test/a');
  assert.equal(slice(tag), '#Marvel');
  assert.equal(tag.features[0].tag, 'Marvel');
});

test('Bluesky: uploads the dispatch image as the link card thumbnail, then creates the post', async () => {
  const { requests, fetchImpl } = scriptedFetch([
    { body: { blob: { $type: 'blob', ref: { $link: 'bafy' }, mimeType: 'image/jpeg', size: 3 } } },
    { body: { uri: 'at://did:plc:abc/app.bsky.feed.post/3kxyz', cid: 'c' } },
  ]);
  const session = { service: 'https://bsky.social', accessJwt: 'jwt', did: 'did:plc:abc' };
  const posted = await postBluesky({
    item: item(), text: 'New review: A Story', env: SECRETS, fetchImpl, session,
    getImage: async () => ({ bytes: new Uint8Array([1, 2, 3]).buffer, type: 'image/jpeg' }),
  });
  assert.equal(posted.url, 'https://bsky.app/profile/did:plc:abc/post/3kxyz');
  assert.match(requests[0].url, /uploadBlob$/);
  const record = JSON.parse(requests[1].init.body).record;
  assert.equal(record.embed.external.uri, item().link);
  assert.equal(record.embed.external.thumb.ref.$link, 'bafy');
});

test('Threads: a TEXT container with the link as its card, then publish', async () => {
  const { requests, fetchImpl } = scriptedFetch([
    { body: { id: 'c1' } }, { body: { status: 'FINISHED' } }, { body: { id: 'm1' } }, { body: { permalink: 'https://www.threads.net/@hq/post/x' } },
  ]);
  const posted = await postThreads({ item: item(), text: 'New review: A Story', env: SECRETS, fetchImpl, token: 'threads-token-abcdef', sleep: async () => {} });
  assert.equal(posted.url, 'https://www.threads.net/@hq/post/x');
  const create = new URLSearchParams(requests[0].init.body);
  assert.equal(create.get('media_type'), 'TEXT');
  assert.equal(create.get('link_attachment'), item().link);
  assert.equal(create.get('topic_tag'), null, 'no work title, no topic');
  assert.match(requests[2].url, /\/42\/threads_publish$/);
  assert.equal(new URLSearchParams(requests[2].init.body).get('creation_id'), 'c1');
});

test('Threads: a publish that never answers might have posted', async () => {
  let n = 0;
  const fetchImpl = async () => {
    n++;
    if (n === 1) return Response.json({ id: 'c1' });
    if (n === 2) return Response.json({ status: 'FINISHED' });
    throw new Error('network down');
  };
  await assert.rejects(postThreads({ item: item(), text: 't', env: SECRETS, fetchImpl, sleep: async () => {} }), (e) => e.maybePosted === true);
});

test('Facebook: POST /{page}/feed with message and link; errors carry no token', async () => {
  const { requests, fetchImpl } = scriptedFetch([{ body: { id: '99_123' } }]);
  const posted = await postFacebook({ item: item(), text: 'Hello', env: SECRETS, fetchImpl });
  assert.equal(posted.url, 'https://www.facebook.com/99_123');
  assert.match(requests[0].url, /graph\.facebook\.com\/v\d+\.0\/99\/feed$/);
  assert.equal(new URLSearchParams(requests[0].init.body).get('link'), item().link);

  const echo = scriptedFetch([{ status: 400, body: { error: { message: 'bad token fb-token-abcdef' } } }]);
  await assert.rejects(postFacebook({ item: item(), text: 'x', env: SECRETS, fetchImpl: echo.fetchImpl }), (e) =>
    !e.message.includes('fb-token-abcdef') && e.message.includes('[redacted]') && e.maybePosted === false);
});

test('scrub removes every configured secret', () => {
  assert.equal(scrub('a app-pass-123456 b threads-token-abcdef', SECRETS), 'a [redacted] b [redacted]');
});

// ─── scripts/social-templates.mjs (review and approve without editing JSON) ─

test('approving rewrites templates.json in its own layout, nothing else changes', async () => {
  const { serializeTemplates, setApproved, TEMPLATES_PATH } = await import('./social-templates.mjs');
  const raw = readFileSync(TEMPLATES_PATH, 'utf8');
  assert.equal(serializeTemplates(JSON.parse(raw)), raw, 'round trip is byte-identical');
  const doc = JSON.parse(raw);
  assert.deepEqual(setApproved(doc, { ids: ['review-01', 'news-03'] }), ['review-01', 'news-03']);
  assert.equal(doc.templates.review[0].approved, true);
  const draftVideos = doc.templates.video.filter((t) => t.approved !== true).length;
  assert.equal(setApproved(doc, { type: 'video' }).length, draftVideos, 'returns only the ids it changed');
  assert.ok(doc.templates.video.every((t) => t.approved === true));
  assert.deepEqual(setApproved(doc, { ids: ['review-01'], approved: false }), ['review-01']);
  assert.throws(() => setApproved(doc, { ids: ['nope-99'] }), /No template with id nope-99/);
  validateTemplates(JSON.parse(serializeTemplates(doc)));
});

test('Instagram: image container, wait until FINISHED, publish, then the permalink', async () => {
  const { requests, fetchImpl } = scriptedFetch([
    { body: { id: 'c1' } }, { body: { status_code: 'IN_PROGRESS' } }, { body: { status_code: 'FINISHED' } },
    { body: { id: 'm1' } }, { body: { permalink: 'https://www.instagram.com/p/abc/' } },
  ]);
  const posted = await postInstagram({ item: item(), text: 'Caption https://hq.test/a', env: SECRETS, fetchImpl, sleep: async () => {} });
  assert.deepEqual(posted, { id: 'm1', url: 'https://www.instagram.com/p/abc/' });
  assert.match(requests[0].url, /^https:\/\/graph\.facebook\.com\/v\d+\.0\/77\/media$/);
  const body = new URLSearchParams(requests[0].init.body);
  assert.equal(body.get('image_url'), item().imageUrl);
  assert.equal(body.get('caption'), 'Caption https://hq.test/a');
  assert.match(requests[3].url, /\/77\/media_publish$/);
  assert.equal(new URLSearchParams(requests[3].init.body).get('creation_id'), 'c1');

  await assert.rejects(postInstagram({ item: item({ imageUrl: '' }), text: 't', env: SECRETS, fetchImpl }), /no image/);
  const broken = scriptedFetch([{ body: { id: 'c2' } }, { body: { status_code: 'ERROR' } }]);
  await assert.rejects(postInstagram({ item: item(), text: 't', env: SECRETS, fetchImpl: broken.fetchImpl }), (e) => /ERROR/.test(e.message) && !e.maybePosted);
});

test('Instagram posts the branded 4:5 card when the feed has one, else the plain picture', async () => {
  const card = 'https://hq.test/dispatch/instagram/abc.jpg';
  assert.equal(instagramPicture(item({ instagramImageUrl: card })), card);
  assert.equal(instagramPicture(item({ instagramImageUrl: null })), item().imageUrl, 'no current card: the plain picture');
  assert.equal(instagramPicture(item({ instagramImageUrl: 'http://hq.test/x.jpg' })), item().imageUrl, 'never a non-https card');
  assert.equal(instagramPicture(item({ instagramImageUrl: null, imageUrl: '' })), null);

  const { requests, fetchImpl } = scriptedFetch([
    { body: { id: 'c1' } }, { body: { status_code: 'FINISHED' } }, { body: { id: 'm1' } }, { body: { permalink: 'https://www.instagram.com/p/x/' } },
  ]);
  await postInstagram({ item: item({ instagramImageUrl: card }), text: 't', env: SECRETS, fetchImpl, sleep: async () => {} });
  assert.equal(new URLSearchParams(requests[0].init.body).get('image_url'), card);
});

test('report: Instagram shows the picture it posts, the card when there is one', async () => {
  const card = 'https://beunconventionalhq.com/dispatch/instagram/abc.jpg';
  const store = await seededStore();
  const { publishers } = fakePublishers();
  const env = { ...SECRETS, SITE_URL: 'https://beunconventionalhq.com', LIVE_PLATFORMS: '' };
  const result = await runBlast(deps({ store, items: [item({ instagramImageUrl: card })], env, templates: approved(), publishers }));
  assert.equal(result.entries[0].results.instagram.picture, card);
  const report = buildReport(result.entries, env);
  assert.ok(report.html.includes(`<img src="${card}"`), 'the card is shown in the email');
  assert.match(report.text, /Picture: https:\/\/beunconventionalhq\.com\/dispatch\/instagram\/abc\.jpg/);
});

test('Buffer: one createPost, shared now, refusals read from the 200 body', async () => {
  const ok = scriptedFetch([{ body: { data: { createPost: { __typename: 'PostActionSuccess', post: { id: 'b1' } } } } }]);
  const text = 'Line one "quoted"\nhttps://hq.test/a';
  const posted = await postBuffer({ text, env: SECRETS, fetchImpl: ok.fetchImpl, channelId: 'chan-x', label: 'X via Buffer' });
  assert.equal(posted.id, 'b1');
  assert.equal(posted.via, 'buffer');
  const sent = ok.requests[0];
  assert.equal(sent.url, 'https://api.buffer.com');
  assert.equal(sent.init.headers.Authorization, 'Bearer buffer-key-abcdef');
  const { query, variables } = JSON.parse(sent.init.body);
  assert.match(query, /^mutation CreatePost\(\$input: CreatePostInput!\) \{ createPost\(input: \$input\)/);
  assert.match(query, /\.\.\. on MutationError \{ message \}/);
  // Variables, not text spliced into the query: no escaping to get wrong.
  assert.deepEqual(variables, { input: { text, channelId: 'chan-x', schedulingType: 'automatic', mode: 'shareNow', assets: [] } });

  const refused = scriptedFetch([{ body: { data: { createPost: { __typename: 'MutationError', message: 'Channel is disconnected' } } } }]);
  await assert.rejects(postBuffer({ text: 't', env: SECRETS, fetchImpl: refused.fetchImpl, channelId: 'c', label: 'X via Buffer' }),
    (e) => /Channel is disconnected/.test(e.message) && e.maybePosted === false);
  const down = async () => { throw new Error('socket hang up'); };
  await assert.rejects(postBuffer({ text: 't', env: SECRETS, fetchImpl: down, channelId: 'c', label: 'X via Buffer' }), (e) => e.maybePosted === true);
});

test('Buffer: X sends no metadata; a Substack Note carries the story as a link card', async () => {
  const success = { body: { data: { createPost: { __typename: 'PostActionSuccess', post: { id: 'b2' } } } } };
  const x = scriptedFetch([success]);
  await postX({ item: item(), text: 't https://hq.test/a', env: SECRETS, fetchImpl: x.fetchImpl });
  const xInput = JSON.parse(x.requests[0].init.body).variables.input;
  assert.equal(xInput.channelId, 'chan-x');
  assert.equal(xInput.metadata, undefined);

  const sub = scriptedFetch([structuredClone(success)]);
  await postSubstack({ item: item(), text: 'New review', env: SECRETS, fetchImpl: sub.fetchImpl });
  const subInput = JSON.parse(sub.requests[0].init.body).variables.input;
  assert.equal(subInput.channelId, 'chan-substack');
  assert.deepEqual(subInput.assets, [], 'a link card and a non-empty assets array are mutually exclusive');
  assert.deepEqual(subInput.metadata, { substack: { linkAttachment: { url: item().link, title: item().title, description: item().summary } } });
  const bare = scriptedFetch([structuredClone(success)]);
  await postSubstack({ item: item({ summary: '' }), text: 'New review', env: SECRETS, fetchImpl: bare.fetchImpl });
  assert.equal(JSON.parse(bare.requests[0].init.body).variables.input.metadata.substack.linkAttachment.description, undefined);
});

// ─── Link tracking, the title hashtag, LinkedIn, parked TikTok (2026-12) ──────────────────

test('UTM: site links name the platform; YouTube links and existing tags are left alone', () => {
  const site = 'https://beunconventionalhq.com';
  assert.equal(
    trackedLink('https://beunconventionalhq.com/intel/a-story', 'threads', site),
    'https://beunconventionalhq.com/intel/a-story?utm_source=threads&utm_medium=social&utm_campaign=autopost',
  );
  assert.equal(trackedLink('https://www.youtube.com/watch?v=abc', 'x', site), 'https://www.youtube.com/watch?v=abc');
  assert.match(trackedLink('https://beunconventionalhq.com/a?utm_source=newsletter', 'x', site), /utm_source=newsletter&utm_medium=social/);
  assert.equal(trackedLink('not a url', 'x', site), 'not a url');
});

test('UTM: every platform posts its own tagged link, in the card and in the text', async () => {
  const store = await seededStore();
  const { calls, publishers } = fakePublishers();
  const env = { ...SECRETS, SITE_URL: 'https://beunconventionalhq.com', LIVE_PLATFORMS: 'bluesky,threads,facebook,instagram,x,substack,linkedin' };
  await runBlast(deps({ store, items: [item()], env, templates: approved(), publishers }));
  assert.equal(calls.length, 7);
  for (const c of calls) {
    assert.equal(c.link, `${item().link}?utm_source=${c.platform}&utm_medium=social&utm_campaign=autopost`, c.platform);
    if (['instagram', 'x', 'linkedin'].includes(c.platform)) assert.ok(c.text.includes(c.link), `${c.platform} text carries the tagged link`);
  }
});

test('hashtag: one, from the work title, on Instagram only (TikTok too, once unparked); Threads gets a topic instead', async () => {
  assert.equal(titleHashtag('Coyote Vs Acme'), '#CoyoteVsAcme');
  assert.equal(titleHashtag('avengers doomsday'), '#AvengersDoomsday');
  assert.equal(titleHashtag("Ocean's Eleven"), '#OceansEleven');
  assert.equal(titleHashtag(''), null);
  assert.equal(titleHashtag(null), null);
  assert.deepEqual([...HASHTAG_PLATFORMS].sort(), ['instagram', 'tiktok']);

  const store = await seededStore();
  const { calls, publishers } = fakePublishers();
  const env = { ...SECRETS, LIVE_PLATFORMS: 'bluesky,threads,facebook,instagram,x,substack,linkedin' };
  await runBlast(deps({ store, items: [item({ workTitle: 'Godzilla Minus Zero' })], env, templates: approved(), publishers }));
  for (const c of calls) {
    const tagged = c.text.includes('#GodzillaMinusZero');
    assert.equal(tagged, HASHTAG_PLATFORMS.has(c.platform), `${c.platform}: hashtag ${tagged ? 'present' : 'absent'}`);
    if (tagged) assert.equal(c.text.match(/#\w+/g).length, 1, `${c.platform}: exactly one hashtag`);
  }
});

test('hashtag: none without a work title, and never past the limit', () => {
  assert.equal(withHashtag('Text', item(), 'instagram'), 'Text');
  assert.equal(withHashtag('Text', item({ workTitle: 'Dune' }), 'bluesky'), 'Text');
  const full = 'x'.repeat(PLATFORM_LIMITS.threads - 3);
  assert.equal(withHashtag(full, item({ workTitle: 'Dune' }), 'threads'), full, 'does not fit, left off');
});

test('LinkedIn via Buffer: a text post on its own channel, link in the text, no metadata', async () => {
  const success = { body: { data: { createPost: { __typename: 'PostActionSuccess', post: { id: 'l1' } } } } };
  const t = scriptedFetch([success]);
  const posted = await postLinkedin({ item: item(), text: 'post text https://example.com', env: SECRETS, fetchImpl: t.fetchImpl });
  assert.equal(posted.via, 'buffer');
  const input = JSON.parse(t.requests[0].init.body).variables.input;
  assert.equal(input.channelId, 'chan-linkedin');
  assert.equal(input.text, 'post text https://example.com');
  assert.deepEqual(input.assets, []);
  assert.equal(input.metadata, undefined);
});

test('a platform is off until the owner names it: a draft, never a post', async () => {
  const store = await seededStore();
  const { calls, publishers } = fakePublishers();
  const result = await runBlast(deps({ store, items: [item()], env: { ...SECRETS, LIVE_PLATFORMS: 'bluesky' }, templates: approved(), publishers }));
  assert.deepEqual(calls.map((c) => c.platform), ['bluesky']);
  assert.equal(result.entries[0].results.linkedin.status, 'drafted');
  const wrangler = readFileSync(new URL('../social-blast-worker/wrangler.jsonc', import.meta.url), 'utf8');
  /* The live list is pinned to the owner's last decision, so a change has to
     come with its test: 2026-12-09, the owner switched every platform on. */
  assert.match(wrangler, /"LIVE_PLATFORMS": "bluesky,threads,facebook,instagram,x,substack,linkedin",/, 'only the owner switches platforms on');
});

test('LinkedIn posts the Facebook text, word for word, with its own link (no templates of its own)', async () => {
  const doc = JSON.parse(readFileSync(new URL('../social-blast-worker/templates.json', import.meta.url), 'utf8'));
  for (const list of Object.values(doc.templates)) assert.ok(!list.some((t) => t.platforms?.includes('linkedin')), 'no LinkedIn templates');
  assert.equal(SAME_TEXT_AS.linkedin, 'facebook');
  assert.ok(ALL_PLATFORMS.indexOf('facebook') < ALL_PLATFORMS.indexOf('linkedin'), 'Facebook is picked first');

  const site = 'https://beunconventionalhq.com';
  for (const live of ['', 'facebook,linkedin']) {
    const store = await seededStore();
    const { calls, publishers } = fakePublishers();
    const result = await runBlast(deps({ store, items: [item()], env: { ...SECRETS, SITE_URL: site, LIVE_PLATFORMS: live }, templates: approved(), publishers }));
    const r = result.entries[0].results;
    const liLink = `${item().link}?utm_source=linkedin&utm_medium=social&utm_campaign=autopost`;
    /* Whichever template came up: one that writes the link has it swapped for
       LinkedIn's own, any other gets it added at the end. Never both. */
    const fbLink = liLink.replace('utm_source=linkedin', 'utm_source=facebook');
    const expected = r.facebook.text.includes(fbLink) ? r.facebook.text.replace(fbLink, liLink) : `${r.facebook.text}\n\n${liLink}`;
    assert.equal(r.linkedin.text, expected, `live="${live}"`);
    assert.equal(r.linkedin.text.split(liLink).length, 2, 'exactly one link');
    assert.equal(r.linkedin.templateId, r.facebook.templateId);
    assert.ok(!r.linkedin.text.includes('utm_source=facebook'));
    if (live) assert.deepEqual(calls.map((c) => c.platform), ['facebook', 'linkedin']);
    else assert.equal(r.linkedin.status, 'drafted');
  }
});

test('LinkedIn: a Facebook template that writes {{url}} gets the LinkedIn link in its place, never two links', () => {
  const doc = { fallbackType: 'story', templates: { story: [{ id: 's', approved: true, text: '{{title}} {{url}}' }] } };
  const fbLink = 'https://beunconventionalhq.com/a?utm_source=facebook';
  const liLink = 'https://beunconventionalhq.com/a?utm_source=linkedin';
  const out = sharedVariant(doc, item({ link: liLink }), 'linkedin', { text: `A Story ${fbLink}`, templateId: 's' }, { sourceLink: fbLink, live: true });
  assert.equal(out.text, `A Story ${liLink}`);
});

test('LinkedIn live is blocked when the Facebook text has no approved template, or there is none', () => {
  const doc = { fallbackType: 'story', templates: { story: [{ id: 's', approved: false, text: '{{title}}' }] } };
  assert.match(sharedVariant(doc, item(), 'linkedin', { text: 'A Story', templateId: 's' }, { live: true }).blocked, /not from an approved template/);
  assert.equal(sharedVariant(doc, item(), 'linkedin', { text: 'A Story', templateId: 's' }, { live: false }).text, `A Story\n\n${item().link}`);
  assert.match(sharedVariant(doc, item(), 'linkedin', { status: 'blocked' }, { live: true }).blocked, /facebook post has no text/);
});

test('no stray full stop after a title that already ends a sentence', () => {
  const vars = { title: 'Coyote vs. Acme | Looking Back Was It Worth The Drama?', url: 'https://x.test/a' };
  const out = renderTemplate({ id: 't', text: 'Fresh on the HQ: {{title}}. Worth it? {{url}}' }, vars, 'youtube');
  assert.equal(out, 'Fresh on the HQ: Coyote vs. Acme | Looking Back Was It Worth The Drama? Worth it? https://x.test/a');
  assert.equal(renderTemplate({ id: 't', text: '{{title}}. Next' }, { title: 'Done.', url: 'u' }, 'bluesky'), 'Done. Next');
  assert.equal(renderTemplate({ id: 't', text: '{{title}}. Next' }, { title: 'Plain', url: 'u' }, 'bluesky'), 'Plain. Next');
  assert.equal(renderTemplate({ id: 't', text: '{{title}}... Next' }, { title: 'Plain', url: 'u' }, 'bluesky'), 'Plain... Next');
});

test('TikTok via Buffer (parked): a photo post of the dispatch image, titled, on its own channel', async () => {
  const success = { body: { data: { createPost: { __typename: 'PostActionSuccess', post: { id: 't1' } } } } };
  const t = scriptedFetch([success]);
  const posted = await postTiktok({ item: item({ title: 'T'.repeat(120) }), text: 'caption', env: SECRETS, fetchImpl: t.fetchImpl });
  assert.equal(posted.via, 'buffer');
  const input = JSON.parse(t.requests[0].init.body).variables.input;
  assert.equal(input.channelId, 'chan-tiktok');
  assert.deepEqual(input.assets, [{ image: { url: item().imageUrl } }]);
  assert.equal(input.metadata.tiktok.title.length, 90);
  await assert.rejects(postTiktok({ item: item({ imageUrl: '' }), text: 'c', env: SECRETS, fetchImpl: t.fetchImpl }), /no image/);
});

test('TikTok is parked: kept, but never posted or drafted, even if named live', async () => {
  assert.deepEqual(PARKED_PLATFORMS, ['tiktok']);
  for (const list of [ALL_PLATFORMS, LIVE_PLATFORMS, DRAFT_PLATFORMS]) assert.ok(!list.includes('tiktok'));
  const store = await seededStore();
  const { calls, publishers } = fakePublishers();
  const result = await runBlast(deps({ store, items: [item()], env: { ...SECRETS, LIVE_PLATFORMS: 'bluesky,tiktok' }, templates: approved(), publishers }));
  assert.deepEqual(calls.map((c) => c.platform), ['bluesky']);
  assert.equal(result.entries[0].results.tiktok, undefined);
});

test('Threads: the work title is the post\'s TOPIC (topic_tag), never a hashtag in the text', async () => {
  assert.equal(threadsTopic('Spider-Man: Beyond the Spider-Verse'), 'Spider-Man: Beyond the Spider-Verse');
  assert.equal(threadsTopic('Coyote vs. Acme'), 'Coyote vs Acme', 'no full stops');
  assert.equal(threadsTopic('Dungeons & Dragons'), 'Dungeons and Dragons', 'no ampersands');
  assert.equal(threadsTopic('x'.repeat(51)), null, 'over 50 characters: none');
  assert.equal(threadsTopic(''), null);
  assert.equal(threadsTopic(null), null);

  const { requests, fetchImpl } = scriptedFetch([{ body: { id: 'c1' } }, { body: { status: 'FINISHED' } }, { body: { id: 'm1' } }, { body: {} }]);
  await postThreads({ item: item({ workTitle: 'Coyote vs. Acme' }), text: 't', env: SECRETS, fetchImpl, token: 'tok', sleep: async () => {} });
  assert.equal(new URLSearchParams(requests[0].init.body).get('topic_tag'), 'Coyote vs Acme');

  const store = await seededStore();
  const { calls, publishers } = fakePublishers();
  const result = await runBlast(deps({ store, items: [item({ workTitle: 'Godzilla Minus Zero' })], env: { ...SECRETS, LIVE_PLATFORMS: 'threads' }, templates: approved(), publishers }));
  const threads = calls.find((c) => c.platform === 'threads');
  assert.ok(!threads.text.includes('#'), 'no hashtag in the Threads text');
  assert.equal(result.entries[0].results.threads.topic, 'Godzilla Minus Zero');
});

test('no template writes a hashtag: YouTube Community and Threads show them as plain text', () => {
  const doc = JSON.parse(readFileSync(new URL('../social-blast-worker/templates.json', import.meta.url), 'utf8'));
  for (const list of Object.values(doc.templates)) for (const t of list) assert.doesNotMatch(t.text, /#\p{L}/u, t.id);
});

test('report: a card platform shows the link it attaches, and Threads shows its topic', async () => {
  const store = await seededStore();
  const { publishers } = fakePublishers();
  const env = { ...SECRETS, SITE_URL: 'https://beunconventionalhq.com', LIVE_PLATFORMS: '' };
  const result = await runBlast(deps({ store, items: [item({ workTitle: 'Dune' })], env, templates: approved(), publishers }));
  const r = result.entries[0].results;
  for (const p of ['bluesky', 'threads', 'facebook']) assert.match(r[p].card, /utm_source=/, p);
  assert.equal(r.x.card, undefined, 'X has its link in the text');
  const report = buildReport(result.entries, env);
  assert.match(report.html, /Link card \(attached, not in the text\): <a href="https:\/\/beunconventionalhq\.com\/intel\/a-story\?utm_source=bluesky/);
  assert.match(report.html, /Threads topic: <strong>Dune<\/strong>/);
  assert.match(report.text, /Link card: https:\/\/beunconventionalhq\.com\/intel\/a-story\?utm_source=facebook/);
});

test('repost: a previewed story is posted on the platforms switched on since, and nothing posted goes up twice', async () => {
  const store = await seededStore();
  const story = item();
  const first = fakePublishers();
  await runBlast(deps({ store, items: [story], env: { ...SECRETS, LIVE_PLATFORMS: 'bluesky' }, templates: approved(), publishers: first.publishers }));
  assert.deepEqual(first.calls.map((c) => c.platform), ['bluesky']);

  // Switched on: a plain run leaves the story alone, it already ran.
  const env = { ...SECRETS, LIVE_PLATFORMS: 'bluesky,threads,facebook,instagram' };
  const quiet = fakePublishers();
  await runBlast(deps({ store, items: [story], env, templates: approved(), publishers: quiet.publishers }));
  assert.deepEqual(quiet.calls, []);

  const again = fakePublishers();
  await runBlast({ ...deps({ store, items: [story], env, templates: approved(), publishers: again.publishers }), repost: story.guid });
  assert.deepEqual(again.calls.map((c) => c.platform).sort(), ['facebook', 'instagram', 'threads'], 'never Bluesky again');

  const once = fakePublishers();
  await runBlast({ ...deps({ store, items: [story], env, templates: approved(), publishers: once.publishers }), repost: story.guid });
  assert.deepEqual(once.calls, [], 'a second repost posts nothing');

  await assert.rejects(runBlast({ ...deps({ store, items: [story], env, templates: approved(), publishers: once.publishers }), repost: 'https://x.test/nope' }), /not in dispatch\.json/);
});

test('requeueForLive keeps posted and unknown results, clears only what never went up (failures included)', () => {
  const record = { guid: 'g', skipped: 'old', planned: ['bluesky', 'threads'], platforms: {
    bluesky: { status: 'posted' }, threads: { status: 'previewed' }, x: { status: 'drafted' },
    facebook: { status: 'unknown' }, instagram: { status: 'failed-final', attempts: 3 }, linkedin: { status: 'failed', attempts: 1 },
  } };
  const out = requeueForLive(record, new Set(['bluesky', 'threads', 'x', 'facebook', 'instagram', 'linkedin']));
  assert.deepEqual(Object.keys(out.platforms).sort(), ['bluesky', 'facebook'], 'posted and unknown are kept; failures start over');
  assert.equal(out.skipped, undefined);
  assert.ok(['threads', 'x', 'facebook', 'instagram'].every((p) => out.planned.includes(p)));
});

// ─── channel originals (owner's rule, 2026-12) ──────────────────────────

test('a channel original (noSocial) is skipped and reported, never posted, on any platform', async () => {
  const store = await seededStore();
  const { calls, publishers } = fakePublishers();
  const vlog = item({ guid: 'https://www.youtube.com/watch?v=yVA4_YMuFgI', kind: 'video', noSocial: true });
  const env = { ...SECRETS, LIVE_PLATFORMS: ALL_PLATFORMS.join(',') };
  const result = await runBlast(deps({ store, items: [vlog], env, templates: approved(), publishers }));
  assert.equal(calls.length, 0);
  assert.match(result.entries[0].skipped, /channel original/);
  assert.deepEqual(result.entries[0].results, {});

  const again = await runBlast(deps({ store, items: [vlog], env, templates: approved(), publishers }));
  assert.equal(again.action, 'nothing-new', 'reported once, then left alone');
  assert.equal(calls.length, 0);

  await runBlast({ ...deps({ store, items: [vlog], env, templates: approved(), publishers }), repost: vlog.guid });
  assert.equal(calls.length, 0, 'a repost cannot override it');
});

test('a story marked noSocial after it partly posted: pending retries stop, what went up is kept', async () => {
  const store = await seededStore();
  const guid = 'https://www.youtube.com/watch?v=yVA4_YMuFgI';
  await store.put(`item:${guid}`, {
    guid, title: 'A Story', link: guid, firstSeenAt: NOW, planned: ['bluesky', 'threads'],
    platforms: {
      bluesky: { status: 'posted', id: 'b-1', url: 'https://bsky.example/1' },
      threads: { status: 'failed', attempts: 1, error: 'temporary' },
    },
  });
  const { calls, publishers } = fakePublishers();
  const env = { ...SECRETS, LIVE_PLATFORMS: 'bluesky,threads' };
  const result = await runBlast(deps({ store, items: [item({ guid, link: guid, noSocial: true })], env, templates: approved(), publishers }));
  assert.equal(calls.length, 0, 'the Threads retry is not attempted');
  assert.match(result.entries[0].skipped, /channel original/);
  const record = await store.get(`item:${guid}`);
  assert.equal(record.platforms.bluesky.status, 'posted');
});

// ─── a film review waits for its Letterboxd score (owner, 2026-12-23) ────

const HOUR = 3600 * 1000;
const review = (over = {}) => item({ guid: 'https://beunconventionalhq.com/intel/a-film', link: 'https://beunconventionalhq.com/intel/a-film', title: 'A Film', categories: ['Review', 'Film'], awaitingScore: true, ...over });
const scored = (over = {}) => { const { awaitingScore, ...rest } = review(over); return { ...rest, score: { value: 4.5, best: 5 } }; };
const EVERYWHERE = { ...SECRETS, LIVE_PLATFORMS: LIVE_PLATFORMS.join(',') };
const letterboxdXml = (rating) => `<rss><item><link>https://letterboxd.com/hq/film/a-film/</link><letterboxd:filmTitle>A Film</letterboxd:filmTitle><letterboxd:filmYear>2026</letterboxd:filmYear><letterboxd:memberRating>${rating}</letterboxd:memberRating></item></rss>`;

test('a film review with no score posts nothing, however long it waits, then posts everywhere once with the score', async () => {
  const store = await seededStore();
  const { calls, publishers } = fakePublishers();
  const run = (story, now) => runBlast(deps({ store, items: [story], env: EVERYWHERE, templates: approved(), publishers, now }));
  for (const days of [0, 1, 4, 30, 200]) {
    const result = await run(review(), NOW + days * 24 * HOUR);
    assert.equal(result.action, 'waiting');
    assert.deepEqual(result.entries, []);
  }
  assert.equal(calls.length, 0);
  assert.ok(![...store.map.keys()].some((k) => k.startsWith('rot:')), 'waiting uses up no template');

  await run(scored(), NOW + 201 * 24 * HOUR);
  assert.deepEqual(calls.map((c) => c.platform).sort(), [...LIVE_PLATFORMS].sort());
  for (const c of calls) assert.match(c.text, /^Score: 4\.5\/5$/m, c.platform);
  await run(scored(), NOW + 202 * 24 * HOUR);
  await run(review(), NOW + 203 * 24 * HOUR);
  assert.equal(calls.length, LIVE_PLATFORMS.length, 'never twice, even if the score later goes missing');
});

test('a waiting review blocks nothing: other stories post, even past the per-run cap', async () => {
  const store = await seededStore();
  const { calls, publishers } = fakePublishers();
  const held = [1, 2, 3, 4].map((n) => review({ guid: `https://beunconventionalhq.com/intel/film-${n}`, pubDate: '2026-10-31T09:00:00.000Z' }));
  const env = { ...SECRETS, LIVE_PLATFORMS: 'threads', MAX_ITEMS_PER_RUN: '1' };
  const result = await runBlast(deps({ store, items: [...held, item()], env, templates: approved(), publishers }));
  assert.deepEqual(calls.map((c) => c.guid), [item().guid]);
  assert.equal(result.waiting.length, held.length);
});

test('a review that leaves the list while waiting is still posted; other old reviews never are', async () => {
  const store = await seededStore();
  const { calls, publishers } = fakePublishers();
  const env = { ...SECRETS, LIVE_PLATFORMS: 'threads' };
  const run = (items, olderFilmReviews, now) => runBlast({ ...deps({ store, items, env, templates: approved(), publishers, now }), fetchFeed: async () => ({ items, olderFilmReviews }) });
  const stranger = scored({ guid: 'https://beunconventionalhq.com/intel/an-old-film' });
  await run([review()], [stranger], NOW);
  assert.equal((await run([], [review(), stranger], NOW + 100 * HOUR)).waiting.length, 1);
  await run([], [scored(), stranger], NOW + 200 * HOUR);
  assert.deepEqual(calls.map((c) => c.guid), [review().guid]);
});

test('a late backfilled review is skipped as old, and one already posted somewhere is never held', async () => {
  const { calls, publishers } = fakePublishers();
  const env = { ...SECRETS, LIVE_PLATFORMS: 'threads' };
  const late = await runBlast(deps({ store: await seededStore(), items: [review({ pubDate: '2026-09-01T00:00:00Z' })], env, templates: approved(), publishers }));
  assert.match(late.entries[0].skipped, /72 hours/);
  assert.equal(calls.length, 0);

  const store = await seededStore();
  await store.put(`item:${review().guid}`, { guid: review().guid, planned: ['bluesky', 'threads'], platforms: { bluesky: { status: 'posted' }, threads: { status: 'failed', attempts: 1, text: 'Same words', templateId: 't' } } });
  const result = await runBlast(deps({ store, items: [review()], env, templates: approved(), publishers }));
  assert.deepEqual(result.waiting, []);
  assert.deepEqual(calls.map((c) => c.text), ['Same words']);
});

test('the "no score" switch lets a waiting review go out, with no score line', async () => {
  const store = await seededStore();
  const { calls, publishers } = fakePublishers();
  const env = { ...SECRETS, LIVE_PLATFORMS: 'threads' };
  const { awaitingScore, ...switched } = review();
  await runBlast(deps({ store, items: [review()], env, templates: approved(), publishers }));
  await runBlast(deps({ store, items: [switched], env, templates: approved(), publishers, now: NOW + 99 * HOUR }));
  assert.equal(calls.length, 1);
  assert.doesNotMatch(calls[0].text, /Score:/);
});

test('waiting emails: at once, then daily, never every run; a failed one is kept; inspect sends none', async () => {
  const store = await seededStore();
  const { publishers } = fakePublishers();
  const sent = [];
  let down = true;
  const run = (now, over = {}) => runAndReport({ ...deps({ store, items: [review()], env: EVERYWHERE, templates: approved(), publishers, now }), send: async (r) => { if (down) throw new Error('down'); sent.push(r); }, ...over });
  const looked = await run(NOW, { inspect: true });
  assert.match(looked.report.text, /Waiting for its Letterboxd score/);
  assert.equal(await store.get(`item:${review().guid}`), undefined);
  await run(NOW);
  down = false;
  for (const minutes of [15, 30, 600]) await run(NOW + minutes * 60000);
  assert.equal(sent.length, 1);
  assert.match(sent[0].subject, /"A Film" is waiting for a Letterboxd score/);
  assert.ok(sent[0].text.includes(review().link));
  await run(NOW + 24 * HOUR);
  assert.equal(sent.length, 2);
  assert.match(sent[1].text, /waiting 1 day/);
  assert.notEqual(sent[0].key, sent[1].key);
});

test('Letterboxd: a sync is asked for when the wait starts and when a rating changes, not every run', async () => {
  const store = memoryStore();
  let xml = letterboxdXml(3);
  let refuse = false;
  const asked = [];
  const look = (now, waiting = [{ item: review() }]) => checkLetterboxd(waiting, {
    store, now: () => now, fetchLetterboxd: async () => { if (!xml) throw new Error('blocked'); return xml; },
    requestSync: async (items) => { if (refuse) throw new Error('HTTP 502'); asked.push(items.map((i) => i.guid)); },
  });
  await look(NOW);
  await look(NOW + 1);
  assert.equal(asked.length, 1);
  xml = letterboxdXml(4.5);
  refuse = true;
  await assert.rejects(look(NOW + 2));
  refuse = false;
  await look(NOW + 3);
  assert.equal(asked.length, 2, 'a refused request is tried again');
  await look(NOW + 4, [{ item: review() }, { item: review({ guid: 'https://beunconventionalhq.com/intel/another' }) }]);
  assert.equal(asked.length, 3, 'a second review starting to wait');
  xml = null;
  await look(NOW + 5);
  assert.equal(asked.length, 3);
  await look(NOW + 2 * HOUR);
  assert.equal(asked.length, 4, 'unreadable feed: hourly instead');
});

test('Letterboxd trouble never fails a run, and nothing is asked when no review waits', async () => {
  const { publishers } = fakePublishers();
  let asked = 0;
  const base = async (story) => ({ ...deps({ store: await seededStore(), items: [story], env: SECRETS, publishers }), send: async () => {}, fetchLetterboxd: async () => letterboxdXml(4), requestSync: async () => { asked++; throw new Error('refused'); } });
  assert.match((await runAndReport(await base(review()))).letterboxd, /failed: refused/);
  assert.equal(asked, 1);
  assert.equal((await runAndReport(await base(scored()))).letterboxd, undefined);
  assert.equal(asked, 1);
});

test('the sync request is one the site gateway accepts, through its real checks', async () => {
  const { requestSync } = await import('../social-blast-worker/worker.mjs').catch(() => ({}));
  const source = readFileSync(new URL('../social-blast-worker/worker.mjs', import.meta.url), 'utf8');
  /* The Worker imports JSON, which plain node refuses, so run the function's own source. */
  const own = requestSync ?? new Function('signAutomationRequest', `${source.match(/export (async function requestSync[\s\S]*?\n})\n/)[1]}; return requestSync;`)(signAutomationRequest);
  const events = [];
  const site = { WEBSUB_SECRET: 'test-secret', GITHUB_DISPATCH_TOKEN: 'test' };
  const env = { SITE_URL: 'https://beunconventionalhq.com', SUBSTACK_URL: 'https://beunconventionalhq.substack.com', WEBSUB_SECRET: 'test-secret',
    HQ_SITE: { fetch: (request) => handleAutomationRequest(request, site, { fetchImpl: async (_url, init) => { events.push(JSON.parse(init.body)); return new Response(null, { status: 204 }); } }) } };
  await own(env, [review()]);
  assert.equal(events[0].event_type, 'content-published');
  assert.equal(events[0].client_payload.articles[0].url, 'https://beunconventionalhq.substack.com/p/a-film');
  await assert.rejects(own({ ...env, WEBSUB_SECRET: 'wrong' }, [review()]), /HTTP 403/);
});

test('the score is its own line on every platform, over the link, inside the limit, dropped only when it cannot fit', () => {
  for (const platform of ALL_PLATFORMS.filter((p) => !SAME_TEXT_AS[p])) {
    const { text } = pickVariant(TEMPLATES, scored(), platform, {});
    assert.match(text, /\n\nScore: 4\.5\/5(\n\n|$)/, platform);
    assert.ok(platformLength(platform, text) <= PLATFORM_LIMITS[platform]);
  }
  const tight = { fallbackType: 'story', templates: { story: [{ id: 't', text: 'x'.repeat(250) }] } };
  assert.doesNotMatch(pickVariant(tight, scored(), 'x', {}).text, /Score/);
  assert.doesNotMatch(pickVariant(TEMPLATES, item(), 'threads', {}).text, /Score/);
});
