/**
 * The FYC edition's carousels (FYC-031 to FYC-034): one rotator per section,
 * each with its own state, all on the site's one clock (src/lib/auto-advance.ts,
 * the homepage hero's clock lifted out of HeroAccordion.astro).
 *
 * A section hands this its selectable items (buttons, in order) and its own
 * `select(i)`. The rotator owns only WHEN to move and the controls:
 *
 *  - Timing: the homepage hero's 7s for a media list, 10s where the preview
 *    is something to READ (Cover Story, Editorial Desk). See FYC_ROTATE_MS.
 *  - It holds on hover, focus and touch (the clock), while off screen or in a
 *    hidden tab (the clock), on the pause button ('user'), after any manual
 *    choice ('stopped', the homepage hero's rule: a reader who picked something
 *    has taken over until they press Play), and while the section's stage is
 *    playing a video ('video'). It never selects a different item while a
 *    video plays, and it never plays one: advancing only calls select().
 *  - Only VISIBLE items count: the studio filter hides items with `hidden`,
 *    and the rotator steps over them. One visible item: no advance, no
 *    progress, no pause control.
 *  - ONE progress bar per section, moved into the active item, filled from the
 *    clock's own ratio (so it cannot drift from the timer).
 *  - Prev/next buttons, a pause/resume toggle, and arrow keys/Home/End in the
 *    list. Reduced motion: no advance and no progress, prev/next still work.
 *  - Destroyed on `astro:before-swap`, so client-side navigation never leaves
 *    a second clock running (the QA script counts live clocks).
 */
import { createAutoAdvance, type AutoAdvance } from './auto-advance';

export const FYC_ROTATE_MS = {
  /** The homepage hero's DURATION: a still, a headline and a short line. */
  media: 7000,
  /** A 25-45 word preview to read: ~10s at an unhurried 250 words a minute. */
  read: 10000,
} as const;

export interface FycRotatorOptions {
  section: HTMLElement;
  /** The selectable items, in order. Their index here is what select() receives. */
  items: HTMLElement[];
  duration: number;
  current: () => number;
  /** Put item i on the preview. Never start a video from here. */
  select: (index: number, how: 'auto' | 'manual') => void;
  /** Where the hover/focus holds are read. Defaults to the section. */
  holdRoot?: HTMLElement;
  /**
   * The preview's live region. It is `aria-live="off"` while the carousel
   * moves on its own (an announcement every few seconds is noise) and
   * `polite` once the reader takes over (WAI carousel pattern).
   */
  live?: HTMLElement | null;
  /** Where the progress bar sits. Defaults to the active item. */
  progressHost?: () => HTMLElement | null;
}

export interface FycRotator {
  /** Tell the rotator the stage started or stopped a video. */
  setPlaying: (playing: boolean) => void;
  /** A selection the reader made (click, tap, key): stops rotation, restarts the
   *  lap. Call it BEFORE the section's select(), so the live region is already
   *  polite when the preview changes; then call placeProgress via select. */
  manual: (index: number) => void;
  /** A selection the page made (the filter): restarts the lap, keeps rotating. */
  external: (index: number) => void;
  /** Re-read visible items (after a filter change). */
  refresh: () => void;
  /** Move the progress bar into the (new) active item. */
  place: () => void;
  clock: AutoAdvance;
  destroy: () => void;
}

const visibleIndexes = (items: HTMLElement[]) =>
  items.map((el, i) => (el.hidden || el.closest('[hidden]') ? -1 : i)).filter((i) => i >= 0);

