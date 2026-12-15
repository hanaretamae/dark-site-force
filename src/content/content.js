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
    if (!root.hasAttribute(marker)) return;
    root.removeAttribute(marker);
    for (const key of Object.keys(palettes.browser)) root.style.removeProperty('--dsf-' + key);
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

  // Observe theme flags on two elements only, never the subtree or animation styles.
  let timer;
  const observer = new MutationObserver(() => {
    if (!config?.detect || (state !== 'active' && state !== 'native')) return;
    clearTimeout(timer);
    timer = setTimeout(apply, 120);
  });
  for (const node of [root, document.body]) {
    observer.observe(node, { attributeFilter: ['class', 'data-theme', 'data-color-mode', 'data-bs-theme'] });
  }
  refresh();
})();
