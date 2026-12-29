/**
 * Fixed-publication relay for GitHub runners blocked by Substack's IP rules.
 * Only public posts, no credentials/cookies, no caller-controlled target URL.
 */
import { XMLParser } from 'fast-xml-parser';
import { parsePostHtml } from './substack-post-html.mjs';
import { parsePostsPage } from './substack-source.mjs';
import { verifyAutomationRequest } from '../src/lib/automation-auth.mjs';
import { watchSubstack, callGateway, watchArticlesFromPosts } from './substack-watcher.mjs';
import { sendFailureEmail } from '../src/lib/automation-notifications.mjs';
import { renderPublicSubstack, browserTextDocument } from './substack-browser-source.mjs';

const PUBLICATION = 'https://beunconventionalhq.substack.com';
const PAGE_SIZE = 20;
const POST_TTL = 24 * 60 * 60 * 1000;

function retryAfterUntil(value, now, minimum) {
  const seconds = Number(value);
  const retryAt = value && Number.isFinite(seconds) ? now + seconds * 1000 : Date.parse(value);
  return Math.max(now + minimum, Number.isFinite(retryAt) ? retryAt : 0);
}

function validatePost(post, link) {
  if (!post?.id || typeof post.title !== 'string' || !post.title.trim() ||
      !Number.isFinite(Date.parse(post.post_date)) ||
      typeof post.body_html !== 'string' || !Array.isArray(post.postTags)) {
    throw new Error(`Substack returned an incomplete post: ${link.pathname}`);
  }
  return post;
}

export async function relayPosts(request, { fetchUpstream = fetch, loadPost, loadApiPage, cache, waitUntil = () => {} } = {}) {
  const url = new URL(request.url);
  if (request.method !== 'GET') return new Response('Method not allowed', { status: 405, headers: { Allow: 'GET' } });
  if (url.pathname !== '/posts') return new Response('Not found', { status: 404 });
  const offset = url.searchParams.get('offset');
  const cursor = url.searchParams.get('cursor');
  if ([...url.searchParams.keys()].some(key => !['offset', 'cursor'].includes(key)) ||
      url.searchParams.getAll('offset').length > 1 || url.searchParams.getAll('cursor').length > 1 ||
      (offset && (!/^(0|[1-9]\d*)$/.test(offset) || Number(offset) > 5000 || Number(offset) % PAGE_SIZE)) ||
      (cursor && !/^[A-Za-z0-9+/=_-]{1,512}$/.test(cursor)) || (offset && cursor)) {
    return new Response('Expected one optional cursor or offset=0,20,...,5000', { status: 400 });
  }
  url.search = cursor ? `?cursor=${encodeURIComponent(cursor)}` : offset ? `?offset=${offset}` : '';
  const key = new Request(url.toString());
  const cached = await cache?.match(key);
  if (cached) return cached;
  let apiError;
  try {
    if (loadApiPage) {
      try {
        const page = await loadApiPage({ cursor: cursor ?? undefined, offset: offset === null ? undefined : Number(offset) });
        const { posts, nextCursor } = parsePostsPage(page);
        if (!Array.isArray(posts) || posts.length > PAGE_SIZE || (!posts.length && offset === '0')) {
          throw new Error('Substack API returned an invalid article page');
        }
        const ids = new Set();
        for (const post of posts) {
          const link = new URL(post.canonical_url || `${PUBLICATION}/p/${post.slug}`);
          validatePost(post, link);
          if (link.origin !== PUBLICATION || !link.pathname.startsWith('/p/') || ids.has(String(post.id))) {
            throw new Error('Substack API returned a foreign or repeated article');
          }
          ids.add(String(post.id));
        }
        const result = Response.json({ posts, nextCursor }, { headers: { 'Cache-Control': 'public, max-age=300', 'X-Content-Type-Options': 'nosniff' } });
        if (cache) waitUntil(cache.put(key, result.clone()));
        return result;
      } catch (error) {
        // The posts endpoint is undocumented and has changed its pagination
        // contract before. The public feed plus full post pages is slower, but
        // remains a complete, worker-side recovery path rather than allowing a
        // schema change to halt GitHub-hosted publishing.
        apiError = error;
      }
    }
    const getText = async url => {
      const response = await fetchUpstream(url, {
        signal: AbortSignal.timeout(15000), redirect: 'manual',
        headers: {
          Accept: '*/*',
          'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36',
        },
      });
      if (!response.ok) {
        const error = new Error(`Substack returned HTTP ${response.status} from ${new URL(url).pathname}`);
        error.httpStatus = response.status;
        error.retryAfter = response.headers.get('Retry-After');
        throw error;
      }
      return response.text();
    };
    // Substack rate-limits API calls from some edge locations. Public RSS and
    // post HTML work there. RSS discovers URLs; the HTML JSON supplies the
    // complete tags and body that RSS alone does not carry.
    const doc = new XMLParser({ parseTagValue: false }).parse(await getText(`${PUBLICATION}/feed`));
    const items = doc.rss?.channel?.item;
    const feed = items ? (Array.isArray(items) ? items : [items]) : [];
    if (!feed.length) throw new Error('Substack RSS returned no items');
    const window = feed.slice(Number(offset ?? 0), Number(offset ?? 0) + PAGE_SIZE);
    const posts = new Array(window.length);
    let next = 0;
    // At most 21 subrequests, four article pages at a time.
    await Promise.all(Array.from({ length: Math.min(4, window.length) }, async () => {
      while (next < window.length) {
        const index = next++;
        const link = new URL(window[index].link);
        if (link.origin !== PUBLICATION || !link.pathname.startsWith('/p/')) {
          throw new Error('Unexpected article URL in Substack RSS');
        }
        posts[index] = validatePost(loadPost
          ? await loadPost(link, window[index], getText)
          : parsePostHtml(await getText(link.toString())), link);
      }
    }));
    // Keep the long-standing RSS fallback wire format. The caller can still
    // read it as legacy offset pagination when the internal API is unavailable.
    const result = Response.json(posts, { headers: {
      'Cache-Control': 'public, max-age=300', 'X-Content-Type-Options': 'nosniff',
    } });
    if (cache) waitUntil(cache.put(key, result.clone()));
    return result;
  } catch (error) {
    const detail = apiError ? `Substack API recovery failed (${apiError.message}); RSS fallback failed: ${error.message}` : error.message;
    return Response.json({ error: detail }, { status: 502, headers: { 'Cache-Control': 'no-store' } });
  }
}

