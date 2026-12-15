function message(key, substitution) {
  return api.i18n.getMessage(key, substitution);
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
