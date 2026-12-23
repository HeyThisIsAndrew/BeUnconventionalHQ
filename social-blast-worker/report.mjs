/**
 * The run report: one email per run that did anything, sent through Resend.
 * It carries three things, so the owner has one place to look:
 *   - what went live (with links to the posts) or failed;
 *   - in dry-run, the exact text each platform WOULD have posted;
 *   - the ready-to-post drafts for X, Substack Notes and YouTube Community
 *     (issue #284) while they are not live, X with a one-tap composer link.
 */
import { sendOwnerEmail } from '../src/lib/automation-email.mjs';

const PLATFORM_NAMES = {
  bluesky: 'Bluesky', threads: 'Threads', facebook: 'Facebook Page', instagram: 'Instagram',
  x: 'X', substack: 'Substack Notes', linkedin: 'LinkedIn', tiktok: 'TikTok', youtube: 'YouTube Community',
};

const STATUS_LABELS = {
  posted: 'Posted',
  previewed: 'Dry run (not posted)',
  drafted: 'Draft, ready to post',
  blocked: 'Blocked',
  'not-configured': 'Live, but credentials are missing',
  failed: 'Failed, will retry',
  'failed-final': 'Failed, gave up',
  unknown: 'Unknown, check the platform by hand',
};

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function isProblem(result) {
  return ['blocked', 'not-configured', 'failed', 'failed-final', 'unknown'].includes(result.status);
}

function composeLink(platform, result, env) {
  if (platform === 'x' && result.text) return { href: `https://x.com/intent/post?text=${encodeURIComponent(result.text)}`, label: 'Open in X' };
  if (platform === 'linkedin' && result.text) return { href: `https://www.linkedin.com/feed/?shareActive=true&text=${encodeURIComponent(result.text)}`, label: 'Open in LinkedIn' };
  if (platform === 'youtube' && env.YOUTUBE_COMMUNITY_URL) return { href: env.YOUTUBE_COMMUNITY_URL, label: 'Open YouTube Community' };
  return null;
}

/**
 * entries: [{ item, type, skipped?, results: { platform: result } }]
 * Returns { subject, text, html, problems }.
 */
