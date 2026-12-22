/**
 * ─── A VIDEO THAT PLAYS WHERE ITS POSTER WAS ────────────────────────────────
 *
 * The one inline player for the hub's Latest and In Focus boxes and for the
 * Shorts rails on hubs and title pages. A host is any element carrying
 * `data-inline-host` with a `data-inline-mount` child; the poster is the
 * host's own markup, hidden by CSS once `is-live` is set.
 *
 * ONE PLAYER AT A TIME (hard rule 11). Starting here takes down whatever this
 * module was playing and announces `hq:player-start` on the document, which
 * the hub stage and the title stage answer by unloading theirs. They announce
 * the same event when THEY start, and this answers it. Unloading, never
 * pausing: pausing belongs to src/lib/embed-pause.ts alone (hard rule 12).
 *
 * The src never asks YouTube to start itself; playWhenReady() does, after the
 * player reports ready, and the poster stays up until then. A video that
 * refuses to embed takes the frame down again, so the poster returns with its
 * "Watch on YouTube" link instead of a dead player.
 */
import { resetX, turnThenClose } from './close-x.ts';
import { playWhenReady } from './youtube-start.ts';
import { getYouTubeEmbedUrl } from './youtube-url.ts';

export const PLAYER_START = 'hq:player-start';

/** Tell every other player on the page that `owner` is about to play. */
export function announcePlayerStart(owner: Element): void {
  document.dispatchEvent(new CustomEvent(PLAYER_START, { detail: { owner } }));
}

/** Run `stop` whenever a player other than `owner` starts. */
export function onOtherPlayerStart(owner: Element | null, stop: () => void): () => void {
  const listener = (event: Event) => {
    if ((event as CustomEvent<{ owner?: Element }>).detail?.owner !== owner) stop();
  };
  document.addEventListener(PLAYER_START, listener);
  return () => document.removeEventListener(PLAYER_START, listener);
}

/** True when a YouTube frame says its video cannot be embedded or is gone. */
export function isEmbedRefusal(event: MessageEvent, frame: HTMLIFrameElement): boolean {
  if (event.source !== frame.contentWindow || !/^https:\/\/www\.youtube(-nocookie)?\.com$/.test(event.origin)) return false;
  try {
    const data = typeof event.data === 'string' ? JSON.parse(event.data) : event.data;
    return data?.event === 'onError';
  } catch {
    return false;
  }
}

interface ActivePlayer {
  host: HTMLElement;
  stop: () => void;
}
let active: ActivePlayer | null = null;

/** Take the inline player down, if there is one (or only if it is `host`'s). */
export function stopInline(host?: HTMLElement): void {
  if (!active || (host && active.host !== host)) return;
  const current = active;
  active = null;
  current.stop();
}

export function playInline(host: HTMLElement, videoId: string, title: string): void {
  const mount = host.querySelector<HTMLElement>('[data-inline-mount]');
  if (!mount || !videoId) return;
  stopInline();
  announcePlayerStart(host);

  const frame = document.createElement('iframe');
  frame.className = 'inline-player-frame';
  frame.title = title;
  frame.allow = 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share; fullscreen';
  frame.allowFullscreen = true;
  frame.src = `${getYouTubeEmbedUrl(encodeURIComponent(videoId), true)}&origin=${encodeURIComponent(window.location.origin)}`;
  mount.replaceChildren(frame);
  mount.hidden = false;
  host.classList.add('is-starting');

  const cancelStart = playWhenReady(frame, {
    onReady: () => {
      host.classList.remove('is-starting');
      host.classList.add('is-live');
    },
  });
  const onMessage = (event: MessageEvent) => {
    if (!isEmbedRefusal(event, frame)) return;
    host.classList.add('is-refused');
    stopInline(host);
  };
  window.addEventListener('message', onMessage);
  host.classList.remove('is-refused');

  active = {
    host,
    stop: () => {
      cancelStart();
      window.removeEventListener('message', onMessage);
      frame.src = 'about:blank'; /* hard rule 4: never '' */
      frame.remove();
      mount.hidden = true;
      host.classList.remove('is-starting', 'is-live');
      host.dispatchEvent(new CustomEvent('inline:stopped', { bubbles: true }));
    },
  };
}

