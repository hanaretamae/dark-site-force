// Runs the standard checks from docs/DEVELOPMENT.md, then submits the packages
// to addons.mozilla.org and the Chrome Web Store when credentials are present.
// Credentials are read from the environment, or from KeePassXC entries whose
// database password is typed interactively. They never appear in command
// arguments or in this repository.
import { execFileSync, spawnSync } from 'node:child_process';
import { createSign } from 'node:crypto';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname } from 'node:path';

const mode = process.argv[2] ?? 'listed';
if (!['listed', 'unlisted', 'status'].includes(mode)) {
  console.error('Usage: node release.mjs [listed|unlisted|status]');
  process.exit(1);
}

const keepass = args => execFileSync('keepassxc-cli',
  process.env.KEEPASSXC_KEY_FILE
    // Key-file flags belong to the subcommand, not to the top level.
    ? [args[0], '-k', process.env.KEEPASSXC_KEY_FILE, ...args.slice(1)]
    : args,
  // The prompt needs the terminal on stdin; the secret stays on the pipe.
  { encoding: 'utf8', stdio: ['inherit', 'pipe', 'inherit'] });

const keepassEntry = entry => {
  const db = process.env.KEEPASSXC_DATABASE;
  if (!db) return null;
  return { db, entry, read: attribute => keepass(['show', '-a', attribute, db, entry]).trim() };
};

function readAmoSecrets() {
  if (process.env.WEB_EXT_API_KEY && process.env.WEB_EXT_API_SECRET) {
    return { key: process.env.WEB_EXT_API_KEY, secret: process.env.WEB_EXT_API_SECRET };
  }
  const entry = keepassEntry(process.env.AMO_ENTRY ?? 'AMO API');
  if (!entry) return null;
  try {
    return { key: entry.read('Username'), secret: entry.read('Password') };
  } catch {
    console.error(`Reading the KeePassXC entry "${entry.entry}" failed. Check the entry name and fields.`);
    process.exit(1);
  }
}

// The Chrome Web Store needs the service account key as a file, so an
// attachment is exported to a private directory for the duration of the run.
function readChromeSecrets() {
  if (process.env.CWS_PUBLISHER_ID && process.env.CWS_ITEM_ID && process.env.CWS_KEY_FILE) {
    return { publisher: process.env.CWS_PUBLISHER_ID, item: process.env.CWS_ITEM_ID,
      keyPath: process.env.CWS_KEY_FILE };
  }
  const entry = keepassEntry(process.env.CWS_ENTRY ?? 'CWS API');
  if (!entry) return null;
  try {
    const keyPath = mkdtempSync((process.env.XDG_RUNTIME_DIR ?? tmpdir()) + '/dark-site-force-cws.')
      + '/service-account.json';
    keepass(['attachment-export', entry.db, entry.entry,
      process.env.CWS_ATTACHMENT ?? 'service-account.json', keyPath]);
    return { publisher: entry.read('Username'), item: entry.read('Password'), keyPath };
  } catch {
    console.error(`Reading the KeePassXC entry "${entry.entry}" failed. Check the entry name, fields, and attachment.`);
    process.exit(1);
  }
}

function dropChromeKey(secrets) {
  if (secrets.keyPath?.startsWith(process.env.XDG_RUNTIME_DIR ?? tmpdir())) {
    rmSync(secrets.keyPath, { force: true });
    rmSync(dirname(secrets.keyPath), { recursive: true, force: true });
  }
}

async function mintChromeToken(secrets) {
  const account = JSON.parse(readFileSync(secrets.keyPath, 'utf8'));
  const now = Math.floor(Date.now() / 1000);
  const part = value => Buffer.from(JSON.stringify(value)).toString('base64url');
  const header = part({ alg: 'RS256', typ: 'JWT' });
  const claim = part({ iss: account.client_email, aud: account.token_uri,
    scope: 'https://www.googleapis.com/auth/chromewebstore', iat: now, exp: now + 3600 });
  const signature = createSign('RSA-SHA256')
    .update(header + '.' + claim)
    .sign(account.private_key).toString('base64url');
  const token = await fetch(account.token_uri, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: [header, claim, signature].join('.'),
    }),
  }).then(response => response.json());
  if (!token.access_token) throw new Error('the service account did not return an access token');
  return 'Bearer ' + token.access_token;
}

// A read-only check of the credential chain: the key, the publisher ID,
// the item ID, and the dashboard registration of the service account.
async function showChromeStatus() {
  const secrets = readChromeSecrets();
  if (!secrets) {
    console.error('Chrome status needs CWS_PUBLISHER_ID, CWS_ITEM_ID, and CWS_KEY_FILE,');
    console.error('or a KeePassXC entry with the service account key as an attachment.');
    process.exit(1);
  }
  try {
    const response = await fetch(
      `https://chromewebstore.googleapis.com/v2/publishers/${secrets.publisher}/items/${secrets.item}:fetchStatus`,
      { headers: { Authorization: await mintChromeToken(secrets) } });
    console.log('chrome fetchStatus:', response.status, await response.text());
  } finally {
    dropChromeKey(secrets);
  }
}

