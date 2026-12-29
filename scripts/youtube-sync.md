# YouTube → Local JSON Sync Pipeline

Operator and maintainer guide for the automated video ingestion pipeline.

---

## Overview

### High-level architecture

```
YouTube WebSub Hub                      ← real-time push notifications
        │  (POST /api/youtube-webhook)
        ▼
src/pages/api/youtube-webhook.ts        ← HMAC-SHA1 verification → workflow_dispatch
        │
        ▼
.github/workflows/sync-youtube.yml      ← runs on WebSub push or every 6h fallback
        │
        ▼
src/lib/platforms/youtube.ts            ← isomorphic YouTube Data API v3 client
        │
        ▼
scripts/sync-youtube.mjs                ← ingestion/sync → src/data/videos.json
        │
        ▼
.github/workflows/deploy.yml            ← builds, deploys, verifies SHA, nudges social-blast
```

YouTube supplies **facts** (title, duration, views, thumbnail, tags, Shorts/Premiere/live signals). `src/data/videos.json` holds both synced facts and **editorial fields** (`featured`, `franchises`, `characters`, `coverageType`, `series`, `editorialNotes`, `manualTypeOverride`, `manualTaxonomyOverride`, etc.), which `planVideoSync()` preserves across every run.

### Premiere vs. livestream detection

YouTube keeps `liveStreamingDetails` forever on **both** real livestreams and pre-recorded **Premieres**, and sets `liveBroadcastContent: "upcoming"` / `"live"` while a Premiere is scheduled or airing. Without distinguishing them, Premieres are permanently typed `live` (`isLive: true`) and excluded from the homepage, `/feed`, `/dispatch.xml`, `/dispatch.json`, and Social Blast.

