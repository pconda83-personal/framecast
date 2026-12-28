// First-run setup, done by the app itself (no installer, no admin rights; your Windows account only):
//  - the helper that lets the Chrome extension start the app (Chrome "native messaging")
//  - the framecast:// link (and the old xrplayer:// one, so an old extension can still start it)
//  - Start Menu and Desktop shortcuts
//  - an entry in Windows Settings > Apps > Installed apps, to remove it again (uninstall.ps1)
// It runs again only when the app's folder, its version or Node.js changes (e.g. the folder was moved).
// Also usable on its own:  node app/setup.js
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFileSync } = require('child_process');
const { CHANNEL } = require('./channel'); // the normal app or the Beta: names below differ
// Release ZIPs start from "Framecast.exe" (Node built in: app/starter.js); a copy run from source
// starts from "Framecast.vbs" with the Node.js on this PC.
const EXE = require('node:sea').isSea() ? process.execPath : null;

const DIR = path.join(__dirname, '..'); // the app folder (launcher, VBS, package.json)
const APP = __dirname; // app/: the helper, icon, uninstaller
const DATA = path.join(process.env.LOCALAPPDATA || DIR, CHANNEL.data);
const STAMP = path.join(DATA, 'setup.json');
// The helper and link under the new name and the old one (XR Video Player), so an old extension can
// still start the new app. The old names can go a few versions after 1.1 (docs/history/RENAME.md).
const HOSTS = [CHANNEL.host, CHANNEL.old.host];
const SCHEMES = [CHANNEL.scheme, CHANNEL.old.scheme];
const APPS_KEY = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\' + CHANNEL.appsKey;

const readJSON = (...file) => JSON.parse(fs.readFileSync(path.join(DIR, ...file), 'utf8'));

// The extension's ID comes from the public key in its manifest, so it's the same on every PC.
function extensionId() {
  const manifest = readJSON('extension', 'manifest.json');
  return crypto
    .createHash('sha256')
    .update(Buffer.from(manifest.key, 'base64'))
    .digest('hex')
    .slice(0, 32)
    .replace(/./g, h => String.fromCharCode(97 + parseInt(h, 16)));
}

// Plus the extension's ID on the Chrome Web Store (the store gives it its own): app/channel.js.
const allowedIds = () => [extensionId(), ...CHANNEL.storeIds];

const reg = (...args) => execFileSync('reg', ['add', ...args, '/f'], { windowsHide: true, stdio: 'ignore' });
const ps = script =>
  execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', script], {
    windowsHide: true,
    stdio: 'ignore',
    timeout: 30000,
  });
const q = s => `'${String(s).replace(/'/g, "''")}'`; // a PowerShell string

// The extension's version that an update replaced in this same folder, or '': Chrome still runs that one
// (app/reload-extension.js). stamp: what setup wrote last time.
const replacedExtension = (stamp, extension) =>
  stamp?.dir === DIR && stamp.extension !== extension ? stamp.extension || '' : '';

