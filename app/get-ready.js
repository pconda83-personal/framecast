// Gets VR ready before you press anything, while the app is open: you turn on the headset, and by the time
// you press the Framecast button one press is enough. (Chrome starts VR only within about 5 seconds of your
// press, and starting SteamVR takes longer than that.)
//  - You open Framecast: SteamVR is started right away.
//  - The headset connects to this PC (Steam's log says so): SteamVR is started, once per connection. If you
//    close SteamVR it stays closed until the headset connects again.
//  - The headset is connected to this PC and SteamVR is on, but doesn't find it: SteamVR is started again, once per
//    connection. It normally finds it within 2 seconds; on 2026-12-24 it still hadn't after 48, until a restart.
//  - SteamVR sees the headset: your Chrome, if it was open before SteamVR, is reconnected to it
//    (app/windows.js reconnectOwnChromeVR), once each time SteamVR starts.
const fs = require('fs');
const path = require('path');
const { log } = require('./log');
const steamvr = require('./steamvr');
const steamvrLog = require('./steamvr-log');
const windows = require('./windows');

const EVERY_MS = 3000;
const STUCK_MS = 20000;

// Is the headset connected to this PC, by Steam's own log? Its wireless adapter writes a line each time a
// Steam Frame connects or leaves. The end is read first, then all of it. A crash can leave
// "connected" as the last word; then SteamVR starts, after Steam (startSteamVR), and waits for the headset.
const headsetLink = file => (linkIn(file, 256 * 1024) || linkIn(file, 32 * 1024 * 1024)) === 'Connect';
function linkIn(file, most) {
  const text = steamvrLog.endOf(file, most);
  const last = [...text.matchAll(/^\[[^\]]+\] (Connect|Disconnect) event: frame_/gm)].at(-1);
  return last ? last[1] : '';
}

// One look, called every few seconds. The parts are options so tests can use a pretend PC.
// opened: you opened Framecast, so SteamVR starts at the first look, headset or not.
// onlyLinked: with no headset connected it doesn't even look for SteamVR (all day in the background).
function makeGetReady({
  link,
  running,
  state,
  start,
  reconnect,
  onlyLinked = false,
  opened = false,
  neverConnected = () => false,
  restart = async () => {},
  now = Date.now,
}) {
  let wasLinked = false,
    reconnected = false,
    first = true;
  let waitingSince = 0; // the headset just connected and SteamVR is on: since when it hasn't found it (0: not waiting)
  return async () => {
    const linked = link();
    if (onlyLinked && !linked) {
      wasLinked = reconnected = first = false;
      waitingSince = 0;
      return;
    }
    const up = await running();
    if (!up && ((first && opened) || (linked && !wasLinked))) {
      log(first && opened ? 'Framecast was opened: starting SteamVR' : 'the headset connected: starting SteamVR');
      await start();
    }
    // Only a connection seen to happen counts: after a crash, or asleep, Steam's log can say "connected" for hours.
    if (linked && !wasLinked && !first) waitingSince = now();
    if (!linked) waitingSince = 0;
    first = false;
    wasLinked = linked;
    if (!up) {
      if (waitingSince) waitingSince = now(); // SteamVR is starting (or you closed it): count from when it's on
      reconnected = false;
      return;
    }
    const seen = state();
    if (seen === 'on') waitingSince = 0;
    if (waitingSince && seen === 'off' && now() - waitingSince >= STUCK_MS) {
      waitingSince = 0; // once per connection
      if (neverConnected()) {
        log('the headset is connected, but SteamVR does not find it: starting SteamVR again');
        log('SteamVR started again:', await restart());
        return;
      }
    }
    if (reconnected || seen !== 'on') return;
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
  if (!server) {
    log('getting VR ready by itself: off (no SteamVR log found)');
    if (!quiet) steamvr.startSteamVR().catch(e => log('SteamVR start failed:', e.message));
    return;
  }
  const steamFile = path.join(path.dirname(server), 'remote_connections.txt');
  const tick = makeGetReady({
    onlyLinked: quiet,
    opened: !quiet,
    link: whenChanged(steamFile, headsetLink),
    running: steamvr.steamVRRunning,
    state: () => steamvrLog.headsetState(server),
    start: () => steamvr.startSteamVR(),
    neverConnected: () => steamvrLog.neverConnected(server),
    restart: () => steamvr.restartSteamVR(),
    reconnect: () => windows.reconnectOwnChromeVR({ onlyOlder: true }),
  });
  let busy = false;
  const look = async () => {
    if (busy) return;
    busy = true;
    try {
      await tick();
    } catch (e) {
      log('getting VR ready failed:', e.message);
    }
    busy = false;
  };
  look();
  setInterval(look, EVERY_MS).unref();
  log('getting VR ready by itself: on (it watches for the headset)');
}

module.exports = { headsetLink, makeGetReady, whenChanged, watch };
