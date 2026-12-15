import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';

const read = path => readFileSync('src/' + path, 'utf8');
const manifest = read('manifest.json');
const locales = readdirSync('src/_locales', { withFileTypes: true })
  .filter(entry => entry.isDirectory()).map(entry => entry.name);
const catalog = locale => JSON.parse(read('_locales/' + locale + '/messages.json'));
const fallback = catalog(JSON.parse(manifest).default_locale);

test('all locales have matching messages and placeholder definitions', () => {
  assert.ok(locales.includes('ja') && locales.includes('en'));
  assert.equal(JSON.parse(manifest).default_locale, 'en');
  for (const locale of locales) {
    const messages = catalog(locale);
    assert.deepEqual(Object.keys(messages).sort(), Object.keys(fallback).sort(), locale);
    assert.equal(messages.languageCode.message, locale.replaceAll('_', '-'));
    for (const [key, value] of Object.entries(messages)) {
      assert.ok(value.message.trim(), locale + '/' + key);
      const names = Object.keys(fallback[key].placeholders ?? {}).sort();
      assert.deepEqual(Object.keys(value.placeholders ?? {}).sort(), names, key);
      for (const name of names) {
        assert.ok(value.message.includes('$' + name + '$'), key);
        assert.equal(value.placeholders[name].content, fallback[key].placeholders[name].content);
      }
    }
  }
});

test('manifest, static labels, dialogs, and content statuses all have translations', () => {
  const keys = new Set();
  for (const [, key] of manifest.matchAll(/__MSG_(\w+?)__/g)) keys.add(key);
  for (const file of ['ui/index.html', 'ui/help.html']) {
    for (const [, key] of read(file).matchAll(/data-i18n(?:-label|-placeholder)?="(\w+)"/g)) keys.add(key);
  }
  for (const file of ['ui/index.js', 'ui/i18n.js', 'ui/help.js']) {
    for (const [, key] of read(file).matchAll(/message\('(\w+)'\)/g)) keys.add(key);
  }
  for (const [, state] of read('content/content.js').matchAll(/state = '(\w+)'/g)) keys.add('status_' + state);
  for (const key of ['allowList', 'excludeList', 'status_unavailable']) keys.add(key);
  for (const key of keys) assert.ok(fallback[key], 'Missing translation for ' + key);
});
