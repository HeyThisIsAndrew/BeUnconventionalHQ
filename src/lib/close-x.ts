/**
 * THE SITE'S CLOSE X (owner's standing rule, 2026-12-13).
 *
 * Every dialog, sheet and overlay closes with the same X: a bare white ×
 * glyph, no box, border or background in ANY state (hover, focus, active).
 * Hover turns it red on a device that really hovers. A tap or click turns
 * it a quarter turn AND red (`.is-turning`), and the dialog closes once the
 * turn has played. Keyboard focus shows a thin ring, for keyboard use only
 * (:focus-visible), and the dialog never opens with focus on the X: browsers
 * treat a dialog's automatic first focus as keyboard focus, which is what
 * painted the square round the X on the owner's iPhone (the newsletter
 * dialog, the calendar, and the FYC season timeline, each in turn). Give the
 * dialog `tabindex="-1"` and focus the dialog itself on open.
 *
 * `scripts/close-x.test.mjs` checks every <dialog> in src against this.
 */
export const X_TURN_MS = 300;

/** Turn the X (quarter turn, red), then run `close` once the turn has played. */
export function turnThenClose(x: Element | null | undefined, close: () => void): void {
  const reduce = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  x?.classList.add('is-turning');
  window.setTimeout(close, reduce ? 0 : X_TURN_MS);
}

/** Reset an X that turned last time, before its dialog opens again. */
export function resetX(x: Element | null | undefined): void {
  x?.classList.remove('is-turning');
}
