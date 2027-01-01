# Social distribution Worker (hq-social-blast)

Announces every new article and long-form video on Bluesky, Threads, the
Facebook Page and Instagram (official APIs), and on X and Substack Notes
through Buffer's API. Until a platform is live, X and Substack Notes are
emailed as ready-to-post drafts; YouTube Community is always a draft.
Issues #281 (copy engine), #282 (live platforms), #284 (draft queue), #286
(portable config). Code: `social-blast-worker/`. Tests:
`scripts/social-blast.test.mjs`.

**It ships in dry run.** Nothing posts anywhere until you name a platform in
`LIVE_PLATFORMS` AND approve the templates it is allowed to use.

**Status (2026-12-09): everything is live** (the owner's call):
`LIVE_PLATFORMS: "bluesky,threads,facebook,instagram,x,substack,linkedin"`.
YouTube Community has no posting API and stays a draft in the report email;
TikTok is parked. To switch a platform off, remove it from `LIVE_PLATFORMS`
in `social-blast-worker/wrangler.jsonc` and merge.

**Re-posting a story on platforms switched on after it ran**:
`node --env-file=.env scripts/trigger-social-blast.mjs --repost <story link>`
(the link is its `guid` in /dispatch.json). It clears only results that never
went up (preview, draft, blocked, missing key, and a failure the platform
refused, e.g. an expired token you have since renewed: it gets fresh attempts) on the platforms
live now, so a story already posted somewhere is never posted there twice.

## How it works

```
Substack / YouTube sync → commit → deploy.yml builds the site
  → /dispatch.json (the newest 20 stories, same list as /dispatch.xml)
  → deploy.yml nudges POST /blast (signed)   ┐
  → cron every 15 minutes                    ┴→ one Durable Object, one run at a time
      → new story? pick a template per platform (templates.json, rotating)
      → live platform: post · not live: preview, or a draft for X/Substack/YouTube
      → one report email to ALERT_EMAIL
```

- **First run announces nothing.** It records every story already in the
  feed, so switching the engine on never blasts the back catalogue.
- **One story, one post per platform.** State lives in a Durable Object (not
  KV, which is eventually consistent and would let two overlapping runs both
  post). A platform is marked in-flight before its request goes out.
- **Failures.** One platform failing never stops the others. A failure that
  certainly did not post is retried up to 3 times, with the same text. A
  failure that MIGHT have posted (the request went out, no answer came back)
  is reported as "unknown" and never retried: check the platform by hand.
- **Old stories are skipped.** A new story published more than
  `MAX_AGE_HOURS` (72) before it reached the feed is reported, not posted.
- **At most `MAX_ITEMS_PER_RUN` (3) stories per run**, oldest first. The rest
  go out on the next run.
- **Every run that did something sends one email**: what posted (with links),
  what failed, the dry-run text, and the X / YouTube drafts with a one-tap
  "Open in X" composer link. An email Resend could not send is kept and sent
  on the next run.
- **Dry run is final per story.** A story previewed while a platform was in
  dry run is never posted there later, so going live never floods a feed with
  last week's stories.

Posts use the platform's link card: Bluesky gets the composed 1200x675
dispatch image as the card picture; Threads and Facebook build the card from
the page's own preview image. Links are the site URL for articles and the
YouTube watch URL for videos (the same links /dispatch.xml carries).
Instagram posts the story's **branded 4:5 card** (owner, 2026-12) with the
text as its caption; captions cannot carry links, so the URL there is plain
text. The card is 1080x1350: the crown and the story's section (Film,
TV, Games, Events) small at the top, the
whole picture edge to edge, the headline in Oswald, the address and "Link in bio"
at the foot, over a blurred copy of the picture. It fills the feed and
survives the profile grid's 3:4 crop, which a 16:9 picture does not.
`npm run sync:dispatch-cards` (scripts/sync-instagram-images.mjs, design in
scripts/instagram-image.mjs) draws one per story in headless Chrome, from the
newsletter image, and commits it to public/dispatch/instagram/ with
src/data/instagram-images.json; both nightly syncs run it after the
newsletter images. /dispatch.json offers it as `instagramImageUrl` only while
its signature still matches the story's headline, kind and picture, so an
edited headline is never posted on an old card; without a current card
Instagram posts the plain dispatch image. Old cards ARE pruned (Instagram
copies the picture when it posts). To change the design, edit
instagram-image.mjs and bump `INSTAGRAM_CARD_DESIGN` in
src/lib/instagram-card.ts so every card is redrawn. The report email shows
the picture Instagram will post. X gets the URL
at the end of the text and builds its own card from it (keep it inside the
first 280 characters). Substack Notes get the story as a link card through
Buffer's `metadata.substack.linkAttachment`, so no URL is added to the text;
Substack builds the card itself. A post Buffer accepts is queued for
immediate posting, not confirmed delivered: if the network refuses it later,
Buffer shows the error on the post in its dashboard.

