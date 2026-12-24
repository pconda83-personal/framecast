// app/buttons.js: the Steam Frame buttons Chrome doesn't pass to web pages (X, Y, bumpers, D-pad),
// read from SteamVR by app/vr-input/buttons.ps1 while VR is on, and sent to the VR page as actions
// ('like', 'rotateleft', ...: app/vr-input/actions.json). The page calls start(page) when VR starts and
// stop() when it ends; Cast here collects them with take(). Users can rebind them in SteamVR →
// Controller Bindings → Framecast.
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

let helper = null; // the running buttons.ps1, or null

// Cast here (VR in your own Chrome) has no page the app can reach, so presses wait here until that
// player collects them with take() (it asks again as soon as it has them, through the extension).
const MAX_WAITING = 50; // nobody collecting: keep only the latest
let waiting = []; // [action, down] not yet collected
let collector = null; // take()'s answer, while it waits for a press

// Start reading buttons for this page (the one showing VR). Each line from the helper becomes
// window.__xrvp.onButton(action, down) on the page; page null (Cast here): it waits for take().
// script, dll: other ones, for tests.
function start(
  page,
  { script = path.join(HERE, 'buttons.ps1'), dll = path.join(steamVRRoot(), 'bin', 'win64', 'openvr_api.dll') } = {},
) {
  stop();
  const child = spawn(
    'powershell.exe',
    [
      '-NoProfile',
      '-NonInteractive',
      '-ExecutionPolicy',
      'Bypass',
      '-File',
      script,
      '-Dll',
      dll,
      '-AppManifest',
      APP_MANIFEST,
      '-ActionManifest',
      ACTIONS,
      '-ParentPid',
      String(process.pid),
    ],
    { windowsHide: true },
  );
  helper = child;
  readline.createInterface({ input: child.stdout }).on('line', line => {
    const [what, action] = line.split(' ');
    if (what === 'down' || what === 'up') {
      if (what === 'down') log('button:', action);
      if (page)
        page
          .evaluate(
            (a, d) => window.__xrvp && window.__xrvp.onButton && window.__xrvp.onButton(a, d),
            action,
            what === 'down',
          )
          .catch(() => {});
      else {
        waiting = [...waiting, [action, what === 'down']].slice(-MAX_WAITING);
        hand();
      }
    } else log('buttons:', line); // ready, app key, errors
  });
  child.stderr.on('data', d => log('buttons: error', String(d).trim().slice(0, 300)));
  child.on('exit', code => {
    if (helper === child) helper = null;
    log('buttons: stopped', code === null ? '' : `(${code})`);
  });
  return child;
}

function stop() {
  if (helper) {
    helper.kill();
    helper = null;
  }
  waiting = [];
  if (collector) collector([]);
  return 'ok';
}

// Cast here: the presses since last time ([[action, down], ...]). None yet: waits for one, up to
// waitMs (an empty list then). A newer take() answers the older one with an empty list.
function take(waitMs = 10000) {
  if (collector) collector([]);
  return new Promise(resolve => {
    const timer = setTimeout(() => hand(true), waitMs);
    collector = list => {
      clearTimeout(timer);
      collector = null;
      resolve(list);
    };
    if (waiting.length) hand();
  });
}
// Gives the waiting presses to take(); evenEmpty: answer it even with none (its wait is over).
function hand(evenEmpty = false) {
  if (!collector || (!waiting.length && !evenEmpty)) return;
  const list = waiting;
  waiting = [];
  collector(list);
}

module.exports = { start, stop, take };
