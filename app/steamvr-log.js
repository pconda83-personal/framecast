// SteamVR's side of a VR start, copied into the app's log (launcher.log) as [steamvr] lines.
//
// When VR shows nothing, the page alone can't say why: it only sees "visible-blurred". SteamVR
// writes the reason in its own log (vrserver.txt): which app has the view, whether Chrome's VR
// connection dropped, when the SteamVR menu opened. This file reads only the part SteamVR wrote
// since VR was started, keeps the few lines that matter, and shortens each one.
//
// It only reads a file. It never connects to SteamVR, so it can't change what the headset shows.
const fs = require('fs');
const path = require('path');
const { log } = require('./log');

// vrserver.txt is in Steam's logs folder; SteamVR is at Steam\steamapps\common\SteamVR.
function findServerLog(vrcmd) {
  const steamFromVrcmd = vrcmd && path.resolve(path.dirname(vrcmd), '..', '..', '..', '..', '..');
  for (const steam of [steamFromVrcmd, 'C:\\Program Files (x86)\\Steam'].filter(Boolean)) {
    const file = path.join(steam, 'logs', 'vrserver.txt');
    if (fs.existsSync(file)) return file;
  }
  return null;
}

// The lines worth keeping, each turned into a short sentence. Program paths and Chrome's command
// line (it holds the user's folder name) are left out. Anything else returns null and is skipped.
const RULES = [
  [/New Connect message from .*\\(chrome|msedge)\.exe \(VRApplication_(\w+)\)/, m => `${m[1]} connected as ${m[2]}`],
  [/New Connect message from .*\\vrcmd\.exe .*\(Args: ([^)]*)\)/, m => `vrcmd ${m[1].trim()}`],
  [
    /Changing app type for \d+: (\w+): Transition from VRApplication_(\w+) to VRApplication_(\w+)/,
    m => `${m[1]}: ${m[2]} -> ${m[3]}`,
  ],
  [/Process \d+: (chrome|msedge) disconnected/, m => `${m[1]} disconnected`],
  [
    /NoMoreSceneAppTransition because .* (?:exited after|ran for only) ([\d.]+) seconds/,
    m => `VR app ended after ${Math.round(m[1])} s`,
  ],
  [/received EVTYPE_OPEN_DASHBOARD/, () => 'SteamVR menu opened'],
  [/received VTE_DASHBOARD_REQUEST_C_TO_S reason=(\w+)/, m => `SteamVR menu asked for by ${m[1]}`],
];
function summarize(line) {
  const time = (line.match(/\d\d:\d\d:\d\d\.\d{3}/) || [''])[0];
  for (const [re, say] of RULES) {
    const m = line.match(re);
    if (m) return `${time} ${say(m)}`.trim();
  }
  return null;
}

// What went wrong, from those lines, or '' if nothing looks wrong. The case seen on Steam Frame:
// Chrome becomes the VR app, its connection drops at once, and it comes back only as a background
// "instance". SteamVR then never shows its picture: you see your room and controllers, nothing else.
function diagnose(lines) {
  const scene = lines.findIndex(l => /-> OpenXRScene$/.test(l));
  if (scene < 0)
    return lines.some(l => / connected as OpenXRInstance$/.test(l)) ? 'Chrome never became the VR app' : '';
  const after = lines.slice(scene + 1);
  const dropped = after.findIndex(l => / disconnected$/.test(l));
  if (dropped < 0) return '';
  const back = after.slice(dropped + 1).some(l => / connected as OpenXRInstance$/.test(l));
  const sceneAgain = after.slice(dropped + 1).some(l => /-> OpenXRScene$/.test(l));
  return back && !sceneAgain ? 'Chrome lost the VR view right after starting (SteamVR needs a restart)' : '';
}

// Two browsers can be connected (app/one-browser.js), and the short lines above don't say which is which.
// False when the log shows the Chrome that became the VR app staying connected: then it was the other one that left.
function vrAppLeft(text) {
  const all = [...text.matchAll(/Changing app type for (\d+): \w+: Transition from \w+ to VRApplication_OpenXRScene/g)];
  const last = all.at(-1);
  return !last || text.slice(last.index).includes(`Process ${last[1]}: `);
}

// Remembers where SteamVR's log ends now (call it just before VR starts), and later reads what was
// added since then. One start at a time: a new mark() replaces the old one.
function makeWatcher(file = findServerLog(require('./steamvr').findVrcmd())) {
  let from = -1;
  const size = () => {
    try {
      return fs.statSync(file).size;
    } catch {
      return -1;
    }
  };
  return {
    mark() {
      from = file ? size() : -1;
    },
    // The kept lines since mark(), and what they say went wrong.
    read() {
      if (from < 0) return { lines: [], problem: '' };
      let text = '';
      try {
        const end = size(),
          fd = fs.openSync(file, 'r');
        // SteamVR restarted (its log started over): read the new log from the top.
        const start = end < from ? 0 : from,
          length = Math.min(end - start, 256 * 1024);
        const buf = Buffer.alloc(Math.max(0, length));
        fs.readSync(fd, buf, 0, buf.length, start);
        fs.closeSync(fd);
        text = buf.toString('utf8');
      } catch {}
      const lines = text.split(/\r?\n/).map(summarize).filter(Boolean);
      return { lines, problem: vrAppLeft(text) ? diagnose(lines) : '' };
    },
    // Writes them into launcher.log, with a heading saying when (e.g. "4 s after VR started").
    report(when) {
      if (!file) {
        log('[steamvr] its log (vrserver.txt) was not found');
        return { lines: [], problem: '' };
      }
      const r = this.read();
      log(
        `[steamvr] ${when}: ${r.lines.length ? r.lines.length + ' lines' : 'nothing new'}${r.problem ? ' -- ' + r.problem : ''}`,
      );
      for (const l of r.lines.slice(-40)) log('[steamvr]  ', l);
      return r;
    },
  };
}

