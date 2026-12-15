/*
  The site's ONE auto-advance clock.

  Lifted out of the homepage hero (HeroAccordion.astro), which had the only
  complete one: a requestAnimationFrame clock that counts real visible time,
  with independent reasons to hold it. Every carousel that rotates on its own
  should run on this, so a fix to the timing (or to a pause rule a reader
  depends on) lands everywhere at once. The two homepage bands that animate in
  pure CSS (HomeSpotlightBar, CommercialRotator) stay as they are on purpose:
  they are import-free for the LCP budget (hard rule 10).

  What the clock guarantees:
    - It only ticks while it could advance AND its root is on screen. No frame
      is requested otherwise, so an idle or off-screen carousel costs nothing.
    - Each frame counts at most 100ms. rAF does not run in a hidden tab, so the
      first frame back would otherwise count the whole time away and flip the
      slide the instant the reader returns. A hold resumes with the time left.
    - Hover, focus and touch on the root hold it (WCAG 2.2.2: pause on
      interaction). Focus is released only when focus leaves the root.
    - A single item never runs, and neither does reduced motion (a live
      listener, so changing the OS setting takes effect without a reload).
    - Callers add their own named holds: a pause button ('user'), a manual
      choice ('stopped'), a playing video ('video'). The clock does not care
      what they mean, only that any hold stops it.
    - Progress is reported as a 0..1 ratio from the same number that decides
      the advance, so a progress bar can never drift from the timer.

  It never touches a player and never selects anything itself: it calls
  onAdvance(), and the caller decides what "next" is. That is what keeps the
  "never autoplay, never replace a playing video" rules in the caller's hands.
*/

export type AutoAdvanceHold = string;

export interface AutoAdvanceEnv {
  requestAnimationFrame: (cb: (now: number) => void) => number;
  cancelAnimationFrame: (id: number) => void;
  matchMedia?: (q: string) => { matches: boolean; addEventListener?: Function; removeEventListener?: Function };
  IntersectionObserver?: new (cb: (entries: Array<{ isIntersecting: boolean }>) => void) => {
    observe: (el: Element) => void;
    disconnect: () => void;
  };
  /** Read for the overlay hold (`html.modal-open`); window supplies both. */
  document?: { documentElement: { classList: { contains: (c: string) => boolean } } };
  MutationObserver?: new (cb: () => void) => { observe: (target: any, opts: any) => void; disconnect: () => void };
}

export interface AutoAdvanceOptions {
  /** Hover, focus, touch and visibility are read from this element. */
  root: HTMLElement;
  /** Milliseconds per item. The homepage hero uses 7000. */
  duration: number;
  /** How many items there are now. One or fewer never runs. */
  count: () => number;
  /** Called when the time is up. Select the next item; the clock resets itself. */
  onAdvance: () => void;
  /** Called with 0..1 on every frame and on every reset. */
  onProgress?: (ratio: number) => void;
  /** Called whenever whether it CAN rotate changes (item count, reduced motion). */
  onCapabilityChange?: (canRotate: boolean) => void;
  /** Holds to start with, e.g. ['user'] for a carousel that starts paused. */
  initialHolds?: AutoAdvanceHold[];
  /** Skip the built-in hover/focus/touch holds (the caller binds its own). */
  interactionHolds?: boolean;
  /** Test seam. Defaults to the browser's own. */
  env?: AutoAdvanceEnv;
}

export interface AutoAdvance {
  /** Hold or release a named reason. */
  hold: (key: AutoAdvanceHold, on: boolean) => void;
  isHeld: (key: AutoAdvanceHold) => boolean;
  /** Back to zero, reporting progress 0. Call after any manual selection. */
  reset: () => void;
  /** More than one item and motion allowed. */
  canRotate: () => boolean;
  /** canRotate and nothing holding it. */
  running: () => boolean;
  /** Re-read count()/reduced motion and restart the frame loop if it can run. */
  refresh: () => void;
  /** Elapsed milliseconds on the current item. */
  elapsed: () => number;
  destroy: () => void;
}

export const REDUCED_MOTION = '(prefers-reduced-motion: reduce)';
/** Longest frame the clock will count (see header). */
export const MAX_FRAME_MS = 100;

let liveCount = 0;
/** How many clocks are alive. The QA script reads it to prove navigation leaks none. */
export const liveAutoAdvanceCount = () => liveCount;

function publishLive() {
  if (typeof document !== 'undefined' && document.documentElement) {
    document.documentElement.dataset.autoAdvanceLive = String(liveCount);
  }
}

