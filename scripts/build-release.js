// Builds the ready-to-run download: dist/XR-Video-Player-<version>-windows.zip
// It contains the app, the Chrome extension, its one library (node_modules) and Node.js itself
// (node\node.exe), so people only unzip it and double-click "XR Video Player.vbs".
// Run:  node scripts/build-release.js   (or: npm run build)     (then upload the ZIP on GitHub: Releases > Draft a new release)
const fs = require('fs');
const path = require('path');
const { execFileSync, execSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const version = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version;
const DIST = path.join(ROOT, 'dist');
const STAGE = path.join(DIST, 'XR Video Player');
const ZIP = path.join(DIST, `XR-Video-Player-${version}-windows.zip`);

fs.rmSync(DIST, { recursive: true, force: true });
fs.mkdirSync(STAGE, { recursive: true });

// The project's own files: everything Git would publish (so logs and this PC's files stay out).
const files = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], { cwd: ROOT, encoding: 'utf8' })
  .split('\n').map(s => s.trim()).filter(Boolean)
  .filter(f => fs.existsSync(path.join(ROOT, f)) && !/^(\.gitignore|eslint\.config\.js|(\.github|scripts|store|design|docs|tests)\/.*)$/.test(f));   // developer files (scripts, checks, store, design kit, docs, tests): not needed in the app
for (const f of files) {
  fs.mkdirSync(path.dirname(path.join(STAGE, f)), { recursive: true });
  fs.copyFileSync(path.join(ROOT, f), path.join(STAGE, f));
}

// Node.js (the one running this script) and its license
fs.mkdirSync(path.join(STAGE, 'node'));
fs.copyFileSync(process.execPath, path.join(STAGE, 'node', 'node.exe'));
const nodeLicense = path.join(path.dirname(process.execPath), 'LICENSE');
if (fs.existsSync(nodeLicense)) fs.copyFileSync(nodeLicense, path.join(STAGE, 'node', 'LICENSE'));

// The app's library, fresh from the lock file
execSync('npm ci --omit=dev --no-audit --no-fund', { cwd: STAGE, stdio: 'inherit' });

// Optional: Valve's OpenVR bindings for Python, if they are installed here (see README)
if (fs.existsSync(path.join(ROOT, 'py'))) fs.cpSync(path.join(ROOT, 'py'), path.join(STAGE, 'py'), { recursive: true });

// Zip it with Windows' own tar (it writes .zip files)
const tar = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe');
execFileSync(tar, ['-a', '-c', '-f', ZIP, 'XR Video Player'], { cwd: DIST, stdio: 'inherit' });
console.log(`\nBuilt ${ZIP} (${(fs.statSync(ZIP).size / 1048576).toFixed(1)} MB), Node ${process.version}, ${files.length} project files`);

// The extension for the Chrome Web Store: the same files, without the "key" (the store gives it its own ID).
const STORE = path.join(DIST, 'store-extension');
fs.cpSync(path.join(ROOT, 'extension'), STORE, { recursive: true });
const manifest = JSON.parse(fs.readFileSync(path.join(STORE, 'manifest.json'), 'utf8'));
delete manifest.key;
fs.writeFileSync(path.join(STORE, 'manifest.json'), JSON.stringify(manifest, null, 2));
const STORE_ZIP = path.join(DIST, `XR-Video-Player-extension-${manifest.version}-chrome-web-store.zip`);
execFileSync(tar, ['-a', '-c', '-f', STORE_ZIP, ...fs.readdirSync(STORE)], { cwd: STORE, stdio: 'inherit' });
console.log(`Built ${STORE_ZIP} (upload this one to the Chrome Web Store)`);
