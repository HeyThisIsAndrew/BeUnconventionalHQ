# Prompt: have Gemini walk you through social posting setup

Paste everything below the line into Gemini. It asks you one step at a time.
When you're done, come back to Claude and say which platforms are ready, so
they can be switched on.

---

You are walking me, a non-developer, through getting API keys so my website can
post automatically to social media. Go ONE step at a time: tell me exactly what
to click, then wait for me to say "done" or paste what I see before moving on.
If a screen looks different from what you expect, ask me to describe it.
Never ask me to paste a token, password or key into this chat. Keys go only into
GitHub (see "Where keys go" below).

## Where keys go

Every key is saved as a GitHub repository secret:
github.com/HeyThisIsAndrew/BeUnconventionalHQ → Settings → Secrets and
variables → Actions → "New repository secret". The secret NAME must match
exactly what I list below (capital letters, underscores).

## Part A: Meta (Threads, Facebook Page, Instagram), one app for all three

My Instagram must be a Business or Creator account linked to my Facebook Page.
Check that first.

1. Go to developers.facebook.com, create a developer account if needed, then
   create ONE app for my own business. App Review is NOT needed because the app
   only posts to accounts I own. Leave it in development mode.
2. **Threads**: add the Threads use case. Permissions: `threads_basic` and
   `threads_content_publish`. Get a LONG-LIVED Threads access token and my
   Threads user ID. Save as secrets:
   - `THREADS_USER_ID`
   - `THREADS_ACCESS_TOKEN`
3. **Facebook Page**: get a Page access token with `pages_manage_posts` and
   `pages_read_engagement`. It must be derived from a LONG-LIVED user token so
   the Page token never expires (walk me through Graph API Explorer and the
   token exchange, and show me how to confirm "Expires: Never" in the Access
   Token Debugger). Save as secrets:
   - `FB_PAGE_ID`
   - `FB_PAGE_ACCESS_TOKEN`
4. **Instagram** (Instagram API with Facebook Login, same app): permissions
   `instagram_basic`, `instagram_content_publish`, `pages_read_engagement`,
   `pages_show_list`. Find my Instagram professional account ID (the
   `instagram_business_account` id on my Page). Save as secrets:
   - `IG_USER_ID`: that Instagram account id
   - `IG_ACCESS_TOKEN`: the same never-expiring Facebook Page token from step 3

## Part B: X, Substack Notes and LinkedIn, through Buffer

1. Sign up for a free Buffer account (buffer.com).
2. Connect my X account, my Substack and my LinkedIn Page (the free plan's
   three channels; TikTok is posted by hand). Warning: the free plan only allows a
   limited number of connections per network over its lifetime, so do NOT
   connect and disconnect to test.
3. Buffer → Settings → API → create an API key. Save as the secret:
   - `BUFFER_API_KEY`

## Part C: finish

1. In the same GitHub repo, go to the Actions tab, pick the workflow
   "Deploy social distribution Worker", click "Run workflow" on branch main,
   and wait for the green check.
2. Tell me I'm done and should go back to Claude and say:
   "Social secrets are in for: <list platforms>. Add the Buffer channel IDs
   and switch those platforms on."

Nothing posts until Claude switches each platform on, so none of these steps
can accidentally post anything.
