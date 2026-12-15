import js from '@eslint/js';

function globals(names) {
  return Object.fromEntries(names.split(' ').map(name => [name, 'readonly']));
}

export default [
  { ignores: ['dist/**'] },
  js.configs.recommended,
  {
    files: ['src/**/*.js'],
    languageOptions: {
      sourceType: 'script',
      globals: globals('chrome HTMLHtmlElement HTMLElement HTMLLinkElement SVGElement document window getComputedStyle location innerWidth innerHeight matchMedia setTimeout clearTimeout MutationObserver URL Blob confirm fetch navigator'),
    },
  },
  {
    files: ['src/shared/settings.js', 'src/ui/i18n.js'],
    rules: { 'no-unused-vars': ['error', { vars: 'local' }] },
  },
  {
    files: ['src/content/content.js', 'src/ui/*.js'],
    languageOptions: { globals: globals('api palettes defaults settings loadSettings siteHost siteEntry siteEnabled entryMatches schedule') },
  },
  {
    files: ['src/ui/index.js', 'src/ui/help.js'],
    languageOptions: { globals: globals('message localize setLanguage') },
  },
  {
    files: ['**/*.mjs'],
    languageOptions: { globals: globals('console process Buffer Event URL document getComputedStyle fetch URLSearchParams setTimeout') },
  },
];