export function createAutoAdvance(opts: AutoAdvanceOptions): AutoAdvance {
  const env: AutoAdvanceEnv = opts.env ?? (window as unknown as AutoAdvanceEnv);
  const { root, duration, count, onAdvance, onProgress, onCapabilityChange } = opts;

  const holds = new Set<AutoAdvanceHold>(opts.initialHolds ?? []);
  const reduced = env.matchMedia?.(REDUCED_MOTION) ?? null;
  let elapsed = 0;
  let last = 0;
  let raf = 0;
  let onScreen = true;
  let destroyed = false;
  let lastCapability: boolean | null = null;

  const canRotate = () => count() > 1 && !reduced?.matches;
  const running = () => !destroyed && canRotate() && holds.size === 0;

  function report(ratio: number) {
    onProgress?.(Math.min(1, Math.max(0, ratio)));
  }

  function frame(now: number) {
    if (!running() || !onScreen) {
      raf = 0;
      return;
    }
    if (!last) last = now;
    const dt = Math.min(now - last, MAX_FRAME_MS);
    last = now;
    elapsed += dt;
    if (elapsed >= duration) {
      elapsed = 0;
      onAdvance();
      report(0);
    } else {
      report(elapsed / duration);
    }
    raf = env.requestAnimationFrame(frame);
  }

  function kick() {
    if (raf || !running() || !onScreen) return;
    last = 0;
    raf = env.requestAnimationFrame(frame);
  }

  function refresh() {
    const can = canRotate();
    if (can !== lastCapability) {
      lastCapability = can;
      onCapabilityChange?.(can);
    }
    kick();
  }

  function hold(key: AutoAdvanceHold, on: boolean) {
    if (on) holds.add(key);
    else holds.delete(key);
    kick();
  }

  function reset() {
    elapsed = 0;
    last = 0;
    report(0);
    kick();
  }

  /* Built-in interaction holds. */
  const listeners: Array<[EventTarget, string, EventListener, AddEventListenerOptions?]> = [];
  const on = (t: EventTarget, type: string, fn: EventListener, o?: AddEventListenerOptions) => {
    t.addEventListener(type, fn, o);
    listeners.push([t, type, fn, o]);
  };
  if (opts.interactionHolds !== false) {
    on(root, 'mouseenter', () => hold('hover', true));
    on(root, 'mouseleave', () => hold('hover', false));
    on(root, 'focusin', () => hold('focus', true));
    on(root, 'focusout', ((e: FocusEvent) => {
      if (!root.contains(e.relatedTarget as Node | null)) hold('focus', false);
    }) as EventListener);
    on(root, 'touchstart', () => hold('touch', true), { passive: true });
    on(root, 'touchend', () => hold('touch', false), { passive: true });
    on(root, 'touchcancel', () => hold('touch', false), { passive: true });
  }

  const IO = env.IntersectionObserver;
  const visibility = IO
    ? new IO((entries) => {
        const entry = entries[entries.length - 1];
        if (!entry) return;
        onScreen = entry.isIntersecting;
        kick();
      })
    : null;
  visibility?.observe(root);

  /*
    Search, a dialog or another scroll-locked overlay is open over the page
    (src/lib/scroll-lock.ts puts `modal-open` on <html>): nothing behind it
    rotates. One built-in hold, so every carousel on the clock gets it.
  */
  const doc = env.document;
  const MO = env.MutationObserver;
  const overlayOpen = () => Boolean(doc?.documentElement?.classList?.contains('modal-open'));
  if (overlayOpen()) holds.add('overlay');
  const overlayWatch = doc && MO ? new MO(() => hold('overlay', overlayOpen())) : null;
  overlayWatch?.observe(doc!.documentElement, { attributes: true, attributeFilter: ['class'] });

  const onReduced = () => refresh();
  reduced?.addEventListener?.('change', onReduced);

  liveCount += 1;
  publishLive();
  /* No onCapabilityChange on creation: the caller's handler may read the
     returned object, which does not exist yet. Callers sync once themselves. */
  lastCapability = canRotate();
  kick();

  return {
    hold,
    isHeld: (key) => holds.has(key),
    reset,
    canRotate,
    running,
    refresh,
    elapsed: () => elapsed,
    destroy() {
      if (destroyed) return;
      destroyed = true;
      if (raf) env.cancelAnimationFrame(raf);
      raf = 0;
      visibility?.disconnect();
      overlayWatch?.disconnect();
      reduced?.removeEventListener?.('change', onReduced);
      for (const [t, type, fn, o] of listeners) t.removeEventListener(type, fn, o);
      listeners.length = 0;
      liveCount -= 1;
      publishLive();
    },
  };
}