- **Link tracking (2026-12).** Every link to the site carries
  `utm_source=<platform>&utm_medium=social&utm_campaign=autopost`
  (`trackedLink()` in `copy-engine.mjs`), in the text and in the link card,
  so Google Analytics (Reports > Acquisition > Traffic acquisition, filter
  Session campaign = autopost) shows which platform's posts bring readers.
  Video links are YouTube watch pages, which Analytics never sees, so they
  are left untagged. Tags already on a link are never overwritten.
- **One title hashtag (2026-12), Instagram only (and TikTok, which is parked).** The
  site works out the movie, show or game a story is about
  (`workTitle` in `/dispatch.json`, `src/lib/work-title.ts`): a story tag
  the headline also says, never a brand (any Featured hub, so no #Marvel or
  #Netflix), an event, our own name or a generic word; trailing format words
  ("review", "trailer") are dropped. No such tag, no hashtag. It is added on
  its own line only if it fits the platform's limit.
- **Threads gets a TOPIC, not a hashtag** (owner, 2026-12: Threads does not
  use hashtags). The same name goes in the API's `topic_tag` (added July
  2025; one topic per post, 1 to 50 characters, no full stops or
  ampersands, so "Coyote vs. Acme" is sent as "Coyote vs Acme"). The report
  email shows it as "Threads topic". Meta's docs do not say whether spaces
  or a link card change anything, so the first live Threads post is the real
  test; a refusal comes back in the report email.
- **No hashtags anywhere else.** YouTube Community shows them as plain text,
  so no template writes one (`#NerdCulture` was removed from seven YouTube
  templates); a test fails if one comes back.
- **The report shows the link card.** Bluesky, Threads and Facebook attach
  the link as a preview card rather than putting it in the text, so the
  email prints "Link card (attached, not in the text)" with the exact tagged
  URL under those posts.
- **A platform added later applies to new stories only.** Each story's
  record lists the platforms it was planned for, so adding Instagram or
  Substack never sends them last week's stories.

## Wording: `social-blast-worker/templates.json`

Edit it on GitHub. `deploy-social-blast.yml` deploys the change within a few
minutes, so it applies from the next run. No code change.

- Variables: `{{title}}` `{{summary}}` `{{section}}` `{{type}}` `{{url}}`. A
  template that needs a variable the story lacks (no summary, no section) is
  skipped. If none fit, that platform is **blocked** for the story and the
  email says why. Nothing is ever guessed.
- `"approved": true` is what allows a template to post LIVE. Every approved
  template also carries `"approvedOn"`, the date the owner approved it; the
  tests fail on an approved template without one. Unapproved templates still
  appear in dry-run previews and in X / YouTube drafts.
- **2026-12-22:** the owner replaced the set with templates in his own words
  (ids start `andrew-`), keeping six older ones. Every older YouTube Community
  template was removed. The 2026-11-07 set sounded like AI wrote it: do not
  bring it back, and never reword his. The original placeholder drafts are kept
  with `"retired": true`. To drop one, edit the file on GitHub.
- `"platforms": ["youtube"]` limits a template to some platforms. A platform
  with templates of its own uses only those (that is how YouTube gets
  question-style posts).
- **LinkedIn (2026-12) has no templates of its own.** It posts exactly the
  Facebook Page text for the same story (`SAME_TEXT_AS` in
  `copy-engine.mjs`), with the link at the end tagged `utm_source=linkedin`
  (Facebook shows its link as a card, so its text has none). Live, it follows
  the Facebook template's approval: if Facebook's text is from an unapproved
  template, or Facebook was blocked, LinkedIn is blocked and reported. Until
  `linkedin` is in `LIVE_PLATFORMS` it is a draft in the report email with an
  "Open in LinkedIn" link.
