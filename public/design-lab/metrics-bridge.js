(function () {
  if (window.__hqMetricsBridgeBound) return;
  window.__hqMetricsBridgeBound = true;

  var PREVIEW_KEY = 'hq_typo_preview';
  var VARS_KEY = 'hq_typo_vars';
  var VALID_LAB = /^[bcde]$/;
  var isFramed = false;
  try {
    isFramed = window.self !== window.top;
  } catch (e) {
    isFramed = true;
  }

  function clearLabVars(targetRoot) {
    var st = (targetRoot || document.documentElement).style;
    for (var i = st.length - 1; i >= 0; i--) {
      var prop = st[i];
      if (prop && prop.indexOf('--lab-') === 0) st.removeProperty(prop);
    }
  }

  function applyLabVars(varsObj, targetRoot) {
    if (!varsObj) return;
    var st = (targetRoot || document.documentElement).style;
    var keys = Object.keys(varsObj);
    for (var i = 0; i < keys.length; i++) {
      var k = keys[i];
      if (k.indexOf('--lab-') !== 0) continue;
      var val = varsObj[k];
      if (val === null || val === undefined || val === '') st.removeProperty(k);
      else st.setProperty(k, String(val));
    }
  }

  function readStoredVars() {
    try {
      var raw = sessionStorage.getItem(VARS_KEY);
      if (!raw) return null;
      var parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : null;
    } catch (e) {
      return null;
    }
  }

  function writeStoredVars(varsObj) {
    if (isFramed) return;
    try {
      if (!varsObj) sessionStorage.removeItem(VARS_KEY);
      else sessionStorage.setItem(VARS_KEY, JSON.stringify(varsObj));
    } catch (e) {}
  }

  function writeStoredTypo(val) {
    if (isFramed) return;
    try {
      if (VALID_LAB.test(val)) sessionStorage.setItem(PREVIEW_KEY, val);
      else sessionStorage.removeItem(PREVIEW_KEY);
    } catch (e) {}
  }

  function ensureTypoLink(typo, onReady) {
    var head = document.head || document.getElementsByTagName('head')[0];
    if (!head) {
      if (onReady) onReady();
      return;
    }
    var existing = head.querySelector('link[data-typo-css]');
    if (!VALID_LAB.test(typo)) {
      if (existing && existing.parentNode) existing.parentNode.removeChild(existing);
      if (onReady) onReady();
      return;
    }
    var href = '/design-lab/typo-' + typo + '.css';
    if (existing && existing.getAttribute('data-typo-css') === typo) {
      if (onReady) onReady();
      return;
    }
    if (existing && existing.parentNode) existing.parentNode.removeChild(existing);
    var link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = href;
    link.setAttribute('data-typo-css', typo);
    if (onReady) {
      var settled = false;
      var finish = function () {
        if (settled) return;
        settled = true;
        onReady();
      };
      link.addEventListener('load', finish, { once: true });
      link.addEventListener('error', finish, { once: true });
      window.setTimeout(finish, 800);
    }
    head.appendChild(link);
  }

  function applyTypoState(typo, persist, onReady) {
    var root = document.documentElement;
    if (VALID_LAB.test(typo)) {
      window.__hqActiveTypo = typo;
      root.setAttribute('data-typo', typo);
      if (persist) writeStoredTypo(typo);
      ensureTypoLink(typo, onReady);
    } else {
      window.__hqActiveTypo = 'a';
      root.removeAttribute('data-typo');
      if (persist) writeStoredTypo('');
      clearLabVars(root);
      ensureTypoLink('', onReady);
    }
  }

  var ROLE_SPECS = [
    { id: 'hero', label: 'Major Hero Headline', selector: '.acc-panel.is-open .acc-headline, .event-hero .hero-title, .hub-stage-title, .hero-title-stack .word-unconventional, .header .word-unconventional' },
    { id: 'section', label: 'Major Section Heading', selector: '.hsh-title, .intel-break-title, .about-story h1, .founder-name, .links-section-heading, .fyc-section-title, .section-title' },
    { id: 'spotlight', label: 'Spotlight Headline', selector: '.intel-feature-title, .variant-hero .content-card-title, .spotlight--compact .spotlight-title, .fyc-hero-card__title, .links-fyc-mark' },
    { id: 'tile', label: 'Standard Tile Headline', selector: '.content-card--condensed .content-card-title, .fh-row-title, .tile-title, .links-tile-title' },
    { id: 'articleH1', label: 'Article H1', selector: '.article-title, main h1, h1' },
    { id: 'deck', label: 'Article Deck / Hero Desc', selector: '.article-standfirst, .acc-deck, .hero-tagline, .intel-feature-excerpt p, .variant-hero .content-card-excerpt, .fyc-hero-deck, .links-fyc-deck' },
    { id: 'body', label: 'Article Body & Prose', selector: '.article-body > p, .about-text p, .founder-text p, .ihq-statement, .event-editorial-body, .pitch' },
    { id: 'nav', label: 'Navigation', selector: '#navbar nav ul li a, .nav-list a, .nav-home-word' },
    { id: 'meta', label: 'Metadata', selector: '.content-card--condensed .content-card-dynamic-tags, .tile-meta, .article-eyebrow, .intel-feature-meta, .acc-chip, .fyc-meta, .article-byline-name' },
    { id: 'badge', label: 'Badges', selector: '.tile-format, .hub-badge-chip, .acc-new, .links-tile-badge, .fh-row-badge' },
    { id: 'button', label: 'Buttons', selector: '.cta-button-primary, .acc-cta, .intel-feature-cta, .ihq-cta, .fyc-hero-event-btn, .links-enter-cta, .action-fab' },
    { id: 'footer', label: 'Footer', selector: '.footer-nav a, .footer-nav-label, .footer-copy, .footer-credit' },
    { id: 'stats', label: 'Statistics', selector: '.stat-value, .stat-value-long, .stat-label, .metric-value, .metric-label' },
    { id: 'prestige', label: 'Prestige Display', selector: '.ihq-tagline, .ihq-motto, .about-motto, .links-motto, .links-fyc-award, .fyc-bridge__copy, .accordion-title' }
  ];

  function pickBestMatch(selector) {
    var list = document.querySelectorAll(selector);
    if (!list.length) return null;
    for (var i = 0; i < list.length; i++) {
      var rect = list[i].getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) return list[i];
    }
    return list[0];
  }

  function collectMetrics() {
    var roles = [];
    for (var i = 0; i < ROLE_SPECS.length; i++) {
      var spec = ROLE_SPECS[i];
      var el = pickBestMatch(spec.selector);
      if (!el) {
        roles.push({ id: spec.id, label: spec.label, found: false });
        continue;
      }
      var cs = window.getComputedStyle(el);
      var txt = (el.textContent || '').replace(/\s+/g, ' ').trim();
      roles.push({
        id: spec.id,
        label: spec.label,
        found: true,
        tag: el.tagName.toLowerCase(),
        className: (el.className && typeof el.className === 'string') ? el.className.split(/\s+/).slice(0, 2).join('.') : '',
        fontFamily: cs.fontFamily,
        fontSize: cs.fontSize,
        fontWeight: cs.fontWeight,
        lineHeight: cs.lineHeight,
        letterSpacing: cs.letterSpacing,
        textTransform: cs.textTransform,
        sample: txt.slice(0, 48)
      });
    }
    var loadedFonts = [];
    var seenFonts = {};
    try {
      if (document.fonts && document.fonts.forEach) {
        document.fonts.forEach(function (f) {
          if (f.status !== 'loaded') return;
          var key = f.family + '|' + f.weight + '|' + f.style;
          if (seenFonts[key]) return;
          seenFonts[key] = true;
          loadedFonts.push({ family: f.family, weight: String(f.weight), style: f.style });
        });
      }
    } catch (e) {}

    return {
      type: 'hq-lab-metrics',
      route: window.location.pathname,
      typo: window.__hqActiveTypo || 'a',
      viewportWidth: window.innerWidth,
      viewportHeight: window.innerHeight,
      htmlFontSize: window.getComputedStyle(document.documentElement).fontSize,
      loadedFonts: loadedFonts,
      roles: roles
    };
  }

  function sendMetrics(targetWin) {
    if (!targetWin) return;
    var reply = function () {
      try {
        targetWin.postMessage(collectMetrics(), window.location.origin);
      } catch (e) {}
    };
    if (document.fonts && document.fonts.ready) {
      var timer = window.setTimeout(reply, 700);
      document.fonts.ready.then(function () {
        window.clearTimeout(timer);
        requestAnimationFrame(reply);
      });
    } else {
      requestAnimationFrame(reply);
    }
  }

  function handleUpdate(d, sourceWin) {
    if (!d || d.type !== 'hq-lab-update') return;
    var persist = d.persist !== false && !isFramed;

    var afterCss = function () {
      if (d.resetVars) {
        clearLabVars(document.documentElement);
        if (persist) writeStoredVars(null);
      }
      if (d.vars && typeof d.vars === 'object') {
        if (window.__hqActiveTypo && window.__hqActiveTypo !== 'a') {
          applyLabVars(d.vars, document.documentElement);
        }
        if (persist) {
          var merged = readStoredVars() || {};
          var keys = Object.keys(d.vars);
          for (var i = 0; i < keys.length; i++) {
            var k = keys[i];
            if (k.indexOf('--lab-') !== 0) continue;
            if (d.vars[k] === null || d.vars[k] === undefined || d.vars[k] === '') delete merged[k];
            else merged[k] = d.vars[k];
          }
          writeStoredVars(merged);
        }
      }
      if (d.requestMetrics) {
        sendMetrics(sourceWin || window.parent);
      }
    };

    if (typeof d.typo === 'string') {
      applyTypoState(d.typo.toLowerCase(), persist, afterCss);
    } else {
      afterCss();
    }
  }

  window.addEventListener('message', function (ev) {
    if (ev.origin !== window.location.origin) return;
    handleUpdate(ev.data, ev.source);
  });

  if (Array.isArray(window.__hqLabQueue)) {
    while (window.__hqLabQueue.length) {
      var item = window.__hqLabQueue.shift();
      handleUpdate(item.data, item.source);
    }
  }
})();
