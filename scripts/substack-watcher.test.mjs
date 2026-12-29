import { test } from 'node:test';
import assert from 'node:assert/strict';
import { signAutomationRequest, verifyAutomationRequest } from '../src/lib/automation-auth.mjs';
import { handleAutomationRequest } from '../src/lib/automation-gateway.ts';
import { parseWatchFeed, watchSubstack, callGateway, ALERT_AFTER_MS } from './substack-watcher.mjs';
import relay, { ArticleSource } from './substack-relay.mjs';

const SECRET = 'offline-test-secret';
const NOW = Date.parse('2026-10-26T19:00:00Z');
const article = (id = 'first') => ({ guid: id, title: `Article ${id}`, url: `https://beunconventionalhq.substack.com/p/${id}`, publishedAt: '2026-10-26T18:00:00.000Z' });
const feed = ids => `<rss><channel>${ids.map(id => `<item><title>Article ${id}</title><link>https://beunconventionalhq.substack.com/p/${id}</link><guid isPermaLink="false">${id}</guid><pubDate>Mon, 26 Oct 2026 18:00:00 GMT</pubDate></item>`).join('')}</channel></rss>`;
const storage = () => {
  const values = new Map();
  return { values, get: async key => values.get(key), put: async (key, value) => { values.set(key, value); } };
};
async function signed(payload, { secret = SECRET, now = NOW, signBody } = {}) {
  const body = JSON.stringify(payload);
  return new Request('https://hq.test/api/automation', { method: 'POST', headers: await signAutomationRequest(secret, signBody ?? body, now), body });
}

test('HMAC verifies exact bodies and rejects tampering, expiry, wrong secrets and unsigned requests', async () => {
  const body = JSON.stringify({ action: 'dispatch' });
  const request = await signed({ action: 'dispatch' });
  assert.equal(await verifyAutomationRequest(request, body, SECRET, NOW), true);
  assert.equal(await verifyAutomationRequest(request, `${body} `, SECRET, NOW), false);
  assert.equal(await verifyAutomationRequest(request, body, 'other-secret', NOW), false);
  assert.equal(await verifyAutomationRequest(request, body, SECRET, NOW + 301000), false);
  assert.equal(await verifyAutomationRequest(new Request('https://hq.test'), body, SECRET, NOW), false);
});

test('gateway dispatches only validated Substack metadata to the fixed HQ repository', async () => {
  const payload = { action: 'dispatch', articles: [article()] };
  let sent;
  const result = await handleAutomationRequest(await signed(payload), { WEBSUB_SECRET: SECRET, GITHUB_DISPATCH_TOKEN: 'test-token' }, {
    now: NOW, fetchImpl: async (url, options) => {
      assert.equal(url, 'https://api.github.com/repos/HeyThisIsAndrew/BeUnconventionalHQ/dispatches');
      sent = JSON.parse(options.body);
      assert.equal(options.headers.Authorization, 'Bearer test-token');
      return new Response(null, { status: 204 });
    },
  });
  assert.equal(result.status, 200);
  assert.deepEqual(sent, { event_type: 'content-published', client_payload: { source: 'substack', articles: [article()] } });
  for (const invalid of [[], [{ ...article(), url: 'https://evil.test/p/x' }], [{ ...article(), guid: '' }]]) {
    const response = await handleAutomationRequest(await signed({ action: 'dispatch', articles: invalid }), { WEBSUB_SECRET: SECRET }, { now: NOW, fetchImpl: async () => { throw new Error('must not dispatch'); } });
    assert.equal(response.status, 400);
  }
});

test('unsigned, expired and malformed gateway calls cannot send email or dispatch GitHub', async () => {
  for (const request of [
    new Request('https://hq.test/api/automation', { method: 'POST', body: '{}' }),
    await signed({ action: 'dispatch' }, { now: NOW - 400000 }),
    await signed({ action: 'notify' }, { signBody: '{}' }),
  ]) {
    const result = await handleAutomationRequest(request, { WEBSUB_SECRET: SECRET }, { now: NOW, fetchImpl: async () => { throw new Error('must not send'); } });
    assert.equal(result.status, 403);
  }
});

