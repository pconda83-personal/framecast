// Framecast without a window: for casting from your own Chrome while Framecast is closed.
// It's the same app minus its browser. It answers the extension (app/instance.js), gets VR ready when the
// headset connects (app/get-ready.js), and does the casting buttons. Your Chrome is then the only browser
// near SteamVR, so the two can't take each other's picture (app/one-browser.js).
// Started with Windows (app/autostart.js), when Framecast's window closes, or by the extension's button.
// Opening Framecast replaces it: there is only ever one Framecast.
const { spawn } = require('child_process');
const path = require('path');
const { log, forRequest } = require('./log');
const { CHANNEL } = require('./channel');
const { linkFromMessage } = require('./requests');

const IDLE_MS = 15 * 60 * 1000; // with the setting off: how long it stays after the last cast

// Starts this same app again with these arguments, on its own.
function startApp(args) {
  const all = require('node:sea').isSea() ? args : [path.join(__dirname, '..', 'launcher.js'), ...args];
  spawn(process.execPath, all, {
    detached: true,
    stdio: 'ignore',
    windowsHide: true,
    cwd: path.join(__dirname, '..'),
  }).unref();
}

// The window closed: stay ready without it, unless you turned that off, or another copy takes over.
let replaced = false;
const willBeReplaced = () => {
  replaced = true;
};
function afterClose({ start = startApp, on = require('./library').settings().background } = {}) {
  if (replaced || !on || process.env.XRVP_TEST) return false;
  start(['--quiet', '--after=' + process.pid]);
  return true;
}

// wanted: the cast that started it, or null. Runs until another Framecast takes over.
function run(wanted, exe) {
  const { makeAppAction } = require('./actions');
  const { listen, forgetInstance } = require('./instance');
  const { startSteamVR } = require('./steamvr');
  const library = require('./library');
  let lastUsed = Date.now(),
    counting = false;

  // Anything that needs Framecast's window opens it; it then replaces this one.
  const openWindow = req => {
    log('opening the Framecast window:', req.kind);
    startApp(['--trusted', linkFromMessage(req, CHANNEL.scheme)]);
  };
  const appAction = makeAppAction({
    browser: { pages: async () => [], close: async () => {} },
    exe,
    goHome: async () => openWindow({ kind: 'home' }),
    openPage: async (url, extra = {}) => openWindow({ kind: 'page', url, ...extra }),
  });
  const cast = req => {
    lastUsed = Date.now();
    forRequest(req.ref);
    log('cast here: playing in the Computer Browser on', new URL(req.url).hostname, '- Framecast has no window open');
    // The daily note (app/usage.js) only once you cast: starting with Windows isn't using Framecast.
    if (!counting && !process.env.XRVP_TEST) require('./usage').start();
    counting = true;
    if (process.env.XRVP_TEST) return;
    startSteamVR()
      .then(s => log('SteamVR:', s))
      .catch(e => log('SteamVR start failed:', e.message));
  };
  const quit = why => {
    log('background: closing,', why);
    require('./buttons').stop();
    forgetInstance();
    process.exit(0);
  };

  listen(
    req => {
      if (req && req.kind === 'casthere') cast(req);
      else openWindow(req || { kind: 'home' });
    },
    () => quit('Framecast was opened'),
    (action, arg) => {
      lastUsed = Date.now();
      return appAction(action, arg, null);
    },
    { quiet: true },
  );
  if (!process.env.XRVP_TEST) require('./get-ready').watch({ quiet: true });
  if (wanted) cast(wanted);
  // Turned off in Settings: it stays only as long as you're casting.
  setInterval(() => {
    if (!library.settings().background && Date.now() - lastUsed > IDLE_MS) quit('not used, and turned off in Settings');
  }, 60000).unref();
  log('background: ready, without a window');
}

module.exports = { run, startApp, afterClose, willBeReplaced };
