import { playWhenReady } from '../../lib/youtube-start';
import { getYouTubeEmbedUrl } from '../../lib/youtube-url';
import { resolvePtConfig, type PtConfig, type PtRouteKind } from './_player-test-configs';

const STATE_NAMES: Record<number, string> = {
  [-1]: 'unstarted',
  0: 'ended',
  1: 'playing',
  2: 'paused',
  3: 'buffering',
  5: 'cued',
};

const SNAPSHOT_STATES = new Set(['ready', 'buffering', 'playing', 'paused']);

function formatTimestamp(d: Date = new Date()): string {
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  const ss = String(d.getSeconds()).padStart(2, '0');
  const mmm = String(d.getMilliseconds()).padStart(3, '0');
  return `${hh}:${mm}:${ss}.${mmm}`;
}

function formatRectPair(rect: DOMRect | DOMRectReadOnly, dpr: number): string {
  const css = `css(${rect.left.toFixed(2)}, ${rect.top.toFixed(2)}, ${rect.width.toFixed(2)}, ${rect.height.toFixed(2)})`;
  const dev = `dev(${(rect.left * dpr).toFixed(1)}, ${(rect.top * dpr).toFixed(1)}, ${(rect.width * dpr).toFixed(1)}, ${(rect.height * dpr).toFixed(1)})`;
  return `${css} ${dev}`;
}

function nodeLabel(node: Element): string {
  const tag = node.tagName.toLowerCase();
  const id = node.id ? `#${node.id}` : '';
  const cls = node.classList[0] ? `.${node.classList[0]}` : '';
  return `${tag}${id}${cls}`;
}

interface AncestorReport {
  all: string[];
  flagged: string[];
}

function inspectAncestors(target: Element, dpr: number): AncestorReport {
  const all: string[] = [];
  const flagged: string[] = [];
  for (let node = target.parentElement; node; node = node.parentElement) {
    const cs = getComputedStyle(node);
    const rect = node.getBoundingClientRect();
    const cv = cs.getPropertyValue('content-visibility') || 'visible';
    const clipPath = cs.getPropertyValue('clip-path') || 'none';
    const name = nodeLabel(node);

    all.push(
      `  ${name} | ${formatRectPair(rect, dpr)} | pos ${cs.position} | ov ${cs.overflowX}/${cs.overflowY} | tf ${cs.transform} | flt ${cs.filter} | ctn ${cs.contain} | iso ${cs.isolation} | clip ${clipPath} | wc ${cs.willChange} | cv ${cv}`,
    );

    const bits: string[] = [];
    if (cs.overflowX !== 'visible' || cs.overflowY !== 'visible') bits.push(`overflow ${cs.overflowX}/${cs.overflowY}`);
    if (cs.transform !== 'none') bits.push(`transform ${cs.transform}`);
    if (cs.filter !== 'none') bits.push(`filter ${cs.filter}`);
    if (cs.contain && cs.contain !== 'none') bits.push(`contain ${cs.contain}`);
    if (cs.isolation && cs.isolation !== 'auto') bits.push(`isolation ${cs.isolation}`);
    if (clipPath && clipPath !== 'none') bits.push(`clip-path ${clipPath}`);
    if (cs.willChange && cs.willChange !== 'auto') bits.push(`will-change ${cs.willChange}`);
    if (cv && cv !== 'visible') bits.push(`content-visibility ${cv}`);
    if (bits.length) {
      flagged.push(`  ${name}: ${bits.join(', ')}`);
    }
  }
  return { all, flagged };
}

function buildEmbedSrc(config: PtConfig, videoId: string): string {
  const encoded = encodeURIComponent(videoId);
  if (config.embed === 'standard') {
    return `https://www.youtube.com/embed/${encoded}`;
  }
  if (config.embed === 'standard-inline') {
    return `https://www.youtube.com/embed/${encoded}?playsinline=1`;
  }
  return `${getYouTubeEmbedUrl(encoded, true)}&origin=${encodeURIComponent(window.location.origin)}`;
}

