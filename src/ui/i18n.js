let catalog = null;
let loaded = 'auto';

function message(key, substitution) {
  if (!catalog) return api.i18n.getMessage(key, substitution);
  const entry = catalog[key];
  if (!entry) return '';
  let text = entry.message;
  const values = Array.isArray(substitution) ? substitution : substitution === undefined ? [] : [substitution];
  for (const [name, placeholder] of Object.entries(entry.placeholders ?? {})) {
    const value = values[Number(placeholder.content.slice(1)) - 1];
    if (value !== undefined) text = text.replaceAll('$' + name + '$', value);
  }
  return text;
}

// The i18n API always uses the browser locale, so a forced language reads
// the shipped catalog directly. Only ja and en ship today.
async function setLanguage(language) {
  if (language === loaded) return;
  loaded = language ?? 'auto';
  catalog = null;
  if (loaded !== 'auto') {
    catalog = await (await fetch('../_locales/' + loaded + '/messages.json')).json();
  }
}

function localize(optionsPage) {
  document.documentElement.lang = message('languageCode');
  document.title = optionsPage ? message('settingsTitle') : message('extensionName');
  document.querySelector('h1').textContent = document.title;
  for (const node of document.querySelectorAll('[data-i18n]')) {
    node.textContent = message(node.getAttribute('data-i18n'));
  }
  for (const node of document.querySelectorAll('[data-i18n-label]')) {
    node.setAttribute('aria-label', message(node.getAttribute('data-i18n-label')));
  }
  for (const node of document.querySelectorAll('[data-i18n-placeholder]')) {
    node.setAttribute('placeholder', message(node.getAttribute('data-i18n-placeholder')));
  }
}
