// Run after node build.mjs, with Playwright and web-ext installed for development.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { chromium, firefox } from 'playwright';
const { connectWithMaxRetries, findFreeTcpPort } = await import(new URL('./lib/firefox/remote.js', import.meta.resolve('web-ext')));
const locale = process.env.TEST_LOCALE || 'ja_JP';
const language = locale.startsWith('ja') ? 'ja' : 'en';
const messages = JSON.parse(readFileSync(`src/_locales/${language}/messages.json`, 'utf8'));
const altMessages = JSON.parse(readFileSync(`src/_locales/${language === 'ja' ? 'en' : 'ja'}/messages.json`, 'utf8'));

async function launch(engine) {
  const dir = resolve('dist', engine);
  const manifest = JSON.parse(readFileSync(dir + '/manifest.json'));
  if (engine === 'chrome') {
    const id = createHash('sha256').update(Buffer.from(manifest.key, 'base64')).digest('hex')
      .slice(0, 32).replace(/./g, c => String.fromCharCode(97 + parseInt(c, 16)));
    const context = await chromium.launchPersistentContext('', {
      channel: 'chromium',
      env: { ...process.env, LANG: locale + '.UTF-8', LANGUAGE: locale, LC_ALL: locale + '.UTF-8' },
      args: ['--lang=' + locale.replace('_', '-'), '--disable-extensions-except=' + dir, '--load-extension=' + dir],
    });
    return { context, url: 'chrome-extension://' + id, version: manifest.version };
  }
  const port = await findFreeTcpPort();
  const context = await firefox.launchPersistentContext('', {
    executablePath: process.env.FIREFOX_BIN,
    args: ['-start-debugger-server', String(port)],
    firefoxUserPrefs: {
      'devtools.debugger.remote-enabled': true,
      'devtools.debugger.prompt-connection': false,
      'devtools.debugger.force-local': true,
    },
  });
  try {
    const remote = await connectWithMaxRetries({ port, maxRetries: 40 });
    try {
      await remote.installTemporaryAddon(dir, false);
      const addon = await remote.getInstalledAddon(manifest.browser_specific_settings.gecko.id);
      return { context, url: addon.manifestURL.split('/manifest.json')[0], version: manifest.version };
    } finally {
      remote.disconnect();
    }
  } catch (error) {
    await context.close();
    throw error;
  }
}

