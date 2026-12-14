# FYC 2026–2027: editorial review list and press readiness

Written 2026-12-10 with the FYC-036 to FYC-058 / NEWS-001 to NEWS-011 pass on
`feat/fyc-hub`. Everything below is a decision for the owner. Nothing in this
list has been assumed; where the build needed a value, it ships the cautious
one and the item says so.

## 1. Decisions waiting on you

| # | Item | What ships now | What you decide |
| --- | --- | --- | --- |
| 1 | **Academy schedule** | **Done 2026-12-10.** All 9 dates confirmed against oscars.org and the Academy Press Office; deadline (5:00 PM), nominations voting (9:00 AM to 5:00 PM) and broadcast (4:00 PM PT) times added; `verified: true`. | Only if the Academy changes a date. |
| 2 | **Announcement times** | Shortlists (Dec 15) and nominations (Jan 21) have no time: the Academy has not published one. | Add one only when the Academy publishes it. |
| 3 | **Category list** | **Done 2026-12-10.** The 24 categories confirmed against Rule One of the 99th rules; Stunt Design starts at the 100th; Original Musical not activated. | Nothing. |
| 4 | **Hexed, Animated Feature, HQ Spotlight** | A PROPOSAL (`approved: false`). Shown on preview builds labelled "(Proposed)", never in production. | Approve it, change the status, or delete the entry. Also confirm Hexed is a 2026 release entered in Animated Feature. |
| 5 | **Best Picture Race** | Not rendered: no approved Best Picture entries. No review was promoted to contender. | Which films, if any, are your Editorial Contenders, each with your own one-line `analysis`. |
| 6 | **Acting and directing** | Major Categories shows one compact line per category ("No HQ coverage filed under ... yet"). No names were inferred from reviews. | The people you want to spotlight, and the coverage that supports each. |
| 7 | **Coyote vs. Acme** | In the archive as coverage, with no category. | Whether it is in the 2026 eligibility year (its release history is unusual) and whether it belongs in any category. |
| 8 | **Hexed filmmaker Q&A** | Listed as Q&A coverage only. The Inside Awards Season section says "interview" by format and claims no access. | How you want the Q&A described: who it was with and in what setting, in your words. |
| 9 | **Cover Story** | `coverStoryId` unchanged (Hexed). It is labelled as the HQ's spotlight, not an Academy designation. | Keep or change. |
| 10 | **Coverage tag** | `FYC Oscars 2026`, unchanged so existing tagged posts keep their place and `/fyc/oscars-2026` keeps its URL. Visitors see "Oscars 2027" and "2026–2027 Season". | Keep, or approve renaming the tag (every tagged post must be retagged the same day). |
| 11 | **Newsletter window** | `mode: auto`, Jan 4 to Mar 21, 2027 (ceremony week plus one), 3 stories, no picks. | Confirm or change the window and cap; add picks per issue. |
| 12 | **First issue's publish day** | The draft day names the week unless set. | Before the Week 01 run: `node scripts/trigger-kit-draft.mjs --publish-date 2027-01-04` (or the real day). |
| 13 | **Sent-issue archive** | Empty. Kit's broadcast list could not be read from the build session (the Kit MCP needs a paid plan). | Confirm in Kit that nothing has been sent, then add each sent issue to `src/data/dispatch-archive.json` after it goes out. |
| 14 | **Share image** (season `ogImage`, `/assets/fyc/fyc-og-oscars-2026-1200x630.jpg`, 1200x630 with `og:image:width/height/alt`) | The approved DVE studio wall with the FYC/26 mark (the film year, the owner 2026-12-14, reversing the 2026-12-13 ceremony-year FYC/27 card, which stays on disk for links already shared) and "FOR YOUR CONSIDERATION · 99TH ACADEMY AWARDS" (2026-12-13, the owner: the preview link unfurled blank). The plain wall (`fyc-og-1200x630.jpg`) is the fallback for a season with no card. | Settled: the card carries the season's mark (FYC/26), which was the open question's own remedy. |
| 15 | **Film Collection descriptions** (revised 2026-12-12) | **No film shows a line.** They used to show the newest article's standfirst, which described the PIECE, not the film: a news story about AMC's Dune popcorn buckets under Dune: Part Three, and a first-person opinion line under Hexed. A line now comes only from film-level copy you wrote. Films waiting for one: **Coyote vs. Acme**, **Dune: Part Three**, **Hexed**, **The Invite**. | One or two sentences per film (25 to 45 words), in your words, as `synopsis` on the film's entry in the season's `titles` (or `summary` on an approved awards entry). Nothing was written for you. |
| 16 | **Film Collection artwork** (2026-12-12) | Each film shows its newest article's COVER image: Hexed the Disney HEXED promo art, Dune: Part Three its poster banner, Coyote vs. Acme and The Invite their own covers. A hardcoded "Nth body image" override (Hexed, Resident Evil, The Last House) was removed: on Hexed it showed a red-carpet portrait of a cast member. No film is currently without art. | To choose a different picture for a film, set `image` on its `titles` entry. A film with no article cover would show no picture rather than a video thumbnail. |

## 2. Press readiness, from a publicist's view

Question asked: would an awards publicist reading /fyc see a credible outlet to
invite to screenings and junkets? Assessed on what is on the page and the
site, with nothing invented to fill a gap.

### In place

- **A direct, real contact.** PRESS & PUBLICITY carries your copy and
  press@beunconventionalhq.com (the inbox the ethics, privacy, events and
  collaborations pages already use), with links to the media kit,
  collaborations and editorial standards.
- **Standards are public.** `/ethics` is indexable and linked from the
  press block.
- **Statuses are not overstated.** Six distinct statuses; Academy statuses
  need a source and are never inferred. A publicist will not find a film
  called a "contender" because it was reviewed.
- **Dates are the Academy's**, in LA time, with a visible ceremony number
  and date, and no invented "season start".
- **Coverage is real and dated**: reviews, video reviews and a filmmaker
  Q&A, each with date, studio and format, filterable by film, category and
  type.
- **Technical:** canonical URL, in the sitemap, structured title and
  description, its own share image (new), no horizontal overflow at 320 to
  2560px, no console errors, and every video plays in place with a Watch on
  YouTube link.

### Gaps (editorial, yours to close)

1. **Volume.** Real season-tagged coverage is thin. The preview fills the
   page with mock coverage; production shows only what is tagged. Most of
   what a publicist would judge is the next few weeks of tagged reviews and
   interviews.
2. **No point of view on the race yet.** With no approved entries, Best
   Picture Race is absent and Major Categories is one line per category.
   That is honest, but a publicist reads it as "not covering the race".
   Items 5 and 6 above close it.
3. **Audience figures are not on /fyc.** The media kit has them; the hub
   only links to it. Putting a figure on the hub is your call, and it must be
   a current number from the media kit, never a round one.
4. **No byline or about line on the hub.** Who writes this is one click
   away (/about), not on the page. A one-line "Coverage by Andrew ..." in your
   words would answer it.
5. **Q&A access is undescribed** (item 8). A publicist asks "who did you
   talk to, and where". The page deliberately says nothing until you do.

### Gaps (technical, closed in this pass)

- Generic share image: fixed (item 14 asks you to confirm the art).
- Press contact: added.
- Inconsistent season wording (Oscars 2026 vs. 2027): one source,
  `seasonInfo()`, everywhere including /featured, the homepage and the
  newsletter.

### Not done, on purpose

No credentials, partnerships, studio relationships, invitations, subscriber
counts, audience statistics, event access or endorsements appear anywhere,
and none were drafted for you.
