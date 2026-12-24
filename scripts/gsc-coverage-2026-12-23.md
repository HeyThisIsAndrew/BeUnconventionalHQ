# Search Console plan, 2026-12-23

Source: the Search Console report collected 2026-12-23 (61 "not indexed"
addresses, every one copied), checked address by address against the live site
the same day. Earlier diagnosis: `gsc-coverage-2026-08-26.md`. Traffic figures
are left out on purpose: this repository is public.

## The short version

- **The live sitemap is healthy.** All 120 pages answer 200, with no redirect
  and no noindex, and on the build each one names itself as canonical.
- **Most of the 61 are not faults.** Old addresses that forward, filter links
  and tracking links are supposed to stay out of Google. A "fix failed" email
  about them is Google saying the forward still exists, which is correct.
- **Four things were wrong**, and they are fixed in PR 328 (section 3, P0/P1).
- **The noindex report can never pass** while `/newsletter` is noindex on
  purpose. Stop pressing Validate on it.
- **PR 320 did not cause this.** No canonical has drifted.

## 1. Root causes, most likely first

| # | Report | Pages | Cause | Verdict |
|---|---|---|---|---|
| 1 | Page with redirect | 25 | 4 are http/www, 8 are renamed or slash addresses, 12 are old `/feed?play=` links whose page script tidies the address, 1 is `/fyc`, which follows the season | Correct. No action |
| 2 | Alternate canonical | 14 | 8 FYC filters, 4 `/feed` filters, 2 social links with tracking tags | Correct. They point to the clean page |
| 3 | Crawled, not indexed | 10 | 5 are not pages (tag script, its folder, live status data, two RSS feeds), 3 now forward, `/press` is already indexed, `/category/tv` is real | One real page |
| 4 | Not found (404) | 4 | `/category` and `/author` were text in the page-transition script that Googlebot read as links; `/intel/hexed-how-` is a story link cut off when shared; `/api/contact` already forwards | **Fixed** |
| 5 | noindex | 4 | `/newsletter` is deliberate. `/media-kit` is indexable now, but Google last looked on Nov 8, when it was not. The other 2 now forward | Request one recrawl |
| 6 | Redirect error | 1 | `/events/`, fixed earlier. Google last looked on Sep 11 | Waiting on Google |
| 7 | Forbidden (403) | 2 | Both now forward to a page that answers 200 | Done |
| 8 | Discovered, not indexed | 1 | The Blue Eye Samurai Season 2 story. Google reached it through a Bluesky link with tracking tags, kept that version, and has never fetched the clean address | Request one crawl |
| 9 | Not in the report | all | `workers.dev` and `pages.dev` served a full second copy of the site without noindex | **Fixed** for `pages.dev`. `workers.dev` relies on its canonicals (see section 3) |

Why noindex pages were in the sitemap: `/media-kit` was noindex until December
2026 and joined the sitemap when it became indexable. Google's copy is older
than the change. Nothing in the sitemap is noindex today.

Cloudflare itself adds nothing harmful. `X-Robots-Tag` is absent from every
page on the real domain; it is on `/api/*`, and Cloudflare adds it to previews.

## 2. Commands to check it yourself

Every sitemap page answers 200 with no redirect (expect one line, `200 0`):

```bash
curl -s https://beunconventionalhq.com/sitemap-0.xml | grep -oE '<loc>[^<]+' | cut -c6- | xargs -P 6 -I{} curl -s -o /dev/null -w '%{http_code} %{num_redirects}\n' {} | sort | uniq -c
```

No sitemap page is noindex (expect no output):

```bash
curl -s https://beunconventionalhq.com/sitemap-0.xml | grep -oE '<loc>[^<]+' | cut -c6- | while read u; do curl -s "$u" | grep -qE 'name="robots" content="[^"]*noindex' && echo "NOINDEX $u"; done
```

The four fixed addresses take one hop (after PR 328 is live):

```bash
for p in category author intel/hexed-how- intel/infinity-vision-why-marvel-and-; do curl -sIL -o /dev/null -w '%{http_code} %{num_redirects} %{url_effective}\n' "https://beunconventionalhq.com/$p"; done
```