test('gateway dry run creates nothing; real upstream failures are reported', async () => {
  const payload = { action: 'dispatch', dryRun: true, articles: [article()] };
  const result = await handleAutomationRequest(await signed(payload), { WEBSUB_SECRET: SECRET }, { now: NOW, fetchImpl: async () => { throw new Error('dry run sent a request'); } });
  assert.equal(result.status, 200);
  const failed = await handleAutomationRequest(await signed({ ...payload, dryRun: false }), { WEBSUB_SECRET: SECRET, GITHUB_DISPATCH_TOKEN: 'test' }, { now: NOW, fetchImpl: async () => new Response(null, { status: 401 }) });
  assert.equal(failed.status, 502);
  assert.match((await failed.json()).error, /HTTP 401/);
});

test('an Actions-only token can trigger the article workflow without broader repo permissions', async () => {
  const calls = [];
  const result = await handleAutomationRequest(await signed({ action: 'dispatch', articles: [article()] }), { WEBSUB_SECRET: SECRET, GITHUB_DISPATCH_TOKEN: 'actions-only' }, {
    now: NOW, fetchImpl: async (url, options) => {
      calls.push(url);
      if (url.endsWith('/BeUnconventionalHQ/dispatches')) return new Response(null, { status: 403 });
      assert.equal(url, 'https://api.github.com/repos/HeyThisIsAndrew/BeUnconventionalHQ/actions/workflows/sync-articles.yml/dispatches');
      assert.deepEqual(JSON.parse(options.body), { ref: 'main', inputs: { execute: 'true' } });
      return new Response(null, { status: 204 });
    },
  });
  assert.equal(result.status, 200);
  assert.equal((await result.json()).transport, 'workflow_dispatch');
  assert.equal(calls.length, 2);
});

test('alerts use the editorial inbox, plain text and a stable idempotency key', async () => {
  let sent;
  const result = await handleAutomationRequest(await signed({ action: 'notify', message: '<script>plain text only</script>', incidentId: 'fixture-1', test: true }), { WEBSUB_SECRET: SECRET, RESEND_API_KEY: 'offline-key' }, {
    now: NOW, fetchImpl: async (url, options) => {
      assert.equal(url, 'https://api.resend.com/emails');
      assert.equal(options.headers['Idempotency-Key'], 'hq-watcher-fixture-1');
      sent = JSON.parse(options.body);
      return Response.json({ id: 'fake-email' });
    },
  });
  assert.equal(result.status, 200);
  assert.equal(sent.to, 'andrew@beunconventionalhq.com');
  assert.equal(sent.html, undefined);
  assert.match(sent.subject, /test failure alert/);
});

test('GitHub alert channel creates only the dedicated failure-report workflow', async () => {
  const payload = { action: 'notify', channel: 'github', message: 'Forced offline test', incidentId: 'fixture', test: true };
  const response = await handleAutomationRequest(await signed(payload), { WEBSUB_SECRET: SECRET, GITHUB_DISPATCH_TOKEN: 'fixture' }, {
    now: NOW, fetchImpl: async (url, options) => {
      assert.equal(url, 'https://api.github.com/repos/HeyThisIsAndrew/BeUnconventionalHQ/actions/workflows/automation-alert.yml/dispatches');
      assert.deepEqual(JSON.parse(options.body), { ref: 'main', inputs: { message: payload.message, test: 'true' } });
      return new Response(null, { status: 204 });
    },
  });
  assert.equal(response.status, 200);
});

test('feed parsing requires public article identities, titles and dates', () => {
  assert.deepEqual(parseWatchFeed(feed(['first'])), [article()]);
  for (const invalid of ['<title>Blocked</title>', '<rss><channel/></rss>', feed(['first']).replace('beunconventionalhq.substack.com/p/first', 'evil.test/p/first'), feed(['first']).replace('Mon, 26 Oct 2026 18:00:00 GMT', 'bad')]) {
    assert.throws(() => parseWatchFeed(invalid));
  }
});

