// Offline unit test for src/lib/auto-advance.ts, the site's one auto-advance
// clock (homepage hero + FYC carousels). A fake rAF clock and a fake
// IntersectionObserver drive it, so timing is exact and nothing touches a DOM.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createAutoAdvance, MAX_FRAME_MS, liveAutoAdvanceCount } from '../src/lib/auto-advance.ts';

function makeEnv({ reduced = false } = {}) {
  let now = 0;
  let id = 0;
  const queue = new Map();
  const mqListeners = new Set();
  const mq = {
    matches: reduced,
    addEventListener: (_t, fn) => mqListeners.add(fn),
    removeEventListener: (_t, fn) => mqListeners.delete(fn),
  };
  let ioCallback = null;
  let ioConnected = false;
  const env = {
    requestAnimationFrame: (cb) => {
      id += 1;
      queue.set(id, cb);
      return id;
    },
    cancelAnimationFrame: (i) => queue.delete(i),
    matchMedia: () => mq,
    IntersectionObserver: class {
      constructor(cb) { ioCallback = cb; }
      observe() { ioConnected = true; }
      disconnect() { ioConnected = false; ioCallback = null; }
    },
  };
  /** Advance time by `ms` in frames of `step` ms. */
  function run(ms, step = 16) {
    const end = now + ms;
    while (now < end) {
      now = Math.min(end, now + step);
      const due = [...queue.entries()];
      queue.clear();
      for (const [, cb] of due) cb(now);
    }
  }
  function jump(ms) {
    // A hidden tab: no frames at all, then one frame much later.
    now += ms;
    const due = [...queue.entries()];
    queue.clear();
    for (const [, cb] of due) cb(now);
  }
  return {
    env,
    run,
    jump,
    pending: () => queue.size,
    setVisible: (v) => ioCallback?.([{ isIntersecting: v }]),
    setReduced: (v) => { mq.matches = v; for (const fn of mqListeners) fn(); },
    mqListenerCount: () => mqListeners.size,
    ioConnected: () => ioConnected,
  };
}

function makeRoot() {
  const target = new EventTarget();
  const counts = new Map();
  const add = target.addEventListener.bind(target);
  const remove = target.removeEventListener.bind(target);
  target.addEventListener = (type, fn, o) => { counts.set(type, (counts.get(type) ?? 0) + 1); add(type, fn, o); };
  target.removeEventListener = (type, fn, o) => { counts.set(type, (counts.get(type) ?? 0) - 1); remove(type, fn, o); };
  target.contains = () => false;
  target.listenerCount = () => [...counts.values()].reduce((a, b) => a + b, 0);
  return target;
}

function setup({ n = 3, duration = 1000, reduced = false, initialHolds } = {}) {
  const h = makeEnv({ reduced });
  const root = makeRoot();
  const state = { index: 0, advances: 0, progress: [] };
  const clock = createAutoAdvance({
    root,
    duration,
    count: () => n,
    onAdvance: () => { state.index = (state.index + 1) % n; state.advances += 1; },
    onProgress: (r) => state.progress.push(r),
    initialHolds,
    env: h.env,
  });
  return { h, root, state, clock };
}

test('advances exactly at the duration, then starts the next lap from zero', () => {
  const { h, state } = setup({ duration: 1000 });
  h.run(960);
  assert.equal(state.advances, 0);
  h.run(64);
  assert.equal(state.advances, 1);
  assert.equal(state.index, 1);
  h.run(1000);
  assert.equal(state.advances, 2);
});

test('progress is the same number that decides the advance', () => {
  const { h, state } = setup({ duration: 1000 });
  h.run(496);
  const last = state.progress.at(-1);
  assert.ok(Math.abs(last - 0.496) < 0.02, `progress ${last}`);
  h.run(600);
  assert.equal(state.advances, 1);
  assert.ok(state.progress.at(-1) < 0.2, 'progress restarted with the new item');
});

test('a hold pauses and resumes with the time that was left', () => {
  const { h, state, clock } = setup({ duration: 1000 });
  h.run(600);
  clock.hold('hover', true);
  h.run(5000);
  assert.equal(state.advances, 0, 'held for 5s, never advanced');
  assert.equal(h.pending(), 0, 'no frame is requested while held');
  clock.hold('hover', false);
  h.run(350);
  assert.equal(state.advances, 0);
  h.run(100);
  assert.equal(state.advances, 1, 'advanced after the remaining ~400ms');
});

test('built-in interaction holds: hover, focus and touch on the root', () => {
  const { h, state, root, clock } = setup({ duration: 500 });
  root.dispatchEvent(new Event('mouseenter'));
  assert.equal(clock.running(), false);
  root.dispatchEvent(new Event('mouseleave'));
  root.dispatchEvent(new Event('focusin'));
  assert.equal(clock.isHeld('focus'), true);
  const out = new Event('focusout');
  out.relatedTarget = null;
  root.dispatchEvent(out);
  assert.equal(clock.isHeld('focus'), false);
  root.dispatchEvent(new Event('touchstart'));
  h.run(2000);
  assert.equal(state.advances, 0);
  root.dispatchEvent(new Event('touchend'));
  h.run(520);
  assert.equal(state.advances, 1);
});

