/**
 * ─── AN ARROW MOVES ITS RAIL TO A PLACE, NEVER "BY" AN AMOUNT ───────────────
 *
 * iPhone Safari does not clamp a smooth `scrollBy` that lands while another is
 * still running: quick taps on a rail's arrow parked the Shorts row up to
 * 302px past its end (833px with the button never disabling), with black space
 * where the tiles should be, and it stayed there (Andrew, 2026-12-22; measured
 * in the simulator). So every arrow asks for an exact position, kept inside
 * the rail, and a quick second tap counts on from where the first was going.
 * Guarded by scripts/step-scroll.test.mjs.
 */
const IN_FLIGHT_MS = 600;
const going = new WeakMap<HTMLElement, { to: number; until: number }>();

export function stepScroll(track: HTMLElement, delta: number): void {
  const max = Math.max(0, track.scrollWidth - track.clientWidth);
  const now = performance.now();
  const last = going.get(track);
  const from = last && now < last.until ? last.to : track.scrollLeft;
  const to = Math.min(max, Math.max(0, from + delta));
  going.set(track, { to, until: now + IN_FLIGHT_MS });
  const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  track.scrollTo({ left: to, behavior: still ? 'auto' : 'smooth' });
}
