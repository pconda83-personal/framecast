// Single instance and the local ports.
// The running app listens on 127.0.0.1 with a random port and a secret token kept in
// %LOCALAPPDATA%\Framecast\instance.json (Framecast-Beta for the Beta). A second launch hands its link over and quits;
// starting the Beta closes the normal app if it is open, and the other way round (one Framecast at a time).
// The Chrome extension talks to the app on a fixed port (EXT_PORT), from our extension only.
const fs = require('fs');
const path = require('path');
const http = require('http');
const crypto = require('crypto');
const { CHANNEL, DATA, INSTANCE, ROOT } = require('./paths');
const { CHANNELS } = require('./channel');
const { log } = require('./log');
const { cleanRequest } = require('./requests');

// Asks the app described by info ({ port, token, pid } from an instance.json) to open request.
// Resolves its answer: 200 took it, 409 it is another copy and closes, 0 not running.
function post(info, request, more = {}) {
  const body = JSON.stringify({ token: info.token, request, from: ROOT, ...more });
  return new Promise(resolve => {
    const req = http.request(
      {
        host: '127.0.0.1',
        port: info.port,
        path: '/open',
        method: 'POST',
        timeout: 3000,
        headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) },
      },
      res => {
        res.resume();
        resolve(res.statusCode);
      },
    );
    req.on('error', () => resolve(0));
    req.on('timeout', () => {
      req.destroy();
      resolve(0);
    });
    req.end(body);
  });
}
const readJSONFile = file => {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
};

// Second launch: give the request to the app that's already running. Resolves true if it took it.
// If the running app is another copy (another folder, say an older version), it closes instead
// and this launch waits for it to go, then resolves false so it starts as the app itself.
// onlyQuiet: only takes the place of one without a window.
async function handOver(request, { onlyQuiet = false } = {}) {
  const info = readJSONFile(INSTANCE);
  if (!info || (onlyQuiet && !info.quiet)) return false;
  // Framecast without a window (app/background.js): it takes a cast from your Chrome; for the rest the window opens instead of it.
  if (info.quiet && !(request && request.kind === 'casthere')) {
    if ((await post(info, null, { replace: true })) === 409) await gone(info.pid);
    return false;
  }
  const answer = await post(info, request);
  if (answer === 409) {
    log('another copy of Framecast was open: it closes so this one takes over');
    await gone(info.pid);
    return false;
  }
  return answer === 200;
}

// Only one Framecast at a time: the Beta and the normal app can be installed side by side, but two
// open at once both drive Chrome into SteamVR and fight over the headset. So the one just started
// asks the other to close (it is another folder, so it answers 409 and closes) and waits for it.
async function closeOtherChannels() {
  for (const other of Object.values(CHANNELS)) {
    if (other.id === CHANNEL.id) continue;
    const info = readJSONFile(path.join(process.env.LOCALAPPDATA || ROOT, other.data, 'instance.json'));
    if (info && (await post(info, null)) === 409) {
      log(other.name, 'was open: it closes so only one Framecast runs');
      await gone(info.pid);
    }
  }
}

// Is a Framecast open: 'window', 'quiet' (app/background.js) or ''? Any channel's; asks it nothing that opens anything.
async function whatIsOpen() {
  let found = '';
  for (const c of Object.values(CHANNELS)) {
    const file = c.id === CHANNEL.id ? INSTANCE : path.join(process.env.LOCALAPPDATA || ROOT, c.data, 'instance.json');
    const info = readJSONFile(file);
    if (!info || (await post({ ...info, token: '' }, null)) !== 403) continue; // refused: it's there
    if (!info.quiet) return 'window';
    found = 'quiet';
  }
  return found;
}

// Waits (up to 15 s) until the process with this id has ended.
async function gone(pid) {
  for (let i = 0; i < 75; i++) {
    try {
      process.kill(pid, 0);
    } catch {
      return;
    } // throws once there is no such process
    await new Promise(r => setTimeout(r, 200));
  }
}

// The same app folder? (Windows paths ignore case.)
const sameFolder = (a, b) => path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase();

// The JSON object a request carries: {} when it isn't one. Anything far bigger than ours is cut off.
function readJSON(req, then) {
  let data = '';
  req.on('data', c => {
    data += c;
    if (data.length > 1e5) req.destroy();
  });
  req.on('end', () => {
    let msg = null;
    try {
      msg = JSON.parse(data);
    } catch {}
    then(msg && typeof msg === 'object' ? msg : {});
  });
}