test('first run seeds without dispatching; unchanged/reordered feeds never dispatch twice', async () => {
  const state = storage();
  let dispatches = 0;
  let requests = 0;
  const options = { storage: state, requestFeed: async () => { requests++; return feed(['first', 'second']); }, refreshSource: async () => {}, dispatch: async () => { dispatches++; }, notify: async () => {}, now: NOW };
  assert.equal((await watchSubstack(options)).action, 'seeded');
  assert.equal((await watchSubstack(options)).action, 'unchanged');
  assert.equal((await watchSubstack({ ...options, requestFeed: async () => feed(['second', 'first']) })).action, 'unchanged');
  assert.equal(dispatches, 0);
  assert.equal(requests, 2, 'one RSS request per normal tick');
});

test('new articles warm the source before one dispatch; failed dispatches remain retryable', async () => {
  const state = storage();
  const order = [];
  const options = { storage: state, requestFeed: async () => feed(['first']), refreshSource: async () => { order.push('refresh'); }, dispatch: async articles => { order.push('dispatch'); assert.deepEqual(articles.map(a => a.guid), ['new']); }, notify: async () => {}, now: NOW };
  await watchSubstack(options);
  const fresh = { ...options, requestFeed: async () => feed(['new', 'first']) };
  assert.equal((await watchSubstack(fresh)).action, 'dispatched');
  assert.deepEqual(order, ['refresh', 'dispatch']);
  assert.equal((await watchSubstack(fresh)).action, 'unchanged');
  const failing = { ...fresh, requestFeed: async () => feed(['newer', 'new', 'first']), dispatch: async () => { throw new Error('GitHub HTTP 401'); } };
  assert.equal((await watchSubstack(failing)).ok, false);
  assert.ok(!state.values.get('watcher:published:v1').seen.includes('newer'));
  let retry = 0;
  assert.equal((await watchSubstack({ ...failing, dispatch: async () => { retry++; } })).ok, true);
  assert.equal(retry, 1);
});

test('dry runs change no state, create no dispatch and send no alert, including forced failures', async () => {
  const state = storage();
  const options = { storage: state, requestFeed: async () => feed(['first']), refreshSource: async () => { throw new Error('must not refresh'); }, dispatch: async () => { throw new Error('must not dispatch'); }, notify: async () => { throw new Error('must not alert'); }, now: NOW, dryRun: true };
  assert.equal((await watchSubstack(options)).action, 'would-seed');
  assert.equal(state.values.size, 0);
  assert.equal((await watchSubstack({ ...options, forceFailure: true })).alerted, false);
  assert.equal(state.values.size, 0);
});

test('failed polling alerts only after 45 minutes of failure, then once per incident hour, and never advances the baseline', async () => {
  const state = storage();
  let alerts = 0;
  const options = { storage: state, requestFeed: async () => { throw new Error('RSS HTTP 429'); }, refreshSource: async () => {}, dispatch: async () => {}, notify: async () => { alerts++; }, now: NOW };
  const first = await watchSubstack(options);
  assert.equal(first.alerted, false, 'one failed tick is not an outage');
  assert.equal(first.alertDeferred, true);
  assert.equal(ALERT_AFTER_MS, 2700000);
  assert.equal((await watchSubstack({ ...options, now: NOW + 30 * 60000 })).alerted, false);
  const H = ALERT_AFTER_MS;
  assert.equal((await watchSubstack({ ...options, now: NOW + H })).alerted, true);
  assert.equal((await watchSubstack({ ...options, now: NOW + H + 20 * 60000 })).alerted, false);
  assert.equal((await watchSubstack({ ...options, now: NOW + H + 3600000 + 1 })).alerted, true);
  assert.equal(alerts, 2);
  assert.equal(state.values.has('watcher:published:v1'), false);
});

test('a storage outage still alerts, and different errors receive different idempotency keys', async () => {
  const incidents = [];
  const options = {
    storage: { get: async () => { throw new Error('Storage unavailable'); }, put: async () => { throw new Error('Storage unavailable'); } },
    requestFeed: async () => feed(['first']), refreshSource: async () => {}, dispatch: async () => {},
    notify: async alert => { incidents.push(alert.incidentId); }, now: NOW,
  };
  assert.equal((await watchSubstack(options)).alerted, true);
  assert.equal((await watchSubstack({ ...options, requestFeed: async () => { throw new Error('RSS unavailable'); } })).alerted, true);
  assert.notEqual(incidents[0], incidents[1]);
});