function setup({ force = false } = {}) {
  let stamp = null;
  try {
    stamp = JSON.parse(fs.readFileSync(STAMP, 'utf8'));
  } catch {}
  const node = process.execPath;
  const version = readJSON('package.json').version;
  if (
    !force &&
    stamp &&
    stamp.dir === DIR &&
    stamp.version === version &&
    stamp.channel === CHANNEL.id &&
    stamp.node === node &&
    String(stamp.ids) === String(allowedIds()) &&
    fs.existsSync(path.join(APP, 'native-host.bat'))
  ) {
    return { firstRun: false, changed: false, oldExtension: '' };
  }
  const firstRun = !stamp;
  const extension = readJSON('extension', 'manifest.json').version;
  const wscript = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'wscript.exe');
  const vbs = path.join(DIR, 'Framecast.vbs');
  const icon = path.join(APP, 'framecast.ico');

  // What starts the app: the exe, or (from source) Windows Script Host running the VBS
  const target = EXE || wscript,
    targetArgs = EXE ? '' : `"${vbs}"`;

  // Files that hold this PC's paths
  if (!EXE) fs.writeFileSync(path.join(DIR, 'node-path.txt'), node); // read by Framecast.vbs
  // (before 1.5 these two were in the app folder itself: remove the old copies)
  for (const f of ['native-host.bat', 'com.xrvideoplayer.launcher.json'])
    try {
      fs.unlinkSync(path.join(DIR, f));
    } catch {}
  const bat = path.join(APP, 'native-host.bat');
  fs.writeFileSync(
    bat,
    EXE ? `@echo off\r\n"${EXE}" --native-host %*\r\n` : `@echo off\r\n"${node}" "%~dp0native-host.js" %*\r\n`,
  );
  // Registry (current user only): the helper for Chrome, then the links
  for (const host of HOSTS) {
    const hostJson = path.join(APP, host + '.json');
    fs.writeFileSync(
      hostJson,
      JSON.stringify(
        {
          name: host,
          description: 'Starts ' + CHANNEL.name,
          path: bat,
          type: 'stdio',
          allowed_origins: allowedIds().map(id => `chrome-extension://${id}/`),
        },
        null,
        2,
      ),
    );
    reg(`HKCU\\Software\\Google\\Chrome\\NativeMessagingHosts\\${host}`, '/ve', '/t', 'REG_SZ', '/d', hostJson);
  }
  for (const scheme of SCHEMES) {
    const key = 'HKCU\\Software\\Classes\\' + scheme;
    reg(key, '/ve', '/t', 'REG_SZ', '/d', 'URL:' + CHANNEL.name);
    reg(key, '/v', 'URL Protocol', '/t', 'REG_SZ', '/d', '');
    reg(key + '\\DefaultIcon', '/ve', '/t', 'REG_SZ', '/d', icon + ',0');
    reg(
      key + '\\shell\\open\\command',
      '/ve',
      '/t',
      'REG_SZ',
      '/d',
      `"${target}" ${targetArgs ? targetArgs + ' ' : ''}"%1"`,
    );
  }
  const uninstall = `powershell.exe -NoProfile -ExecutionPolicy Bypass -File "${path.join(APP, 'uninstall.ps1')}"`;
  reg(APPS_KEY, '/v', 'DisplayName', '/t', 'REG_SZ', '/d', CHANNEL.name);
  reg(APPS_KEY, '/v', 'DisplayVersion', '/t', 'REG_SZ', '/d', version);
  reg(APPS_KEY, '/v', 'DisplayIcon', '/t', 'REG_SZ', '/d', EXE || icon);
  reg(APPS_KEY, '/v', 'InstallLocation', '/t', 'REG_SZ', '/d', DIR);
  reg(APPS_KEY, '/v', 'UninstallString', '/t', 'REG_SZ', '/d', uninstall);
  reg(APPS_KEY, '/v', 'NoModify', '/t', 'REG_DWORD', '/d', '1');
  reg(APPS_KEY, '/v', 'NoRepair', '/t', 'REG_DWORD', '/d', '1');

  // Files downloaded in a ZIP are marked "from the internet"; unmark ours so Windows doesn't ask
  // about them every time the extension starts the app. Then the shortcuts (Desktop: made on the first
  // run only, so it doesn't come back if you delete it; if it's there, it now points at this folder,
  // e.g. after unzipping a new version).
  try {
    ps(`Get-ChildItem -LiteralPath ${q(DIR)} -Recurse -File | Unblock-File -ErrorAction SilentlyContinue
$sh = New-Object -ComObject WScript.Shell
function Add-Link($file) { $l = $sh.CreateShortcut($file); $l.TargetPath = ${q(target)}; $l.Arguments = ${q(targetArgs)}
  $l.WorkingDirectory = ${q(DIR)}; $l.IconLocation = ${q(icon + ',0')}; $l.Description = 'Watch web videos in VR'; $l.Save() }
Add-Link (Join-Path ([Environment]::GetFolderPath('Programs')) ${q(CHANNEL.name + '.lnk')})
$desk = Join-Path ([Environment]::GetFolderPath('Desktop')) ${q(CHANNEL.name + '.lnk')}
${firstRun ? 'Add-Link $desk' : 'if (Test-Path -LiteralPath $desk) { Add-Link $desk }'}`);
  } catch {}

  fs.mkdirSync(DATA, { recursive: true });
  fs.writeFileSync(
    STAMP,
    JSON.stringify(
      { dir: DIR, channel: CHANNEL.id, node, ids: allowedIds(), version, extension, at: new Date().toISOString() },
      null,
      2,
    ),
  );
  return { firstRun, changed: true, oldExtension: replacedExtension(stamp, extension) };
}

module.exports = { setup, replacedExtension, extensionId, allowedIds };
if (require.main === module) console.log(JSON.stringify(setup({ force: true })), 'extension', extensionId());