// Running app: accept requests from later launches (token) and from the extension. onOpen(request).
// onReplace(): a launch from another copy of the app: close, so the one just started takes over.
function listen(onOpen, onReplace = () => {}, onAction = async () => null, { quiet = false } = {}) {
  const token = crypto.randomBytes(24).toString('hex');
  const server = http.createServer((req, res) => {
    if (req.method !== 'POST' || req.url !== '/open') {
      res.writeHead(404);
      return res.end();
    }
    readJSON(req, msg => {
      if (msg.token !== token) {
        res.writeHead(403);
        return res.end();
      }
      if (msg.replace || (msg.from && !sameFolder(msg.from, ROOT))) {
        if (!msg.replace) log('Framecast started from another folder:', msg.from, '- closing so it takes over');
        res.writeHead(409);
        res.end('closing');
        return onReplace();
      }
      res.writeHead(200);
      res.end('ok');
      onOpen(cleanRequest(msg.request));
    });
  });
  server.listen(0, '127.0.0.1', () => {
    fs.mkdirSync(DATA, { recursive: true });
    fs.writeFileSync(INSTANCE, JSON.stringify({ port: server.address().port, token, pid: process.pid, quiet }));
  });
  server.extension = listenForExtension(onOpen, onAction); // the extension's port, so tests can close it too
  return server;
}

// When the app closes: remove instance.json if it's ours.
function forgetInstance() {
  try {
    if (JSON.parse(fs.readFileSync(INSTANCE, 'utf8')).pid === process.pid) fs.unlinkSync(INSTANCE);
  } catch {}
}

// The Chrome extension talks to the open app here (a fixed port on this PC only).
// Only requests from our own extension are accepted (its IDs: setup.js). Web pages and other
// extensions can't fake that Origin, so they can't make the app open pages.
const EXT_PORT = CHANNEL.port; // 47810; the Beta 47811
// The version of the messages between the app and the extension: must match extension/background.js
// PROTOCOL. The extension asks /ping before casting and says which one needs an update.
const PROTOCOL = 1;
const VERSION = require('../package.json').version;
// The extension that came with this app (its folder's copy): a Cast here player older than it is told
// to reload it (extension/background.js ready).
let extensionVersion; // read once
function bundledExtension() {
  if (extensionVersion === undefined) {
    try {
      extensionVersion = JSON.parse(fs.readFileSync(path.join(ROOT, 'extension', 'manifest.json'), 'utf8')).version;
    } catch {
      extensionVersion = null;
    }
  }
  return extensionVersion;
}
const ALLOWED_ORIGINS = new Set(
  require('./setup.js')
    .allowedIds()
    .map(id => 'chrome-extension://' + id),
);
// Which of our extensions last talked to the app (normal or Web Store copy), so the app can open its
// pages (back.html). Kept in DATA/extension.json so it survives a restart; the native helper
// (app/native-host.js) saves it too when the extension starts a closed app.
const EXT_FILE = path.join(DATA, 'extension.json');
let lastExtension = null,
  lastVersion = ''; // the one your Chrome runs, which /ping says: after an update it may still be the old one