/** Bind once per document: other players, and leaving the page. */
export function initInlinePlayer(): void {
  if ((window as any).__hqInlinePlayerBound) return;
  (window as any).__hqInlinePlayerBound = true;
  document.addEventListener(PLAYER_START, (event) => {
    const owner = (event as CustomEvent<{ owner?: Element }>).detail?.owner;
    if (active && owner !== active.host) stopInline();
  });
  document.addEventListener('astro:before-swap', () => stopInline());
}

const isPlainClick = (e: MouseEvent) =>
  e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey;

/**
 * ─── THE SPREAD: A LIST THAT SWAPS THE BOX BESIDE IT ───────────────────────
 *
 * `[data-spread]` holds one `[data-spread-panel="<key>"]` per item, the first
 * shown by the server, and a list of `[data-spread-pick="<key>"]` links. A
 * plain click swaps the panel in place: no navigation, no scroll. Arrow keys
 * move along the list; Enter is the link's own click. Opening a row in a new
 * tab, or with no script at all, still reaches the story.
 *
 * `data-spread-autoplay` starts the picked video at once (In Focus, a
 * playlist); without it the poster waits for its own press (Latest).
 */
export function initSpreads(): void {
  initInlinePlayer();
  document.querySelectorAll<HTMLElement>('[data-spread]').forEach((spread) => {
    if (spread.dataset.spreadBound === '1') return;
    spread.dataset.spreadBound = '1';

    const panels = Array.from(spread.querySelectorAll<HTMLElement>('[data-spread-panel]'));
    const picks = Array.from(spread.querySelectorAll<HTMLAnchorElement>('[data-spread-pick]'));
    const rows = Array.from(spread.querySelectorAll<HTMLAnchorElement>('[data-spread-row]'));
    const live = spread.querySelector<HTMLElement>('[data-spread-live]');

    const playPanel = (panel: HTMLElement) => {
      const button = panel.querySelector<HTMLButtonElement>('[data-inline-play]');
      const host = panel.querySelector<HTMLElement>('[data-inline-host]');
      if (button && host) playInline(host, button.dataset.inlinePlay || '', button.dataset.inlineTitle || '');
    };

    const show = (key: string) => {
      const next = panels.find((p) => p.dataset.spreadPanel === key);
      if (!next) return;
      if (next.hidden) {
        stopInline();
        panels.forEach((p) => { p.hidden = p !== next; });
        picks.forEach((p) => {
          const on = p.dataset.spreadPick === key;
          p.classList.toggle('is-current', on);
          if (on) p.setAttribute('aria-current', 'true');
          else p.removeAttribute('aria-current');
        });
        if (live) live.textContent = `Showing: ${next.dataset.spreadTitle || ''}`;
      }
      if (spread.dataset.spreadAutoplay !== undefined) playPanel(next);
    };

    picks.forEach((pick) => {
      pick.addEventListener('click', (event) => {
        if (!isPlainClick(event)) return;
        event.preventDefault();
        show(pick.dataset.spreadPick || '');
      });
    });

    rows.forEach((row, i) => {
      row.addEventListener('keydown', (event) => {
        const to =
          event.key === 'ArrowDown' || event.key === 'ArrowRight' ? Math.min(rows.length - 1, i + 1)
          : event.key === 'ArrowUp' || event.key === 'ArrowLeft' ? Math.max(0, i - 1)
          : event.key === 'Home' ? 0
          : event.key === 'End' ? rows.length - 1
          : -1;
        if (to < 0) return;
        event.preventDefault();
        rows[to].focus({ preventScroll: true });
      });
    });

    panels.forEach((panel) => {
      panel.querySelector('[data-inline-play]')?.addEventListener('click', () => playPanel(panel));
    });
  });
}

/**
 * ─── THE SHORTS PLAYER ─────────────────────────────────────────────────────
 *
 * The pressed tile is the player, at every width. CSS decides whether it also
 * grows (a phone's tiles are too small to watch; a desktop's are not).
 *
 * A tile that grew always has a way back (Andrew, 2026-12-22): its X, Escape,
 * or simply being swiped away. Left open off screen it held the whole row at
 * its own height, an empty gap over the links below.
 */