- **Substack Notes carry the link in the text** (2026-12), as well as the
  link card. A template that writes `{{url}}` itself is never given a second.
- A template's full stop straight after a value that already ends a sentence
  is dropped ("Drama?." becomes "Drama?").
- `"retired": true` stops using a template without deleting it.
- `"paused": "YYYY-MM-DD"` rests a template and keeps its approval: it is
  never picked, live or in a preview. Delete the field to bring it back.
- Rotation: never the template used last time on the same platform for the
  same content type (unless it is the only one that fits the story), and different templates across platforms for one story.
- Content type: a video uses `video`; an article in a `sectionMap` section
  (`Events`) uses `event`; otherwise `typeMap` by content type (Review,
  Analysis, News); anything else, an Editorial or a piece with no format tag
  included, uses `story`. The type comes from `src/lib/story-type.ts`.
- Limits: Bluesky 300 graphemes, Threads 500, X 280 (a link counts as 23),
  Instagram 2,200; Facebook, Substack Notes and YouTube have house limits.
  Only `{{summary}}` is ever trimmed; a title that does not fit skips the
  template.

## Prepare an Instagram image locally (3:4 and 4:3)

A preview for your eyes only. It never posts, approves, queues or uploads, and
it does not change the live 4:5 cards above. No build or login is needed: it
reads the committed stories and pictures.

```sh
npm run preview:instagram                                   # the stories you can choose
npm run preview:instagram -- --story RqaB36H9q-4            # both sizes, one selected
npm run preview:instagram -- --story RqaB36H9q-4 --ratio 3:4    # choose the other one
```

`--story` takes an article's slug or a video's YouTube id. The files go in
`instagram-drafts/`, which git ignores: the JPEGs, and a `.draft.json` holding
the caption and exactly ONE `image`, the selected one.

| `--ratio` | Draws | Selected |
| --- | --- | --- |
| left off, or `both` | both, for comparison | the recommended size |
| `auto` | one | the recommended size |
| `3:4` | 1080 x 1440 | that one |
| `4:3` | 1440 x 1080 | that one |

- **Recommended**: 3:4 for every article. For a video, 4:3 when its picture is
  wider than tall, otherwise 3:4. It goes by the picture really used, after
  the camera's rotation, so `--art` can change it.
- **Reset**: run it again without `--ratio`. Nothing is remembered.
- `--art FILE` uses another original. It is required when there is no whole
  copy of the picture on disk (the list says so). `--title "Headline | Subtitle"`
  changes the words on the picture, never the caption. `--out DIR` saves elsewhere.
- The same label rules as the live card: the crown, then FILM, TV, GAMES or
  EVENTS. A small page or play mark tells an article from a video.
- A headline too long to read stops with a message and leaves the last draft.
- Shorts, live streams, channel originals and future stories are refused. An
  older story can be previewed, but the Worker's 72 hour limit still applies.
- The caption is the engine's own, with no memory of past posts, so the real
  run may pick a different approved template.

Design: `scripts/instagram-post-image.mjs`. Tests: `scripts/instagram-prepare.test.mjs`
(in `npm test`) and `scripts/e2e-instagram-prepare.test.mjs` (draws them in Chrome).

