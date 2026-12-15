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
if (!process.env.WEB_EXT_API_KEY || !process.env.WEB_EXT_API_SECRET) {
  console.log('AMO submission skipped. Set WEB_EXT_API_KEY and WEB_EXT_API_SECRET to submit.');
} else {
  console.log('$ npx web-ext sign --source-dir dist/firefox --channel', channel);
  execFileSync('npx', ['web-ext', 'sign', '--source-dir', 'dist/firefox', '--channel', channel],
    { stdio: 'inherit' });
}
