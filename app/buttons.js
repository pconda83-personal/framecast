// app/buttons.js: the Steam Frame buttons Chrome doesn't pass to web pages (X, Y, Menu, View, D-pad),
// read from SteamVR by app/vr-input/buttons.ps1 while VR is on, and sent to the VR page as actions
// ('like', 'rotateleft', ...: app/vr-input/actions.json). The page calls start(page) when VR starts and
// stop() when it ends. Users can rebind them in SteamVR → Controller Bindings → Framecast.
const path = require('path');
const readline = require('readline');
const { spawn } = require('child_process');
const { log } = require('./log');
const { steamVRRoot } = require('./controller-models');

const HERE = path.join(__dirname, 'vr-input');
const ACTIONS = path.join(HERE, 'actions.json');

// SteamVR's description of the app "Framecast" (paths relative to it), so its Controller Bindings
// screen lists Framecast. It sits in the app folder: SteamVR couldn't read it from AppData\Local.
const APP_MANIFEST = path.join(HERE, 'framecast.vrmanifest');

let helper = null;   // the running buttons.ps1, or null

// Start reading buttons for this page (the one showing VR). Each line from the helper becomes
// window.__xrvp.onButton(action, down) on the page. script, dll: other ones, for tests.
function start(page, { script = path.join(HERE, 'buttons.ps1'), dll = path.join(steamVRRoot(), 'bin', 'win64', 'openvr_api.dll') } = {}) {
  stop();
  const child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', script,
    '-Dll', dll, '-AppManifest', APP_MANIFEST, '-ActionManifest', ACTIONS, '-ParentPid', String(process.pid)], { windowsHide: true });
  helper = child;
  readline.createInterface({ input: child.stdout }).on('line', line => {
    const [what, action] = line.split(' ');
    if (what === 'down' || what === 'up') {
      if (what === 'down') log('button:', action);
      page.evaluate((a, d) => window.__xrvp && window.__xrvp.onButton && window.__xrvp.onButton(a, d), action, what === 'down').catch(() => {});
    } else log('buttons:', line);   // ready, app key, errors
  });
  child.stderr.on('data', d => log('buttons: error', String(d).trim().slice(0, 300)));
  child.on('exit', code => { if (helper === child) helper = null; log('buttons: stopped', code === null ? '' : `(${code})`); });
  return child;
}

function stop() {
  if (helper) { helper.kill(); helper = null; }
  return 'ok';
}

module.exports = { start, stop };
