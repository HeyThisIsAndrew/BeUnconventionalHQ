/*
  CMS-003 (production audit, 2026-12-16; updated 2026-12-29): the daily rebuild
  lands on the new Los Angeles day every day of the year, and a quiet day still
  rebuilds.

  The old single cron ('5 7 * * *') fired at 00:05 PDT in summer but 23:05
  PST in winter, a day early, and the "already serves this commit" check
  then skipped every quiet day outright. Event status, FYC seasons and shelf
  rotation are decided at BUILD time, so a skipped rebuild left a finished
  event selling tickets for another day.

  The follow-up HOUR != "00" gate skipped BOTH DST crons every day once
  GitHub Actions began delaying scheduled runs by 6–10 hours. Scheduled runs
  now flow straight into the LIVE_DATE_LA = TODAY_LA check: the first run to
  land on a new LA day rebuilds (whether on time or delayed), while 23:05 PST
  and the duplicate second run see LIVE_DATE_LA = TODAY_LA and exit cleanly.
*/
import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = (rel) => fs.readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');
const deploy = read('.github/workflows/deploy.yml');

let failures = 0;
function check(name, fn) {
  try { fn(); console.log(`  ok  ${name}`); }
  catch (error) { failures += 1; console.error(`  FAIL  ${name}\n        ${error.message}`); }
}

const laHour = (date) =>
  new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', hour: '2-digit', hourCycle: 'h23' }).format(date);
const laDay = (date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles' }).format(date);

console.log('\ndeploy.yml: one rebuild just after midnight in Los Angeles');

check('both DST crons are scheduled', () => {
  assert.match(deploy, /- cron: '5 7 \* \* \*'/);
  assert.match(deploy, /- cron: '5 8 \* \* \*'/);
});

check('scheduled runs rely on build-date-la instead of a brittle LA hour == 00 gate', () => {
  assert.doesNotMatch(deploy, /"\$\{\{ github\.event_name \}\}" = "schedule" \] && \[ "\$HOUR" != "00" \]/);
  assert.doesNotMatch(deploy, /id:\s*clock/);
  assert.match(deploy, /if:\s*steps\.token\.outputs\.ready == 'true'/);
});

check('exactly one of the two crons hits hour 00 on every day of 2026-2028 (and 07:05 UTC in winter stays on the prior LA day)', () => {
  const start = Date.UTC(2026, 0, 1);
  for (let d = 0; d < 365 * 3; d++) {
    const day = start + d * 86400000;
    const fires = [7, 8].map((h) => new Date(day + h * 3600000 + 5 * 60000)).filter((t) => laHour(t) === '00');
    assert.equal(fires.length, 1, `UTC day ${new Date(day).toISOString().slice(0, 10)}: ${fires.length} runs passed`);
    // and that run builds the NEW Los Angeles day, not yesterday
    assert.equal(laDay(fires[0]), laDay(new Date(fires[0].getTime() + 60000)));
  }
});

check('DST edges: spring-forward 2027-03-14 and fall-back 2026-11-01', () => {
  assert.equal(laHour(new Date('2027-03-14T08:05:00Z')), '00'); // still PST at 00:05
  assert.equal(laHour(new Date('2027-03-15T07:05:00Z')), '00'); // PDT from here
  assert.equal(laHour(new Date('2026-11-01T07:05:00Z')), '00'); // still PDT at 00:05
  assert.equal(laHour(new Date('2026-11-02T08:05:00Z')), '00'); // PST from here
});

check('the winter bug is gone: 07:05 UTC in December is 23:05 the day BEFORE, and is skipped', () => {
  const t = new Date('2026-12-16T07:05:00Z');
  assert.equal(laHour(t), '23');
  assert.equal(laDay(t), '2026-12-15');
});

check('a quiet day still rebuilds: the skip needs the same commit AND a page built today', () => {
  assert.match(deploy, /TODAY_LA=\$\(TZ=America\/Los_Angeles date \+%F\)/);
  assert.match(deploy, /name="build-date-la"/);
  assert.match(deploy, /\[ "\$LIVE" = "\$SHA" \] && \[ "\$LIVE_DATE_LA" = "\$TODAY_LA" \]/);
});

check('verification proves the new build, date included', () => {
  assert.match(deploy, /\[ ! "\$LIVE_DATE_LA" \\< "\$TODAY_LA" \]/);
});

check('every Layout page stamps the LA build day', () => {
  const layout = read('src/layouts/Layout.astro');
  assert.match(layout, /<meta name="build-date-la" content=\{BUILD_DATE_LA\} \/>/);
  assert.match(layout, /const BUILD_DATE_LA = toYMD\(new Date\(\)\);/);
});

console.log('\n/fyc: decided per request, never a cached build-time 301');

check('/fyc is an on-demand 302 with a short edge cache', () => {
  const route = read('src/pages/fyc/index.ts');
  assert.match(route, /export const prerender = false;/);
  assert.match(route, /status: 302/);
  assert.match(route, /s-maxage=300/);
  assert.match(route, /fycRedirectTarget\(/);
});

check('astro.config.mjs no longer bakes a /fyc redirect', () => {
  assert.doesNotMatch(read('astro.config.mjs'), /^\s*'\/fyc':/m);
});

console.log(failures === 0 ? '\nAll deploy-lifecycle checks passed.\n' : `\n${failures} check(s) failed.\n`);
process.exit(failures === 0 ? 0 : 1);