export default {
  async fetch(request, env) {
    // Pin upstream work to one object with a western North America hint, independently of the runner's
    // ingress region. Strip incoming headers/CF metadata from the inner call.
    const id = env.ARTICLE_SOURCE.idFromName('hq-public-articles-v1');
    const source = env.ARTICLE_SOURCE.get(id, { locationHint: 'wnam' });
    const url = new URL(request.url);
    if (url.pathname === '/poll' && request.method === 'POST') {
      const body = await request.text();
      if (body.length > 1024 || !await verifyAutomationRequest(request, body, env.WEBSUB_SECRET)) {
        return new Response('Invalid authentication', { status: 403 });
      }
      let options;
      try { options = JSON.parse(body); } catch { return new Response('Invalid JSON', { status: 400 }); }
      return source.fetch(new Request('https://article-source.internal/poll', { method: 'POST', body: JSON.stringify({ dryRun: options.dryRun === true, forceFailure: options.forceFailure === true }) }));
    }
    if (url.pathname !== '/posts') return new Response('Not found', { status: 404 });
    return source.fetch(new Request(`https://article-source.internal${url.pathname}${url.search}`, { method: request.method }));
  },
  async scheduled(_event, env) {
    const source = env.ARTICLE_SOURCE.get(env.ARTICLE_SOURCE.idFromName('hq-public-articles-v1'), { locationHint: 'wnam' });
    const response = await source.fetch(new Request('https://article-source.internal/poll', { method: 'POST', body: '{}' }));
    const result = await response.json();
    console.log('[substack-watcher]', JSON.stringify(result));
    if (!result.ok) throw new Error(result.error);
  },
};

