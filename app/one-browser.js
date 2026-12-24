// Two browsers can cast: the Framecast Browser (the app's own window) and your Computer Browser (your Chrome).
// To SteamVR both are the same program. The one that connected to it LAST loses its picture a quarter of a
// second after VR starts, while it goes on playing to an empty headset (headset test, 24 December 2026;
// repeated with SteamVR's pretend headset: dropped 3 of 3 with the other browser connected before it, held
// every time with the other one connected after it).
// So just before VR starts, the other browser's VR part is ended if it connected first. Chrome starts it again
// by itself within a second, now behind the one you cast from. Its windows, tabs and videos aren't touched.
const fs = require('fs');
const { execFile } = require('child_process');
const { log } = require('./log');

const NAMES = { framecast: 'the Framecast Browser', own: 'your Computer Browser' };

// The Chromes connected to SteamVR now, the first one first, from SteamVR's log (vrserver.txt): [{ pid, who }].
function connectedChromes(text) {
  const all = new Map();
  let who = '';
  for (const line of text.split(/\r?\n/)) {
    let m;
    if (/ vrserver [\d.]+ startup with PID=/.test(line))
      all.clear(); // SteamVR started again
    else if (/New Connect message from .*\\chrome\.exe \(/.test(line))
      who = /--user-data-dir=[^)]*(Framecast|XRVideoPlayer)[^\\]*\\profile/.test(line) ? 'framecast' : 'own';
    else if ((m = /AppInfoManager\.ProcessConnected BEGIN (\d+) .*\\chrome\.exe /.exec(line))) {
      // Also written when a connected Chrome becomes the VR app: it keeps its place.
      if (!all.has(+m[1])) all.set(+m[1], who || 'own');
    } else if ((m = /Process (\d+): chrome disconnected/.exec(line))) all.delete(+m[1]);
  }
  return [...all].map(([pid, by]) => ({ pid, who: by }));
}

// Which ones connected before the browser that casts ('framecast' or 'own').
function inTheWay(chromes, who) {
  const mine = chromes.map(c => c.who).lastIndexOf(who);
  return mine < 0 ? [] : chromes.slice(0, mine).filter(c => c.who !== who);
}

// Still a chrome.exe? The number could belong to another program by now.
const isChrome = pid =>
  new Promise(resolve =>
    execFile(
      'tasklist',
      ['/FI', `PID eq ${pid}`, '/FO', 'CSV', '/NH'],
      { windowsHide: true, timeout: 3000 },
      (err, out) => resolve(!err && new RegExp(`"chrome\\.exe","${pid}"`, 'i').test(out)),
    ),
  );

// putFirst(who): answers 'first' (nothing was in the way), 'moved' (now it's first), 'not connected' (SteamVR
// doesn't know the browser that casts yet) or 'failed'. The options are for tests.
function makeOneBrowser({
  file = require('./steamvr-log').findServerLog(require('./steamvr').findVrcmd()),
  chrome = isChrome,
  end = pid => process.kill(pid),
  every = 50,
  waitMs = 1000,
} = {}) {
  const now = () => {
    try {
      return connectedChromes(fs.readFileSync(file, 'utf8'));
    } catch {
      return [];
    }
  };
  // Looks until ok(chromes) or the time is up; answers the last look.
  const until = async ok => {
    for (const stop = Date.now() + waitMs; ;) {
      const chromes = now();
      if (ok(chromes) || Date.now() >= stop) return chromes;
      await new Promise(r => setTimeout(r, every));
    }
  };
  return async who => {
    if (process.env.XRVP_TEST && chrome === isChrome) return 'first'; // tests never touch your real browsers
    const chromes = file ? await until(list => list.some(c => c.who === who)) : [];
    if (!chromes.some(c => c.who === who)) return 'not connected';
    const others = inTheWay(chromes, who);
    if (!others.length) return 'first';
    for (const { pid } of others)
      try {
        if (await chrome(pid)) end(pid);
      } catch (e) {
        log('VR: the other browser could not be moved:', e.message);
      }
    const left = inTheWay(await until(list => !inTheWay(list, who).length), who);
    log(
      `VR: casting from ${NAMES[who]};`,
      left.length ? 'the other browser is still in the way' : 'the other browser waits behind it',
    );
    return left.length ? 'failed' : 'moved';
  };
}

module.exports = { connectedChromes, inTheWay, makeOneBrowser };