function rememberExtension(origin, version = lastVersion) {
  if (!ALLOWED_ORIGINS.has(origin) || (origin === lastExtension && version === lastVersion)) return;
  if (origin !== lastExtension) log('pages go back to extension', origin.replace('chrome-extension://', ''));
  lastExtension = origin;
  lastVersion = version;
  try {
    fs.mkdirSync(DATA, { recursive: true });
    fs.writeFileSync(EXT_FILE, JSON.stringify({ origin, version }));
  } catch (e) {
    log('could not save which extension:', e.message);
  }
}
function extensionOrigin() {
  if (!lastExtension)
    try {
      lastExtension = JSON.parse(fs.readFileSync(EXT_FILE, 'utf8')).origin;
    } catch {}
  return ALLOWED_ORIGINS.has(lastExtension) ? lastExtension : null;
}
// { origin, version } of the extension your Chrome runs, as far as the app knows (app/reload-extension.js).
const runningExtension = () => readJSONFile(EXT_FILE) || {};
// Cast here (the player in a tab of your Computer Browser) asks the app through the extension. Any
// script on that website could send these too, so only this short list is answered: nothing that
// changes your library, likes or private marks, and nothing that opens anything.
const CAST_HERE_ACTIONS = new Set([
  'controllermodel',
  'font',
  'settings',
  'startsteamvr',
  'hidedash',
  'vrstarting',
  'vrstarted',
  'vrcheck',
  'vrfirst',
  'vrheld',
  'vrended',
  'log',
  'framecast',
  'saved',
  'fav',
  'like',
  'isadult',
  'markadultvideo',
  'detected',
  'home',
  'bigscreen',
  'problem',
  'restartbrowser',
  'reconnectvr',
  'vrstatus',
  'stalechrome', // the panel's switches; the extension fixes their page to the tab's own
  'buttons',
  'roomcolour', // passthrough without restarting VR: one SteamVR setting for Chrome (app/room-colour.js)
  'buttonpresses', // the Frame's X, Y, D-pad and bumpers (app/buttons.js), read only while VR is on
  'skipadhere', // YouTube's own Skip button, and only that one (app/windows.js pressSkipAd)
  'presscast', // Framecast's own Cast in VR button, once, for a YouTube video you just picked in Framecast
  'backtotab',
]); // Leave VR → Computer Browser: the desktop in the headset
function listenForExtension(onOpen, onAction = async () => null) {
  const server = http.createServer((req, res) => {
    const origin = String(req.headers.origin || '');
    if (!ALLOWED_ORIGINS.has(origin)) {
      res.writeHead(403);
      return res.end();
    }
    rememberExtension(origin);
    const cors = { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Headers': 'Content-Type' };
    if (req.method === 'OPTIONS') {
      res.writeHead(204, cors);
      return res.end();
    }
    if ((req.method === 'POST' || req.method === 'GET') && req.url === '/ping') {
      // the extension POSTs its version: Chrome leaves Origin out of its GETs
      readJSON(req, ({ version }) => {
        if (/^[\d.]{1,20}$/.test(version)) rememberExtension(origin, version);
      });
      res.writeHead(200, { ...cors, 'Content-Type': 'application/json' });
      const latest = require('./updates').known(); // a newer app on GitHub: the card shows it
      return res.end(
        JSON.stringify({
          app: 'framecast',
          version: VERSION,
          protocol: PROTOCOL,
          extension: bundledExtension(),
          update: latest ? { version: latest.version, url: latest.url } : null,
        }),
      );
    }
    if (req.method === 'POST' && req.url === '/action') return castHereAction(req, res, cors, onAction);
    if (req.method !== 'POST' || req.url !== '/open') {
      res.writeHead(404, cors);
      return res.end();
    }
    readJSON(req, raw => {
      const msg = cleanRequest(raw);
      if (raw.protocol !== PROTOCOL)
        log(
          'extension and app versions differ: extension',
          raw.protocol || 'old',
          'app',
          PROTOCOL,
          '(update the older one)',
        );
      if (!msg) {
        res.writeHead(400, cors);
        return res.end('bad request');
      }
      res.writeHead(200, cors);
      res.end('ok');
      log(
        'from extension:',
        msg.kind,
        msg.url,
        msg.ref ? '#' + msg.ref : '',
        msg.mode ? 'as ' + msg.mode : '',
        msg.tune ? '(to adjust)' : '',
      );
      onOpen(msg);
    });
  });
  // Another program on this port: the extension then reaches the app through its helper (slower, still works).
  server.on('error', e =>
    log(
      'extension port',
      EXT_PORT,
      'unavailable (another program uses it?):',
      e.message,
      '- the extension will use its helper instead',
    ),
  );
  server.listen(EXT_PORT, '127.0.0.1');
  return server;
}

// POST /action { action, arg }: answered as JSON { result } if the action is on the list, else 403.
function castHereAction(req, res, cors, onAction) {
  readJSON(req, async msg => {
    const action = String(msg.action || '');
    if (!CAST_HERE_ACTIONS.has(action)) {
      log('cast here: refused', action.slice(0, 30));
      res.writeHead(403, cors);
      return res.end();
    }
    let result = null;
    try {
      if (action === 'log') log('[cast here]', String(msg.arg || '').slice(0, 500));
      else if (action === 'settings') {
        const s = (await onAction('settings')) || {};
        result = { minclip: s.minclip, straight: s.straight, countdown: s.countdown, skipads: s.skipads };
      } // only what the player reads
      else result = await onAction(action, msg.arg);
    } catch (e) {
      log('cast here:', action, 'failed:', e.message);
    }
    res.writeHead(200, { ...cors, 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ result: result === undefined ? null : result }));
  });
}

module.exports = {
  CAST_HERE_ACTIONS,
  castHereAction,
  handOver,
  whatIsOpen,
  closeOtherChannels,
  listen,
  extensionOrigin,
  runningExtension,
  rememberExtension,
  forgetInstance,
  EXT_PORT,
  PROTOCOL,
};