/** Global cache and request coalescing, including across different edge POPs. */
export class ArticleSource {
  constructor(state, env = {}, { now = Date.now, sleep = ms => new Promise(resolve => setTimeout(resolve, ms)) } = {}) {
    this.state = state;
    this.pending = new Map();
    this.env = env;
    this.now = now;
    this.sleep = sleep;
    this.postQueue = Promise.resolve();
    this.postPending = new Map();
    this.browserQueue = Promise.resolve();
    // workerd's fetch requires its global receiver. Calling a stored native
    // fetch as this.fetchUpstream(...) otherwise throws "Illegal invocation".
    this.nativeFetch = (env.FETCH_UPSTREAM ?? fetch).bind(globalThis);
    this.fetchUpstream = (url, options) => String(url) === `${PUBLICATION}/feed`
      ? this.getFeed(options) : this.nativeFetch(url, options);
  }

  async renderPublic(url) {
    const render = this.browserQueue.then(async () => {
      // Quick Actions on the free plan allow one request every ten seconds.
      // Persist pacing so an object restart cannot create a burst.
      const nextAt = await this.state.storage.get('source:browser-next:v1') ?? 0;
      if (nextAt > this.now()) await this.sleep(nextAt - this.now());
      const day = new Date(this.now()).toISOString().slice(0, 10);
      const key = 'source:browser-budget:v1';
      const previous = await this.state.storage.get(key);
      const usedMs = previous?.day === day ? previous.usedMs : 0;
      if (usedMs + 25000 > 500000) throw new Error('Substack browser recovery budget exhausted for today; snapshot preserved');
      await this.state.storage.put('source:browser-next:v1', this.now() + 11000);
      const started = Date.now();
      try { return await renderPublicSubstack(this.env.BROWSER, url); }
      finally { await this.state.storage.put(key, { day, usedMs: usedMs + Math.max(1000, Date.now() - started) }); }
    });
    this.browserQueue = render.catch(() => {});
    return render;
  }

  async apiPage(endpoint, { cursor, offset } = {}) {
    const archiveKey = 'source:archive:v1';
    if (endpoint === 'archive') {
      const cached = await this.state.storage.get(archiveKey);
      if (cached && this.now() - cached.savedAt < 60000) return cached.page;
    }
    const url = new URL(`/api/v1/${endpoint}`, PUBLICATION);
    url.search = new URLSearchParams({ limit: '20', ...(cursor ? { cursor } : {}), ...(offset !== undefined ? { offset: String(offset) } : {}), ...(endpoint === 'archive' ? { sort: 'new' } : {}) }).toString();
    let page;
    try {
      const cooldown = await this.state.storage.get('source:api-cooldown:v1');
      if (cooldown?.until > this.now()) throw new Error('Substack native API is cooling down');
      const response = await this.nativeFetch(url.toString(), {
        signal: AbortSignal.timeout(15000), redirect: 'manual',
        headers: { Accept: 'application/json', 'User-Agent': 'BeUnconventionalHQ-ArticleSync/1.0 (+https://beunconventionalhq.com)' },
      });
      if (!response.ok) {
        if ([403, 429].includes(response.status)) {
          await this.state.storage.put('source:api-cooldown:v1', { until: retryAfterUntil(response.headers.get('Retry-After'), this.now(), 300000) });
        }
        throw new Error(`Substack API returned HTTP ${response.status}`);
      }
      page = parsePostsPage(await response.json());
      if (!page.posts.length && !cursor && offset === undefined) throw new Error('Substack API returned an invalid page');
    } catch {
      page = parsePostsPage(JSON.parse(browserTextDocument(await this.renderPublic(url.toString()))));
    }
    if (!page.posts.length && !cursor && offset === undefined) throw new Error('Substack browser API returned an invalid page');
    if (endpoint === 'archive') {
      watchArticlesFromPosts(page.posts); // Reject invalid discovery before caching it.
      await this.state.storage.put(archiveKey, { savedAt: this.now(), page });
    }
    return page;
  }