`src/lib/platforms/youtube.ts` handles this with:
- **`parseWatchPageLiveContent(html)`** — probes `https://www.youtube.com/watch?v=<id>` (only for items with `liveStreamingDetails` not already in `knownPremiereIds`) for `"isLiveContent":(true|false)`. Real livestreams report `true`; Premieres report `false` (`isPremiere: true`, `isLive: false`).
- **`looksLikePremiere(item, durationSeconds)`** — offline fallback if the watch-page probe is unavailable: matches ended, scheduled items (`liveBroadcastContent === 'none'`, `durationSeconds > 0`, no explicit `live` tag) whose actual start was within 60s of schedule and whose window ran 90–150s longer than `durationSeconds` (YouTube's ~2-minute Premiere countdown).
- **Upcoming Premiere hold** — `scripts/sync-youtube.mjs` sets `isUpcoming: true` and holds `contentStatus: "upcoming"` while `liveBroadcastContent === 'upcoming'` (or `isPremiere && durationSeconds === 0`), unless manually archived/retired. Once the Premiere finishes (`!isUpcoming && durationSeconds > 0`), it auto-promotes to `published` (or `needs-review` if no Tier-1 topic matches).
- **Manual override** — setting `manualTypeOverride` to `"video"` or `"short"` forces `isLive: false`.

### Data flow, per run

1. List every video on the channel's **uploads** playlist (paginated).
2. Fetch full details in batches of 50 (`videos.list` with `snippet,contentDetails,statistics,liveStreamingDetails,player`).
3. Probe `/shorts/<id>` (bounded concurrency, API fallback for portrait frame or `#shorts`) and, for `liveStreamingDetails` items not in `knownPremiereIds`, probe `/watch?v=<id>` for `isLiveContent`.
4. Fetch thumbnail versions (`i.ytimg.com` ETag) and tracked FYC playlist membership (`src/data/fyc.json`).
5. Upsert each video with deterministic `_id` `youtube-<videoId>` via `planVideoSync()`, preserving editorial fields and retiring (never deleting) YouTube docs no longer returned by the API (when the fetch passes the completeness safety floor).
6. In CI, `sync-youtube.yml` also runs `npm run sync:dispatch-images -- --execute` and `npm run sync:dispatch-cards -- --execute`, then commits and pushes to `main` if anything changed.

### WebSub & Renewal

- `src/pages/api/youtube-webhook.ts` handles `GET` subscription challenge echoes and `POST` push notifications (verified with `crypto.subtle.verify` HMAC-SHA1 against `WEBSUB_SECRET`), then dispatches `sync-youtube.yml` via GitHub's `workflow_dispatch` API using `GITHUB_DISPATCH_TOKEN`.
- `.github/workflows/renew-websub.yml` renews the subscription every 3 days (`curl --fail-with-body`).

### Fields synchronized from YouTube (overwritten every run)

| Field | Source |
|---|---|
| `youtubeId` | video id |
| `title` | `snippet.title` |
| `description` | `snippet.description` |
| `thumbnailUrl` | best of `snippet.thumbnails` (with `_live` suffix stripped) |
| `thumbnailVersion` | `i.ytimg.com` ETag version |
| `durationSeconds` | `contentDetails.duration` (ISO-8601 → seconds) |
| `isShort` | `/shorts/<id>` HEAD probe (with `knownShortIds` + API portrait/`#shorts` fallback) |
| `isLive` | `detectIsLive()` (`liveStreamingDetails` / `liveBroadcastContent` / `live` tag, excluding confirmed Premieres and `manualTypeOverride` of `video`/`short`) |
| `isPremiere` | omitted when false; `true` for confirmed Premieres (carried forward) |
| `isUpcoming` | omitted when false; `true` when `liveBroadcastContent === 'upcoming'` or `isPremiere && durationSeconds === 0` |
| `isEvent` | derived from `event`/`events`/`con`/`panel` tags |
| `playlists` | tracked FYC playlist membership (omitted when empty) |
| `viewCount` | `statistics.viewCount` |
| `publishedAt` | `actualStartTime` / `scheduledStartTime` / `snippet.publishedAt` |
| `youtubeTags` | `snippet.tags` |
| `platform` | constant `"youtube"` |
| `lastSyncedAt` | sync run timestamp |

### Fields that are editorial-only (never overwritten)

`contentStatus` (except auto-promoting `needs-review` / aired `upcoming`, holding active `upcoming`, and retiring vanished docs), `manualTypeOverride`, `manualTaxonomyOverride`, `featured`, `franchises`, `characters`, `coverageType`, `series`, `featuredSeries`, `seriesAccent`, `editorialNotes`, `editorial`, `sortDate`, `badge1`, `customHeroLogo`, `customHeroBrandLabel`.

Local editorial review happens in `/local-cms` (dev-only).

---

## Secrets & Environment Variables

Set in `.env` locally (git-ignored) and in GitHub Actions secrets / Cloudflare Worker secrets:

| Variable | Where | Purpose |
|---|---|---|
| `YOUTUBE_API_KEY` | GitHub Actions, Worker, `.env` | YouTube Data API v3 key. Reads channel uploads + video details. |
| `YOUTUBE_CHANNEL_ID` | GitHub Actions, `.env` | Channel to ingest (`UCXqU6781pQgYXDExLvMw2Og`). |
| `WEBSUB_SECRET` | GitHub Actions (`renew-websub.yml`), Worker | HMAC-SHA1 secret shared with YouTube WebSub hub. |
| `GITHUB_DISPATCH_TOKEN` | Cloudflare Worker | Token used by `/api/youtube-webhook` to call `workflow_dispatch` on `sync-youtube.yml`. |

None of these uses a `PUBLIC_` prefix, so none is exposed to the browser.

---

## Google Cloud Setup

### 1. Create a project (if you don't have one)

1. **https://console.cloud.google.com** → project dropdown → **New Project**.
2. Name it (e.g. `beunconventional-media`) → **Create**.

### 2. Enable the YouTube Data API v3

1. **APIs & Services → Library**.
2. Search **YouTube Data API v3** → **Enable**.

### 3. Create an API key

1. **APIs & Services → Credentials → Create Credentials → API key**.
2. Copy the key.
3. **Restrict it** (recommended): **Edit API key** →
   - **API restrictions** → restrict to **YouTube Data API v3**.
   - **Application restrictions** → for a build/server key you can leave "None"
     or restrict by IP if you run the sync from a fixed server.

### Quotas & rate limits

- Default free quota: **10,000 units/day**.
- Costs used by this pipeline:
  - `playlistItems.list` (uploads listing) — **1 unit** per page (50 videos/page).
  - `videos.list` (details) — **1 unit** per call (50 videos/call).
  - So a full sync of ~N videos costs roughly `2 × ceil(N / 50)` units — a few
    units for a typical channel. **Cheap.**
- ⚠️ Not used here, but note for #20: `search.list` (live detection) costs
  **100 units/call** — cache aggressively.

---

## Running the Sync

### Initial setup

```bash
cp .env.example .env
# then edit .env and set YOUTUBE_API_KEY and YOUTUBE_CHANNEL_ID
npm install
```

### Dry-run first

```bash
# Reads YouTube, prints what WOULD be written. Writes nothing.
npm run sync:youtube
```

Review the list. When it looks right, write for real to `src/data/videos.json`:

```bash
npm run sync:youtube -- --execute
```

New videos with ≥1 Tier-1 topic tag are created as `published`. Videos without a
Tier-1 match land as `needs-review` (visible in `/local-cms`). Upcoming Premieres
land as `upcoming` until they finish airing.

### Running again after new videos are published

```bash
npm run sync:youtube -- --execute
```

Idempotent: factual fields refresh while editorial curation is preserved.

### Error handling

- Missing `YOUTUBE_API_KEY` / `YOUTUBE_CHANNEL_ID` → prints `✖ … is required.`
  and exits non-zero.
- A failed API call throws with the upstream reason and exits non-zero.
- If a JSON parse error occurs reading `src/data/videos.json`, the sync halts to
  prevent data loss.
- If YouTube returns fewer than 50% of known YouTube docs, retirement is skipped.

### Troubleshooting

| Symptom | Likely cause / fix |
|---|---|
| `quotaExceeded` | You hit the 10k/day cap. Wait for the daily reset or request more quota. |
| `API keys are not enabled` / 403 | YouTube Data API v3 not enabled, or key restricted too tightly. |
| 0 uploads found | Wrong `YOUTUBE_CHANNEL_ID` (must be the `UC…` channel id, not a handle). |
| Video in `videos.json` not on site | Check `contentStatus` (`needs-review`, `upcoming`, `retired`) or `isLive: true` (real livestream vs Premiere). |
| Edits I made got wiped | Should be impossible for carried editorial fields in `planVideoSync()`. |

---

## Synchronization Behavior

- **Duplicate prevention.** Deterministic `_id` (`youtube-<videoId>`).
- **Updated every sync.** Factual fields (see table above).
- **Intentionally preserved.** Editorial fields carried by `planVideoSync()`.
- **Deleted or private YouTube videos.** Never deleted — moved to
  `contentStatus: "retired"` with a `retiredAt` timestamp when the fetch passes
  the completeness safety floor.

---

## Taxonomy-as-Code (epic #34)

YouTube tags are the taxonomy source. The sync builds a keyword dictionary from
`src/data/videos.json` on every run and derives each video's topics + hubs from
exact, normalized matches.

| Tier | Maps to | Keywords live on | Example tags |
|---|---|---|---|
| 1 — Category (mandatory) | `topic` docs | `topic.youtubeSyncKeywords` | `film`, `tv`, `gaming`, `events` |
| 2 — Brand hubs | `featuredBrand` docs | `featuredBrand.youtubeSyncKeywords` | `marvel`, `dc` |
| 3 — Event hubs | `event` docs | `event.youtubeSyncKeywords` | `san diego comic-con` |

Matching is case- and punctuation-insensitive. Videos matching ≥1 Tier-1 keyword
auto-publish (`contentStatus: "published"`, unless held at `"upcoming"`); zero
matches → `Uncategorized` + `requiresReview: true` + `needs-review`. Set
`manualTaxonomyOverride: true` to lock a video's taxonomy against re-syncs.
