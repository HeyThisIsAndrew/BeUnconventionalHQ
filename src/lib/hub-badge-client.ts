/**
 * The client half of the hub badges (src/lib/hub-badges.ts).
 *
 * 1. THE CLICK GUARD. A badge sits over a tile whose own handlers open the
 *    video modal, promote the tile into a hero, play inline or navigate. A
 *    click (or Enter / Space) on the badge must do only what the badge says,
 *    so it is stopped in the CAPTURE phase at the window, before any of
 *    those listeners (most are delegated on the document) can see it. The
 *    link's own default action, the navigation, is untouched.
 * 2. renderHubBadges(): the same markup HubBadges.astro prints, for a script
 *    that repaints a hero from a card or fills the video modal.
 */
export interface ClientHubBadge {
  kind: 'fyc' | 'hub';
  key: string;
  label: string;
  href: string;
  name: string;
}

export function readHubBadges(el: Element | null | undefined): ClientHubBadge[] {
  const raw = (el as HTMLElement | null)?.dataset?.hubBadges;
  if (!raw) return [];
  try {
    const list = JSON.parse(raw);
    /* Same-site paths only: never a protocol-relative //host. */
    return Array.isArray(list) ? list.filter((b) => b && typeof b.href === 'string' && /^\/(?!\/)/.test(b.href)) : [];
  } catch {
    return [];
  }
}

/** Replaces `slot`'s contents with real badge links (or nothing). */
export function renderHubBadges(slot: Element | null | undefined, badges: ClientHubBadge[]): void {
  if (!slot) return;
  slot.replaceChildren();
  for (const b of badges) {
    const a = document.createElement('a');
    a.className = `hub-badge hub-badge--${b.kind === 'fyc' ? 'fyc' : 'hub'}`;
    a.href = b.href;
    a.dataset.hubBadge = b.key;
    const chip = document.createElement('span');
    chip.className = 'hub-badge-chip';
    chip.textContent = b.label;
    const sr = document.createElement('span');
    sr.className = 'sr-only';
    sr.textContent = b.name;
    a.append(chip, sr);
    slot.append(a);
  }
  (slot as HTMLElement).hidden = badges.length === 0;
}

/**
 * The same links as BUTTONS beside a pane's Read / Play (the owner,
 * 2026-12-13: on a banner the FYC link is "the same size button" to the
 * right of Watch or Read, never a corner chip). Styled globally
 * (modules/hub-badge.css), because a node a script builds carries no
 * component scope.
 */
export function renderHubButtons(slot: Element | null | undefined, badges: ClientHubBadge[]): void {
  if (!slot) return;
  slot.replaceChildren();
  for (const b of badges) {
    const a = document.createElement('a');
    a.className = 'hub-stage-item-action hub-stage-item-action--hub';
    a.href = b.href;
    a.dataset.hubBadge = b.key;
    a.append(document.createTextNode(b.label));
    const sr = document.createElement('span');
    sr.className = 'sr-only';
    sr.textContent = b.name;
    a.append(sr);
    slot.append(a);
  }
  (slot as HTMLElement).hidden = badges.length === 0;
}

declare global {
  interface Window {
    __hqHubBadgeGuard?: boolean;
  }
}

export function mountHubBadgeGuard(): void {
  if (window.__hqHubBadgeGuard) return;
  window.__hqHubBadgeGuard = true;
  const onBadge = (e: Event) => (e.target instanceof Element ? e.target.closest('a[data-hub-badge]') : null);
  const stop = (e: Event) => {
    if (onBadge(e)) e.stopPropagation();
  };
  for (const type of ['click', 'auxclick', 'pointerdown', 'pointerup', 'mousedown', 'touchstart'] as const) {
    window.addEventListener(type, stop, { capture: true, passive: true });
  }
  /* Enter / Space only: Tab and Escape must still reach a dialog's focus trap. */
  window.addEventListener('keydown', (e) => {
    if ((e.key === 'Enter' || e.key === ' ') && onBadge(e)) e.stopPropagation();
  }, { capture: true });
}
