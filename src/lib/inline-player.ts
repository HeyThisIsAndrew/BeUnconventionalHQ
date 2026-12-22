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
import { stepScroll } from './step-scroll.ts';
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
 * Desktop: the pressed tile is the player, where it is. A phone's tiles are too
 * small to watch, so there the Short opens in an overlay that rises out of the
 * tile and returns to it. Nothing behind the overlay may move: growing the tile
 * in the row shifted the carousel and the page (Andrew, 2026-12-22).
 */
const IN_PLACE = '(min-width: 900px) and (min-height: 600px)';
const RISE_MS = 280;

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
      tile.classList.remove('is-current');
      tile.querySelector('[data-short-link]')?.removeAttribute('aria-current');
    };

    const dialog = section.querySelector<HTMLDialogElement>('[data-short-dialog]');
    const stage = section.querySelector<HTMLElement>('[data-short-stage]');
    /* The player's poster, and the blurred copy behind a phone on its side. */
    const posters = section.querySelectorAll<HTMLImageElement>('[data-short-poster]');
    const dialogDate = section.querySelector<HTMLElement>('[data-short-dialog-date]');
    const dialogTitle = section.querySelector<HTMLElement>('[data-short-dialog-title]');
    const closeX = section.querySelector<HTMLButtonElement>('[data-short-close]');
    const dialogWatch = section.querySelector<HTMLAnchorElement>('[data-short-dialog-watch]');
    let opened: HTMLElement | null = null;

    /* The overlay's video starts as the tile and becomes itself, and back.
       Transforms only: no layout is touched. */
    const rise = (tile: HTMLElement, back: boolean): Animation | null => {
      if (!stage || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return null;
      const from = tile.getBoundingClientRect();
      const to = stage.getBoundingClientRect();
      if (!from.width || !to.width) return null;
      const atTile = { transform: `translate(${from.left - to.left}px, ${from.top - to.top}px) scale(${from.width / to.width})` };
      const steps = [atTile, { transform: 'none' }];
      return stage.animate(back ? steps.reverse() : steps, { duration: RISE_MS, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: back ? 'forwards' : 'none' });
    };

    /* A closing dialog hands focus back to what had it, and on an iPhone that is
       the rail, which then wore a focus ring. A tap ends with nothing focused;
       a keyboard goes back to the tile it opened. */
    let byKeyboard = false;
    const finish = () => {
      document.documentElement.classList.remove('short-open');
      if (dialog?.open) {
        dialog.close();
        if (byKeyboard) opened?.querySelector<HTMLElement>('[data-short-link]')?.focus({ preventScroll: true });
        else (document.activeElement as HTMLElement | null)?.blur();
      }
      dialog?.classList.remove('is-closing');
      stage?.getAnimations().forEach((a) => a.cancel());
      resetX(closeX);
      if (opened) release(opened);
      opened = null;
    };

    const close = () => {
      if (!dialog?.open || !stage || !opened || dialog.classList.contains('is-closing')) return;
      const tile = opened;
      document.documentElement.classList.remove('short-open');
      dialog.classList.add('is-closing');
      stopInline(stage);
      const back = rise(tile, true);
      if (!back) { finish(); return; }
      back.finished.then(finish, finish);
    };

    const openOverlay = (tile: HTMLElement, id: string) => {
      if (!dialog || !stage) return;
      opened = tile;
      const art = tile.querySelector('img');
      posters.forEach((poster) => {
        poster.hidden = !art;
        if (art) poster.src = art.currentSrc || art.src;
      });
      if (dialogDate) dialogDate.textContent = tile.querySelector('.tile-meta')?.textContent || '';
      if (dialogTitle) dialogTitle.textContent = tile.dataset.shortTitle || '';
      if (dialogWatch) dialogWatch.href = watchUrl(id);
      stage.classList.remove('is-refused');
      resetX(closeX);
      dialog.setAttribute('aria-label', tile.dataset.shortTitle || 'Short');
      dialog.showModal();
      document.documentElement.classList.add('short-open');
      dialog.focus({ preventScroll: true }); /* never the X (hard rule 14) */
      rise(tile, false);
      playInline(stage, id, tile.dataset.shortTitle || '');
    };

    const watchUrl = (id: string) => `https://www.youtube.com/shorts/${encodeURIComponent(id)}`;
    const load = (tile: HTMLElement) => {
      const id = tile.dataset.short || '';
      stopInline();
      tiles.forEach(release);
      tile.classList.add('is-current');
      tile.querySelector('[data-short-link]')?.setAttribute('aria-current', 'true');
      if (watch) watch.href = watchUrl(id);
      if (dialog && !window.matchMedia(IN_PLACE).matches) openOverlay(tile, id);
      else playInline(tile, id, tile.dataset.shortTitle || '');
    };

    closeX?.addEventListener('click', () => {
      byKeyboard = closeX.matches(':focus-visible');
      turnThenClose(closeX, close);
    });
    dialog?.addEventListener('cancel', (event) => {
      event.preventDefault();
      byKeyboard = true;
      close();
    });
    dialog?.addEventListener('click', (event) => {
      if ((event.target as Element).closest('a, button, [data-short-stage]')) return;
      byKeyboard = false;
      close();
    });
    dialog?.addEventListener('close', () => { if (opened) { stopInline(stage ?? undefined); finish(); } });
    /* Another player took over, or the page is leaving. A Short YouTube
       refuses keeps the overlay: its poster, the X and Watch on YouTube. */
    stage?.addEventListener('inline:stopped', () => {
      if (!dialog?.classList.contains('is-closing') && !stage.classList.contains('is-refused')) finish();
    });

    tiles.forEach((tile) => {
      tile.querySelector<HTMLAnchorElement>('[data-short-link]')?.addEventListener('click', (event) => {
        if (!isPlainClick(event)) return;
        event.preventDefault();
        load(tile);
      });
      tile.addEventListener('inline:stopped', () => release(tile));
    });

    const prev = section.querySelector<HTMLButtonElement>('[data-shorts-dir="prev"]');
    const next = section.querySelector<HTMLButtonElement>('[data-shorts-dir="next"]');
    const sync = () => {
      const max = Math.max(0, track.scrollWidth - track.clientWidth);
      if (prev?.parentElement) prev.parentElement.hidden = max <= 2;
      if (prev) prev.disabled = track.scrollLeft <= 2;
      if (next) next.disabled = track.scrollLeft >= max - 2;
    };
    const step = (dir: number) => stepScroll(track, dir * Math.max(220, track.clientWidth * 0.8));
    prev?.addEventListener('click', () => step(-1));
    next?.addEventListener('click', () => step(1));
    track.addEventListener('scroll', sync, { passive: true });
    window.addEventListener('resize', sync, { passive: true });
    sync();
  });
}
