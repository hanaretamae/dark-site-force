import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const source = readFileSync('src/shared/settings.js', 'utf8');
const { settings, siteHost, siteEntry, siteEnabled, schedule, palettes } = runInNewContext(
  source + '\n({ settings, siteHost, siteEntry, siteEnabled, schedule, palettes })', { URL, browser: {} },
);

test('browser colors and OLED are separate presets', () => {
  assert.equal(settings({}).palette, 'browser');
  assert.equal(palettes.browser.background, 'Canvas');
  assert.equal(palettes.browser.text, 'CanvasText');
  assert.equal(palettes.browser.link, 'LinkText');
  assert.equal(palettes.browser.visited, 'VisitedText');
  assert.equal(palettes.oled.background, '#000000');
  assert.equal(settings({ palette: 'pure' }).palette, 'oled');
  assert.deepEqual(Object.keys(palettes), ['browser', 'oled']);
  assert.equal(settings({}).custom.link, '#8ab4f8');
  assert.equal(settings({}).custom.visited, '#8f9be8');
  for (const palette of ['night', 'coffee']) {
    assert.equal(settings({ palette }).palette, 'browser');
  }
});

test('visited links keep a palette color of their own', () => {
  const css = readFileSync('src/content/dark.css', 'utf8');
  assert.match(css, /:visited\s*\{/);
  assert.match(css, /var\(--dsf-visited\)/);
  assert.equal(settings({ custom: { link: '#aabbcc' } }).custom.visited, '#8f9be8');
  assert.equal(settings({ custom: { visited: 'url(x)' } }).custom.visited, '#8f9be8');
});

test('sync requires a local opt-in and cannot activate itself', async () => {
  let syncReads = 0;
  const local = { palette: 'oled' };
  const storage = {
    local: { get: async () => local },
    sync: { get: async () => { syncReads++; return { palette: 'custom', syncEnabled: true }; } },
  };
  const load = runInNewContext(source + '\nloadSettings', { browser: { storage } });
  assert.equal((await load()).config.palette, 'oled');
  assert.equal(syncReads, 0);
  local.syncEnabled = true;
  assert.equal((await load()).config.palette, 'custom');
  local.syncEnabled = false;
  assert.equal((await load()).config.palette, 'oled');
  assert.equal(syncReads, 1);
});

test('an upgrade preserves 1.0.0 settings on the device only', async () => {
  const old = { allow: ['test.local'], mode: 'allow', enabled: false };
  let handler;
  let migrated;
  const browser = {
    commands: { onCommand: { addListener() {} } },
    runtime: { onInstalled: { addListener(listener) { handler = listener; } } },
    storage: {
      sync: { get: async () => old },
      local: { set: async value => { migrated = value; } },
    },
  };
  runInNewContext(readFileSync('src/background/background.js', 'utf8'), { browser });
  await handler({ reason: 'install' });
  assert.equal(migrated, undefined);
  await handler({ reason: 'update', previousVersion: '1.0.0' });
  assert.deepEqual({ ...migrated }, { ...old, syncEnabled: false });
});

test('only normalized HTTP(S) hostnames are recorded', () => {
  assert.equal(siteHost('https://Example.COM.:8080/path?key=abc#anchor'), 'example.com');
  assert.equal(siteHost('例え.テスト'), 'xn--r8jz45g.xn--zckzah');
  assert.equal(siteHost('[::1]:8000'), '[::1]');
  assert.equal(siteHost('localhost:8000'), 'localhost');
  for (const input of ['file:///etc/', '*.test', 'a b', 'https://user@example.com', '']) {
    assert.equal(siteHost(input), '');
  }
});

test('lists are independent and match whole hosts', () => {
  const config = settings({ exclude: ['a.test'], allow: ['a.test'] });
  assert.equal(siteEnabled(config, 'a.test'), false);
  assert.equal(siteEnabled(config, 'sub.a.test'), true);
  config.mode = 'allow';
  assert.equal(siteEnabled(config, 'a.test'), true);
  assert.equal(siteEnabled(config, 'sub.a.test'), false);
  assert.equal(siteEnabled(settings({ mode: 'allow' }), 'a.test'), false);
});

test('list entries match hosts exactly or by regular expression', () => {
  const config = settings({ exclude: ['a.test', '/^www\\./'] });
  assert.equal(siteEnabled(config, 'a.test'), false);
  assert.equal(siteEnabled(config, 'www.b.test'), false);
  assert.equal(siteEnabled(config, 'b.test'), true);
  assert.equal(siteEntry('https://Example.COM/path'), 'example.com');
  assert.equal(siteEntry('/^www\\..*$/'), '/^www\\..*$/');
  assert.equal(siteEntry('/(/'), '');
  assert.deepEqual(settings({ exclude: ['Foo.Bar', '/(/', 'ok.test'] }).exclude, ['ok.test']);
});

test('www and subdomain handling follow the settings', () => {
  const config = settings({ exclude: ['a.test'] });
  assert.equal(config.separateWww, false);
  assert.equal(config.separateSubdomains, true);
  assert.equal(siteEnabled(config, 'www.a.test'), false);
  assert.equal(siteEnabled(config, 'sub.a.test'), true);
  const www = settings({ exclude: ['a.test'], separateWww: true });
  assert.equal(siteEnabled(www, 'www.a.test'), true);
  const sub = settings({ exclude: ['a.test'], separateSubdomains: false });
  assert.equal(siteEnabled(sub, 'sub.a.test'), false);
  assert.equal(siteEnabled(sub, 'www.a.test'), false);
  assert.equal(siteEnabled(sub, 'nota.test'), true);
});

test('the interface language follows the browser by default', () => {
  assert.equal(settings({}).language, 'auto');
  assert.equal(settings({ language: 'ja' }).language, 'ja');
  assert.equal(settings({ language: 'en' }).language, 'en');
  assert.equal(settings({ language: 'fr' }).language, 'auto');
});

test('malformed synchronized data cannot inject colors or invalid times', () => {
  const config = settings({ enabled: 'yes', detect: null, palette: '__proto__',
    custom: { text: 'url(test)', link: '#aAbb00' }, start: '24:01', end: '9:00' });
  assert.equal(config.enabled, true);
  assert.equal(config.detect, true);
  assert.equal(config.palette, 'browser');
  assert.equal(config.custom.text, settings({}).custom.text);
  assert.equal(config.custom.link, '#aAbb00');
  assert.equal(config.start, '18:00');
  assert.equal(config.end, '07:00');
});

test('overnight and daytime schedules include start and exclude end', () => {
  const at = (h, m) => new Date(2026, 0, 15, h, m, 0);
  const night = settings({});
  assert.equal(schedule(night, at(17, 59)).delay, 60000);
  assert.equal(schedule(night, at(18, 0)).active, true);
  assert.equal(schedule(night, at(0, 0)).active, true);
  assert.equal(schedule(night, at(6, 59)).delay, 60000);
  assert.equal(schedule(night, at(7, 0)).active, false);
  const day = { start: '09:00', end: '17:00' };
  assert.equal(schedule(day, at(9, 0)).active, true);
  assert.equal(schedule(day, at(17, 0)).active, false);
  assert.equal(schedule({ ...day, start: '17:00' }, at(17, 0)).active, true);
});
