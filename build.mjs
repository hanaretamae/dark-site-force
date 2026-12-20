import { cpSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';

const base = JSON.parse(readFileSync('src/manifest.json', 'utf8'));
const locales = readdirSync('src/_locales', { withFileTypes: true })
  .filter(entry => entry.isDirectory())
  .map(entry => `_locales/${entry.name}/messages.json`);
const files = [
  ...base.background.scripts,
  ...base.content_scripts.flatMap(script => [...script.js, ...script.css]),
  'ui/index.html', 'ui/index.js', 'ui/styles.css', 'ui/i18n.js', 'ui/help.html', 'ui/help.js',
  ...Object.values(base.icons), ...locales,
];

for (const browser of ['chrome', 'firefox']) {
  const manifest = { ...base };
  if (browser === 'chrome') {
    delete manifest.browser_specific_settings;
    manifest.background = { service_worker: base.background.scripts[0] };
    manifest.minimum_chrome_version = '120';
  }
  const cwd = join('dist', browser);
  mkdirSync(cwd, { recursive: true });
  for (const file of files) cpSync(join('src', file), join(cwd, file));
  const saveManifest = () => writeFileSync(join(cwd, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
  saveManifest();
  const archive = '../dark-site-force-' + browser + '.zip';
  try {
    execFileSync('zip', ['-q', '-X', '-FS', archive, 'manifest.json', ...files], { cwd });
  } catch (error) {
    if (error.code === 'ENOENT') {
      console.error('Info-ZIP zip was not found. Run inside nix develop or install zip.');
      process.exit(1);
    }
    throw error;
  }
  // The Web Store assigns its own public key. Only unpacked development builds use ours.
  if (browser === 'chrome') {
    manifest.key = readFileSync('chrome-public-key.txt', 'utf8').trim();
    saveManifest();
  }
  console.log(join(cwd, archive));
}