export function mountFycRotator(opts: FycRotatorOptions): FycRotator {
  const { section, items, duration, current, select } = opts;
  const controls = section.querySelector<HTMLElement>('[data-rot-controls]');
  const prevBtn = controls?.querySelector<HTMLButtonElement>('[data-rot-prev]') ?? null;
  const nextBtn = controls?.querySelector<HTMLButtonElement>('[data-rot-next]') ?? null;
  const toggle = controls?.querySelector<HTMLButtonElement>('[data-rot-toggle]') ?? null;
  const progress = section.querySelector<HTMLElement>('[data-rot-progress]');
  const fill = progress?.querySelector<HTMLElement>('.hq-progress-fill') ?? null;

  const step = (dir: 1 | -1): number => {
    const vis = visibleIndexes(items);
    if (vis.length === 0) return -1;
    const at = vis.indexOf(current());
    if (at < 0) return vis[0];
    return vis[(at + dir + vis.length) % vis.length];
  };

  const setFill = (ratio: number) => {
    if (fill) fill.style.transform = `scaleX(${ratio})`;
  };

  /* The bar lives in the active item, so the reader sees which one is timing. */
  const placeProgress = () => {
    const host = opts.progressHost ? opts.progressHost() : items[current()];
    if (progress && host && progress.parentElement !== host) host.appendChild(progress);
  };

  const clock = createAutoAdvance({
    root: opts.holdRoot ?? section,
    duration,
    count: () => visibleIndexes(items).length,
    onAdvance: () => {
      opts.live?.setAttribute('aria-live', 'off');
      const next = step(1);
      if (next >= 0 && next !== current()) {
        select(next, 'auto');
        placeProgress();
      }
    },
    onProgress: setFill,
    onCapabilityChange: () => sync(),
  });

  function sync() {
    const count = visibleIndexes(items).length;
    const can = clock.canRotate();
    if (controls) controls.hidden = count < 2;
    if (toggle) {
      toggle.hidden = !can;
      const paused = clock.isHeld('user') || clock.isHeld('stopped');
      toggle.setAttribute('aria-pressed', String(paused));
      toggle.setAttribute('aria-label', paused ? 'Resume auto-advance' : 'Pause auto-advance');
      toggle.classList.toggle('is-paused', paused);
    }
    if (progress) progress.hidden = !can;
    placeProgress();
  }

  const manual = (index: number) => {
    opts.live?.setAttribute('aria-live', 'polite');
    clock.hold('stopped', true);
    clock.reset();
    placeProgress();
    sync();
    void index;
  };

  const go = (dir: 1 | -1) => {
    const target = step(dir);
    if (target < 0) return;
    manual(target);
    select(target, 'manual');
    placeProgress();
  };

  const onPrev = () => go(-1);
  const onNext = () => go(1);
  const onToggle = () => {
    if (clock.isHeld('user') || clock.isHeld('stopped')) {
      /* Play means play now: the pointer and focus are both on this button,
         so the hover and focus holds are released (homepage hero, WCAG 2.2.2).
         The next mouseenter/focusin arms them again. */
      clock.hold('hover', false);
      clock.hold('focus', false);
      clock.hold('touch', false);
      clock.hold('stopped', false);
      clock.hold('user', false);
    } else {
      clock.hold('user', true);
    }
    sync();
  };

  /* Arrow keys move through the list (both axes: it is a column on desktop and
     a row on a phone). Moving the selection is a manual choice. */
  const onKey = (e: KeyboardEvent) => {
    const idx = items.indexOf(e.currentTarget as HTMLElement);
    if (idx < 0) return;
    const vis = visibleIndexes(items);
    let target = -1;
    if (e.key === 'ArrowDown' || e.key === 'ArrowRight') target = step(1);
    else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') target = step(-1);
    else if (e.key === 'Home') target = vis[0] ?? -1;
    else if (e.key === 'End') target = vis[vis.length - 1] ?? -1;
    else return;
    if (target < 0) return;
    e.preventDefault();
    manual(target);
    select(target, 'manual');
    placeProgress();
    items[target]?.focus();
  };

  prevBtn?.addEventListener('click', onPrev);
  nextBtn?.addEventListener('click', onNext);
  toggle?.addEventListener('click', onToggle);
  items.forEach((el) => el.addEventListener('keydown', onKey));

  const destroy = () => {
    clock.destroy();
    prevBtn?.removeEventListener('click', onPrev);
    nextBtn?.removeEventListener('click', onNext);
    toggle?.removeEventListener('click', onToggle);
    items.forEach((el) => el.removeEventListener('keydown', onKey));
    document.removeEventListener('astro:before-swap', destroy);
  };
  document.addEventListener('astro:before-swap', destroy);

  sync();

  return {
    setPlaying: (playing) => clock.hold('video', playing),
    manual,
    external: () => {
      opts.live?.setAttribute('aria-live', 'off');
      clock.reset();
      placeProgress();
      sync();
    },
    refresh: () => {
      clock.refresh();
      sync();
    },
    place: placeProgress,
    clock,
    destroy,
  };
}