test('private object serializes overlapping ticks; public poll requires authentication', async () => {
  let feeds = 0;
  const state = storage();
  const source = new ArticleSource({ storage: state }, { FETCH_UPSTREAM: async () => { feeds++; await new Promise(resolve => setTimeout(resolve, 10)); return new Response(feed(['first'])); } });
  const responses = await Promise.all(Array.from({ length: 5 }, () => source.fetch(new Request('https://article-source.internal/poll', { method: 'POST', body: '{}' }))));
  for (const response of responses) assert.equal((await response.json()).action, 'seeded');
  assert.equal(feeds, 1);
  const env = { WEBSUB_SECRET: SECRET, ARTICLE_SOURCE: { idFromName: () => 'one', get: () => ({ fetch: async () => { throw new Error('unauthorized poll reached object'); } }) } };
  assert.equal((await relay.fetch(new Request('https://relay.test/poll', { method: 'POST', body: '{}' }), env)).status, 403);
});

test('the source preserves the global fetch receiver required by workerd', async () => {
  const source = new ArticleSource({ storage: storage() }, { FETCH_UPSTREAM: async function () {
    assert.equal(this, globalThis, 'native Worker fetch cannot receive the ArticleSource object as this');
    return new Response(feed(['first']));
  } });
  const result = await source.fetch(new Request('https://article-source.internal/poll', { method: 'POST', body: '{}' }));
  assert.equal((await result.json()).action, 'seeded');
});

test('source and repeated watcher checks share RSS, including a public sorted-feed fallback', async () => {
  const state = storage();
  const urls = [];
  const source = new ArticleSource({ storage: state }, { FETCH_UPSTREAM: async url => {
    urls.push(url);
    return String(url).endsWith('?sort=new') ? new Response(feed(['first'])) : new Response('Rate limited', { status: 429 });
  } });
  for (let i = 0; i < 3; i++) {
    const result = await source.fetch(new Request('https://article-source.internal/poll', { method: 'POST', body: '{}' }));
    assert.equal((await result.json()).ok, true);
  }
  assert.deepEqual(urls, ['https://beunconventionalhq.substack.com/feed', 'https://beunconventionalhq.substack.com/feed?sort=new']);
  state.values.get('source:rss:v1').savedAt = 0;
  await source.fetch(new Request('https://article-source.internal/poll', { method: 'POST', body: '{}' }));
  assert.equal(urls.at(-1), 'https://beunconventionalhq.substack.com/feed?sort=new', 'reuse the working public URL after cache expiry');
});

test('unchanged RSS uses its ETag after cache expiry without accepting stale data on an error', async () => {
  const state = storage();
  let now = NOW;
  let calls = 0;
  let status = 304;
  const source = new ArticleSource({ storage: state }, { FETCH_UPSTREAM: async (_url, options) => {
    calls++;
    if (calls === 1) return new Response(feed(['first']), { headers: { ETag: '"feed-version"' } });
    if (calls === 2) assert.equal(options.headers.get('If-None-Match'), '"feed-version"');
    return new Response(null, { status });
  } }, { now: () => now });
  const request = () => source.fetch(new Request('https://article-source.internal/poll', { method: 'POST', body: '{"dryRun":true}' }));
  assert.equal((await (await request()).json()).ok, true);
  now += 60001;
  assert.equal((await (await request()).json()).ok, true);
  assert.equal(calls, 2);
  now += 60001;
  status = 503;
  const failed = await (await request()).json();
  assert.equal(failed.ok, false);
  assert.match(failed.error, /HTTP 503/);
  assert.equal(state.values.get('source:rss:v1').savedAt, NOW + 60001);
});

test('RSS rate limits persist their cooldown across object restarts and dry runs never send alerts', async () => {
  const state = storage();
  let now = NOW;
  let calls = 0;
  let limited = true;
  const env = { FETCH_UPSTREAM: async () => {
    calls++;
    return limited ? new Response('Rate limited', { status: 429, headers: { 'Retry-After': '1200' } }) : new Response(feed(['first']));
  } };
  let source = new ArticleSource({ storage: state }, env, { now: () => now });
  const request = () => source.fetch(new Request('https://article-source.internal/poll', { method: 'POST', body: '{"dryRun":true}' }));
  assert.equal((await (await request()).json()).ok, false);
  assert.equal(calls, 2, 'try the two existing public feed URLs once');
  now += 6 * 60000;
  source = new ArticleSource({ storage: state }, env, { now: () => now });
  const cooling = await (await request()).json();
  assert.equal(cooling.ok, false);
  assert.equal(cooling.alerted, false);
  assert.equal(calls, 2, 'no upstream requests before Retry-After elapses');
  now += 15 * 60000;
  limited = false;
  assert.equal((await (await request()).json()).ok, true);
  assert.equal(calls, 3);
  assert.equal(state.values.has('watcher:published:v1'), false);
});

