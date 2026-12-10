/**
 * Runs the weekly Kit draft Worker (dispatch-kit-worker/) by hand.
 *
 *   node scripts/trigger-kit-draft.mjs                 dry run: emails the
 *                                                      would-be draft, Kit untouched
 *   node scripts/trigger-kit-draft.mjs --execute       a real run (creates the
 *                                                      draft if CREATE_DRAFTS is on)
 *   node scripts/trigger-kit-draft.mjs --test-failure  sends the failure alert
 *   node scripts/trigger-kit-draft.mjs --note "Two or three lines."
 *                                                      saves the editor's note for
 *                                                      the next issue (no draft);
 *                                                      --note "" clears it
 *   node scripts/trigger-kit-draft.mjs --feature <article slug, link or YouTube id>
 *                                                      picks the next issue's FEATURED
 *                                                      story (default: the newest);
 *                                                      --feature "" clears it
 *   node scripts/trigger-kit-draft.mjs --publish-date 2027-01-04
 *                                                      the day the next issue goes
 *                                                      out (Los Angeles), if not the
 *                                                      draft day: it names the ISO
 *                                                      week ("2027 | WEEK 01") and
 *                                                      opens or closes the FYC module;
 *                                                      used once; "" clears it
 *
 * Needs WEBSUB_SECRET (the shared automation secret, already in .env).
 * Runbook: scripts/hq-dispatch.md.
 */
import { signAutomationRequest } from '../src/lib/automation-auth.mjs';

const URL_ = process.env.DISPATCH_KIT_URL || 'https://hq-dispatch-kit.heythisisandrewb.workers.dev/draft';
if (!process.env.WEBSUB_SECRET) throw new Error('WEBSUB_SECRET is required; use the existing local .env.');
const execute = process.argv.includes('--execute');
const forceFailure = process.argv.includes('--test-failure');

const noteAt = process.argv.indexOf('--note');
const featureAt = process.argv.indexOf('--feature');
const publishAt = process.argv.indexOf('--publish-date');
const body = publishAt > 0
  ? JSON.stringify({ setPublishDate: process.argv[publishAt + 1] ?? '' })
  : noteAt > 0
  ? JSON.stringify({ setNote: process.argv[noteAt + 1] ?? '' })
  : featureAt > 0
    ? JSON.stringify({ setFeatured: process.argv[featureAt + 1] ?? '' })
    : JSON.stringify({ dryRun: !execute, forceFailure });
const response = await fetch(URL_, {
  method: 'POST', headers: await signAutomationRequest(process.env.WEBSUB_SECRET, body), body,
  signal: AbortSignal.timeout(120000),
});
const text = await response.text();
let result;
try { result = JSON.parse(text); } catch { result = { ok: false, error: `HTTP ${response.status}: ${text.slice(0, 200)}` }; }
console.log(JSON.stringify(result, null, 2));
if (forceFailure && result.alerted) console.log('The failure alert was sent. Nothing else happened.');
else if (!response.ok || !result.ok) process.exitCode = 1;