test('named caller holds (user, stopped, video) all stop it independently', () => {
  const { h, state, clock } = setup({ duration: 500 });
  clock.hold('video', true);
  clock.hold('user', true);
  clock.hold('video', false);
  h.run(2000);
  assert.equal(state.advances, 0, 'still held by user');
  clock.hold('user', false);
  h.run(520);
  assert.equal(state.advances, 1);
});

test('initialHolds start it paused', () => {
  const { h, state, clock } = setup({ duration: 500, initialHolds: ['user'] });
  h.run(3000);
  assert.equal(state.advances, 0);
  clock.hold('user', false);
  h.run(520);
  assert.equal(state.advances, 1);
});

test('reset() restarts the lap and reports zero (manual selection)', () => {
  const { h, state, clock } = setup({ duration: 1000 });
  h.run(800);
  clock.reset();
  assert.equal(state.progress.at(-1), 0);
  h.run(800);
  assert.equal(state.advances, 0, 'manual selection gave the new item a full lap');
  h.run(220);
  assert.equal(state.advances, 1);
});

test('a single item never runs', () => {
  const { h, state, clock } = setup({ n: 1, duration: 100 });
  assert.equal(clock.canRotate(), false);
  h.run(5000);
  assert.equal(state.advances, 0);
  assert.equal(h.pending(), 0);
});

test('reduced motion: never runs, and the live listener stops a running clock', () => {
  const r = setup({ reduced: true, duration: 100 });
  r.h.run(2000);
  assert.equal(r.state.advances, 0);
  const s = setup({ duration: 1000 });
  s.h.run(500);
  s.h.setReduced(true);
  s.h.run(5000);
  assert.equal(s.state.advances, 0);
  s.h.setReduced(false);
  s.h.run(1100);
  assert.equal(s.state.advances, 1);
});

test('off screen: no frames, resumes on return', () => {
  const { h, state } = setup({ duration: 1000 });
  h.run(500);
  h.setVisible(false);
  h.run(5000);
  assert.equal(state.advances, 0);
  assert.equal(h.pending(), 0);
  h.setVisible(true);
  h.run(400);
  assert.equal(state.advances, 0, 'resumed with the time left, not from zero and not instantly');
  h.run(200);
  assert.equal(state.advances, 1);
});

test('a hidden tab counts at most one capped frame', () => {
  const { h, state, clock } = setup({ duration: 1000 });
  h.run(500);
  h.jump(60_000);
  assert.equal(state.advances, 0, 'returning from a long-hidden tab did not flip the item');
  assert.ok(clock.elapsed() <= 500 + MAX_FRAME_MS);
});

test('destroy() removes every listener, observer and frame, and the live count', () => {
  const before = liveAutoAdvanceCount();
  const { h, root, clock } = setup({ duration: 1000 });
  assert.equal(liveAutoAdvanceCount(), before + 1);
  assert.ok(root.listenerCount() > 0);
  assert.equal(h.mqListenerCount(), 1);
  clock.destroy();
  clock.destroy();
  assert.equal(root.listenerCount(), 0);
  assert.equal(h.mqListenerCount(), 0);
  assert.equal(h.ioConnected(), false);
  assert.equal(h.pending(), 0);
  assert.equal(liveAutoAdvanceCount(), before);
  assert.equal(clock.running(), false);
});

test('an open overlay (search, a locked dialog) holds the clock and releases it on close', () => {
  const h = makeEnv();
  const classes = new Set();
  let notify = null;
  let watching = false;
  h.env.document = { documentElement: { classList: { contains: (c) => classes.has(c) } } };
  h.env.MutationObserver = class {
    constructor(cb) { notify = cb; }
    observe() { watching = true; }
    disconnect() { watching = false; notify = null; }
  };
  const state = { advances: 0 };
  const clock = createAutoAdvance({
    root: makeRoot(), duration: 1000, count: () => 3,
    onAdvance: () => { state.advances += 1; }, env: h.env,
  });
  assert.ok(watching, 'the clock watches <html> for modal-open');
  h.run(500);
  classes.add('modal-open'); notify();
  assert.ok(clock.isHeld('overlay'));
  h.run(3000);
  assert.equal(state.advances, 0, 'nothing behind the search panel rotates');
  classes.delete('modal-open'); notify();
  assert.ok(!clock.isHeld('overlay'));
  h.run(560);
  assert.equal(state.advances, 1, 'it resumes with the time it had left');
  clock.destroy();
  assert.ok(!watching, 'destroy() disconnects the overlay watch');
});
