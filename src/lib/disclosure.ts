/**
 * Disclosures in the article itself (owner brief P4, 2026-12-17), not only in
 * the sidebar, so a publicist reading one piece sees how the HQ came to cover it.
 *
 * Two kinds:
 *  1. ACCESS: an editor-set `editorial.disclosure` ({ kinds, host }) printed as
 *     one plain line above the body. Never inferred from a headline or a tag:
 *     who invited the HQ, and on what terms, is a fact only the owner has.
 *  2. LINKS: a body that carries an affiliate or ticketing link gets one line
 *     just before the first such link. Detected by link DOMAIN.
 */

export type DisclosureKind = 'screening' | 'premiere' | 'press' | 'travel' | 'gifted' | 'sponsored';

export interface Disclosure {
  kinds: DisclosureKind[];
  /** Who extended it, as the owner names them ("Sony Pictures"). */
  host?: string;
}

const PHRASES: Record<DisclosureKind, (host: string) => string> = {
  screening: (h) => `BE Unconventional HQ attended a screening${h ? ` hosted by ${h}` : ''}.`,
  premiere: (h) => `BE Unconventional HQ attended the premiere${h ? ` as a guest of ${h}` : ''}.`,
  press: (h) => `BE Unconventional HQ had press access${h ? ` provided by ${h}` : ''}.`,
  travel: (h) => `${h || 'The host'} provided travel for this coverage.`,
  gifted: (h) => `${h || 'The maker'} provided the product discussed here at no cost.`,
  sponsored: (h) => `This piece is sponsored${h ? ` by ${h}` : ''}.`,
};

/** The access line, or '' when the owner has set none. */
export function disclosureLine(d: Disclosure | { kind?: string; kinds?: string[]; host?: string } | null | undefined): string {
  if (!d) return '';
  const raw = Array.isArray((d as any).kinds) ? (d as any).kinds : (d as any).kind ? [(d as any).kind] : [];
  const kinds = raw.filter((k: string): k is DisclosureKind => k in PHRASES);
  const host = String(d.host ?? '').trim();
  const lines = kinds.map((k: DisclosureKind) => PHRASES[k](host));
  /* "hosted by Sony" once is enough: later sentences drop a repeated host
     only where the phrase allows it, so keep them all; they are short. */
  return lines.join(' ');
}

/** Domains whose links are affiliate or ticketing links. */
export const AFFILIATE_LINK_DOMAINS = [
  'amzn.to', 'amazon.com', 'link.amazon', 'a.co',
  'feverup.com', 'axs.com', 'fandango.com', 'mintmobile.com', 'fbuy.me',
] as const;

export const LINK_DISCLOSURE_TEXT =
  'This piece contains affiliate or ticketing links. Some may be affiliate links, at no extra cost to you.';

const LINK_RE = new RegExp(
  String.raw`href="https?://(?:[a-z0-9-]+\.)*(?:${AFFILIATE_LINK_DOMAINS.map((d) => d.replace(/\./g, '\\.')).join('|')})(?:[/?#"])`,
  'i',
);

/** True when the body carries at least one affiliate or ticketing link. */
export function hasAffiliateLink(html: string): boolean {
  return LINK_RE.test(String(html ?? ''));
}

/**
 * The body with one disclosure paragraph inserted immediately before the
 * block that holds its first affiliate or ticketing link. Unchanged when
 * there is none.
 */
export function insertLinkDisclosure(html: string): string {
  const body = String(html ?? '');
  const m = LINK_RE.exec(body);
  if (!m) return body;
  const before = body.slice(0, m.index);
  const blockStart = Math.max(
    ...['<p', '<ul', '<ol', '<blockquote', '<figure', '<h2', '<h3', '<h4', '<div']
      .map((tag) => {
        const re = new RegExp(`${tag}[\\s>]`, 'gi');
        let last = -1;
        for (const hit of before.matchAll(re)) last = hit.index ?? last;
        return last;
      }),
  );
  const at = blockStart >= 0 ? blockStart : m.index;
  const note = `<p class="article-link-disclosure" data-disclosure="links">${LINK_DISCLOSURE_TEXT}</p>`;
  return body.slice(0, at) + note + body.slice(at);
}