export function initPlayerTest(): (() => void) | undefined {
  const stage = document.querySelector<HTMLElement>('[data-pt-stage]');
  const readout = document.querySelector<HTMLElement>('[data-pt-readout]');
  if (!stage || !readout || stage.dataset.ptInit) return undefined;
  stage.dataset.ptInit = '1';

  const art = stage.querySelector<HTMLButtonElement>('[data-pt-art]')!;
  const stopBtn = document.querySelector<HTMLButtonElement>('[data-pt-stop]')!;
  const copyBtn = document.querySelector<HTMLButtonElement>('[data-pt-copy]');
  const freezeBtn = document.querySelector<HTMLButtonElement>('[data-pt-freeze]');
  const freezeStatus = document.querySelector<HTMLElement>('[data-pt-freeze-status]');
  const configBanner = document.querySelector<HTMLElement>('[data-pt-active-config]');
  const tiles = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-pt-tile]'));
  const configLinks = Array.from(document.querySelectorAll<HTMLAnchorElement>('[data-pt-config-link]'));

  const routeKind = (stage.dataset.ptRoute as PtRouteKind | undefined) ?? 'layout';
  const config = resolvePtConfig(routeKind, location.search);
  const videoId = stage.dataset.videoId || '';
  const title = stage.dataset.title || 'Video';

  configLinks.forEach((link) => {
    if (link.dataset.ptConfigLink === config.key) {
      link.setAttribute('aria-current', 'page');
    } else {
      link.removeAttribute('aria-current');
    }
  });
  if (configBanner) {
    configBanner.textContent = `Active config ${config.key}: ${config.label}`;
  }

  /* Config B: the identical player with #app-wrapper overflow visible on
     both axes. Applied before any frame exists; switching configs is a
     full page load, so no compositing state carries over. */
  const wrapper = document.getElementById('app-wrapper');
  if (config.key === 'B' && wrapper) {
    wrapper.style.overflow = 'visible';
  }

  const ac = new AbortController();
  const { signal } = ac;
  let frame: HTMLIFrameElement | null = null;
  let cancelStart: (() => void) | null = null;
  let playerState = config.embed === 'site' ? 'none' : 'unstarted (no jsapi)';
  let currentTime = 0;
  let hasFirstPlayingSnapshot = false;
  let settleTimer: number | undefined;
  let pendingRotation = false;
  let ioLine = 'pending';
  let ioObservedTarget: Element | null = null;
  const log: string[] = [];
  const snapshots: string[] = [];

  const probe = document.createElement('div');
  probe.className = 'pt-probe';
  probe.setAttribute('aria-hidden', 'true');
  /* Inline, not a scoped CSS rule: a script-made element has no data-astro-cid
     attribute, so a scoped rule never matches and safe area always reads 0px
     (confirmed in the first iPhone report, 2026-12-14). */
  probe.style.cssText =
    'position:fixed;top:0;left:0;width:0;height:0;visibility:hidden;pointer-events:none;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)';
  document.body.appendChild(probe);

  const note = (msg: string) => {
    log.unshift(`${formatTimestamp()} ${msg}`);
    if (log.length > 24) log.length = 24;
  };

  let observer: IntersectionObserver | null = null;
  if ('IntersectionObserver' in window) {
    observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[entries.length - 1];
        if (!entry) return;
        const dpr = window.devicePixelRatio || 1;
        const bcr = formatRectPair(entry.boundingClientRect, dpr);
        const ir = formatRectPair(entry.intersectionRect, dpr);
        ioLine = `ratio ${entry.intersectionRatio.toFixed(4)} | target ${nodeLabel(entry.target)} | bbox ${bcr} | irec ${ir} | at ${formatTimestamp()}`;
        render();
      },
      { threshold: [0, 0.25, 0.5, 0.75, 0.9, 0.95, 0.99, 1] },
    );
  } else {
    ioLine = 'IntersectionObserver unsupported';
  }

  const observeTarget = (el: Element) => {
    if (!observer || ioObservedTarget === el) return;
    if (ioObservedTarget) observer.unobserve(ioObservedTarget);
    ioObservedTarget = el;
    observer.observe(el);
  };

  const buildSnapshot = (label: string): string => {
    const dpr = window.devicePixelRatio || 1;
    const vv = window.visualViewport;
    const ps = getComputedStyle(probe);
    const sRect = stage.getBoundingClientRect();
    const orient =
      (screen.orientation && screen.orientation.type) ||
      (matchMedia('(orientation: landscape)').matches ? 'landscape' : 'portrait');
    const lines = [
      `[${formatTimestamp()}] ${label} (${config.key}) | ${orient} | vp ${innerWidth}x${innerHeight} dpr ${dpr} | scroll (${scrollX.toFixed(1)}, ${scrollY.toFixed(1)})`,
      vv
        ? `  visualViewport ${vv.width.toFixed(2)}x${vv.height.toFixed(2)} offset (${vv.offsetLeft.toFixed(2)}, ${vv.offsetTop.toFixed(2)}) scale ${vv.scale.toFixed(3)}`
        : '  visualViewport n/a',
      `  safe-area t ${ps.paddingTop} r ${ps.paddingRight} b ${ps.paddingBottom} l ${ps.paddingLeft}`,
      `  stage ${formatRectPair(sRect, dpr)}`,
    ];
    if (frame) {
      const fRect = frame.getBoundingClientRect();
      const dl = fRect.left - sRect.left;
      const dr = sRect.right - fRect.right;
      const dt = fRect.top - sRect.top;
      const db = sRect.bottom - fRect.bottom;
      lines.push(
        `  frame ${formatRectPair(fRect, dpr)}`,
        `  deltas l ${dl.toFixed(2)} r ${dr.toFixed(2)} t ${dt.toFixed(2)} b ${db.toFixed(2)}`,
      );
    } else {
      lines.push('  frame not mounted');
    }
    lines.push(`  io ${ioLine}`, `  player ${playerState}${currentTime ? ` t ${currentTime.toFixed(2)}s` : ''}`);
    const targetForAncestors = frame ?? stage;
    const anc = inspectAncestors(targetForAncestors, dpr);
    lines.push(
      anc.flagged.length
        ? `  flagged ancestors:\n  ${anc.flagged.join('\n  ')}`
        : '  flagged ancestors: none',
    );
    return lines.join('\n');
  };

  const captureSnapshot = (label: string) => {
    snapshots.unshift(buildSnapshot(label));
    if (snapshots.length > 16) snapshots.length = 16;
    if (freezeStatus && label.startsWith('manual')) {
      freezeStatus.textContent = `Captured (${snapshots.length})`;
    }
    render();
  };

  const mountFrame = () => {
    if (frame) return;
    const f = document.createElement('iframe');
    f.className = 'pt-frame';
    f.title = title;
    f.allow =
      'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share; fullscreen';
    f.allowFullscreen = true;
    f.referrerPolicy = 'strict-origin-when-cross-origin';
    f.src = buildEmbedSrc(config, videoId);
    f.addEventListener(
      'load',
      () => {
        const dpr = window.devicePixelRatio || 1;
        note(`frame load | stage ${formatRectPair(stage.getBoundingClientRect(), dpr)}`);
        render();
      },
      { signal },
    );

    // Mutually exclusive states: the art leaves the DOM before the frame enters it.
    art.remove();
    stage.appendChild(f);
    frame = f;
    observeTarget(f);
    stopBtn.hidden = false;
    stopBtn.textContent = config.embed === 'site' ? 'Stop video' : 'Reset player';

    if (config.embed === 'site') {
      playerState = 'loading';
      note('play pressed, frame mounted');
      captureSnapshot('mount');
      cancelStart = playWhenReady(f, {
        onReady: () => {
          note('player ready');
          captureSnapshot('ready');
        },
      });
    } else {
      playerState = 'mounted (no jsapi)';
      note(`standard frame mounted (${config.key})`);
      captureSnapshot('mount');
    }
    render();
  };

  const stop = (why: string) => {
    if (!frame) return;
    cancelStart?.();
    cancelStart = null;
    frame.src = 'about:blank';
    frame.remove();
    frame = null;
    observeTarget(stage);
    stage.appendChild(art);
    stopBtn.hidden = true;
    playerState = config.embed === 'site' ? 'none' : 'unstarted (no jsapi)';
    currentTime = 0;
    note(`stopped (${why})`);
    render();
  };

  art.addEventListener('click', mountFrame, { signal });
  stopBtn.addEventListener(
    'click',
    () => {
      stop('stop button');
      art.focus();
    },
    { signal },
  );
  tiles.forEach((tile) => {
    tile.addEventListener(
      'click',
      () => {
        tiles.forEach((t) => t.setAttribute('aria-pressed', String(t === tile)));
        stop('selection change');
      },
      { signal },
    );
  });

  freezeBtn?.addEventListener(
    'click',
    () => {
      captureSnapshot('manual-freeze');
    },
    { signal },
  );

  window.addEventListener(
    'message',
    (e) => {
      if (!frame || e.source !== frame.contentWindow) return;
      if (!/^https:\/\/www\.youtube(-nocookie)?\.com$/.test(e.origin)) return;
      let data: any;
      try {
        data = typeof e.data === 'string' ? JSON.parse(e.data) : e.data;
      } catch {
        return;
      }
      const info = data?.info;
      let next: number | undefined;
      if (data?.event === 'onStateChange' && typeof info === 'number') next = info;
      if (data?.event === 'infoDelivery' && info && typeof info.playerState === 'number') next = info.playerState;
      if (data?.event === 'infoDelivery' && info && typeof info.currentTime === 'number') {
        currentTime = info.currentTime;
      }
      if (next !== undefined) {
        const name = STATE_NAMES[next] ?? String(next);
        if (name !== playerState) {
          playerState = name;
          const dpr = window.devicePixelRatio || 1;
          const sr = stage.getBoundingClientRect();
          const fr = frame.getBoundingClientRect();
          note(`state ${name} | stage ${formatRectPair(sr, dpr)} | frame ${formatRectPair(fr, dpr)} | scroll (${scrollX.toFixed(1)}, ${scrollY.toFixed(1)})`);
          if (SNAPSHOT_STATES.has(name)) {
            if (name === 'playing' && !hasFirstPlayingSnapshot) {
              hasFirstPlayingSnapshot = true;
              captureSnapshot('auto-first-playing');
            } else {
              captureSnapshot(`state-${name}`);
            }
          }
        }
      }
    },
    { signal },
  );

  const render = () => {
    const dpr = window.devicePixelRatio || 1;
    const vv = window.visualViewport;
    const ps = getComputedStyle(probe);
    const orient =
      (screen.orientation && screen.orientation.type) ||
      (matchMedia('(orientation: landscape)').matches ? 'landscape' : 'portrait');
    const sRect = stage.getBoundingClientRect();
    const wcs = wrapper ? getComputedStyle(wrapper) : null;
    const anc = inspectAncestors(frame ?? stage, dpr);
    const vpMeta = document.querySelector('meta[name="viewport"]')?.getAttribute('content') ?? 'none';

    const lines = [
      `config     ${config.key} | ${config.label}`,
      `viewport   ${vpMeta}`,
      `wrapper    ${wcs ? `#app-wrapper overflow ${wcs.overflowX}/${wcs.overflowY}` : 'standalone (no #app-wrapper)'}`,
      `scroll     x ${scrollX.toFixed(1)}  y ${scrollY.toFixed(1)}`,
      `window     ${innerWidth} x ${innerHeight}  dpr ${dpr}  ${orient}`,
      vv
        ? `visual vp  ${vv.width.toFixed(2)} x ${vv.height.toFixed(2)}  offsetLeft ${vv.offsetLeft.toFixed(2)}  offsetTop ${vv.offsetTop.toFixed(2)}  scale ${vv.scale.toFixed(3)}`
        : 'visual vp  n/a',
      `safe area  t ${ps.paddingTop}  r ${ps.paddingRight}  b ${ps.paddingBottom}  l ${ps.paddingLeft}`,
      `io         ${ioLine}`,
      `stage      ${formatRectPair(sRect, dpr)}  ratio ${(sRect.width / Math.max(1, sRect.height)).toFixed(3)}`,
    ];

    if (frame) {
      const fRect = frame.getBoundingClientRect();
      const dl = fRect.left - sRect.left;
      const dr = sRect.right - fRect.right;
      const dt = fRect.top - sRect.top;
      const db = sRect.bottom - fRect.bottom;
      const off = [dl, dr, dt, db].some((d) => Math.abs(d) > 0.5);
      lines.push(
        `frame      ${formatRectPair(fRect, dpr)}`,
        `frame src  ${frame.src}`,
        `deltas     left ${dl.toFixed(2)}  right ${dr.toFixed(2)}  top ${dt.toFixed(2)}  bottom ${db.toFixed(2)}${off ? '  MISMATCH' : '  ok'}`,
        `frame attr width ${frame.getAttribute('width') ?? 'none'}  height ${frame.getAttribute('height') ?? 'none'}`,
      );
    } else {
      lines.push('frame      not mounted (art showing)');
    }

    lines.push(`player     ${playerState}${currentTime ? `  t ${currentTime.toFixed(2)}s` : ''}`);
    lines.push(
      anc.flagged.length
        ? `flagged ancestors (${anc.flagged.length}):\n${anc.flagged.join('\n')}`
        : 'flagged ancestors: none clip, transform, filter, contain, isolate, clip-path, will-change or content-visibility',
    );
    lines.push(`all ancestors of ${frame ? 'iframe' : 'stage'} up to <html> (${anc.all.length}):\n${anc.all.join('\n')}`);
    lines.push(`ua         ${navigator.userAgent}`);
    lines.push('', `captured geometry snapshots (${snapshots.length}, newest first):`, ...(snapshots.length ? snapshots : ['  none yet']));
    lines.push('', 'events (newest first):', ...(log.length ? log : ['  none yet']));
    readout.textContent = lines.join('\n');
  };

  const onLayout = (what: string, isRotation = false) => {
    note(what);
    if (isRotation) pendingRotation = true;
    render();
    if (settleTimer !== undefined) window.clearTimeout(settleTimer);
    settleTimer = window.setTimeout(() => {
      settleTimer = undefined;
      const wasRotation = pendingRotation;
      pendingRotation = false;
      if (wasRotation && (playerState === 'playing' || (config.embed !== 'site' && frame !== null))) {
        captureSnapshot('auto-rotate-while-playing');
      } else {
        render();
      }
    }, 400);
  };

  window.addEventListener('resize', () => onLayout(`resize ${innerWidth}x${innerHeight}`), { signal });
  window.addEventListener('orientationchange', () => onLayout('orientationchange', true), { signal });
  screen.orientation?.addEventListener?.('change', () => onLayout(`screen.orientation ${screen.orientation.type}`, true), { signal });
  window.visualViewport?.addEventListener(
    'resize',
    () => {
      const vv = window.visualViewport!;
      onLayout(
        `visualViewport resize ${vv.width.toFixed(2)}x${vv.height.toFixed(2)} offset(${vv.offsetLeft.toFixed(2)},${vv.offsetTop.toFixed(2)}) scale ${vv.scale.toFixed(3)}`,
      );
    },
    { signal },
  );
  window.visualViewport?.addEventListener(
    'scroll',
    () => {
      const vv = window.visualViewport!;
      onLayout(
        `visualViewport scroll offset(${vv.offsetLeft.toFixed(2)},${vv.offsetTop.toFixed(2)})`,
      );
    },
    { signal },
  );
  document.addEventListener('fullscreenchange', () => onLayout('fullscreenchange'), { signal });
  document.addEventListener('webkitfullscreenchange', () => onLayout('webkitfullscreenchange'), { signal });
  const tick = window.setInterval(render, 1000);

  copyBtn?.addEventListener(
    'click',
    async () => {
      render();
      const text = readout.textContent || '';
      try {
        await navigator.clipboard.writeText(text);
        copyBtn.textContent = 'Copied';
      } catch {
        const range = document.createRange();
        range.selectNodeContents(readout);
        const sel = getSelection();
        sel?.removeAllRanges();
        sel?.addRange(range);
        copyBtn.textContent = 'Selected, copy it';
      }
      window.setTimeout(() => {
        copyBtn.textContent = 'Copy report';
      }, 2000);
    },
    { signal },
  );

  observeTarget(stage);
  if (config.embed === 'standard' || config.embed === 'standard-inline') {
    mountFrame();
  } else {
    render();
  }

  return () => {
    if (settleTimer !== undefined) {
      window.clearTimeout(settleTimer);
      settleTimer = undefined;
    }
    stop('page left');
    observer?.disconnect();
    observer = null;
    ioObservedTarget = null;
    ac.abort();
    clearInterval(tick);
    probe.remove();
    delete stage.dataset.ptInit;
  };
}
