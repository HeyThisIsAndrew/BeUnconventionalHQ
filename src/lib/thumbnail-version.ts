/**
 * Versioned YouTube thumbnails: a re-uploaded thumbnail reaches every reader,
 * while every copy can still be cached for a year.
 *
 * ─── THE PROBLEM ────────────────────────────────────────────────────────────
 * YouTube serves a video's thumbnail at the same URL forever
 * (`i.ytimg.com/vi/<id>/maxresdefault.jpg`), whatever the owner uploads.
 * The site's card ladder resizes it through wsrv.nl, which answers with
 * `Cache-Control: max-age=31536000`. A browser that saw the old thumbnail
 * therefore kept it for a YEAR: on 2026-12-11 the owner replaced a vlog's
 * thumbnail, the homepage showed the new one and /feed kept the old one,
 * because his browser had cached /feed's renditions earlier that day.
 *
 * ─── THE FIX: THE URL CHANGES WHEN THE PICTURE DOES ─────────────────────────
 * Every i.ytimg.com rendition of a video answers with the same ETag, and it
 * is the thumbnail's own upload time in seconds ("1797019776"): it changes
 * when a new thumbnail is uploaded and at no other time. The YouTube sync
 * (scripts/sync-youtube.mjs) HEADs each video's thumbnail and stores that
 * number as `thumbnailVersion` (a FACTUAL field, hard rule 5), and
 * mapSanityVideo() appends it as `?v=<the same number in HEX>`.
 *
 * HEX, NOT DECIMAL, AND IT IS NOT OUR CHOICE: `v` is YouTube's own parameter.
 * Its API hands back some thumbnails as `maxresdefault.jpg?v=6b053603`, which
 * is exactly this: the upload time in hex. i.ytimg.com parses it, and a
 * DECIMAL `v=1797019776` is a 404 (measured 2026-12-11: it took every
 * newsletter image down with it). Any other parameter name would pass
 * untouched, but using YouTube's own form means our URL is the one YouTube
 * would write. Every cache keys on the query: the browser's, wsrv.nl's, and the
 * Cloudflare edge's in front of /img/yt (which carries it in the PATH,
 * `<w>-<hex>.webp`, see src/lib/hero-art.ts). So caching stays a year
 * and a new thumbnail is a new URL the moment the next sync and deploy run.
 *
 * A HEAD that fails keeps the version the store already had, so a network
 * blip never flips every URL (which would cold-start every cache at once).
 */

const YT_THUMB_HOST = 'i.ytimg.com';
const VERSION = /^\d{1,12}$/;

/** The version digits from an i.ytimg.com ETag (`"1797019776"`, or `W/"…"`), or ''. */
export function parseThumbnailEtag(etag: unknown): string {
  const m = /^(?:W\/)?"?(\d{1,12})"?$/.exec(String(etag ?? '').trim());
  return m ? m[1] : '';
}

/** Is this a usable version string? */
export function isThumbnailVersion(value: unknown): value is string {
  return typeof value === 'string' && VERSION.test(value);
}

/** The stored (decimal) version as YouTube writes it in a URL: lowercase hex. '' if unusable. */
export function thumbnailVersionHex(value: unknown): string {
  return isThumbnailVersion(value) ? Number(value).toString(16) : '';
}

/** The hex form that goes in a URL or path: 1-10 lowercase hex digits. */
export const THUMB_HEX = /^[0-9a-f]{1,10}$/;

/**
 * `url` with `?v=<version>`, for an i.ytimg.com thumbnail and a real version.
 * Anything else comes back unchanged, so a missing version never breaks an
 * image: it is simply unversioned, as every thumbnail was before.
 */
export function versionedThumbnail(url: string, version: unknown): string {
  if (!url || !isThumbnailVersion(version)) return url;
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return url;
  }
  if (parsed.hostname !== YT_THUMB_HOST) return url;
  parsed.searchParams.set('v', thumbnailVersionHex(version));
  return parsed.toString();
}

/** The (hex) version a thumbnail URL carries, or ''. */
export function thumbnailVersionOf(url: unknown): string {
  const m = /[?&]v=([0-9a-f]{1,10})(?:&|$)/.exec(String(url ?? ''));
  return m ? m[1] : '';
}

type FetchLike = (url: string, init?: { method?: string }) => Promise<{ ok: boolean; headers: { get(name: string): string | null } }>;

/**
 * One video's thumbnail version, from a HEAD of its maxresdefault (hqdefault
 * when there is no maxres: every rendition carries the same ETag). '' when
 * neither answers, so the caller keeps what it had.
 */
export async function fetchThumbnailVersion(id: string, fetchImpl: FetchLike): Promise<string> {
  for (const rendition of ['maxresdefault', 'hqdefault']) {
    try {
      const res = await fetchImpl(`https://${YT_THUMB_HOST}/vi/${id}/${rendition}.jpg`, { method: 'HEAD' });
      if (!res.ok) continue;
      const version = parseThumbnailEtag(res.headers.get('etag'));
      if (version) return version;
    } catch {
      /* try the next rendition */
    }
  }
  return '';
}

/** Versions for many videos, a few at a time. Videos that could not be read are absent. */
export async function fetchThumbnailVersions(ids: string[], fetchImpl: FetchLike, concurrency = 8): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  let next = 0;
  const worker = async () => {
    while (next < ids.length) {
      const id = ids[next++];
      const version = await fetchThumbnailVersion(id, fetchImpl);
      if (version) out.set(id, version);
    }
  };
  await Promise.all(Array.from({ length: Math.min(concurrency, ids.length) }, worker));
  return out;
}