  async loadPost(link, item, getText) {
    // Take a place in line in the order callers ARRIVE, which is RSS order.
    // The digest and cache read below are async, so without this their
    // completion order decided which article joined the download queue
    // first: the second article could be fetched, hit a 429 and start the
    // cooldown before the first was ever requested, so a "partial failure"
    // kept nothing. Only this short pre-queue step waits its turn; downloads
    // were already serialized by postQueue.
    const turn = this.loadTurn ?? Promise.resolve();
    let release;
    this.loadTurn = new Promise(resolve => { release = resolve; });
    let pendingKey;
    try {
      await turn;
      // RSS is checked afresh when the aggregate expires. Unchanged articles
      // keep their complete HTML payload and tags; new/edited items bypass it.
      const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(item)));
      const fingerprint = [...new Uint8Array(digest)].map(n => n.toString(16).padStart(2, '0')).join('');
      const key = `source:post:v1:${link}`;
      const cached = await this.state.storage.get(key);
      if (cached?.fingerprint === fingerprint && this.now() - cached.savedAt < POST_TTL) {
        return validatePost(cached.post, link);
      }
      pendingKey = `${key}:${fingerprint}`;
      this.enqueuePost(pendingKey, key, fingerprint, link, getText);
    } finally { release(); }
    const pending = this.postPending.get(pendingKey);
    try { return await pending; }
    finally { if (this.postPending.get(pendingKey) === pending) this.postPending.delete(pendingKey); }
  }

  enqueuePost(pendingKey, key, fingerprint, link, getText) {
    if (!this.postPending.has(pendingKey)) {
      // Serialize cache misses, including callers on different aggregate pages.
      // A failed batch retains each successful article for its next attempt.
      const pending = this.postQueue.then(async () => {
        const cooldown = await this.state.storage.get('source:post-cooldown:v1');
        if (cooldown?.until > this.now()) throw new Error('Substack article requests cooling down after HTTP 429; retry later');
        const delay = (this.nextPostAt ?? 0) - this.now();
        if (delay > 0) await this.sleep(delay);
        try {
          const post = validatePost(parsePostHtml(await getText(link.toString())), link);
          await this.state.storage.put(key, { post, fingerprint, savedAt: this.now() });
          return post;
        } catch (error) {
          if (error.httpStatus === 429) {
            // Persist the upstream's cooldown across restarts and caller retries.
            await this.state.storage.put('source:post-cooldown:v1', {
              until: retryAfterUntil(error.retryAfter, this.now(), 60000),
            });
          }
          throw error;
        } finally { this.nextPostAt = this.now() + 1000; }
      });
      this.postQueue = pending.catch(() => {});
      this.postPending.set(pendingKey, pending);
    }
  }

  async getFeed(options) {
    // Share RSS between source imports, Cron ticks and manual checks. A burst
    // of operator checks must not make the upstream see a burst of RSS polls.
    if (!this.feedPending) {
      this.feedPending = this.loadFeed(options).finally(() => { this.feedPending = undefined; });
    }
    return (await this.feedPending).clone();
  }

  async loadFeed(options) {
    const key = 'source:rss:v1';
    const cached = await this.state.storage.get(key);
    if (cached && this.now() - cached.savedAt < 60000) {
      return new Response(cached.body, { headers: cached.headers });
    }
    const cooldown = await this.state.storage.get('source:rss-cooldown:v1');
    if (cooldown?.until > this.now()) return new Response('RSS rate limit cooldown', { status: 429 });
    const canonical = `${PUBLICATION}/feed`;
    const sorted = `${canonical}?sort=new`;
    const urls = [...new Set([cached?.url ?? canonical, canonical, sorted])];
    let response;
    let rateLimitedUntil = 0;
    for (const url of urls) {
      const requestHeaders = new Headers(options?.headers);
      if (cached?.url === url && cached.headers.etag) requestHeaders.set('If-None-Match', cached.headers.etag);
      response = await this.nativeFetch(url, { ...options, headers: requestHeaders });
      if (response.status === 304 && cached?.url === url) {
        await this.state.storage.put(key, { ...cached, savedAt: this.now() });
        return new Response(cached.body, { headers: cached.headers });
      }
      if (!response.ok) {
        if (response.status === 429) rateLimitedUntil = Math.max(rateLimitedUntil,
          retryAfterUntil(response.headers.get('Retry-After'), this.now(), 300000));
        if ([429, 403].includes(response.status)) continue;
        return response;
      }
      const body = await response.text();
      const doc = new XMLParser({ parseTagValue: false }).parse(body);
      if (!doc.rss?.channel?.item) return new Response(body, { headers: response.headers });
      const headers = Object.fromEntries(response.headers);
      await this.state.storage.put(key, { savedAt: this.now(), body, headers, url });
      return new Response(body, { headers });
    }
    if (rateLimitedUntil) {
      await this.state.storage.put('source:rss-cooldown:v1', { until: rateLimitedUntil });
    }
    return response;
  }

  async fetch(request) {
    if (new URL(request.url).pathname === '/poll' && request.method === 'POST') {
      if (!this.polling) {
        this.polling = (async () => this.poll(await request.json()))().finally(() => { this.polling = undefined; });
      }
      const result = await this.polling;
      return Response.json(result, { status: result.ok ? 200 : 502 });
    }
    const key = request.url;
    let pending = this.pending.get(key);
    if (!pending) {
      pending = this.load(request);
      this.pending.set(key, pending);
    }
    try {
      return (await pending).clone();
    } finally {
      if (this.pending.get(key) === pending) this.pending.delete(key);
    }
  }

  async poll(options) {
    return watchSubstack({
      storage: this.state.storage, ...options,
      // RSS can remain cached at Substack for an hour after a real publish.
      // The public archive API supplies current metadata without body downloads.
      requestArticles: this.env.BROWSER ? () => this.apiPage('archive').then(page => watchArticlesFromPosts(page.posts)) : undefined,
      requestFeed: async url => {
        const response = await this.fetchUpstream(url, {
          signal: AbortSignal.timeout(15000),
          headers: { Accept: '*/*', 'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36' },
        });
        if (!response.ok) throw new Error(`Substack RSS poll failed: HTTP ${response.status}`);
        return response.text();
      },
      refreshSource: async () => {
        await Promise.allSettled([...this.pending.values()]);
        const keys = [...(await this.state.storage.list({ prefix: 'https://article-source.internal/posts' })).keys()];
        if (keys.length) await this.state.storage.delete(keys);
        // Pre-warm is best-effort: after clearing stale /posts cache, a rate-limited
        // Browser Run 429 right after archive discovery must not defer dispatch.
        // sync-articles.yml will fetch fresh /posts once the runner boots.
        try {
          const refreshed = await this.fetch(new Request('https://article-source.internal/posts'));
          if (!refreshed.ok) {
            console.warn(`[substack-watcher] /posts pre-warm returned HTTP ${refreshed.status}; proceeding to dispatch after clearing stale cache`);
          }
        } catch (error) {
          console.warn(`[substack-watcher] /posts pre-warm failed (${error?.message ?? error}); proceeding to dispatch after clearing stale cache`);
        }
      },
      dispatch: articles => callGateway(this.env, { action: 'dispatch', articles }),
      notify: alert => {
        if (!['email', 'github'].includes(this.env.ALERT_CHANNEL)) throw new Error('Failure alerts are not configured');
        if (this.env.ALERT_CHANNEL === 'email') return sendFailureEmail(this.env, alert, this.fetchUpstream);
        return callGateway(this.env, { action: 'notify', channel: this.env.ALERT_CHANNEL, ...alert });
      },
    });
  }

  async load(request) {
    const writes = [];
    const cache = {
      match: async key => {
        const cached = await this.state.storage.get(key.url);
        if (!cached || this.now() - cached.savedAt >= 300000) return undefined;
        return new Response(cached.body, { headers: cached.headers });
      },
      put: async (key, response) => {
        await this.state.storage.put(key.url, {
          savedAt: this.now(), body: await response.text(), headers: Object.fromEntries(response.headers),
        });
      },
    };
    const result = await relayPosts(request, {
      cache, fetchUpstream: this.fetchUpstream,
      loadApiPage: this.env.BROWSER ? page => this.apiPage('posts', page) : undefined,
      loadPost: (link, item, getText) => this.loadPost(link, item, getText),
      waitUntil: promise => writes.push(promise),
    });
    await Promise.all(writes);
    return result;
  }
}