export function buildReport(entries, env, { inspect = false, waiting = [] } = {}) {
  const brand = env.BRAND_NAME || 'Site';
  const stories = entries.filter((e) => !e.skipped);
  const problems = entries.reduce((n, e) => n + Object.values(e.results ?? {}).filter(isProblem).length, 0);
  const live = String(env.LIVE_PLATFORMS ?? '').trim();
  const head = stories.length
    ? `${stories.length} ${stories.length === 1 ? 'story' : 'stories'}`
    : entries.length || !waiting.length ? `${entries.length} skipped` : `${waiting.length} waiting for a score`;
  const subject = `${brand} social: ${head}${problems ? `, ${problems} need${problems === 1 ? 's' : ''} attention` : ''}${live ? '' : ' (dry run)'}`;

  const text = [];
  const html = [`<div style="font-family:system-ui,sans-serif;max-width:640px">`];
  if (!live) {
    const note = 'Dry run: nothing was posted. Live platforms are switched on with LIVE_PLATFORMS (see scripts/social-blast.md).';
    text.push(note, '');
    html.push(`<p style="background:#fff4d6;padding:8px 12px;border-radius:6px">${esc(note)}</p>`);
  }
  if (inspect) {
    text.push('Inspection only: no state was saved and nothing was sent.', '');
  }
  for (const { item } of waiting) {
    text.push(`## ${item.title}`, item.link, 'Waiting for its Letterboxd score. Nothing is posted until then.', '');
  }
  for (const entry of entries) {
    const { item } = entry;
    text.push(`## ${item.title}`, item.link, `Type: ${entry.type ?? 'n/a'}`);
    html.push(`<h2 style="margin:24px 0 4px">${esc(item.title)}</h2>`,
      `<p style="margin:0 0 12px"><a href="${esc(item.link)}">${esc(item.link)}</a><br>Template set: ${esc(entry.type ?? 'n/a')}</p>`);
    if (entry.skipped) {
      text.push(`Skipped: ${entry.skipped}`, '');
      html.push(`<p>Skipped: ${esc(entry.skipped)}</p>`);
      continue;
    }
    for (const [platform, result] of Object.entries(entry.results)) {
      const name = PLATFORM_NAMES[platform] ?? platform;
      const label = result.status === 'posted' && result.via === 'buffer'
        ? 'Sent to Buffer, which posts it now'
        : STATUS_LABELS[result.status] ?? result.status;
      const detail = result.error || result.reason || '';
      text.push(`- ${name}: ${label}${result.templateId ? ` [${result.templateId}]` : ''}${detail ? `: ${detail}` : ''}${result.url ? ` ${result.url}` : ''}`);
      if (result.text) text.push(...result.text.split('\n').map((l) => `    ${l}`));
      if (result.card) text.push(`    Link card: ${result.card}`);
      if (result.topic) text.push(`    Topic: ${result.topic}`);
      if (result.picture) text.push(`    Picture: ${result.picture}`);
      const link = composeLink(platform, result, env);
      if (link && result.status === 'drafted') text.push(`    ${link.label}: ${link.href}`);
      html.push(`<div style="border:1px solid #ddd;border-radius:6px;padding:10px 12px;margin:8px 0">`,
        `<strong>${esc(name)}</strong>: ${esc(label)}${result.templateId ? ` <small style="color:#888">${esc(result.templateId)}</small>` : ''}`,
        detail ? `<div style="color:#b00020">${esc(detail)}</div>` : '',
        result.url ? `<div><a href="${esc(result.url)}">${result.via === 'buffer' ? 'Open Buffer' : 'View post'}</a></div>` : '',
        result.text ? `<pre style="white-space:pre-wrap;background:#f6f6f6;padding:8px;border-radius:4px;font:14px/1.4 system-ui,sans-serif;user-select:all">${esc(result.text)}</pre>` : '',
        result.card ? `<div style="font-size:13px;color:#555">Link card (attached, not in the text): <a href="${esc(result.card)}">${esc(result.card)}</a></div>` : '',
        result.picture ? `<div style="margin-top:6px"><a href="${esc(result.picture)}"><img src="${esc(result.picture)}" alt="The picture Instagram posts" width="216" style="display:block;width:216px;height:auto;border-radius:4px"></a></div>` : '',
        result.topic ? `<div style="font-size:13px;color:#555">Threads topic: <strong>${esc(result.topic)}</strong></div>` : '',
        link && result.status === 'drafted' ? `<a href="${esc(link.href)}" style="display:inline-block;padding:6px 12px;background:#111;color:#fff;border-radius:4px;text-decoration:none">${esc(link.label)}</a>` : '',
        `</div>`);
    }
    text.push('');
  }
  html.push('</div>');
  return { subject, text: text.join('\n'), html: html.join('\n'), problems };
}

/** The email about film reviews held for their score: when the wait starts, then daily. */
export function buildWaitingEmail(waiting, env, now) {
  const brand = env.BRAND_NAME || 'Site';
  const one = waiting.length === 1;
  const subject = `${brand} social: ${one ? `"${waiting[0].item.title}" is` : `${waiting.length} film reviews are`} waiting for a Letterboxd score`;
  const waited = (since) => {
    const days = Math.floor((now - since) / 86400000);
    return days ? `, waiting ${days} day${days === 1 ? '' : 's'}` : '';
  };
  const intro = `Nothing has been posted to social for ${one ? 'this review' : 'these reviews'}. It goes out by itself once the score is on the article.`;
  const steps = [
    'Rate the film on Letterboxd. Paste the article link into your Letterboxd review so the match is certain.',
    'Already rated it? Then the site could not tell which film it is. Add the article link to that Letterboxd entry.',
    'Or set the score on the article in the local CMS, or tick "Show no score on this review" there to post without one.',
  ];
  const text = [intro, '', ...waiting.map((w) => `- ${w.item.title}${waited(w.since)}\n  ${w.item.link}`), '', ...steps.map((s) => `* ${s}`), '', 'This reminder comes once a day while a review waits.'].join('\n');
  const html = `<div style="font-family:system-ui,sans-serif;max-width:640px"><p>${esc(intro)}</p><ul>${waiting.map((w) => `<li><a href="${esc(w.item.link)}">${esc(w.item.title)}</a>${esc(waited(w.since))}</li>`).join('')}</ul><ul>${steps.map((s) => `<li>${esc(s)}</li>`).join('')}</ul><p style="color:#666">This reminder comes once a day while a review waits.</p></div>`;
  return { subject, text, html, problems: 0 };
}

/** Sends one report. Idempotent on `key`, so a retried send never doubles. */
export function sendEmail(env, { subject, text, html, key }, fetchImpl = fetch) {
  return sendOwnerEmail(env, { subject, text, html, key: `social-blast-${key}` }, fetchImpl);
}