`pages.dev` says noindex; the real site and `workers.dev` do not:

```bash
for h in beunconventionalhq.heythisisandrewb.workers.dev beunconventionalhq.pages.dev beunconventionalhq.com; do echo "$h: $(curl -sI https://$h/ | grep -i x-robots-tag)"; done
```

In Search Console, URL Inspection then **Test Live URL** on `/media-kit`,
`/category/tv` and the Blue Eye Samurai story: each should say it can be indexed.

## 3. The fixes

**P0, stop the losses (done in PR 328)**
- `src/layouts/Layout.astro`: the transition script no longer holds
  `/category` or `/author`.
- `public/_redirects`: `/category` to `/feed`, `/author` to
  `/author/andrew-baxter`, and the two cut-off story links to their stories.

**P1, duplicates (done in PR 328)**
- `public/_headers`: `X-Robots-Tag: noindex` for the `pages.dev` host only.
- PR 328 also had a `workers.dev` rule. It was removed the same day: that
  address and the real domain share one cache, so a page opened there first was
  served on the real domain with noindex. Every page's canonical already names
  the real address, which is what keeps that copy out of the results.
- Our own links already went straight to the final address. No change needed.

**P1, search titles (done in PR 328)**
- `/titles`: "Movie, TV and Game Coverage by Title". The masthead is unchanged.
- The 10 title pages without one now have a `seoTitle` and `seoDescription` in
  `title-registry.json`, written only from what each page lists.
- Three articles have a new search title in `seo-overrides.json`. Headlines on
  the page are untouched.
- A one-day premiere that has happened gives its date in the title and a
  past-tense description (`src/lib/event-seo.ts`).

**P2, quality (no code yet)**
- `/category/tv` lists 3 written stories; the rest are videos. More TV writing
  is what gives Google a reason to keep it. That is an editorial decision.
- `robots.txt` line 31, `Content-Signal`, is added by Cloudflare. Google
  ignores it, and the warning is harmless.
- `/fyc` filters and `?play=` links stay crawlable. Blocking them in
  `robots.txt` would stop Google seeing the canonical that explains them.
- The tag script and the RSS feeds will stay in "Crawled, not indexed". They
  are not pages.

## 4. What stops it coming back

`scripts/indexing-health.dist.test.mjs` runs on every build and fails if:
1. a sitemap address is missing, forwards, is noindex, or names another canonical;
2. an indexable page is missing from the sitemap;
3. one of our links goes to an old address or a trailing slash;
4. an inline script holds a path that is not a page;
5. either copy loses its noindex.

`scripts/headers-integrity.test.mjs` fails if a noindex host rule could ever
match beunconventionalhq.com.

## 5. Search Console steps, in order

After PR 328 is live:

1. URL Inspection, then **Request indexing**, for:
   - `https://beunconventionalhq.com/intel/blue-eye-samurai-season-2-trailer`
   - `https://beunconventionalhq.com/media-kit`
   - `https://beunconventionalhq.com/category/tv`
   - `https://beunconventionalhq.com/titles`
   - `https://beunconventionalhq.com/titles/spider-man-beyond-the-spider-verse`
   - the premiere page and the three articles with new search titles
2. **Not found (404)**: press Validate fix. This is the only one to press.
3. **Redirect error**: already being checked. Leave it.
4. **noindex, Page with redirect, Alternate canonical, Crawled not indexed**:
   do not press Validate. They hold addresses that are meant to be there, so
   the check fails every time and sends another email.
5. Sitemaps: submit `https://beunconventionalhq.com/news-sitemap.xml`. It is in
   `robots.txt` but was not in the report's list. Do not remove or resubmit
   the others.

| When | Look for |
|---|---|
| Day 3 to 7 | The requested pages show a new crawl date |
| Day 14 | 404 validation passed, or only new addresses left in it |
| Day 28 | Indexed pages rising toward the sitemap's total; `/events/` gone from Redirect error |
| Any time | A **sitemap** page under noindex, 404 or redirect. That is the one real alarm |

Counts under "Page with redirect" and "Alternate canonical" may keep growing as
stories are shared. That is normal.
