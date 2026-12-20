const byId = id => document.getElementById(id);
const optionsPage = location.search !== '?popup';
document.documentElement.classList.toggle('options', optionsPage);
// Firefox for Android opens the popup as a whole page, not a panel sized to its content.
document.documentElement.classList.toggle('fullpage', !optionsPage && navigator.userAgent.includes('Android'));
const activation = /** @type {HTMLSelectElement} */ (byId('activation'));
const input = id => /** @type {HTMLInputElement} */ (byId(id));
const choices = /** @type {NodeListOf<HTMLInputElement>} */ (document.querySelectorAll('input[type=radio]'));
const customSample = document.querySelector('[name=palette][value=custom] ~ .sample');
const toggle = /** @type {HTMLButtonElement} */ (byId('toggle'));
const hosts = /** @type {HTMLTextAreaElement} */ (byId('hosts'));
const language = /** @type {HTMLSelectElement} */ (byId('language'));
let config;
let storageArea;
let host = '';
let tabId;
let revision = 0;

function showError(message = '') {
  byId('error').textContent = message;
  byId('error').hidden = !message;
}

async function save(patch) {
  showError();
  byId('notice').textContent = '';
  try {
    await api.storage[storageArea].set(patch);
    return true;
  } catch {
    showError(message('saveError'));
    render();
    return false;
  }
}

async function chooseSettings() {
  const dialog = /** @type {HTMLDialogElement} */ (byId('conflict'));
  dialog.returnValue = 'cancel';
  dialog.showModal();
  return new Promise(resolve => {
    dialog.addEventListener('close', () => resolve(dialog.returnValue), { once: true });
  });
}

async function changeSync() {
  const checkbox = input('sync');
  checkbox.disabled = true;
  showError();
  byId('notice').textContent = '';
  try {
    if (checkbox.checked) {
      const saved = await api.storage.sync.get(null);
      const exists = Object.keys(defaults).some(key => Object.hasOwn(saved, key));
      const same = JSON.stringify(config) === JSON.stringify(settings(saved));
      const source = !exists ? 'local' : same ? 'sync' : await chooseSettings();
      if (source === 'cancel') return;
      if (source === 'local') await api.storage.sync.set(config);
      await api.storage.local.set({ syncEnabled: true });
    } else {
      // Save a complete snapshot and switch to it in one local write.
      const latest = settings(await api.storage.sync.get(null));
      await api.storage.local.set({ ...latest, syncEnabled: false });
    }
    await refresh();
  } catch {
    showError(message('syncError'));
  } finally {
    checkbox.checked = storageArea === 'sync';
    checkbox.disabled = false;
  }
}

function updateList(site, add) {
  const key = config.mode;
  const list = config[key];
  if (add && list.includes(site)) {
    showError(message('duplicateSite'));
    return;
  }
  save({ [key]: add ? [site, ...list] : list.filter(entry => entry !== site) });
}

// One site per line, validated as a whole before saving anything.
function saveHosts(text) {
  const key = config.mode;
  const lines = text.split('\n').map(line => line.trim()).filter(line => line);
  for (const line of lines) {
    if (!siteEntry(line)) {
      showError(message(/^\/.*\/$/.test(line) ? 'invalidPattern' : 'invalidSite'));
      hosts.value = config[key].join('\n');
      return;
    }
  }
  const entries = lines.map(line => siteEntry(line));
  if (new Set(entries).size !== entries.length) {
    showError(message('duplicateSite'));
    hosts.value = config[key].join('\n');
    return;
  }
  showError();
  if (JSON.stringify(entries) === JSON.stringify(config[key])) return;
  save({ [key]: entries });
  hosts.value = entries.join('\n');
}

function setColors(element, colors) {
  for (const [key, value] of Object.entries(colors)) element.style.setProperty('--' + key, value);
}

