// The help page reuses the settings-page layout without running its logic.
document.documentElement.classList.add('options');
const applyLanguage = async () => {
  const { config } = await loadSettings();
  await setLanguage(config.language);
  document.documentElement.lang = message('languageCode');
  document.title = message('helpTitle');
  document.querySelector('h1').textContent = document.title;
  document.getElementById('identity').textContent =
    message('extensionName') + ' ' + api.runtime.getManifest().version;
  for (const node of document.querySelectorAll('[data-i18n]')) {
    node.textContent = message(node.getAttribute('data-i18n'));
  }
};
applyLanguage();
