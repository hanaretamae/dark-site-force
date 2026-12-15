(() => {
  const root = document.documentElement;
  if (!(root instanceof HTMLHtmlElement) || !document.body || document.contentType.startsWith('image/')) return;

  const host = location.hostname.replace(/\.$/, '');
  const forced = matchMedia('(forced-colors: active)');
  const prefersDark = matchMedia('(prefers-color-scheme: dark)');
  const marker = 'data-dark-site-force';
  let config;
  let storageArea;
  let state = 'loading';
  let boundaryTimer;
  let masked = [];

  // Only inspect a small fixed number of surfaces. A dark header alone is not a dark page.
  function isDarkPage() {
    let scheme = getComputedStyle(root).colorScheme;
    if (scheme === 'normal') {
      const meta = document.head?.querySelector('meta[name="color-scheme" i]');
      scheme = meta?.getAttribute('content')?.toLowerCase() || scheme;
    }
    const canvasDark = scheme.includes('dark') && (!scheme.includes('light') || prefersDark.matches);
    const cache = new Map();
    function surface(node) {
      if (cache.has(node)) return cache.get(node);
      const color = getComputedStyle(node).backgroundColor;
      const values = color.match(/-?\d*\.?\d+/g)?.map(Number);
      let dark;
      if (values && (values[3] ?? 1) >= 0.5) {
        if (color.startsWith('rgb')) {
          dark = values[0] * 0.213 + values[1] * 0.715 + values[2] * 0.072 < 115;
        } else if (/^(ok)?(lab|lch)\(/.test(color)) {
          dark = values[0] < (color.startsWith('ok') ? 0.55 : 48);
        } else if (color.startsWith('color(srgb ')) {
          dark = values[0] * 0.213 + values[1] * 0.715 + values[2] * 0.072 < 0.45;
        }
      }
      cache.set(node, dark);
      return dark;
    }

    const base = surface(document.body) ?? surface(root) ?? canvasDark;
    let votes = 0;
    for (const [x, y] of [[0.5, 0.5], [0.3, 0.32], [0.7, 0.68]]) {
      let node = document.elementFromPoint(innerWidth * x, innerHeight * y);
      let dark;
      for (let depth = 0; node && depth < 5; depth++, node = node.parentElement) {
        if (node === root || node === document.body) break;
        dark = surface(node);
        if (dark !== undefined) break;
      }
      if (dark ?? base) votes++;
    }
    return votes >= 2;
  }

  function clear() {
    for (const [node, value, priority] of masked) {
      if (value) node.style.setProperty('background-color', value, priority);
      else node.style.removeProperty('background-color');
    }
    masked = [];
    if (!root.hasAttribute(marker)) return;
    root.removeAttribute(marker);
    for (const key of Object.keys(palettes.browser)) root.style.removeProperty('--dsf-' + key);
  }

  function paintMaskIcons() {
    // mask-image icons use background-color as their fill, which the palette erases.
    // Inspect likely icon elements only, and leave masked photos and gradients alone.
    const candidates = 'span, i, button, a, svg, [class*="icon" i], [class*="mask" i], [style*="mask" i]';
    const found = [];
    for (const node of document.querySelectorAll(candidates)) {
      if (!(node instanceof HTMLElement) && !(node instanceof SVGElement)) continue;
      const style = getComputedStyle(node);
      const mask = style.maskImage && style.maskImage !== 'none' ? style.maskImage : style.webkitMaskImage;
      if (!mask || mask === 'none') continue;
      if (style.backgroundImage !== 'none') continue;
      if (style.backgroundColor === 'transparent' || style.backgroundColor === 'rgba(0, 0, 0, 0)') continue;
      found.push([node, node.style.getPropertyValue('background-color'), node.style.getPropertyPriority('background-color')]);
    }
    // Write after all reads so each icon does not invalidate the next computed style.
    for (const [node] of found) node.style.setProperty('background-color', 'currentColor', 'important');
    masked = found;
  }

  function apply() {
    // Measure the site's own colors, never the colors applied by this extension.
    clear();
    clearTimeout(boundaryTimer);
    let inSchedule = true;
    const included = siteEnabled(config, host);
    if (config.enabled && included && config.activation === 'schedule') {
      const next = schedule(config, new Date());
      inSchedule = next.active;
      boundaryTimer = setTimeout(apply, next.delay);
    }
    if (!config.enabled) state = 'disabled';
    else if (!included) state = 'excluded';
    else if (forced.matches) state = 'forced';
    else if (config.activation === 'system' && !prefersDark.matches) state = 'system';
    else if (!inSchedule) state = 'schedule';
    else if (config.detect && isDarkPage()) state = 'native';
    else {
      const colors = config.palette === 'custom' ? config.custom : palettes[config.palette];
      for (const [key, value] of Object.entries(colors)) {
        root.style.setProperty('--dsf-' + key, value, 'important');
      }
      paintMaskIcons();
      root.setAttribute(marker, '');
      state = 'active';
    }
  }

  api.runtime.onMessage.addListener((message, sender, respond) => {
    if (message === 'status') respond({ host, state });
  });

  let revision = 0;
  async function refresh() {
    const current = ++revision;
    state = 'loading';
    try {
      const currentSettings = await loadSettings();
      if (current !== revision) return;
      storageArea = currentSettings.area;
      config = currentSettings.config;
      apply();
    } catch {
      if (current === revision) {
        clear();
        state = 'error';
      }
    }
  }
  api.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes.syncEnabled) return void refresh();
    if (area !== storageArea && state !== 'loading') return;
    if (!config || state === 'loading') return void refresh();
    const next = { ...config };
    for (const [key, change] of Object.entries(changes)) next[key] = change.newValue;
    config = settings(next);
    apply();
  });
  forced.addEventListener('change', () => config && apply());
  prefersDark.addEventListener('change', () => {
    if (config && (config.detect || config.activation === 'system')) apply();
  });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && config?.activation === 'schedule') apply();
  });
  window.addEventListener('pageshow', event => {
    if (event.persisted) refresh();
  });
  // Re-evaluate only on bounded theme signals, never by polling or subtree observation.
  let timer;
  function queueApply() {
    if (!config?.detect || (state !== 'active' && state !== 'native')) return;
    clearTimeout(timer);
    timer = setTimeout(apply, 120);
  }
  window.addEventListener('load', queueApply, { once: true });
  document.addEventListener('load', event => {
    if (event.target instanceof HTMLLinkElement && event.target.relList.contains('stylesheet')) queueApply();
  }, true);
  window.addEventListener('popstate', queueApply);
  window.addEventListener('hashchange', queueApply);

  // Body inline styles can carry the theme. Root styles are ours, so ignore them.
  const observer = new MutationObserver(queueApply);
  const themeAttributes = ['class', 'data-theme', 'data-color-mode', 'data-bs-theme'];
  observer.observe(root, { attributeFilter: themeAttributes });
  observer.observe(document.body, { attributeFilter: [...themeAttributes, 'style'] });
  refresh();
})();
