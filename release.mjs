// Runs the standard checks from docs/DEVELOPMENT.md, then signs and submits
// the Firefox package to addons.mozilla.org when API keys are present.
// Keys are read from the environment by web-ext itself and never appear in
// command arguments or in this repository.
import { execFileSync } from 'node:child_process';
import { readdirSync } from 'node:fs';

const channel = process.argv[2] ?? 'listed';
if (!['listed', 'unlisted'].includes(channel)) {
  console.error('Usage: node release.mjs [listed|unlisted]');
  process.exit(1);
}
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
// Reads the AMO credentials from the environment, or from a KeePassXC entry.
// keepassxc-cli asks for the database password interactively, so the secrets
// never appear in files, in arguments, or in this repository.
function readSecrets() {
  if (process.env.WEB_EXT_API_KEY && process.env.WEB_EXT_API_SECRET) {
    return { key: process.env.WEB_EXT_API_KEY, secret: process.env.WEB_EXT_API_SECRET };
  }
  const db = process.env.KEEPASSXC_DATABASE;
  const keyFile = process.env.KEEPASSXC_KEY_FILE;
  const entry = process.env.AMO_ENTRY ?? 'AMO API';
  if (!db) return null;
  try {
    // The key file is optional: only databases that actually use one need it,
    // and a wrong key file fails even with the correct password.
    // stdin stays on the terminal so the password prompt works; the secret
    // itself is captured on the pipe and never printed.
    const read = attribute => execFileSync('keepassxc-cli',
      keyFile
        ? ['show', '-k', keyFile, '-a', attribute, db, entry]
        : ['show', '-a', attribute, db, entry],
      { encoding: 'utf8', stdio: ['inherit', 'pipe', 'inherit'] }).trim();
    return { key: read('Username'), secret: read('Password') };
  } catch {
    console.error(`Reading the KeePassXC entry "${entry}" failed. Check the entry name and fields.`);
    process.exit(1);
  }
}

const secrets = readSecrets();
if (!secrets) {
  console.log('AMO submission skipped. Set WEB_EXT_API_KEY and WEB_EXT_API_SECRET,');
  console.log('or KEEPASSXC_DATABASE (and KEEPASSXC_KEY_FILE if the database uses one).');
} else {
  console.log('$ npx web-ext sign --source-dir dist/firefox --channel', channel);
  // A listed submission waits for a human review that takes hours or days.
  // Approval timeout 0 returns as soon as AMO accepts the upload.
  execFileSync('npx',
    ['web-ext', 'sign', '--source-dir', 'dist/firefox', '--channel', channel, '--approval-timeout=0'],
    { env: { ...process.env, WEB_EXT_API_KEY: secrets.key, WEB_EXT_API_SECRET: secrets.secret },
      stdio: 'inherit' });
}
