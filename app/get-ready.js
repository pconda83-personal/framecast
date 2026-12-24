// Gets VR ready before you press anything, while the app is open: you turn on the headset, and by the time
// you press the Framecast button one press is enough. (Chrome starts VR only within about 5 seconds of your
// press, and starting SteamVR takes longer than that.)
//  - The headset connects to this PC (Steam's log says so): SteamVR is started, once per connection. If you
//    close SteamVR it stays closed until the headset connects again.
//  - SteamVR sees the headset: your Chrome, if it was open before SteamVR, is reconnected to it
//    (app/windows.js reconnectOwnChromeVR), once each time SteamVR starts.
const fs = require('fs');
const path = require('path');
const { log } = require('./log');
const steamvr = require('./steamvr');
const steamvrLog = require('./steamvr-log');
const windows = require('./windows');

const EVERY_MS = 3000;

// Is the headset connected to this PC, by Steam's own log? Its wireless adapter writes a line each time a
// Steam Frame connects or leaves. The end is read first, then all of it. A crash can leave
// "connected" as the last word; then SteamVR starts, after Steam (startSteamVR), and waits for the headset.
const headsetLink = file => (linkIn(file, 256 * 1024) || linkIn(file, 32 * 1024 * 1024)) === 'Connect';
function linkIn(file, most) {
  let text = '';
  try {
    const size = fs.statSync(file).size,
      length = Math.min(size, most);
    const fd = fs.openSync(file, 'r'),
      buf = Buffer.alloc(length);
    fs.readSync(fd, buf, 0, length, size - length);
    fs.closeSync(fd);
    text = buf.toString('utf8');
  } catch {
    return '';
  }
  const last = [...text.matchAll(/^\[[^\]]+\] (Connect|Disconnect) event: frame_/gm)].at(-1);
  return last ? last[1] : '';
}

// One look, called every few seconds. The parts are options so tests can use a pretend PC.
// onlyLinked: with no headset connected it doesn't even look for SteamVR (all day in the background).
function makeGetReady({ link, running, state, start, reconnect, onlyLinked = false }) {
  let wasLinked = false,
    reconnected = false;
  return async () => {
    const linked = link();
    if (onlyLinked && !linked) {
      wasLinked = reconnected = false;
      return;
    }
    const up = await running();
    if (linked && !wasLinked && !up) {
      log('the headset connected: starting SteamVR');
      await start();
    }
    wasLinked = linked;
    if (!up) {
      reconnected = false;
      return;
    }
    if (reconnected || state() !== 'on') return;
    reconnected = true;
    log('SteamVR sees the headset; your Chrome:', await reconnect());
  };
}

// Reads the log again only when Steam has written to it.
function whenChanged(file, read) {
  let seen = '',
    last = false;
  return () => {
    let now = '';
    try {
      const s = fs.statSync(file);
      now = s.size + ' ' + s.mtimeMs;
    } catch {}
    if (now !== seen) {
      seen = now;
      last = read(file);
    }
    return last;
  };
}

// Runs it until the app closes. Never two looks at once. quiet: from app/background.js.
function watch({ quiet = false } = {}) {
  const server = steamvrLog.findServerLog(steamvr.findVrcmd());
  if (!server) return log('getting VR ready by itself: off (no SteamVR log found)');
  const steamFile = path.join(path.dirname(server), 'remote_connections.txt');
  const tick = makeGetReady({
    onlyLinked: quiet,
    link: whenChanged(steamFile, headsetLink),
    running: steamvr.steamVRRunning,
    state: () => steamvrLog.headsetState(server),
    start: () => steamvr.startSteamVR(),
    reconnect: () => windows.reconnectOwnChromeVR({ onlyOlder: true }),
  });
  let busy = false;
  const timer = setInterval(async () => {
    if (busy) return;
    busy = true;
    try {
      await tick();
    } catch (e) {
      log('getting VR ready failed:', e.message);
    }
    busy = false;
  }, EVERY_MS);
  timer.unref();
  log('getting VR ready by itself: on (it watches for the headset)');
}

module.exports = { headsetLink, makeGetReady, whenChanged, watch };