// Is a wireless headset (Steam Frame) connected to SteamVR right now? The last of these lines in
// SteamVR's log says: 'on', 'off' (off, asleep or out of range), or '' when the log doesn't say
// (no log, or a wired headset, which logs none of them). Seen in the headset test, 2026-12-12.
const HEADSET_LINES = [
  [/vrlink: Connection active at/, 'on'],
  [/vrlink: Connection inactive/, 'off'],
  [/(No connected devices found|Refusing connect from).*WirelessHmdNotConnected/, 'off'],
];
function headsetState(file = findServerLog(require('./steamvr').findVrcmd())) {
  // The end of the log first: the latest line is the one that counts. After a long session it isn't there any
  // more, so then all of it (up to 32 MB).
  return headsetIn(file, 256 * 1024) || headsetIn(file, 32 * 1024 * 1024);
}
// SteamVR's Chroma Key setting for the program in view (app/room-colour.js), from the last such line in its log:
// { mode, color, spread }, or null when the log doesn't say.
function chromaKey(file = findServerLog(require('./steamvr').findVrcmd())) {
  const all = [
    ...endOf(file, 1024 * 1024).matchAll(/Host chroma key settings: mode (\d+), color (\d+), noise floor (\d+)/g),
  ];
  const last = all.at(-1);
  return last ? { mode: +last[1], color: +last[2], spread: +last[3] } : null;
}
// The last `most` bytes of a file, or '' when it can't be read.
function endOf(file, most) {
  try {
    const size = fs.statSync(file).size,
      length = Math.min(size, most);
    const fd = fs.openSync(file, 'r'),
      buf = Buffer.alloc(length);
    fs.readSync(fd, buf, 0, length, size - length);
    fs.closeSync(fd);
    return buf.toString('utf8');
  } catch {
    return '';
  }
}
function headsetIn(file, most) {
  let state = '';
  for (const line of endOf(file, most).split(/\r?\n/))
    for (const [re, s] of HEADSET_LINES) if (re.test(line)) state = s;
  return state;
}

// Has no wireless headset connected at all since SteamVR started? (Its log starts over each time.)
function neverConnected(file) {
  try {
    return !fs.readFileSync(file, 'utf8').includes('vrlink: Connection active at');
  } catch {
    return false;
  }
}

// Your Chrome kept open across a SteamVR restart, after it had used VR, keeps a broken link to SteamVR
// that only a browser restart mends (headset test, 2026-12-06). SteamVR keeps its last two logs:
// vrserver.txt (now, or the last one if it's off) and vrserver.previous.txt. Your Chrome connects as
// chrome.exe with no --user-data-dir in its line (the Framecast Browser's names its profile folder).
const OWN_CHROME = /New Connect message from .*\\chrome\.exe \(VRApplication_/;
// When your Chrome connected to SteamVR, from one log (its times are this PC's local time).
function ownChromeConnects(file) {
  let text = '';
  try {
    text = fs.readFileSync(file, 'utf8');
  } catch {
    return [];
  }
  return text
    .split(/\r?\n/)
    .filter(l => OWN_CHROME.test(l) && !/--user-data-dir/.test(l))
    .map(l => new Date(l.slice(0, 28)).getTime())
    .filter(Number.isFinite);
}
// chromeStart: when your Chrome started (ms). steamRunning: then the current log is still going, and
// only the earlier one is a session that ended. True if your Chrome used VR in a session that ended.
function staleChrome(chromeStart, steamRunning, file = findServerLog(require('./steamvr').findVrcmd())) {
  if (!file) return false;
  const ended = [file.replace(/\.txt$/, '.previous.txt')].concat(steamRunning ? [] : [file]);
  return ended.some(f => ownChromeConnects(f).some(t => t > chromeStart));
}

// For a wait on a browser that sees no headset: call the answer now and then; true once SteamVR has had
// the headset connected for 15 s, so it's the browser's link to SteamVR that is broken, not the headset.
const LINK_WAIT_MS = 15000;
function makeLinkCheck({ running = require('./steamvr').steamVRRunning, state = headsetState, now = Date.now } = {}) {
  let connectedAt = 0;
  return async () => {
    if (!(await running()) || state() !== 'on') {
      connectedAt = 0;
      return false;
    }
    connectedAt = connectedAt || now();
    return now() - connectedAt >= LINK_WAIT_MS;
  };
}

module.exports = {
  endOf,
  makeWatcher,
  summarize,
  diagnose,
  findServerLog,
  headsetState,
  chromaKey,
  neverConnected,
  staleChrome,
  makeLinkCheck,
};
