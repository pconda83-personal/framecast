// Builds the ready-to-run download and the Chrome Web Store ZIP for one channel (docs/RELEASING.md):
//   node scripts/build-release.js                                  the normal app, version from package.json
//   node scripts/build-release.js --channel beta --version 1.2.0-beta.1   the Beta (side by side with the normal app)
//   node scripts/build-release.js --channel alpha --version 1.2.0-alpha.1  the Alpha (the newest changes)
// (npm run build -- --channel beta --version 1.2.0-beta.1 does the same.)
// The app ZIP holds the app, the Chrome extension, its one library (node_modules) and
// "Framecast.exe" (Node.js with app/starter.js built in: scripts/make-exe.js), so people only unzip
// it and double-click the exe. Its channel.json says
// which channel it is (app/channel.js). Files land in dist/; the GitHub release workflow uploads them.
const fs = require('fs');
const path = require('path');
const { execFileSync, execSync } = require('child_process');
const { CHANNELS } = require('../app/channel');
const { makeExe } = require('./make-exe');

const ROOT = path.join(__dirname, '..');
const arg = name => { const i = process.argv.indexOf('--' + name); return i > 0 ? process.argv[i + 1] : undefined; };
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const channel = CHANNELS[arg('channel') || 'production'];
if (!channel) throw new Error('--channel must be production, beta or alpha');
const version = arg('version') || pkg.version;
// Versions follow semver: 1.2.0 for the normal app, 1.2.0-beta.1 for a Beta; both build on package.json's 1.2.0.
const m = /^(\d+\.\d+\.\d+)(?:-(alpha|beta)\.(\d+))?$/.exec(version);
if (!m || m[1] !== pkg.version || (m[2] || 'production') !== channel.id)
  throw new Error(`Version ${version} doesn't fit: package.json says ${pkg.version}; a Beta needs ${pkg.version}-beta.N, the normal app ${pkg.version}`);

const test = channel.id !== 'production';   // the Beta or the Alpha
const label = channel.name.replace(' ', '-');
const DIST = path.join(ROOT, 'dist');
const STAGE = path.join(DIST, channel.name);
const ZIP = path.join(DIST, `${label}-${version}-windows.zip`);
fs.mkdirSync(DIST, { recursive: true });
fs.rmSync(STAGE, { recursive: true, force: true });
fs.mkdirSync(STAGE, { recursive: true });

// The project's own files: everything Git would publish (so logs and this PC's files stay out).
const files = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], { cwd: ROOT, encoding: 'utf8' })
  .split('\n').map(s => s.trim()).filter(Boolean)
  .filter(f => f !== 'Framecast.vbs')   // from source only: releases start from the exe
  .filter(f => fs.existsSync(path.join(ROOT, f)) && !/^(\.gitignore|eslint\.config\.js|(\.github|\.claude|cloud|scripts|store|design|docs|tests)\/.*)$/.test(f));   // developer files (scripts, checks, cloud service, store, design kit, docs, tests): not needed in the app
for (const f of files) {
  fs.mkdirSync(path.dirname(path.join(STAGE, f)), { recursive: true });
  fs.copyFileSync(path.join(ROOT, f), path.join(STAGE, f));
}

// Which channel this is, and its version (shown in Installed apps).
fs.writeFileSync(path.join(STAGE, 'channel.json'), JSON.stringify({ channel: channel.id, version, ...(process.env.XRVP_BUILD ? { build: process.env.XRVP_BUILD } : {}) }, null, 2) + '\n');
fs.writeFileSync(path.join(STAGE, 'package.json'), JSON.stringify({ ...pkg, version }, null, 2) + '\n');

// The extension, set up for this channel (the Beta and the Alpha: their own name, ID, port and helper).
function channelExtension(dir) {
  const file = path.join(dir, 'manifest.json');
  const manifest = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (test) {
    manifest.name += channel.id === 'beta' ? ' (Beta)' : ' (Alpha)';
    manifest.key = channel.extensionKey;
    manifest.version += '.' + m[3];   // Chrome wants plain numbers: 1.6.0 + beta.3 → 1.6.0.3
    manifest.host_permissions = [`http://127.0.0.1:${channel.port}/*`];
    manifest.action.default_title = manifest.action.default_title.replace('Framecast', channel.name);
  }
  fs.writeFileSync(file, JSON.stringify(manifest, null, 2) + '\n');
  require('../page').writeExtensionPlayer(dir);   // Framecast's player, for Cast here
  fs.writeFileSync(path.join(dir, 'channel.js'),
    `// Which app this extension talks to (written by scripts/build-release.js for the ${channel.id} channel).\n` +
    `// eslint-disable-next-line no-unused-vars\nconst CHANNEL = ${JSON.stringify({ name: channel.name, port: channel.port, host: channel.host, oldHost: channel.old.host, scheme: channel.scheme })};\n`);
  if (channel.id === 'alpha') require('./alpha').setApart(dir);   // so it works beside the Beta's in one Chrome
  return manifest;
}
channelExtension(path.join(STAGE, 'extension'));

async function finish() {
// The app's library, fresh from the lock file
execSync('npm ci --omit=dev --no-audit --no-fund', { cwd: STAGE, stdio: 'inherit' });

// "Framecast.exe": Node.js (the one running this script) with the starter built in, and Node's license
const EXE = path.join(STAGE, channel.name + '.exe');
await makeExe({ out: EXE, name: channel.name, version });
const nodeLicense = path.join(path.dirname(process.execPath), 'LICENSE');
if (fs.existsSync(nodeLicense)) fs.copyFileSync(nodeLicense, path.join(STAGE, 'NODE-LICENSE.txt'));
// Does it start? Its self-check loads the app's files and library, then quits.
const check = JSON.parse(execFileSync(EXE, ['--selftest'], { encoding: 'utf8', timeout: 60000 }));
if (!check.ok || check.version !== version) throw new Error('The exe failed its self-check: ' + JSON.stringify(check));
console.log(`${path.basename(EXE)}: self-check ok (Node ${check.node}, ${check.channel})`);


// Zip it with Windows' own tar (it writes .zip files)
const tar = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe');
fs.rmSync(ZIP, { force: true });
execFileSync(tar, ['-a', '-c', '-f', ZIP, channel.name], { cwd: DIST, stdio: 'inherit' });
console.log(`\nBuilt ${ZIP} (${(fs.statSync(ZIP).size / 1048576).toFixed(1)} MB), ${channel.name} ${version}, Node ${process.version}, ${files.length} project files`);

if (channel.id === 'alpha') return;   // never in the store
// The extension for the Chrome Web Store: the same files, without the "key" (the store gives it its own ID).
const STORE = path.join(DIST, `store-extension-${channel.id}`);
fs.rmSync(STORE, { recursive: true, force: true });
fs.cpSync(path.join(ROOT, 'extension'), STORE, { recursive: true });
const manifest = channelExtension(STORE);
delete manifest.key;
fs.writeFileSync(path.join(STORE, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
const STORE_ZIP = path.join(DIST, `${label}-extension-${manifest.version}-chrome-web-store.zip`);
fs.rmSync(STORE_ZIP, { force: true });
execFileSync(tar, ['-a', '-c', '-f', STORE_ZIP, ...fs.readdirSync(STORE)], { cwd: STORE, stdio: 'inherit' });
console.log(`Built ${STORE_ZIP} (upload this one to the Chrome Web Store${test ? ': the Beta item' : ''})`);
}

finish().catch(e => { console.error(e); process.exit(1); });
