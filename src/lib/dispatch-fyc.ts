/**
 * THE HQ DISPATCH's FYC module (NEWS-002 to NEWS-005): WHEN it appears and
 * WHICH stories it carries. The markup is email/hq-dispatch/fyc-module.liquid.html,
 * pre-rendered by /dispatch.json (src/lib/dispatch-boxes.ts); the Kit Worker
 * (dispatch-kit-worker/kit-draft.mjs) calls planFycModule() and only joins
 * the pieces. Tests: scripts/dispatch-fyc.test.mjs. Runbook: scripts/hq-dispatch.md.
 *
 *  - ACTIVATION is editorial, separate from the Academy schedule: the
 *    season's `newsletter.activeFrom` / `activeTo` (YYYY-MM-DD, Los Angeles),
 *    with `mode` "on" or "off" overriding it. Seasons come from fyc.json, so a
 *    future season brings its own window; nothing here says FYC/26.
 *  - STORIES are the season's real coverage (never mock), newest first:
 *      1. the owner's `picks` (if not in the previous issue's module),
 *      2. coverage published after the last issue's newest story (the same
 *         window the rest of the issue uses), so nothing repeats from one
 *         issue to the next,
 *    minus `exclude`, minus anything already in this issue's main slots,
 *    up to `maxStories`. Each row uses the summary the site already has.
 *  - NO COVERAGE this week: the module still runs as a compact update (the
 *    milestone, if verified, and the hub link). Nothing is invented.
 *  - The MILESTONE line comes from the season's schedule
 *    (src/lib/awards-schedule.ts) and appears only when the owner has set
 *    `schedule.verified`; until then it is left out and the draft's notes say so.
 *
 * Pure: no JSON or ?raw imports (the Worker imports it).
 */
import { nextMilestoneLine, type AwardsSchedule } from './awards-schedule.ts';
import { zonedYmd } from './issue-week.ts';

export const FYC_MILESTONE_TOKEN = '%%HQ_FYC_MILESTONE%%';

export interface FycDispatchStory {
  id: string;
  link: string;
  /** YYYY-MM-DD, Los Angeles. */
  ymd: string;
  title: string;
  pick: boolean;
  html: string;
}

export interface FycDispatchBlock {
  season: string;
  mode: 'auto' | 'on' | 'off';
  activeFrom: string | null;
  activeTo: string | null;
  maxStories: number;
  exclude: string[];
  schedule: AwardsSchedule | null;
  hubUrl: string;
  headHtml: string;
  milestoneHtml: string;
  footHtml: string;
  stories: FycDispatchStory[];
}

export interface FycModulePlan {
  active: boolean;
  reason: string;
  stories: FycDispatchStory[];
  milestone: string;
  milestoneLeftOut: boolean;
  html: string;
  /** For the draft's notes to the owner. */
  notes: string[];
}

const escapeHtml = (s: string) =>
  String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const YT_ID = /^[A-Za-z0-9_-]{11}$/;

/**
 * One key per STORY, however its link is written (2026-12-17). A video is the
 * same story as a YouTube watch URL, a youtu.be link, a /shorts/ or /embed/
 * URL, or the site's /feed?play=<id>, so it keys on its YouTube id. Anything
 * else keys on its path, lowercased, with no trailing slash, query or hash,
 * so tracking parameters (?utm_source=...) never make a second story.
 */