async function submitChrome() {
  const secrets = readChromeSecrets();
  if (!secrets) {
    console.log('Chrome submission skipped. Set CWS_PUBLISHER_ID, CWS_ITEM_ID, and CWS_KEY_FILE,');
    console.log('or a KeePassXC entry with the service account key as an attachment.');
    return;
  }
  const check = (result, action) => {
    if (result.error) throw new Error(`Chrome ${action} failed: ${result.error.message}`);
  };
  try {
    const authorize = { Authorization: await mintChromeToken(secrets) };
    const resource = `publishers/${secrets.publisher}/items/${secrets.item}`;
    const upload = await fetch(
      `https://chromewebstore.googleapis.com/upload/v2/${resource}:upload?uploadType=media`,
      { method: 'POST', headers: { ...authorize, 'Content-Type': 'application/zip' },
        body: readFileSync('dist/dark-site-force-chrome.zip') }).then(response => response.json());
    console.log('chrome upload:', JSON.stringify(upload));
    check(upload, 'upload');
    if (String(upload.uploadState).includes('FAILED')) throw new Error('the upload failed');
    if (String(upload.uploadState).includes('IN_PROGRESS')) {
      for (let attempt = 0; attempt < 24; attempt++) {
        await new Promise(resolve => setTimeout(resolve, 5000));
        const status = await fetch(`https://chromewebstore.googleapis.com/v2/${resource}:fetchStatus`,
          { headers: authorize }).then(response => response.json());
        check(status, 'status check');
        const state = String(status.lastAsyncUploadState ?? '');
        console.log('chrome upload state:', state);
        if (state.includes('SUCCEEDED')) break;
        if (state.includes('FAILED')) throw new Error('the upload failed');
      }
    }
    const publish = await fetch(`https://chromewebstore.googleapis.com/v2/${resource}:publish`,
      { method: 'POST', headers: { ...authorize, 'Content-Type': 'application/json' },
        body: JSON.stringify({ publishType: 'DEFAULT_PUBLISH' }) }).then(response => response.json());
    console.log('chrome publish:', JSON.stringify(publish));
    check(publish, 'publish');
  } finally {
    dropChromeKey(secrets);
  }
}

async function submitAmo(channel) {
  const amo = readAmoSecrets();
  if (!amo) {
    console.log('AMO submission skipped. Set WEB_EXT_API_KEY and WEB_EXT_API_SECRET,');
    console.log('or KEEPASSXC_DATABASE to read them from a KeePassXC entry.');
    return;
  }
  console.log('$ npx web-ext sign --source-dir dist/firefox --channel', channel);
  // A listed submission waits for a human review that takes hours or days.
  // Approval timeout 0 returns as soon as AMO accepts the upload.
  const result = spawnSync('npx',
    ['web-ext', 'sign', '--source-dir', 'dist/firefox', '--channel', channel, '--approval-timeout=0'],
    { env: { ...process.env, WEB_EXT_API_KEY: amo.key, WEB_EXT_API_SECRET: amo.secret },
      encoding: 'utf8', stdio: ['inherit', 'pipe', 'pipe'] });
  if (result.stdout) process.stdout.write(result.stdout);
  if (result.stderr) process.stderr.write(result.stderr);
  if (result.error) throw result.error;
  if (result.status !== 0) {
    const output = `${result.stdout ?? ''}\n${result.stderr ?? ''}`;
    if (output.includes('This upload has already been submitted.')) {
      console.log('AMO already has this version submitted; continuing with Chrome.');
      return;
    }
    throw new Error(`AMO submission failed with exit code ${result.status}`);
  }
}

if (mode === 'status') {
  await showChromeStatus();
} else {
  const tests = readdirSync('tests')
    .filter(name => name.endsWith('.test.mjs'))
    .map(name => 'tests/' + name);
  const scripts = readdirSync('src', { withFileTypes: true })
    .filter(entry => entry.isDirectory())
    .flatMap(entry => readdirSync('src/' + entry.name)
      .filter(name => name.endsWith('.js'))
      .map(name => `src/${entry.name}/${name}`));
  const checks = [
    ['node', ['build.mjs']],
    ['node', ['--test', ...tests]],
    ['npx', ['eslint', 'src', 'tests', 'build.mjs', 'release.mjs', 'eslint.config.mjs']],
    ['npx', ['tsc', '--ignoreConfig', '--noEmit', '--checkJs', '--allowJs', '--target', 'es2022',
      '--types', 'chrome', '--skipLibCheck', '--strict', 'false', ...scripts]],
    ['npx', ['web-ext', 'lint', '--warnings-as-errors', '-s', 'dist/firefox']],
  ];
  for (const [command, args] of checks) {
    console.log('$', command, ...args);
    execFileSync(command, args, { stdio: 'inherit' });
  }
  await submitAmo(mode);
  await submitChrome();
}