**Before either size could go live** (not done, needs the owner's go-ahead):

1. **3:4 cannot be posted by the Worker today.** Meta's publishing API says an
   image "Must be within a 4:5 to 1.91:1 range", and 3:4 is taller than 4:5.
   Post 3:4 by hand in the app, or keep 4:5 for automatic posts. 4:3 is allowed.
2. `cardSignature()` in `src/lib/instagram-card.ts` covers the design number,
   title, section and picture path. It would also need the ratio, article or
   video, any title override, and a hash of the picture's CONTENT, because
   replacement art can keep the same path. Bump `INSTAGRAM_CARD_DESIGN` so
   every card is redrawn.
3. `instagramCardUrl()` refuses any card that is not 1080x1350, and the
   manifest holds one card per story. Both must learn the chosen size, and
   `instagram-card.test.mjs` with them. Until the redraw lands, Instagram
   falls back to the plain 16:9 picture.
4. An override would have to be saved with the story (`editorial`, which the
   syncs preserve), or the next sync would draw the recommended size again.
5. The profile grid shows a 3:4 tile cut from the middle, so a 4:3 card loses
   the ends of its headline there.

## Setup (owner, once)

1. **GitHub secrets** (repo → Settings → Secrets and variables → Actions).
   Already set: `CLOUDFLARE_API_TOKEN`, `WEBSUB_SECRET`, `RESEND_API_KEY`.
   Add the ones for each platform you want:

   | Platform | Secrets | Where |
   |---|---|---|
   | Bluesky | `BLUESKY_IDENTIFIER` (handle), `BLUESKY_APP_PASSWORD` | Bluesky → Settings → Privacy and security → App passwords. Never the account password. |
   | Threads | `THREADS_USER_ID`, `THREADS_ACCESS_TOKEN` (long-lived) | A Meta app with the Threads use case, permissions `threads_basic` + `threads_content_publish`. Development mode is enough for your own account. |
   | Facebook Page | `FB_PAGE_ID`, `FB_PAGE_ACCESS_TOKEN` | A Page token with `pages_manage_posts` + `pages_read_engagement`, derived from a long-lived user token so it does not expire. |
   | Instagram | `IG_USER_ID` (the Instagram professional account id), `IG_ACCESS_TOKEN` (the Facebook Page access token) | The same Meta app (Instagram API with Facebook Login): permissions `instagram_basic`, `instagram_content_publish`, `pages_read_engagement`, plus `pages_show_list` to find the account; add `ads_management` or `ads_read` only if your role on the Page comes through Business Manager. The account must be a Business or Creator account linked to the Facebook Page. App Review is not required for an app that only serves a business you own (Meta's App Review table, Standard Access). `IG_GRAPH_HOST` in wrangler.jsonc is `graph.facebook.com` for this setup. Meta fetches the image itself (crawler `facebookexternalhit` / `meta-externalfetcher`); the first live post proves the site's bot protection lets it through, and if not the email says "Meta could not use the image". |
   | X, Substack Notes, LinkedIn Page | `BUFFER_API_KEY` | A free Buffer account (3 channels, all used: X @BeUnconHQ, the Substack publication, the be-unconventional-hq LinkedIn Page; set up 2026-12). Buffer → Settings → API → create a key. The channel ids are already in `wrangler.jsonc` (`BUFFER_X_CHANNEL_ID`, `BUFFER_SUBSTACK_CHANNEL_ID`, `BUFFER_LINKEDIN_CHANNEL_ID`); to check them, list them with `BUFFER_API_KEY=… node scripts/buffer-channels.mjs` (X shows as service `twitter`). The free plan's lifetime cap is 8 connections per network, so don't connect and disconnect to test. |

2. **Deploy**: Actions → "Deploy social distribution Worker" → Run workflow
   (or merge anything under `social-blast-worker/`). The workflow deploys,
   then copies whichever secrets exist onto the Worker.
3. **Within 15 minutes** the first run records the current feed. Nothing is
   emailed for that.
4. **Preview any time**: `WEBSUB_SECRET=… node scripts/trigger-social-blast.mjs --inspect`
   prints what the next run would post and changes nothing.

## Going live, one platform at a time

1. Approve templates in `templates.json` (`"approved": true`; done for every
   content type on 2026-11-07, see above). At least six
   per content type you publish keeps rotation working across all
   platforms. A live platform with no approved template for a story is
   blocked and reported, never posted with an unapproved one.
2. In `social-blast-worker/wrangler.jsonc`, set
   `"LIVE_PLATFORMS": "bluesky"` (comma list:
   `bluesky,threads,facebook,instagram,x,substack,linkedin`; YouTube Community can
   never be live).
3. Merge. The next new story posts there; everything else stays a preview.

Back to dry run: set `LIVE_PLATFORMS` to `""` and merge.

Do not change these in the Cloudflare dashboard: the next deploy overwrites
dashboard vars with `wrangler.jsonc`.

## Threads token

Long-lived Threads tokens expire after 60 days unless refreshed. The Worker
refreshes it daily (starting a day after you set the secret, because Threads
refuses to refresh a token less than a day old) and keeps the refreshed token
in its Durable Object. A failed refresh is emailed. If you set a new
`THREADS_ACCESS_TOKEN` secret, the Worker notices and switches to it.
The refresh runs whether or not Threads is live, so the token stays alive
while the platform is still a preview.

**The Threads app ID and app secret are not needed.** The refresh call
takes only the token itself. They are needed once, by hand, only to turn a
1-hour token into a 60-day one; save the 60-day (long-lived) token. If a
1-hour token is saved by mistake, it dies before the first daily refresh
and the failure email says so.

**`META_ACCESS_TOKEN` is not this Worker's.** It is the older token the
site's own Instagram and media kit syncs read (`sync-instagram.yml`,
`sync-media-kit.yml`, `sync-youtube.yml`). The Worker reads only
`IG_ACCESS_TOKEN` and `FB_PAGE_ACCESS_TOKEN`; do not rename or remove
either side.

## Triggers

- **Cron, every 15 minutes.** The safety net; on its own it is enough.
- **`deploy.yml` → `scripts/trigger-social-blast.mjs`** after each production
  deploy, so a new story goes out minutes after it is live. This step is
  `continue-on-error`: the social Worker being down never fails a site deploy.
- Both are signed with the shared automation HMAC (`WEBSUB_SECRET`,
  `src/lib/automation-auth.mjs`), the same scheme the Substack watcher uses.
  A replayed request can only cause one more run, and runs are idempotent.

The Worker reads `/dispatch.json` and the dispatch images through a service
binding to the site Worker (`HQ_SITE`). The domain's bot protection refuses
datacenter IPs, the binding does not cross it.

## What it will never do

- Post to YouTube Community. It has no posting API; it is a draft in the
  email, always (#284).
- Post to X or Substack any way but Buffer's API. X's own API charges per
  post (since 2026) and Substack has no public posting API; Buffer is an
  official partner of both. Only top-level Substack Notes are posted, never
  articles: Substack stays the place you write.
- Use AI-written copy, scrapers or unofficial endpoints.
- Post a channel original (owner's rule, 2026-12). A video tagged
  **"channel vlog"** or **"channel update"** on YouTube (any case or
  spacing) is the channel talking about itself: vlogs, side quests, BTS of
  the HQ. `/dispatch.json` marks it `noSocial: true`
  (`src/lib/channel-original.ts`) and the Worker records it as skipped in the
  report, on every platform, before any copy is written. A repost cannot
  override it. It still goes in the newsletter. "BE Unconventional HQ" and
  "behind the scenes" are NOT markers: coverage videos carry them too.
  Tag it before publishing: the cron runs every 15 minutes and the tag only
  counts once the YouTube sync and the deploy after it have run.

## Not built yet

- The Google Sheet queue and calendar scheduler (#285, Phase 2). Drafts go by
  email for now (owner's decision, 2026-10-30).
- Instagram Stories (#283). The API cannot add link stickers; feed posts
  are built (above).
- TikTok is PARKED, not deleted (owner, 2026-12: posted by hand for now,
  code kept for later). `postTiktok` in `platforms.mjs` makes a Buffer PHOTO
  post of the story's dispatch image with the text as caption, titled from
  the headline; its secret list, limit and hashtag rule are in place, and
  `BUFFER_TIKTOK_CHANNEL_ID` is empty in `wrangler.jsonc`. It is listed in
  `PARKED_PLATFORMS` (copy-engine) and in none of the lists the Worker runs,
  so it is never posted or drafted, even if named in `LIVE_PLATFORMS`. To
  bring it back: connect TikTok in Buffer (the free plan's three channels
  are taken, so that means a paid plan or dropping one), set the channel id,
  move `tiktok` from `PARKED_PLATFORMS` into `ALL_PLATFORMS` and
  `LIVE_PLATFORMS` (and `DRAFT_PLATFORMS`), then name it live. Buffer shows
  no complete TikTok photo example, so the first live post is the real test.
  TikTok's own API is no route: it posts privately until an app passes an
  audit that does not accept single-account tools.
- `/dispatch.json` does not yet carry the pre-rendered Kit story boxes that
  #273 asks for; that belongs with the Kit draft Worker (#272).