export function storyKey(link: string): string {
  let u: URL;
  try {
    u = new URL(String(link || ''), 'https://beunconventionalhq.com');
  } catch {
    return String(link || '');
  }
  const host = u.hostname.toLowerCase().replace(/^(www|m)\./, '');
  let id = '';
  if (host === 'youtu.be') id = u.pathname.split('/')[1] || '';
  else if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    id = u.searchParams.get('v') || (u.pathname.match(/^\/(?:shorts|embed|live)\/([^/?#]+)/)?.[1] ?? '');
  } else if (u.searchParams.get('play')) id = u.searchParams.get('play') || '';
  if (YT_ID.test(id)) return `yt:${id}`;
  return `path:${u.pathname.toLowerCase().replace(/\/+$/, '') || '/'}`;
}

/** A season story's key: its stable id when it is a video, else its link. */
function fycStoryKey(s: Pick<FycDispatchStory, 'id' | 'link'>): string {
  const m = /^video:([A-Za-z0-9_-]{11})$/.exec(String(s.id || ''));
  return m ? `yt:${m[1]}` : storyKey(s.link);
}

/** Is the module on for an issue published on `ymd`? */
export function fycModuleActive(block: Pick<FycDispatchBlock, 'mode' | 'activeFrom' | 'activeTo'> | null | undefined, ymd: string): { active: boolean; reason: string } {
  if (!block) return { active: false, reason: 'no FYC season in the feed' };
  if (block.mode === 'off') return { active: false, reason: 'switched off (mode "off")' };
  if (block.mode === 'on') return { active: true, reason: 'switched on (mode "on")' };
  if (!block.activeFrom || !block.activeTo) return { active: false, reason: 'no activation window set' };
  if (ymd < block.activeFrom) return { active: false, reason: `starts ${block.activeFrom}` };
  if (ymd > block.activeTo) return { active: false, reason: `ended ${block.activeTo}` };
  return { active: true, reason: `in its window ${block.activeFrom} to ${block.activeTo}` };
}

export function planFycModule(
  block: FycDispatchBlock | null | undefined,
  opts: {
    now: number;
    /** The issue's publication day, if not today (YYYY-MM-DD, Los Angeles). */
    publishYmd?: string;
    /** Same "since" as the rest of the issue (epoch ms). */
    since: number;
    /** Links already in this issue's main slots. */
    usedLinks?: string[];
    /** Story ids the previous issue's module carried. */
    previousIds?: string[];
    timeZone?: string;
  },
): FycModulePlan {
  const tz = opts.timeZone || 'America/Los_Angeles';
  const ymd = opts.publishYmd || zonedYmd(opts.now, tz);
  const { active, reason } = fycModuleActive(block, ymd);
  const empty: FycModulePlan = { active: false, reason, stories: [], milestone: '', milestoneLeftOut: false, html: '', notes: [`FYC module: off (${reason})`] };
  if (!block || !active) return empty;

  const sinceYmd = zonedYmd(opts.since, tz);
  /* Compared by STORY (storyKey): the issue's slots carry absolute links
     and the season's stories carry site paths, and a video can be written
     five ways, so comparing strings let a main-slot story come back here. */
  const used = new Set((opts.usedLinks ?? []).map(storyKey));
  const previous = new Set(opts.previousIds ?? []);
  const excluded = new Set(block.exclude ?? []);
  const isExcluded = (s: FycDispatchStory) => excluded.has(s.id) || [...excluded].some((x) => x && s.link.endsWith(`/${x}`));
  const pool = block.stories.filter((s) => !used.has(fycStoryKey(s)) && !used.has(storyKey(s.link)) && !isExcluded(s));
  const picks = pool.filter((s) => s.pick && !previous.has(s.id));
  const fresh = pool.filter((s) => !s.pick && s.ymd > sinceYmd && !previous.has(s.id));
  const stories = [...picks, ...fresh].slice(0, Math.max(0, block.maxStories || 3));

  const verified = Boolean(block.schedule?.verified);
  // The milestone is read as of the day the issue goes OUT, not the day the
  // draft is built: a draft made on Thursday for Monday must not announce a
  // milestone that has passed by Monday. Noon in Los Angeles that day (UTC-8
  // or UTC-7; either is still that day in LA).
  const at = opts.publishYmd && opts.publishYmd > zonedYmd(opts.now, tz)
    ? Date.UTC(+opts.publishYmd.slice(0, 4), +opts.publishYmd.slice(5, 7) - 1, +opts.publishYmd.slice(8, 10), 20)
    : opts.now;
  const line = nextMilestoneLine(block.schedule, at);
  const milestone = verified ? line : '';
  const parts = [block.headHtml, ...stories.map((s) => s.html)];
  if (milestone) parts.push(block.milestoneHtml.replace(FYC_MILESTONE_TOKEN, escapeHtml(milestone)));
  parts.push(block.footHtml);

  const notes = [
    `FYC module: on (${reason}), ${stories.length ? `${stories.length} ${stories.length === 1 ? 'story' : 'stories'}: ${stories.map((s) => s.title).join(' / ')}` : 'no new FYC coverage, so a compact update (milestone and hub link)'}`,
  ];
  if (line && !verified) notes.push(`FYC milestone left out until the schedule is verified against oscars.org (would read "${line}")`);
  return { active: true, reason, stories, milestone, milestoneLeftOut: Boolean(line && !verified), html: parts.join(''), notes };
}

/** The season whose newsletter module is current or next (its window has not ended), or null. */
export function newsletterSeason<T extends { newsletter?: { mode?: string; activeFrom?: string; activeTo?: string } }>(
  seasons: T[],
  today: string,
): T | null {
  const candidates = seasons.filter((s) => s.newsletter && (s.newsletter.mode === 'on' || (s.newsletter.activeTo && s.newsletter.activeTo >= today)));
  candidates.sort((a, b) => String(a.newsletter?.activeFrom ?? '').localeCompare(String(b.newsletter?.activeFrom ?? '')));
  return candidates[0] ?? null;
}