function render() {
  input('enabled').checked = config.enabled;
  activation.value = config.activation;
  activation.disabled = !config.enabled;
  input('sync').checked = storageArea === 'sync';
  byId('schedule').hidden = config.activation !== 'schedule';
  byId('schedule-note').hidden = !optionsPage || config.activation !== 'schedule';
  for (const key of ['start', 'end']) input(key).value = config[key];
  input('detect').checked = config.detect;
  input('separateWww').checked = config.separateWww;
  input('separateSubdomains').checked = config.separateSubdomains;
  language.value = config.language;
  byId('custom').hidden = config.palette !== 'custom';
  byId('swatches').hidden = config.palette === 'custom';
  if (config.palette !== 'custom') setColors(byId('swatches'), palettes[config.palette]);
  setColors(customSample, config.custom);
  for (const [key, color] of Object.entries(config.custom)) {
    input(key).value = color;
    /** @type {HTMLInputElement} */ (byId(key + '-code')).value = color;
  }
  for (const choice of choices) choice.checked = config[choice.name] === choice.value;
  const list = config[config.mode];
  byId('list-name').textContent = message(config.mode === 'allow' ? 'allowList' : 'excludeList', String(list.length));
  if (document.activeElement !== hosts) hosts.value = list.join('\n');
  byId('host').textContent = host || message('currentSite');
  byId('host').title = host;
  toggle.hidden = !host;
  toggle.disabled = !host;
  toggle.textContent = siteEnabled(config, host) ? message('excludeSite') : message('allowSite');
}

async function refresh() {
  const current = ++revision;
  const saved = await loadSettings();
  let page;
  try {
    if (!optionsPage) page = await api.tabs.sendMessage(tabId, 'status');
  } catch {
    // Restricted browser pages do not have a content script.
  }
  if (current !== revision) return;
  config = saved.config;
  storageArea = saved.area;
  host = page?.host || '';
  const state = page?.state || 'unavailable';
  await setLanguage(config.language);
  localize(optionsPage);
  byId('status').dataset.state = state;
  byId('status').textContent = message('status_' + state);
  render();
  if (state === 'loading' && current < 5) setTimeout(refresh, 100);
}

function importConfig(json) {
  const parsed = JSON.parse(json);
  if (parsed?.format !== 'dark-site-force/1' || !parsed.settings) throw new Error();
  const data = parsed.settings;
  // Retired presets in v1.0 backups fall back to browser colors.
  if (data.palette === 'night' || data.palette === 'coffee') data.palette = 'browser';
  if (data.palette === 'pure') data.palette = 'oled';
  if (data.custom && typeof data.custom === 'object') {
    if (!Object.hasOwn(data.custom, 'surface')) data.custom.surface = defaults.custom.surface;
    if (!Object.hasOwn(data.custom, 'visited')) data.custom.visited = defaults.custom.visited;
  }
  if (data.separateWww === undefined) data.separateWww = defaults.separateWww;
  if (data.separateSubdomains === undefined) data.separateSubdomains = defaults.separateSubdomains;
  if (data.language === undefined) data.language = defaults.language;
  const clean = settings(data);
  for (const [key, value] of Object.entries(clean)) {
    if (key === 'custom') {
      for (const name of Object.keys(value)) {
        if (value[name] !== data.custom?.[name]) throw new Error();
      }
    } else if (JSON.stringify(value) !== JSON.stringify(data[key])) throw new Error();
  }
  for (const list of [clean.exclude, clean.allow]) {
    if (list.some(site => !site || site !== siteEntry(site)) || list.length !== new Set(list).size) {
      throw new Error();
    }
  }
  return clean;
}

// Accepts "Ctrl+Alt+K" style text and returns the canonical combo, or '' if invalid.
function parseCombo(text) {
  const parts = text.split('+').map(part => part.trim());
  const key = parts.pop();
  const mods = new Set(parts.map(part =>
    /^ctrl$/i.test(part) ? 'Ctrl' : /^alt$/i.test(part) ? 'Alt' : /^shift$/i.test(part) ? 'Shift' : ''));
  if (mods.has('') || !/^[a-z0-9]$/i.test(key)) return '';
  const names = ['Ctrl', 'Alt', 'Shift'].filter(name => mods.has(name));
  if (!names.includes('Ctrl') && !names.includes('Alt')) return '';
  return [...names, key.toUpperCase()].join('+');
}

