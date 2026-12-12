/**
 * The FYC edition's one way to play a video: in place, in the section the
 * reader is looking at. The deprecated #video-modal lightbox is not used
 * anywhere on /fyc (FYC-007, FYC-008, FYC-010).
 *
 * Every section that plays (Cover Story, Screening Room, Behind the Film,
 * Film Collection) hands this a STAGE: a positioned box holding the still.
 * The iframe is created here on a press and removed on stop, so no section
 * ships an idle iframe, and nothing else on the page writes one.
 *
 *  - Starts through playWhenReady() (hard rule 11): no autoplay=1, the
 *    jsapi playVideo command waits for the player's onReady.
 *  - One video at a time across the whole edition: starting a stage stops
 *    every other FYC stage, and switching a section's selection stops its own.
 *  - Never `src = ''` (hard rule 4): about:blank, then the frame is removed.
 *  - The host must not clip (hard rule 3): `.fyc-stage` carries no overflow.
 *  - Each stage has a "Watch on YouTube" link (`.fyc-stage-watch`) that is
 *    rendered from the start and named after the video on the stage. It is
 *    shown for a video and hidden for an article, decided by content, never
 *    by detecting a failure. A refused embed raises `.fyc-stage-note`.
 */
import { playWhenReady } from './youtube-start';
import { getYouTubeEmbedUrl } from './youtube-url';

const PLAY_EVENT = 'fyc:stage-play';

export interface FycStage {
  /** Load and start a video on this stage (stops every other stage). */
  play(youtubeId: string, title: string): void;
  /** Unload this stage's video, if any, and show the still again. */
  stop(): void;
  isPlaying(): boolean;
}

export interface FycStageOptions {
  /** The refused-embed note for this stage, revealed on the player's onError. */
  note?: HTMLElement | null;
  /** Told when this stage starts or stops playing (to pause auto-advance). */
  onChange?: (playing: boolean) => void;
}

export function createFycStage(host: HTMLElement, opts: FycStageOptions = {}): FycStage {
  let frame: HTMLIFrameElement | null = null;
  let cancelStart: (() => void) | null = null;
  const life = new AbortController();

  const stop = () => {
    cancelStart?.();
    cancelStart = null;
    const wasPlaying = Boolean(frame);
    if (frame) {
      frame.src = 'about:blank';
      frame.remove();
      frame = null;
    }
    if (opts.note) opts.note.hidden = true;
    host.classList.remove('is-playing');
    if (wasPlaying) opts.onChange?.(false);
  };

  const play = (youtubeId: string, title: string) => {
    if (!youtubeId) return;
    stop();
    document.dispatchEvent(new CustomEvent(PLAY_EVENT, { detail: host }));
    const f = document.createElement('iframe');
    f.className = 'fyc-stage-iframe';
    f.title = title;
    f.allow = 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share; fullscreen';
    f.allowFullscreen = true;
    f.src = `${getYouTubeEmbedUrl(encodeURIComponent(youtubeId), true)}&origin=${encodeURIComponent(window.location.origin)}`;
    host.appendChild(f);
    frame = f;
    host.classList.add('is-playing');
    cancelStart = playWhenReady(f);
    opts.onChange?.(true);
  };

  document.addEventListener(
    PLAY_EVENT,
    (ev) => {
      if ((ev as CustomEvent<HTMLElement>).detail !== host) stop();
    },
    { signal: life.signal },
  );

  window.addEventListener(
    'message',
    (event: MessageEvent) => {
      if (!frame || !opts.note) return;
      if (event.origin !== 'https://www.youtube-nocookie.com') return;
      if (event.source !== frame.contentWindow) return;
      let payload: any;
      try {
        payload = typeof event.data === 'string' ? JSON.parse(event.data) : event.data;
      } catch {
        return;
      }
      if (payload && payload.event === 'onError') opts.note.hidden = false;
    },
    { signal: life.signal },
  );

  document.addEventListener(
    'astro:before-preparation',
    () => {
      stop();
      life.abort();
    },
    { signal: life.signal },
  );

  return { play, stop, isPlaying: () => Boolean(frame) };
}

/** Point a stage's escape link at the video on it (youtube.com, not nocookie). */
export function setFycWatchLink(link: HTMLAnchorElement | null, youtubeId: string): void {
  if (!link) return;
  if (youtubeId) {
    link.href = `https://www.youtube.com/watch?v=${encodeURIComponent(youtubeId)}`;
  }
  link.hidden = !youtubeId;
}

export interface FycMetaPayload {
  parts: string[];
  mark: { src: string; alt: string; mono: boolean; scale?: number } | null;
  sr?: string[];
}

/**
 * Client twin of FycMeta.astro: the studio logo (or name), then TYPE and
 * DATE or DURATION, with ContentCard's non-breaking pipe separator (FYC-024).
 */
export function renderFycMeta(el: HTMLElement | null, meta: FycMetaPayload | null | undefined): void {
  if (!el || !meta) return;
  // The same structure FycMeta.astro renders: each fact, the logo included,
  // with its own leading separator; the line-start one is hidden by the
  // clipped wrapper.
  const part = (...children: Node[]) => {
    const span = document.createElement('span');
    span.className = 'fyc-meta__part';
    const sep = document.createElement('span');
    sep.className = 'fyc-meta__sep';
    sep.setAttribute('aria-hidden', 'true');
    sep.textContent = '|';
    span.append(sep, ...children);
    return span;
  };
  const text = document.createElement('span');
  text.className = 'fyc-meta__text';
  const parts = document.createElement('span');
  parts.className = 'fyc-meta__parts';
  if (meta.mark) {
    const img = document.createElement('img');
    img.className = meta.mark.mono ? 'fyc-meta__mark fyc-logo--mono' : 'fyc-meta__mark';
    img.src = meta.mark.src;
    img.alt = meta.mark.alt;
    img.decoding = 'async';
    img.style.setProperty('--mark-scale', String(meta.mark.scale ?? 1));
    const p = part(img);
    p.classList.add('fyc-meta__part--mark');
    parts.appendChild(p);
  }
  meta.parts.forEach((t, i) => {
    const children: Node[] = [];
    const sr = meta.sr?.[i];
    if (sr) {
      const s = document.createElement('span');
      s.className = 'sr-only';
      s.textContent = sr;
      children.push(s);
    }
    children.push(document.createTextNode(t));
    parts.appendChild(part(...children));
  });
  text.appendChild(parts);
  el.replaceChildren(text);
}

/** Swap an <img>'s source, srcset and alt in one place. */
export function swapImage(img: HTMLImageElement | null, src: string, srcset: string, alt: string): void {
  if (!img) return;
  if (!src) {
    img.hidden = true;
    return;
  }
  img.hidden = false;
  if (srcset) img.setAttribute('srcset', srcset);
  else img.removeAttribute('srcset');
  img.src = src;
  img.alt = alt;
}

/**
 * Apply a preview change and replay the fade-in on what changed: Intel's own
 * swap (IntelMagazine.astro `.is-swapping`), so a carousel step reads as a
 * deliberate change rather than text mutating in place. The change is applied
 * synchronously; only the paint animates, so nothing waits on a timer and the
 * layout never moves (the boxes keep their size). The animation is
 * `.fyc-swap.is-swapping` in the page's global styles, off under reduced motion.
 */
export function swapFade(els: Array<HTMLElement | null>, apply: () => void): void {
  apply();
  for (const el of els) {
    if (!el) continue;
    el.classList.remove('is-swapping');
    void el.offsetWidth;
    el.classList.add('is-swapping');
  }
}