const GROW_MS = 380; /* the CSS transition is 360 */
export function initShortsPlayers(): void {
  initInlinePlayer();
  document.querySelectorAll<HTMLElement>('[data-shorts-player]').forEach((section) => {
    if (section.dataset.shortsBound === '1') return;
    section.dataset.shortsBound = '1';

    const track = section.querySelector<HTMLElement>('[data-shorts-track]');
    const tiles = Array.from(section.querySelectorAll<HTMLElement>('[data-short]'));
    const watch = section.querySelector<HTMLAnchorElement>('[data-shorts-watch]');
    if (!track) return;

    const release = (tile: HTMLElement) => {
      tile.classList.remove('is-expanded', 'is-current');
      tile.querySelector('[data-short-link]')?.removeAttribute('aria-current');
    };

    const closeX = section.querySelector<HTMLButtonElement>('[data-short-close]');
    const openTile = () => tiles.find((t) => t.classList.contains('is-expanded'));
    /* Only a phone's tile grows; a desktop's X is not displayed. */
    const grows = (tile: HTMLElement) => parseFloat(getComputedStyle(tile).paddingTop) + parseFloat(getComputedStyle(tile).paddingRight) > 0;

    /* Changes the tiles, then carries `keep` from where it is on screen to
       where it should end, frame by frame with the CSS transition, so nothing
       pops and the rail never jumps under the reader. */
    let moving = 0;
    const move = (keep: HTMLElement, change: () => void, endLeft: (box: DOMRect, rail: DOMRect) => number, page = false) => {
      cancelAnimationFrame(moving);
      const from = keep.getBoundingClientRect();
      const y0 = window.scrollY;
      const undo = tiles.map((t) => t.className);
      track.classList.add('is-moving', 'is-measuring');
      change();
      const box = keep.getBoundingClientRect();
      const rail = track.getBoundingClientRect();
      const left = endLeft(box, rail);
      const grew = grows(keep);
      const done = tiles.map((t) => t.className);
      tiles.forEach((t, i) => { t.className = undo[i]; });
      void track.offsetWidth;
      track.classList.remove('is-measuring');
      void track.offsetWidth;
      tiles.forEach((t, i) => { t.className = done[i]; });

      /* The page moves only for a tile that grew past the screen's edge, and
         never so far that its X goes under the nav. */
      const nav = document.getElementById('navbar')?.getBoundingClientRect().bottom ?? 0;
      let dy = 0;
      if (page && grew) {
        dy = Math.max(0, box.bottom + 8 - window.innerHeight);
        dy = Math.min(dy, box.top - nav - 8);
      }
      const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      const began = performance.now();
      const frame = (now: number) => {
        const t = reduce ? 1 : Math.min(1, Math.max(0, (now - began) / GROW_MS));
        const eased = 1 - Math.pow(1 - t, 3);
        const want = from.left + (left - from.left) * eased;
        track.scrollLeft += keep.getBoundingClientRect().left - want;
        if (dy) window.scrollTo({ top: y0 + dy * eased, behavior: 'instant' });
        if (t < 1) moving = requestAnimationFrame(frame);
        else {
          moving = 0;
          track.classList.remove('is-moving');
          sync();
        }
      };
      moving = requestAnimationFrame(frame);
    };
    const centred = (box: DOMRect, rail: DOMRect) => rail.left + Math.max(0, (rail.width - box.width) / 2);

    const seatX = (tile: HTMLElement | null) => {
      if (!closeX) return;
      resetX(closeX);
      closeX.hidden = !tile;
      (tile ?? section).append(closeX);
    };

    /* Put the open tile back. `keep` is what stays still while it shrinks:
       itself for the X, whatever the reader swiped to otherwise. */
    const close = (keep?: HTMLElement) => {
      const tile = openTile();
      if (!tile) return;
      const still = keep ?? tile;
      const at = still.getBoundingClientRect().left;
      move(
        still,
        () => { stopInline(tile); release(tile); },
        (box, rail) => Math.max(rail.left, Math.min(at, rail.right - box.width)),
      );
    };

    const load = (tile: HTMLElement) => {
      const id = tile.dataset.short || '';
      const was = tile.getBoundingClientRect().left;
      stopInline();
      move(
        tile,
        () => {
          tiles.forEach(release);
          tile.classList.add('is-expanded', 'is-current');
        },
        /* A desktop tile fully in view does not move at all. */
        (box, rail) => (grows(tile) || was < rail.left || was + box.width > rail.right ? centred(box, rail) : was),
        true,
      );
      seatX(tile);
      tile.querySelector('[data-short-link]')?.setAttribute('aria-current', 'true');
      if (watch) watch.href = `https://www.youtube.com/shorts/${encodeURIComponent(id)}`;
      playInline(tile, id, tile.dataset.shortTitle || '');
    };

    closeX?.addEventListener('click', () => {
      const link = openTile()?.querySelector<HTMLElement>('[data-short-link]');
      const byKeyboard = closeX.matches(':focus-visible');
      turnThenClose(closeX, () => {
        close();
        if (byKeyboard) link?.focus({ preventScroll: true });
      });
    });
    section.addEventListener('keydown', (event) => {
      const tile = openTile();
      if (event.key !== 'Escape' || !tile) return;
      close();
      tile.querySelector<HTMLElement>('[data-short-link]')?.focus({ preventScroll: true });
    });

    /* Swiped or stepped away from: once the rail rests, a player mostly out
       of it closes, and what the reader moved to stays where it is. */
    let resting = 0;
    track.addEventListener('scroll', () => {
      window.clearTimeout(resting);
      resting = window.setTimeout(() => {
        const tile = openTile();
        if (!tile || moving || !grows(tile)) return;
        const rail = track.getBoundingClientRect();
        const shown = (t: HTMLElement) => {
          const b = t.getBoundingClientRect();
          return Math.max(0, Math.min(b.right, rail.right) - Math.max(b.left, rail.left)) / b.width;
        };
        if (shown(tile) >= 0.5) return;
        close(tiles.filter((t) => t !== tile).sort((a, b) => shown(b) - shown(a))[0]);
      }, 140);
    }, { passive: true });

    /* A phone turned round: the open Short stays in the middle. */
    let width = window.innerWidth;
    let turning = 0;
    window.addEventListener('resize', () => {
      if (window.innerWidth === width) return;
      width = window.innerWidth;
      window.clearTimeout(turning);
      /* After the browser and the nav have settled into the new shape. */
      turning = window.setTimeout(() => {
        const tile = openTile();
        if (tile && grows(tile)) move(tile, () => {}, centred, true);
      }, 300);
    }, { passive: true });

    tiles.forEach((tile) => {
      tile.querySelector<HTMLAnchorElement>('[data-short-link]')?.addEventListener('click', (event) => {
        if (!isPlainClick(event)) return;
        event.preventDefault();
        load(tile);
      });
      /* Another player took over, or YouTube refused this one. */
      tile.addEventListener('inline:stopped', () => {
        release(tile);
        if (closeX?.parentElement === tile) seatX(null);
      });
    });

    const prev = section.querySelector<HTMLButtonElement>('[data-shorts-dir="prev"]');
    const next = section.querySelector<HTMLButtonElement>('[data-shorts-dir="next"]');
    const sync = () => {
      const max = Math.max(0, track.scrollWidth - track.clientWidth);
      if (prev?.parentElement) prev.parentElement.hidden = max <= 2;
      if (prev) prev.disabled = track.scrollLeft <= 2;
      if (next) next.disabled = track.scrollLeft >= max - 2;
    };
    const step = (dir: number) => {
      /* Past an open Short on a phone: it closes and its neighbour comes in.
         A plain scroll only snapped back to the big tile. */
      const open = openTile();
      const beside = open && tiles[tiles.indexOf(open) + dir];
      if (open && beside && grows(open)) {
        close(beside);
        return;
      }
      const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      track.scrollBy({ left: dir * Math.max(220, track.clientWidth * 0.8), behavior: reduce ? 'auto' : 'smooth' });
    };
    prev?.addEventListener('click', () => step(-1));
    next?.addEventListener('click', () => step(1));
    track.addEventListener('scroll', sync, { passive: true });
    window.addEventListener('resize', sync, { passive: true });
    sync();
  });
}
