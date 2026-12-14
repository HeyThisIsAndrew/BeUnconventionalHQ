# Proposal: `/fyc/oscars-2026` to `/fyc/oscars-2027` (NOT IMPLEMENTED)

Status: **proposal only, awaiting the owner's written approval.** Nothing in
this document has been done. The live route stays `/fyc/oscars-2026` and
`fyc.json` keeps `"slug": "oscars-2026"` (the brief, 2026-12-13: "DO NOT
change the existing URL slug without Andrew's explicit written approval").

## Why it comes up

Update 2026-12-14: the owner put the branding back on the FILM year
(FYC/26, "FYC Oscars 2026", OSCARS 2026), which matches the address, so the
mismatch below no longer exists and this proposal has no reason to run. The
original reasoning is kept for the record.

The visible branding named the ceremony year (FYC/27, "FYC Oscars 2027",
OSCARS 2027, the 99th Academy Awards, March 2027), while the address still
names the year the season began. That mismatch is cosmetic for readers and
search engines; the address is not shown on the page. The coverage tag
(`FYC Oscars 2026` on Substack and YouTube) is a separate contract and is
**not** part of this proposal: renaming it would orphan every tagged piece.

## What a migration would touch

| Area | Today | Change needed |
|---|---|---|
| Canonical route | `src/pages/fyc/[season].astro` builds `/fyc/<slug>` from `fyc.json` | Change `slug` to `oscars-2027`. The page, `/fyc` forward (`astro.config.mjs` `redirects['/fyc']` via `fycRedirectTarget()`), `/fyc/archive`, the homepage slide (`HomeSpotlightBar.astro`), the /featured card (`featured/index.astro`), the FYC badge (`fyc-badge.ts`) and the newsletter hub link (`dispatch.json.ts`) all derive from `slug`, so they follow with no code change. |
| Redirect | none | Add a permanent 301 `/fyc/oscars-2026` to `/fyc/oscars-2027` in `astro.config.mjs` `redirects` (the file's existing pattern; `public/_redirects` holds no FYC rule). Keep it for at least a year. |
| Incoming links | Shared links in iMessage, social posts, the HQ Dispatch emails already sent | Covered by the 301. Sent emails cannot be edited, which is why the redirect must stay. |
| Internal navigation | Every internal link is built from `slug` (above) | None beyond the slug. `scripts/fyc.test.mjs` asserts `OSCARS.slug === 'oscars-2026'`; that assertion would be updated in the same change, deliberately. |
| Canonical metadata | Layout emits a self-canonical for the page | Follows the new route. The old URL never renders a page (it is a redirect), so it carries no canonical of its own. |
| Open Graph | `og:url` is the page; `og:image` is `/assets/fyc/fyc-og-oscars-2027-1200x630.jpg` with width, height and alt | No image change. Crawlers cache a card by the shared URL, so links already shared keep their old card until the crawler refetches. |
| Structured data | The FYC page emits none | None. |
| Sitemap | `/fyc/oscars-2026` is in the sitemap; `/fyc` is filtered out as a forward | The new route enters automatically. Add the old route to the sitemap filter list beside `/fyc` so a redirect is never advertised (the file's own rule). |
| SEO | The page is new (December 2026) and has little accumulated equity | A 301 passes it on. Expect a short re-crawl period. Request re-indexing of the new URL in Search Console after deploy. |
| Tests and runbooks | The e2e suites open `/fyc/oscars-2026` and the unit tests pin the slug | Update `scripts/e2e-fyc-*.test.mjs` `URL_PATH`, `scripts/fyc.test.mjs` and any runbook examples in the same change. |

## Recommendation

Do it once, before wider promotion of the hub, or not at all this season. The
cost is small because every link derives from one field; the risk is limited
to links already shared, which the 301 covers. If approved, the change is one
`fyc.json` edit, one redirect, one sitemap filter entry, and the test and
runbook updates listed above, shipped together and verified on a branch
preview (old URL returns 301 to the new one; new URL 200; canonical, og:url
and sitemap name only the new URL).
