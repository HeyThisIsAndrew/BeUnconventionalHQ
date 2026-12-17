# Updating THE HQ DISPATCH in Kit (the redesign, December 2026)

Step by step for putting the new newsletter design into Kit. Full runbook:
`scripts/hq-dispatch.md`.

## Why this is a manual step

- **The Claude Kit connector (MCP) cannot do it.** It refuses every call on
  Kit's free plan, and even on a paid plan it has no tool that edits an email
  template.
- **The newsletter does not need the connector.** It runs through our own
  Kit Worker (`dispatch-kit-worker/`), which uses its own Kit API key and
  works on the free plan. Every Thursday at 16:00 UTC it builds a DRAFT in
  Kit (it never sends) from Kit email template **5554176**.
- The story boxes (FEATURED, the four topic slots, ALSO THIS WEEK) and the
  FYC section are not in Kit at all. The site renders them into
  `/dispatch.json`, and the Worker drops them into the draft. They update
  themselves the moment the site is deployed.
- **The only thing Kit keeps its own copy of is the email shell:**
  `email/hq-dispatch/template.html` (masthead, footer, crown, motto). That
  copy is what you paste.

## Before you start

1. The branch must be **merged and live on beunconventionalhq.com**. The new
   shell loads `https://beunconventionalhq.com/dispatch/header-v3-1200x400.png`
   and `/dispatch/crown-a1-160.png`. Paste earlier and Kit shows broken
   images.
2. Check both load in a browser:
   - https://beunconventionalhq.com/dispatch/header-v3-1200x400.png
   - https://beunconventionalhq.com/dispatch/crown-a1-160.png

## The paste (about 2 minutes)

1. Open `email/hq-dispatch/template.html` in the repo (on `main`, after the
   merge). Select all and copy.
2. In Kit: **Send > Email Templates**.
3. Open the **HQ Dispatch** template (its id is 5554176: the number in the
   URL when it is open). Edit THIS one, do not create a new template: the
   Worker is pinned to that id in `dispatch-kit-worker/wrangler.jsonc`.
4. Switch to the **HTML** editor.
5. Select everything in it, delete, paste the copied file.
6. **Save.**

## Check it (no email goes to readers)

1. Still in the template, use Kit's **Preview**. You should see the new
   masthead (crown + EVERY WEEK / THE HQ / DISPATCH) and, at the bottom, the
   crown, BE YOURSELF. / BE PASSIONATE. / BE UNCONVENTIONAL. (the last line
   red) and the tagline.
2. Optional: send yourself a test from the template (Kit's "Send test").
   Only to your own address.
3. The next Thursday draft (Send > Broadcasts > Drafts) will use the new
   shell automatically. Open it, check it, send it yourself when ready.

## The FYC section

Not a Kit setting, and readers cannot turn it off. It is the owner's switch
in `src/data/fyc.json`, on the season, under `newsletter`:

- `"mode": "auto"` (current): shows only from `activeFrom` to `activeTo`,
  now **2027-01-04 to 2027-03-21** (a proposal; confirm or change).
- `"mode": "on"` / `"off"`: overrides the dates.
- It carries real FYC coverage published since the last issue (your
  `picks` first, `maxStories` rows) and the next Oscars milestone. With no
  new coverage it is a short update with the hub link.

Preview any week locally:

```
node scripts/dispatch-preview.mjs --out week01.html --publish-date 2027-01-04 --fyc on
```

## Do NOT

- Do not paste `post-template.liquid.html` anywhere. It is only for Kit's
  paid RSS route, which we do not use (two routes would build two
  newsletters).
- Do not put a Kit tag with its braces inside an HTML comment in
  `template.html` (Kit renders Liquid in comments; the test guards it).
- Do not change the Worker's vars in the Cloudflare dashboard; the next
  deploy overwrites them from `wrangler.jsonc`.