test('gateway calls use a private service binding with valid authentication', async () => {
  const payload = { action: 'dispatch', articles: [article()] };
  const result = await callGateway({ WEBSUB_SECRET: SECRET, HQ_SITE: { fetch: async request => {
    const body = await request.text();
    assert.equal(await verifyAutomationRequest(request, body, SECRET), true);
    assert.deepEqual(JSON.parse(body), payload);
    return Response.json({ ok: true });
  } } }, payload);
  assert.deepEqual(result, { ok: true });
});

test('a recovered tick resets the clock, so two brief 429s hours apart never email', async () => {
  const state = storage();
  let alerts = 0;
  let failing = true;
  const options = { storage: state, requestFeed: async () => { if (failing) throw new Error('Substack browser source failed: HTTP 429'); return feed(['first']); }, refreshSource: async () => {}, dispatch: async () => {}, notify: async () => { alerts++; }, now: NOW };
  assert.equal((await watchSubstack(options)).alerted, false);
  failing = false;
  assert.equal((await watchSubstack({ ...options, now: NOW + 20 * 60000 })).ok, true);
  failing = true;
  assert.equal((await watchSubstack({ ...options, now: NOW + 2 * ALERT_AFTER_MS })).alerted, false);
  assert.equal(alerts, 0);
});

test('a forced test failure still alerts at once', async () => {
  let alerts = 0;
  const result = await watchSubstack({ storage: storage(), requestFeed: async () => feed(['first']), refreshSource: async () => {}, dispatch: async () => {}, notify: async () => { alerts++; }, now: NOW, forceFailure: true });
  assert.equal(result.alerted, true);
  assert.equal(alerts, 1);
});

test('ArticleSource.poll clears stale /posts cache and still dispatches when pre-warm fails', async () => {
  const data = new Map([
    ['watcher:published:v1', { seen: ['https://beunconventionalhq.substack.com/p/first'], seededAt: NOW }],
    ['https://article-source.internal/posts', { savedAt: NOW, body: 'stale', headers: {} }],
  ]);
  const state = {
    get: async key => data.get(key),
    put: async (key, value) => { data.set(key, value); },
    list: async ({ prefix }) => new Map([...data].filter(([key]) => key.startsWith(prefix))),
    delete: async keys => { for (const key of keys) data.delete(key); },
  };
  let dispatched = 0;
  const warnings = [];
  const origWarn = console.warn;
  console.warn = (...args) => warnings.push(args.join(' '));
  try {
    const source = new ArticleSource({ storage: state }, {
      WEBSUB_SECRET: SECRET,
      FETCH_UPSTREAM: async () => new Response(feed(['new', 'first'])),
      HQ_SITE: {
        fetch: async () => {
          dispatched++;
          return Response.json({ ok: true, transport: 'workflow_dispatch' });
        },
      },
    }, { now: () => NOW });
    source.fetch = async request => {
      if (new URL(request.url).pathname === '/posts') {
        return Response.json({ error: 'Substack browser source failed: HTTP 429' }, { status: 502 });
      }
      return ArticleSource.prototype.fetch.call(source, request);
    };
    const result = await source.poll({});
    assert.equal(result.ok, true);
    assert.equal(result.action, 'dispatched');
    assert.equal(dispatched, 1, 'dispatch must still fire when pre-warm returns 502/429');
    assert.equal(data.has('https://article-source.internal/posts'), false, 'stale /posts cache must be cleared');
    assert.ok(warnings.some(w => /pre-warm returned HTTP 502/.test(w)), 'should warn about degraded pre-warm');
  } finally {
    console.warn = origWarn;
  }
});