function manageSettings() {
  input('sync').onchange = changeSync;
  // Firefox for Android ships no commands API and has no keyboard shortcuts.
  const hasCommands = typeof api.commands?.getAll === 'function';
  const entry = /** @type {HTMLInputElement} */ (byId('shortcut-entry'));
  const edit = /** @type {HTMLButtonElement} */ (byId('shortcut-edit'));
  const update = /** @type {any} */ (hasCommands ? api.commands : {}).update;
  const defaultShortcut = () =>
    /** @type {{ default?: string }} */ (api.runtime.getManifest().commands.settings.suggested_key).default;
  const showShortcut = commands => {
    const shortcut = commands.find(c => c.name === 'settings')?.shortcut;
    entry.value = shortcut || '';
    entry.placeholder = message(shortcut ? 'shortcutExample' : 'unassigned');
  };
  const applyShortcut = combo => {
    if (!combo) return showError(message('invalidShortcut'));
    update({ name: 'settings', shortcut: combo }).then(() => {
      showError();
      byId('shortcut-notice').textContent = message('shortcutSaved');
      api.commands.getAll().then(showShortcut);
    }, () => showError(message('invalidShortcut')));
  };
  if (!hasCommands) {
    byId('shortcut-settings').hidden = true;
  } else {
    api.commands.getAll().then(showShortcut);
    // Chrome has no commands.update. Keep the key visible but read-only there.
    if (update) {
      edit.hidden = false;
      byId('shortcut-reset').hidden = false;
      entry.onchange = () => applyShortcut(parseCombo(entry.value));
      byId('shortcut-reset').onclick = () => applyShortcut(defaultShortcut());
      edit.onclick = () => {
        byId('shortcut-notice').textContent = '';
        edit.disabled = true;
        edit.textContent = message('shortcutListening');
        const once = event => {
          event.preventDefault();
          // Holding a modifier alone must not end the capture.
          if (/^(?:Control|Shift|Alt|AltGraph|Meta|OS)(?:Left|Right|Graph)?$/.test(event.key)) return;
          document.removeEventListener('keydown', once, true);
          edit.disabled = false;
          edit.textContent = message('changeShortcut');
          if (event.key === 'Escape') return;
          // event.code stays stable under modifier keys, unlike event.key.
          const code = /^(?:Key([A-Z])|Digit([0-9]))$/.exec(event.code);
          if (!code || (!event.ctrlKey && !event.altKey)) return showError(message('invalidShortcut'));
          applyShortcut([
            ...(event.ctrlKey ? ['Ctrl'] : []),
            ...(event.altKey ? ['Alt'] : []),
            ...(event.shiftKey ? ['Shift'] : []),
            code[1] ?? code[2],
          ].join('+'));
        };
        document.addEventListener('keydown', once, true);
      };
    } else {
      entry.readOnly = true;
      byId('shortcut-hint').hidden = false;
      byId('shortcut-open').hidden = false;
      // Chromium forks rename the chrome scheme; pick from the user agent.
      const scheme = navigator.userAgent.includes('Edg/') ? 'edge'
        : navigator.userAgent.includes('OPR/') ? 'opera'
        : navigator.userAgent.includes('Vivaldi') ? 'vivaldi'
        : 'chrome';
      byId('shortcut-open').onclick = () =>
        api.tabs.create({ url: scheme + '://extensions/shortcuts', active: true }).catch(() => {});
    }
  }
  byId('reset').onclick = async () => {
    const synced = storageArea === 'sync';
    if (!confirm(synced ? message('resetSyncConfirm') : message('resetConfirm'))) return;
    if (!await save(defaults)) return;
    if (synced) {
      try {
        await api.storage.local.set({ ...defaults, syncEnabled: false });
      } catch {
        showError(message('resetSyncError'));
        return;
      }
    }
    byId('notice').textContent = message('resetSuccess');
    if (update) {
      // The command belongs to the browser, not to the stored settings.
      update({ name: 'settings', shortcut: defaultShortcut() }).then(
        () => api.commands.getAll().then(showShortcut),
        () => showError(message('invalidShortcut')));
    }
  };
  byId('export').onclick = () => {
    const json = JSON.stringify({ format: 'dark-site-force/1', settings: config }, null, 2);
    const link = document.createElement('a');
    link.download = 'dark-site-force.json';
    link.href = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 10000);
  };
  const fileInput = input('file');
  byId('import').onclick = () => fileInput.click();
  fileInput.onchange = async () => {
    const file = fileInput.files[0];
    fileInput.value = '';
    if (!file) return;
    byId('notice').textContent = '';
    try {
      if (file.size > 128 * 1024) throw new Error();
      const clean = importConfig(await file.text());
      if (!confirm(storageArea === 'sync' ? message('importSyncConfirm') : message('importConfirm'))) return;
      if (await save(clean)) byId('notice').textContent = message('importSuccess');
    } catch {
      showError(message('importError'));
    }
  };
}

