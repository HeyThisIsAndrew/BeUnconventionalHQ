/**
 * Glide the page so an element's top lands `offset` px below the viewport
 * top, re-aiming EVERY FRAME.
 *
 * Why not `scrollIntoView({ behavior: 'smooth' })`: the browser fixes its
 * destination when the glide starts. On /fyc the page above the target
 * re-lays out while the glide runs (lazy images and deferred sections
 * coming into view), so the native glide stopped short, 113px at 1440, and
 * a correction had to snap the rest of the way. The owner saw that snap as
 * a "jarring pop" after View All Coverage (2026-12-14). Measuring the
 * target on every frame absorbs any layout change into the same motion, so
 * the glide ends exactly where it should, with no second step.
 *
 * A wheel, touch or key press from the reader cancels the glide: the page
 * is theirs again. Reduced motion jumps straight there.
 */
export function glideTo(el: HTMLElement, offset = 0, duration = 650): Promise<void> {
  const target = () => window.scrollY + el.getBoundingClientRect().top - offset;
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduce) {
    window.scrollTo({ top: target(), behavior: 'instant' as ScrollBehavior });
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    const startY = window.scrollY;
    let t0 = 0;
    let cancelled = false;
    const stop = () => { cancelled = true; };
    const opts: AddEventListenerOptions = { passive: true, once: true };
    window.addEventListener('wheel', stop, opts);
    window.addEventListener('touchstart', stop, opts);
    window.addEventListener('keydown', stop, opts);
    const done = () => {
      window.removeEventListener('wheel', stop);
      window.removeEventListener('touchstart', stop);
      window.removeEventListener('keydown', stop);
      resolve();
    };
    /* easeInOutCubic: the same feel as the browser's own smooth scroll. */
    const ease = (p: number) => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2);
    const step = (now: number) => {
      if (cancelled) return done();
      if (!t0) t0 = now;
      const p = Math.min(1, (now - t0) / duration);
      const y = startY + (target() - startY) * ease(p);
      window.scrollTo({ top: y, behavior: 'instant' as ScrollBehavior });
      if (p < 1) requestAnimationFrame(step);
      else done();
    };
    requestAnimationFrame(step);
  });
}
