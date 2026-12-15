// Shared by the popup and the isolated content script.
const api = globalThis.browser ?? chrome;
const palettes = {
  browser: {
    background: 'Canvas', surface: 'color-mix(in srgb, CanvasText 7%, Canvas)',
    text: 'CanvasText', link: 'LinkText', visited: 'VisitedText',
  },
  oled: { background: '#000000', surface: '#101010', text: '#e8e8e8', link: '#94c4ff', visited: '#8f9be8' },
};
const defaults = {
  enabled: true, detect: true, mode: 'exclude', exclude: [], allow: [],
  activation: 'always', start: '18:00', end: '07:00',
  palette: 'browser',
  separateWww: false, separateSubdomains: true,
  language: 'auto',
  custom: { background: '#191c20', surface: '#2b3038', text: '#e1e5ed', link: '#8ab4f8', visited: '#8f9be8' },
};

// The choice of storage is private to this installation, including after an import.
async function loadSettings() {
  const local = await api.storage.local.get(null);
  const area = local.syncEnabled === true ? 'sync' : 'local';
  const config = settings(area === 'sync' ? await api.storage.sync.get(null) : local);
  return { area, config };
}

function settings(raw) {
  const result = { ...defaults, custom: { ...defaults.custom } };
  for (const key of ['enabled', 'detect', 'separateWww', 'separateSubdomains']) {
    if (typeof raw[key] === 'boolean') result[key] = raw[key];
  }
  for (const key of ['exclude', 'allow']) {
    if (Array.isArray(raw[key])) {
      // Synchronized data may hold anything. Keep whole hosts and valid patterns only.
      result[key] = raw[key].filter(x => typeof x === 'string' && x !== '' && siteEntry(x) === x);
    }
  }
  if (raw.mode === 'allow') result.mode = 'allow';
  if (['auto', 'ja', 'en'].includes(raw.language)) result.language = raw.language;
  if (['system', 'schedule'].includes(raw.activation)) result.activation = raw.activation;
  for (const key of ['start', 'end']) {
    if (typeof raw[key] === 'string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(raw[key])) result[key] = raw[key];
  }
  if (typeof raw.palette === 'string' && (raw.palette === 'custom' || Object.hasOwn(palettes, raw.palette))) {
    result.palette = raw.palette;
  }
  if (raw.palette === 'pure') result.palette = 'oled';
  for (const key of Object.keys(defaults.custom)) {
    const value = raw.custom?.[key];
    if (typeof value === 'string' && /^#[a-f0-9]{6}$/i.test(value)) result.custom[key] = value;
  }
  return result;
}

function siteHost(input) {
  const value = input.trim();
  if (!value || /[\s@*\\]/.test(value)) return '';
  try {
    const url = new URL(/^[a-z]+:\/\//i.test(value) ? value : 'https://' + value);
    return /^https?:$/.test(url.protocol) ? url.hostname.replace(/\.$/, '') : '';
  } catch {
    return '';
  }
}

// A list entry is a whole hostname or a slash-delimited regular expression.
function siteEntry(input) {
  const value = input.trim();
  const pattern = /^\/(.+)\/$/.exec(value);
  if (pattern) {
    try { new RegExp(pattern[1]); } catch { return ''; }
    return value;
  }
  return siteHost(value);
}

// A list entry is a whole hostname or a slash-delimited regular expression.
// Leading www. counts as the same site unless separateWww is on, and an entry
// also matches its subdomains when separateSubdomains is off.
function entryMatches(entry, host, config) {
  const pattern = /^\/(.+)\/$/.exec(entry);
  if (pattern) return new RegExp(pattern[1]).test(host);
  const name = config.separateWww ? entry : entry.replace(/^www\./, '');
  const site = config.separateWww ? host : host.replace(/^www\./, '');
  return name === site || (!config.separateSubdomains && site.endsWith('.' + name));
}

function siteEnabled(config, host) {
  const hit = (config.mode === 'allow' ? config.allow : config.exclude)
    .some(entry => entryMatches(entry, host, config));
  return config.mode === 'allow' ? hit : !hit;
}

// Start inclusive, end exclusive. Equal boundaries mean a full day.
function schedule(config, now) {
  const { start, end } = config;
  const time = now.toTimeString().slice(0, 5);
  const active = start < end ? time >= start && time < end : time >= start || time < end;
  const boundary = new Date(now);
  const [hours, minutes] = (active ? end : start).split(':').map(Number);
  boundary.setHours(hours, minutes, 0, 0);
  if (boundary <= now) boundary.setDate(boundary.getDate() + 1);
  return { active, delay: boundary.getTime() - now.getTime() };
}