// Accepts #abc or #aabbcc and returns #aabbcc, or '' if the text is not a color.
function colorCode(text) {
  const value = text.trim();
  const short = /^#([a-f\d])([a-f\d])([a-f\d])$/i.exec(value);
  if (short) return '#' + short.slice(1).map(digit => digit + digit).join('');
  return /^#[a-f\d]{6}$/i.test(value) ? value.toLowerCase() : '';
}

async function init() {
  localize(optionsPage);
  byId('identity').textContent = message('extensionName') + ' ' + api.runtime.getManifest().version;
  for (const [key, colors] of Object.entries(palettes)) {
    setColors(document.querySelector(`[name=palette][value=${key}] ~ .sample`), colors);
  }
  if (!optionsPage) {
    const [tab] = await api.tabs.query({ active: true, currentWindow: true });
    tabId = tab?.id;
  }
  api.storage.onChanged.addListener((changes, area) => {
    if (!storageArea || area === storageArea || (area === 'local' && changes.syncEnabled)) {
      refresh().catch(() => showError(message('loadError')));
    }
  });
  await refresh();
  if (optionsPage) manageSettings();
  activation.onchange = () => save({ activation: activation.value });
  language.onchange = () => save({ language: language.value });
  for (const key of ['start', 'end']) {
    input(key).onchange = () => {
      if (input(key).validity.valid) save({ [key]: input(key).value });
      else input(key).value = config[key];
    };
  }
  for (const key of ['enabled', 'detect', 'separateWww', 'separateSubdomains']) {
    input(key).onchange = () => save({ [key]: input(key).checked });
  }
  for (const choice of choices) {
    choice.onchange = () => save({ [choice.name]: choice.value });
  }
  for (const key of Object.keys(defaults.custom)) {
    const code = /** @type {HTMLInputElement} */ (byId(key + '-code'));
    code.oninput = () => {
      const value = colorCode(code.value);
      if (value) {
        input(key).value = value;
        setColors(customSample, { [key]: value });
      }
    };
    code.onchange = () => {
      const value = colorCode(code.value);
      if (value) {
        code.value = value;
        save({ custom: { ...config.custom, [key]: value } });
      } else {
        code.value = config.custom[key];
      }
    };
    input(key).oninput = () => {
      code.value = input(key).value;
      setColors(customSample, { [key]: input(key).value });
    };
    input(key).onchange = () => save({ custom: { ...config.custom, [key]: input(key).value } });
  }
  toggle.onclick = () => updateList(host, !config[config.mode].includes(host));
  hosts.onchange = () => saveHosts(hosts.value);
}

init().catch(() => showError(message('loadError')));