async function check(engine) {
  const { context, url, version } = await launch(engine);
  try {
    context.setDefaultTimeout(4000);
    const page = await context.newPage();
    await page.route('https://*.test/**', route => route.fulfill({
      contentType: 'text/html',
      headers: { 'Content-Security-Policy': "default-src 'none'; img-src data:; style-src 'unsafe-inline'" },
      body: `<!doctype html><style>
        body{background:white;color:black} main {background:#fff}
        .dark body, .dark main{background:#121212;color:white}
        img{display:block;position:absolute;left:100px;top:120px} header{background:#000} main{height:95vh}
        a{color:blue} span{color:#111}
        .mask-icon{display:inline-block;width:16px;height:16px;background-color:#111;mask-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='16' height='16'%3E%3Cpath d='M0 0h16v16H0z'/%3E%3C/svg%3E")}
        </style><header>Header</header><main><article><p>Test</p><a href="/"><span>Link</span></a></article><span class="mask-icon"></span>
        <div class="card">Card</div><a class="btn" href="/"><span>Link button</span></a><div class="dropdown">Popout</div>
        <div class="ghost" style="position:fixed;right:0;bottom:0;box-shadow:0 8px 12px rgba(0,0,0,.25),0 0 0 1px rgba(0,0,0,.08)">Ghost card</div>
        <dialog>Dialog</dialog><button>Send</button><img alt="photo" width="32" height="32" src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='32' height='32'%3E%3Crect width='32' height='32' fill='orange'/%3E%3C/svg%3E"></main>`,
    }));
    await page.bringToFront();
    await page.goto('https://sample.test/');
    const active = page.locator('html[data-dark-site-force]');
    await active.waitFor();
    const css = (selector, key) => page.locator(selector).evaluate((el, prop) => getComputedStyle(el)[prop], key);
    assert.equal(await css('img', 'filter'), 'none');
    assert.equal(await page.locator('img').evaluate(img => img.naturalWidth), 32);
    const photo = await page.locator('img').screenshot();
    assert.equal(await css('html', 'filter'), 'none');
    assert.equal(await css('body', 'colorScheme'), 'dark');
    console.log(engine, 'browser colors', await css('body', 'backgroundColor'),
      await css('p', 'color'), await css('a:not([class])', 'color'));
    assert.notEqual(await css('body', 'backgroundColor'), 'rgb(255, 255, 255)');
    assert.equal(await css('a:not([class])', 'backgroundColor'), 'rgba(0, 0, 0, 0)');
    assert.equal(await css('.ghost', 'backgroundColor'), 'rgba(0, 0, 0, 0)');
    assert.equal(await css('.ghost', 'boxShadow'), 'none');
    assert.equal(await css('.mask-icon', 'backgroundColor'), await css('p', 'color'));
    // Printing keeps the site palette; browsers drop dark backgrounds by default.
    await page.emulateMedia({ media: 'print' });
    assert.equal(await css('body', 'backgroundColor'), 'rgb(255, 255, 255)');
    assert.equal(await css('p', 'color'), 'rgb(0, 0, 0)');
    await page.emulateMedia({ media: 'screen' });
    assert.notEqual(await css('body', 'backgroundColor'), 'rgb(255, 255, 255)');
    await page.evaluate(() => document.documentElement.className = 'dark');
    await active.waitFor({ state: 'detached' });
    assert.equal(await css('body', 'backgroundColor'), 'rgb(18, 18, 18)');
    assert.equal(await css('.mask-icon', 'backgroundColor'), 'rgb(17, 17, 17)');
    assert.deepEqual(await page.locator('img').screenshot(), photo);
    await page.evaluate(() => document.documentElement.className = '');
    await active.waitFor();
    console.log(engine, 'page OK');
    const late = await context.newPage();
    await late.route('https://late.test/late.css', async route => {
      await new Promise(resolve => setTimeout(resolve, 800));
      await route.fulfill({ contentType: 'text/css', body: 'body{background:#121212;color:white}' });
    });
    await late.route('https://late.test/', route => route.fulfill({
      contentType: 'text/html',
      body: '<!doctype html><style>body{background:white;color:black}</style><link rel="stylesheet" href="/late.css"><main>Late theme</main>',
    }));
    await late.goto('https://late.test/', { waitUntil: 'domcontentloaded' });
    const lateActive = late.locator('html[data-dark-site-force]');
    await lateActive.waitFor();
    // The stylesheet arrives after document_end; the load recheck must detect native dark.
    await lateActive.waitFor({ state: 'detached' });
    assert.equal(await late.locator('body').evaluate(el => getComputedStyle(el).backgroundColor), 'rgb(18, 18, 18)');
    await late.close();
    const inline = await context.newPage();
    await inline.route('https://inline.test/', route => route.fulfill({
      contentType: 'text/html',
      body: '<!doctype html><style>body{background:white;color:black}</style><main>Inline theme</main>',
    }));
    await inline.goto('https://inline.test/');
    const inlineActive = inline.locator('html[data-dark-site-force]');
    await inlineActive.waitFor();
    await inline.evaluate(() => { document.body.style.background = '#121212'; });
    await inlineActive.waitFor({ state: 'detached' });
    assert.equal(await inline.locator('body').evaluate(el => getComputedStyle(el).backgroundColor), 'rgb(18, 18, 18)');
    await inline.close();
    const dynamic = await context.newPage();
    await dynamic.route('https://dynamic.test/', route => route.fulfill({
      contentType: 'text/html',
      body: '<!doctype html><style>body{background:white;color:black}</style><main>Dynamic theme</main>',
    }));
    await dynamic.route('https://dynamic.test/dynamic.css', route => route.fulfill({
      contentType: 'text/css', body: 'body{background:#121212;color:white}',
    }));
    await dynamic.goto('https://dynamic.test/');
    const dynamicActive = dynamic.locator('html[data-dark-site-force]');
    await dynamicActive.waitFor();
    await dynamic.evaluate(() => new Promise(resolve => {
      const link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = '/dynamic.css';
      link.onload = resolve;
      document.head.append(link);
    }));
    await dynamicActive.waitFor({ state: 'detached' });
    assert.equal(await dynamic.locator('body').evaluate(el => getComputedStyle(el).backgroundColor), 'rgb(18, 18, 18)');
    await dynamic.close();
    const uiColors = async (view, scheme) => {
      await view.emulateMedia({ colorScheme: scheme });
      return view.evaluate(() => {
        const style = getComputedStyle(document.documentElement);
        return [style.backgroundColor, style.color];
      });
    };
    const previewColors = (view, name) => view.locator(`[value=${name}] ~ .sample`).evaluate(sample => {
      const style = getComputedStyle(sample);
      return [style.backgroundColor, getComputedStyle(sample.firstElementChild).backgroundColor,
        style.color, getComputedStyle(sample.querySelector('u')).color];
    });
    const checkPreview = async (view, name) => {
      const actual = [await css('body', 'backgroundColor'), await css('article', 'backgroundColor'),
        await css('p', 'color'), await css('a:not([class])', 'color')];
      assert.notEqual(actual[0], actual[1]);
      assert.equal(await css('.card', 'backgroundColor'), actual[1]);
      assert.equal(await css('.btn', 'backgroundColor'), actual[1]);
      assert.equal(await css('.btn', 'color'), actual[2]);
      assert.equal(await css('.dropdown', 'backgroundColor'), actual[1]);
      assert.equal(await css('.dropdown', 'color'), actual[2]);
      assert.equal(await css('dialog', 'backgroundColor'), actual[1]);
      assert.deepEqual(await previewColors(view, name), actual);
    };
    const checkSchedule = async view => {
      const bounds = await view.locator('#schedule, #schedule label').evaluateAll(items =>
        items.map(item => item.getBoundingClientRect().toJSON()));
      const [row, start, end] = bounds;
      assert.equal(row.left, start.left);
      assert.equal(start.top, end.top);
      assert.ok(end.left - start.right >= 4 && end.left - start.right <= 16);
    };
    if (engine === 'firefox') {
      // Playwright cannot navigate to moz-extension: pages. Check the packaged UI separately.
      const preview = await context.newPage();
      await preview.goto('about:blank?popup');
      await preview.setContent(readFileSync('dist/firefox/ui/index.html', 'utf8'));
      await preview.addStyleTag({ path: 'dist/firefox/ui/styles.css' });
      // Supply only the settings read needed by the isolated UI fixture.
      await preview.evaluate(words => {
        globalThis.browser = {
          i18n: { getMessage: (key, value) => words[key].message.replace('$count$', value) },
          runtime: { getManifest: () => ({ version: '0' }) },
          storage: { local: { get: async () => ({ activation: 'schedule' }) }, onChanged: { addListener() {} } },
          tabs: { query: async () => [], sendMessage: async () => null },
        };
      }, messages);
      await preview.addScriptTag({ path: 'dist/firefox/shared/settings.js' });
      await preview.addScriptTag({ path: 'dist/firefox/ui/i18n.js' });
      await preview.addScriptTag({ path: 'dist/firefox/ui/index.js' });
      await preview.locator('#start').waitFor();
      assert.equal(await preview.locator('html').getAttribute('lang'), language);
      assert.equal(await preview.locator('#options').innerText(), messages.settingsButton.message);
      assert.equal(await preview.locator('#help').innerText(), messages.helpLink.message);
      // A desktop toolbar popup keeps its fixed width (336px plus padding).
      assert.equal(await preview.locator('body').evaluate(body => body.getBoundingClientRect().width), 364);
      await checkSchedule(preview);
      await checkPreview(preview, 'browser');
      assert.equal(await page.evaluate(() => document.documentElement.style.getPropertyValue('--dsf-visited')), 'VisitedText');
      assert.notDeepEqual(await uiColors(preview, 'light'), await uiColors(preview, 'dark'));
      assert.equal(await preview.locator('#sync').isVisible(), false);
      await preview.evaluate(() => document.documentElement.classList.add('options'));
      await checkSchedule(preview);
      assert.equal(await preview.locator('#sync').isVisible(), true);
      assert.notDeepEqual(await uiColors(preview, 'dark'), await uiColors(preview, 'light'));
      const fixtureChips = await preview.locator('#swatches i').evaluateAll(items =>
        items.map(item => getComputedStyle(item).backgroundColor));
      assert.equal(fixtureChips.length, 5);
      assert.ok(fixtureChips[4] !== 'rgba(0, 0, 0, 0)', 'visited swatch is painted');
      const help = await context.newPage();
      await help.goto('about:blank');
      await help.setContent(readFileSync('dist/firefox/ui/help.html', 'utf8'));
      await help.addStyleTag({ path: 'dist/firefox/ui/styles.css' });
      await help.evaluate(words => {
        globalThis.browser = {
          i18n: { getMessage: key => words[key].message },
          runtime: { getManifest: () => ({ version: '0' }) },
          storage: { local: { get: async () => ({}) } },
        };
      }, messages);
      await help.addScriptTag({ path: 'dist/firefox/shared/settings.js' });
      await help.addScriptTag({ path: 'dist/firefox/ui/i18n.js' });
      await help.addScriptTag({ path: 'dist/firefox/ui/help.js' });
      await help.waitForFunction(title => document.title === title, messages.helpTitle.message);
      assert.equal(await help.locator('html').getAttribute('lang'), language);
      assert.equal(await help.locator('h1').innerText(), messages.helpTitle.message);
      await help.close();
      // Firefox for Android has no commands API. The settings page must still load.
      const mobile = await context.newPage();
      await mobile.goto('about:blank');
      await mobile.setContent(readFileSync('dist/firefox/ui/index.html', 'utf8'));
      await mobile.addStyleTag({ path: 'dist/firefox/ui/styles.css' });
      await mobile.evaluate(words => {
        globalThis.browser = {
          i18n: { getMessage: (key, value) => words[key].message.replace('$count$', value) },
          runtime: { getManifest: () => ({ version: '0' }) },
          storage: { local: { get: async () => ({}) }, onChanged: { addListener() {} } },
          tabs: { query: async () => [], sendMessage: async () => null },
        };
      }, messages);
      await mobile.addScriptTag({ path: 'dist/firefox/shared/settings.js' });
      await mobile.addScriptTag({ path: 'dist/firefox/ui/i18n.js' });
      await mobile.addScriptTag({ path: 'dist/firefox/ui/index.js' });
      await mobile.waitForFunction(() => document.querySelector('#shortcut-settings').hidden === true);
      assert.equal(await mobile.locator('#error').isVisible(), false);
      await mobile.close();
      // Firefox for Android shows the popup as a page: it follows the screen up to 38rem.
      const phone = await context.newPage();
      await phone.goto('about:blank?popup');
      await phone.setContent(readFileSync('dist/firefox/ui/index.html', 'utf8'));
      await phone.addStyleTag({ path: 'dist/firefox/ui/styles.css' });
      await phone.evaluate(words => {
        Object.defineProperty(globalThis.navigator, 'userAgent', { value: 'Mozilla/5.0 (Android 15; Mobile; rv:142.0) Gecko/142.0 Firefox/142.0' });
        globalThis.browser = {
          i18n: { getMessage: (key, value) => words[key].message.replace('$count$', value) },
          runtime: { getManifest: () => ({ version: '0' }) },
          storage: { local: { get: async () => ({}) }, onChanged: { addListener() {} } },
          tabs: { query: async () => [], sendMessage: async () => null },
        };
      }, messages);
      await phone.addScriptTag({ path: 'dist/firefox/shared/settings.js' });
      await phone.addScriptTag({ path: 'dist/firefox/ui/i18n.js' });
      await phone.addScriptTag({ path: 'dist/firefox/ui/index.js' });
      const bodyBox = () => phone.locator('body').evaluate(body => body.getBoundingClientRect().toJSON());
      const rem = await phone.evaluate(() => parseFloat(getComputedStyle(document.documentElement).fontSize));
      await phone.setViewportSize({ width: 360, height: 800 });
      let box = await bodyBox();
      assert.equal(box.left, 0);
      assert.equal(box.width, 360);
      assert.ok(await phone.evaluate(() => document.documentElement.scrollWidth <= globalThis.innerWidth));
      await phone.setViewportSize({ width: 950, height: 800 });
      box = await bodyBox();
      assert.equal(box.width, 38 * rem + 28);
      assert.equal(box.left, (950 - box.width) / 2);
      await phone.close();
      console.log('firefox UI colors OK');
      return;
    }

    const popup = await context.newPage();
    await popup.setViewportSize({ width: 1280, height: 800 });
    const errors = [];
    popup.on('pageerror', error => errors.push(error));
    await page.bringToFront();
    await popup.goto(url + '/ui/index.html?popup');
    await popup.waitForFunction(() => document.querySelector('#status').dataset.state === 'active');
    assert.equal(await popup.locator('html').getAttribute('lang'), language);
    assert.equal(await popup.locator('#title-icon').evaluate(img => img.naturalWidth), 32);
    assert.equal(await popup.locator('#identity').isVisible(), false);
    assert.equal(await popup.locator('#repository').isVisible(), false);
    assert.equal(await popup.locator('#status').innerText(), messages.status_active.message);
    assert.equal(await popup.locator('#options').innerText(), messages.settingsButton.message);
    assert.equal(await popup.locator('#help').innerText(), messages.helpLink.message);
    assert.equal(await popup.locator('#list-name').innerText(), messages.excludeList.message.replace('$count$', '0'));
    assert.equal(await popup.evaluate(() => globalThis.chrome.runtime.getManifest().description),
      messages.extensionDescription.message);
    assert.deepEqual(await popup.locator('[name=palette]').evaluateAll(items => items.map(el => el.value)),
      ['browser', 'oled', 'custom']);
    assert.equal(await popup.locator('#sync').isVisible(), false);
    assert.equal(await popup.locator('#schedule').isVisible(), false);
    assert.equal(await popup.locator('#custom').isVisible(), false);
    assert.equal(await popup.locator('#swatches').isVisible(), false);
    assert.notDeepEqual(await uiColors(popup, 'dark'), await uiColors(popup, 'light'));
    await checkPreview(popup, 'browser');
    assert.equal(await page.evaluate(() => document.documentElement.style.getPropertyValue('--dsf-visited')), 'VisitedText');
    if (process.env.SNAPSHOT) {
      // Store material shows the dark UI of the extension itself.
      await popup.emulateMedia({ colorScheme: 'dark' });
      await popup.locator('body').screenshot({ path: process.env.SNAPSHOT + engine + '.png' });
      await popup.emulateMedia({ colorScheme: 'light' });
    }
    assert.equal(await popup.locator('#host').textContent(), 'sample.test');
    await popup.locator('[value="oled"] ~ .sample').click();
    await page.waitForFunction(() => getComputedStyle(document.body).backgroundColor === 'rgb(0, 0, 0)');
    await checkPreview(popup, 'oled');
    assert.equal(await page.evaluate(() => document.documentElement.style.getPropertyValue('--dsf-visited')), '#8f9be8');
    await page.emulateMedia({ colorScheme: 'light' });
    await popup.selectOption('#activation', 'system');
    await active.waitFor({ state: 'detached' });
    await page.emulateMedia({ colorScheme: 'dark' });
    await active.waitFor();
    await popup.selectOption('#activation', 'schedule');
    await popup.locator('#start').waitFor();
    await checkSchedule(popup);
    await popup.locator('#start').fill('07:00');
    await active.waitFor();
    await popup.selectOption('#activation', 'always');
    await popup.locator('[value="custom"]').click();
    await page.waitForFunction(() => getComputedStyle(document.body).backgroundColor === 'rgb(25, 28, 32)');
    assert.equal(await css('a:not([class]) span', 'color'), 'rgb(138, 180, 248)');
    await checkPreview(popup, 'custom');
    assert.equal(await popup.locator('#swatches').isVisible(), false);
    assert.equal(await popup.locator('#visited').inputValue(), '#8f9be8');
    await popup.locator('#text').evaluate(el => {
      el.value = '#ffeedd';
      el.dispatchEvent(new Event('input'));
    });
    assert.deepEqual(await previewColors(popup, 'custom'),
      ['rgb(25, 28, 32)', 'rgb(43, 48, 56)', 'rgb(255, 238, 221)', 'rgb(138, 180, 248)']);
    assert.equal(await css('p', 'color'), 'rgb(225, 229, 237)');
    await popup.locator('#text').dispatchEvent('change');
    await page.waitForFunction(() => getComputedStyle(document.body).color === 'rgb(255, 238, 221)');
    assert.deepEqual(await popup.evaluate(() => globalThis.chrome.storage.sync.get(null)), {});
    assert.equal(await popup.evaluate(async () => (await globalThis.chrome.storage.local.get('palette')).palette), 'custom');
    await popup.locator('#visited').evaluate(el => {
      el.value = '#a0a0f0';
      el.dispatchEvent(new Event('change'));
    });
    await page.waitForFunction(() => document.documentElement.style.getPropertyValue('--dsf-visited') === '#a0a0f0');
    // The text field accepts color codes beside the picker.
    await popup.locator('#link-code').fill('#90c0f0');
    await popup.locator('#link-code').dispatchEvent('change');
    await page.waitForFunction(() => document.documentElement.style.getPropertyValue('--dsf-link') === '#90c0f0');
    assert.equal(await popup.locator('#link').inputValue(), '#90c0f0');
    await popup.locator('#link-code').fill('not a color');
    await popup.locator('#link-code').dispatchEvent('change');
    assert.equal(await popup.locator('#link-code').inputValue(), '#90c0f0');
    await popup.locator('#toggle').click();
    await active.waitFor({ state: 'detached' });
    assert.equal(await css('body', 'backgroundColor'), 'rgb(255, 255, 255)');
    await popup.waitForFunction(() => document.querySelector('#status').dataset.state === 'excluded');
    await popup.locator('#toggle').click();
    await active.waitFor();
    await popup.locator('[value="allow"]').click();
    await active.waitFor({ state: 'detached' });
    await popup.locator('#toggle').click();
    await active.waitFor();
    await page.evaluate(() => document.documentElement.className = 'dark');
    await active.waitFor({ state: 'detached' });
    assert.equal(await css('body', 'backgroundColor'), 'rgb(18, 18, 18)');
    await popup.locator('#detect').click();
    await active.waitFor();
    await popup.locator('#enabled').click();
    await active.waitFor({ state: 'detached' });
    await popup.locator('#enabled').click();
    await active.waitFor();
    await popup.locator('[value="custom"]').click();
    await popup.locator('#custom:not([hidden])').waitFor();
    await popup.locator('#background').evaluate(input => {
      input.value = '#122334';
      input.dispatchEvent(new Event('change'));
    });
    await page.waitForFunction(() => getComputedStyle(document.body).backgroundColor === 'rgb(18, 35, 52)');
    await checkPreview(popup, 'custom');
    await popup.locator('#surface').evaluate(input => {
      input.value = '#223344';
      input.dispatchEvent(new Event('change'));
    });
    await page.waitForFunction(() => getComputedStyle(document.querySelector('article')).backgroundColor === 'rgb(34, 51, 68)');
    await checkPreview(popup, 'custom');
    assert.equal(await css('body', 'backgroundColor'), 'rgb(18, 35, 52)');
    assert.equal(await css('p', 'color'), 'rgb(255, 238, 221)');
    await page.reload();
    await active.waitFor();
    assert.equal(await css('body', 'backgroundColor'), 'rgb(18, 35, 52)');
    await page.goto('https://another.test/');
    await popup.reload();
    await popup.waitForFunction(() => document.querySelector('#status').dataset.state === 'excluded');
    await popup.locator('#hosts').fill('sample.test\nhttps://ANOTHER.test/path');
    await popup.locator('#hosts').dispatchEvent('change');
    await active.waitFor();
    await popup.locator('#hosts').fill('sample.test');
    await popup.locator('#hosts').dispatchEvent('change');
    await active.waitFor({ state: 'detached' });
    const opened = context.waitForEvent('page');
    await popup.locator('#options').click();
    const options = await opened;
    await options.setViewportSize({ width: 1280, height: 800 });
    options.on('pageerror', error => errors.push(error));
    await options.waitForFunction(() => document.querySelector('#shortcut-entry')?.value);
    assert.equal(await options.title(), messages.settingsTitle.message);
    assert.equal(await options.locator('#title-icon').evaluate(img => img.naturalWidth), 32);
    assert.equal(await options.locator('#identity').innerText(), messages.extensionName.message + ' ' + version);
    assert.equal(await options.locator('#repository').getAttribute('href'), 'https://github.com/hanaretamae/dark-site-force');
    assert.equal(await options.locator('#language').inputValue(), 'auto');
    await options.selectOption('#language', language === 'ja' ? 'en' : 'ja');
    await options.waitForFunction(title => document.title === title, altMessages.settingsTitle.message);
    await options.selectOption('#language', 'auto');
    await options.waitForFunction(title => document.title === title, messages.settingsTitle.message);
    assert.equal(await options.locator('#hosts').getAttribute('aria-label'), messages.siteInput.message);
    const hosts = options.locator('#hosts');
    await hosts.fill('/^.*\\.test$/');
    await hosts.dispatchEvent('change');
    await options.waitForFunction(() => document.querySelector('#hosts').value === '/^.*\\.test$/');
    assert.deepEqual(await options.evaluate(() => globalThis.chrome.storage.local.get('allow')), { allow: ['/^.*\\.test$/'] });
    await active.waitFor();
    await hosts.fill('not a host');
    await hosts.dispatchEvent('change');
    await options.waitForFunction(() => document.querySelector('#hosts').value === '/^.*\\.test$/');
    assert.equal(await options.locator('#error').innerText(), messages.invalidSite.message);
    await hosts.fill('/(/');
    await hosts.dispatchEvent('change');
    await options.waitForFunction(() => document.querySelector('#hosts').value === '/^.*\\.test$/');
    assert.equal(await options.locator('#error').innerText(), messages.invalidPattern.message);
    await hosts.fill('sample.test');
    await hosts.dispatchEvent('change');
    await options.waitForFunction(() => document.querySelector('#hosts').value === 'sample.test');
    assert.deepEqual(await options.evaluate(() => globalThis.chrome.storage.local.get('allow')), { allow: ['sample.test'] });
    // Leading www is the same site by default; subdomains stay separate by default.
    await page.goto('https://www.sample.test/');
    await active.waitFor();
    assert.equal(await options.locator('#separateWww').isChecked(), false);
    await options.locator('#separateWww').click();
    await active.waitFor({ state: 'detached' });
    await options.locator('#separateWww').click();
    await active.waitFor();
    await page.goto('https://sub.sample.test/');
    await active.waitFor({ state: 'detached' });
    assert.equal(await options.locator('#separateSubdomains').isChecked(), true);
    await options.locator('#separateSubdomains').click();
    await active.waitFor();
    await options.locator('#separateSubdomains').click();
    await active.waitFor({ state: 'detached' });
    await page.goto('https://another.test/');
    await active.waitFor({ state: 'detached' });
    assert.notDeepEqual(await uiColors(options, 'light'), await uiColors(options, 'dark'));
    assert.equal(await options.locator('#sync').isChecked(), false);
    const command = await options.evaluate(async () =>
      (await globalThis.chrome.commands.getAll()).find(item => item.name === 'settings'));
    assert.equal(command.description, messages.openSettings.message);
    assert.ok(command.shortcut);
    assert.equal(await options.locator('#shortcut-entry').inputValue(), command.shortcut);
    assert.ok(await options.locator('#shortcut-entry').isVisible());
    assert.equal(await options.locator('#shortcut-entry').evaluate(el => el.readOnly), true);
    assert.equal(await options.locator('#shortcut-edit').isVisible(), false);
    assert.equal(await options.locator('#shortcut-reset').isVisible(), false);
    assert.equal(await options.locator('#shortcut-hint').innerText(), messages.shortcutHint.message);
    const shortcutsOpened = context.waitForEvent('page');
    await options.locator('#shortcut-open').click();
    const shortcutsPage = await shortcutsOpened;
    await shortcutsPage.waitForURL('chrome://extensions/shortcuts');
    await shortcutsPage.close();
    const helpOpened = context.waitForEvent('page');
    await options.locator('#help').click();
    const help = await helpOpened;
    await help.waitForFunction(title => document.title === title, messages.helpTitle.message);
    assert.equal(await help.locator('html').getAttribute('lang'), language);
    assert.equal(await help.locator('h1').innerText(), messages.helpTitle.message);
    assert.equal(await help.locator('#identity').innerText(), messages.extensionName.message + ' ' + version);
    assert.equal(await help.locator('#repository').innerText(), messages.repository.message);
    assert.ok((await help.locator('p').first().innerText()).length > 20);
    await help.close();
    const exported = options.waitForEvent('download');
    await options.locator('#export').click();
    const backup = await (await exported).path();
    const data = JSON.parse(readFileSync(backup, 'utf8'));
    assert.equal(data.settings.custom.background, '#122334');
    assert.equal(data.settings.custom.surface, '#223344');
    assert.deepEqual(data.settings.allow, ['sample.test']);
    options.once('dialog', d => d.dismiss());
    await options.locator('#reset').click();
    assert.equal(await options.locator('#background').inputValue(), '#122334');
    options.once('dialog', d => d.accept());
    await options.locator('#reset').click();
    await options.locator('[value="browser"]:checked').waitFor();
    await active.waitFor();
    if (process.env.SNAPSHOT) {
      await options.reload();
      await options.waitForFunction(() => document.querySelector('#shortcut-entry')?.value);
      await options.selectOption('#activation', 'schedule');
      await options.locator('#start').waitFor();
      await checkSchedule(options);
      await options.locator('[value="custom"]').click();
      await options.locator('#custom').waitFor();
      await options.mouse.move(0, 0);
      await options.screenshot({ path: process.env.SNAPSHOT + 'options.png' });
      await options.selectOption('#activation', 'always');
      await options.locator('#start').waitFor({ state: 'hidden' });
    }
    await options.locator('#file').setInputFiles({
      name: 'bad.json', mimeType: 'application/json', buffer: Buffer.from('{"settings":{}}'),
    });
    await options.locator('#error').waitFor();
    assert.equal(await options.locator('#error').innerText(), messages.importError.message);
    await active.waitFor();
    const legacy = JSON.parse(readFileSync(backup, 'utf8'));
    legacy.settings.palette = 'pure';
    legacy.settings.mode = 'exclude';
    delete legacy.settings.custom.surface;
    delete legacy.settings.custom.visited;
    options.once('dialog', d => d.accept());
    await options.locator('#file').setInputFiles({
      name: 'previous.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(legacy)),
    });
    await options.locator('[value="oled"]:checked').waitFor();
    assert.equal(await options.locator('#surface').inputValue(), '#2b3038');
    assert.equal(await options.locator('#text').inputValue(), '#ffeedd');
    assert.equal(await options.locator('#visited').inputValue(), '#8f9be8');
    assert.deepEqual(await options.locator('#swatches i').evaluateAll(items =>
      items.map(item => getComputedStyle(item).backgroundColor)),
      ['rgb(0, 0, 0)', 'rgb(16, 16, 16)', 'rgb(232, 232, 232)', 'rgb(148, 196, 255)', 'rgb(143, 155, 232)']);
    options.once('dialog', d => d.accept());
    await options.locator('#file').setInputFiles(backup);
    await active.waitFor({ state: 'detached' });
    await options.locator('[value="custom"]:checked').waitFor();
    assert.equal(await options.locator('#surface').inputValue(), '#223344');
    assert.equal(await options.locator('#background').inputValue(), '#122334');
    assert.equal(await options.locator('#visited').inputValue(), '#a0a0f0');
    const sync = options.locator('#sync');
    const waitSync = async enabled => {
      await options.waitForFunction(expected => {
        const control = document.querySelector('#sync');
        return !control.disabled && control.checked === expected;
      }, enabled);
      const stored = await options.evaluate(() => globalThis.chrome.storage.local.get('syncEnabled'));
      assert.equal(stored.syncEnabled, enabled);
    };
    await sync.check();
    await waitSync(true);
    assert.deepEqual(await options.evaluate(() => globalThis.chrome.storage.sync.get(null)), data.settings);
    await options.evaluate(() => globalThis.chrome.storage.sync.set({ mode: 'exclude', palette: 'oled' }));
    await active.waitFor();
    await options.locator('[value="oled"]:checked').waitFor();
    await options.locator('[value="browser"]').click();
    await page.waitForFunction(() => getComputedStyle(document.body).backgroundColor !== 'rgb(0, 0, 0)');
    const saved = await options.evaluate(() => globalThis.chrome.storage.sync.get('palette'));
    assert.equal(saved.palette, 'browser');
    await sync.uncheck();
    await waitSync(false);
    await options.reload();
    await options.waitForFunction(() => document.querySelector('#shortcut-entry')?.value);
    assert.equal(await sync.isChecked(), false);
    assert.equal(await options.locator('[value="browser"]').isChecked(), true);
    await options.evaluate(() => globalThis.chrome.storage.sync.set({ enabled: false }));
    await sync.click();
    await options.locator('[value="cancel"]').click();
    await waitSync(false);
    assert.equal(await options.locator('#enabled').isChecked(), true);
    await active.waitFor();
    await sync.click();
    await options.locator('[value="local"]').click();
    await waitSync(true);
    assert.equal((await options.evaluate(() => globalThis.chrome.storage.sync.get('enabled'))).enabled, true);
    await sync.uncheck();
    await waitSync(false);
    await options.evaluate(() => globalThis.chrome.storage.sync.set({ enabled: false }));
    await sync.click();
    await options.locator('[value="sync"]').click();
    await waitSync(true);
    await active.waitFor({ state: 'detached' });
    options.once('dialog', d => d.accept());
    await options.locator('#reset').click();
    await waitSync(false);
    await active.waitFor();
    assert.deepEqual(errors, []);
    console.log(engine, 'settings OK');
  } finally {
    await context.close();
  }
}

for (const engine of process.argv.slice(2).length ? process.argv.slice(2) : ['chrome', 'firefox']) {
  await check(engine);
}
