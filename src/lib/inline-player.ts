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
 * Desktop: a 9:16 panel at the head of the rail; picking a Short loads it
 * there. Phone: the panel is not shown and the tapped tile grows into the
 * player where it stands. Which one is decided by whether the panel is on
 * screen, so CSS owns the breakpoint and this never repeats it.
 */
export function initShortsPlayers(): void {
  initInlinePlayer();
  document.querySelectorAll<HTMLElement>('[data-shorts-player]').forEach((section) => {
    if (section.dataset.shortsBound === '1') return;
    section.dataset.shortsBound = '1';

    const stage = section.querySelector<HTMLElement>('[data-shorts-stage]');
    const track = section.querySelector<HTMLElement>('[data-shorts-track]');
    const tiles = Array.from(section.querySelectorAll<HTMLElement>('[data-short]'));
    const poster = stage?.querySelector<HTMLImageElement>('[data-shorts-poster]');
    const caption = stage?.querySelector<HTMLElement>('[data-shorts-caption]');
    const watch = section.querySelector<HTMLAnchorElement>('[data-shorts-watch]');
    const posterButton = stage?.querySelector<HTMLButtonElement>('[data-shorts-play]');
    if (!track) return;

    const collapse = () => tiles.forEach((t) => t.classList.remove('is-expanded'));

    const load = (tile: HTMLElement) => {
      const id = tile.dataset.short || '';
      const title = tile.dataset.shortTitle || '';
      const img = tile.querySelector<HTMLImageElement>('img');
      tiles.forEach((t) => {
        const on = t === tile;
        t.classList.toggle('is-current', on);
        const a = t.querySelector('[data-short-link]');
        if (on) a?.setAttribute('aria-current', 'true');
        else a?.removeAttribute('aria-current');
      });
      if (watch) watch.href = `https://www.youtube.com/shorts/${encodeURIComponent(id)}`;
      if (stage && stage.offsetParent !== null) {
        collapse();
        if (poster) {
          poster.hidden = !img;
          if (img) {
            poster.srcset = img.srcset;
            poster.src = img.src;
          }
        }
        if (caption) caption.textContent = title;
        posterButton?.setAttribute('aria-label', `Play Short: ${title}`);
        if (posterButton) posterButton.dataset.shortsPlay = id;
        playInline(stage, id, title);
      } else {
        stopInline();
        collapse();
        tile.classList.add('is-expanded');
        playInline(tile, id, title);
        /* Growing the tile can push its right edge past the rail's. Moved
           sideways only: the page itself never jumps. */
        const box = tile.getBoundingClientRect();
        const rail = track.getBoundingClientRect();
        track.scrollLeft += box.left - rail.left - (rail.width - box.width) / 2;
      }
    };

    tiles.forEach((tile) => {
      tile.querySelector<HTMLAnchorElement>('[data-short-link]')?.addEventListener('click', (event) => {
        if (!isPlainClick(event)) return;
        event.preventDefault();
        load(tile);
      });
      tile.addEventListener('inline:stopped', () => tile.classList.remove('is-expanded'));
    });
    posterButton?.addEventListener('click', () => {
      const tile = tiles.find((t) => t.dataset.short === posterButton.dataset.shortsPlay) ?? tiles[0];
      if (tile) load(tile);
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
