// SteamVR helpers: start SteamVR, show the desktop view in the headset, and close the SteamVR menu.
const fs = require('fs');
const path = require('path');
const { execFile, execFileSync, spawn } = require('child_process');
const { log } = require('./log');

// SteamVR's own command-line tool (vrcmd.exe), found from the active OpenXR runtime.
function findVrcmd() {
  const roots = [];
  try {
    // SteamVR's folder, from the active OpenXR runtime
    const out = execFileSync('reg', ['query', 'HKLM\\SOFTWARE\\Khronos\\OpenXR\\1', '/v', 'ActiveRuntime'], {
      encoding: 'utf8',
      windowsHide: true,
    });
    const m = out.match(/ActiveRuntime\s+REG_\w+\s+(.+)/);
    if (m && /steamvr/i.test(m[1])) roots.push(path.dirname(m[1].trim()));
  } catch {}
  roots.push('C:\\Program Files (x86)\\Steam\\steamapps\\common\\SteamVR');
  for (const r of roots) {
    const p = path.join(r, 'bin', 'win64', 'vrcmd.exe');
    if (fs.existsSync(p)) return p;
  }
  return null;
}
const VRCMD = findVrcmd();

// The SteamVR menu's desktop view (its name in SteamVR; the one it has used for years).
const DESKTOP_VIEW = 'system.desktop.1';

// Opens the SteamVR menu on its desktop view (what the Steam button does), so after leaving VR
// you see your PC desktop in the headset without pressing anything. Uses SteamVR's own vrcmd.exe,
// which comes with every SteamVR install (this used to need Python and Valve's openvr module).
function openSteamVRDesktop() {
  if (!VRCMD) {
    log('vrcmd not found; cannot open the SteamVR desktop view');
    return Promise.resolve(true);
  } // nothing more to try
  return new Promise(resolve =>
    execFile(VRCMD, ['--showdashboard', DESKTOP_VIEW], { windowsHide: true, timeout: 10000 }, (err, stdout) => {
      const why = String(stdout || '')
        .trim()
        .split('\n')
        .pop();
      log('SteamVR desktop view', err ? 'failed: ' + (why || err.message) : 'opened');
      resolve(!err); // opened?
    }),
  );
}

// Closes the SteamVR menu (what pressing the Steam button does when it's open),
// so the video isn't hidden behind the desktop view.
function hideSteamVRMenu() {
  if (!VRCMD) {
    log('vrcmd not found; cannot close the SteamVR menu');
    return Promise.resolve();
  }
  return new Promise(resolve =>
    execFile(VRCMD, ['--hidedashboard'], { windowsHide: true, timeout: 8000 }, err => {
      log('SteamVR menu', err ? 'close failed: ' + err.message : 'closed');
      resolve();
    }),
  );
}

// Is SteamVR running? Its server, vrserver.exe, runs while it's on.
function steamVRRunning() {
  return new Promise(resolve =>
    execFile(
      'tasklist',
      ['/FI', 'IMAGENAME eq vrserver.exe', '/NH'],
      { windowsHide: true, timeout: 5000 },
      (err, out) => resolve(!err && /vrserver\.exe/i.test(out)),
    ),
  );
}
const startDetached = (exe, args = []) => spawn(exe, args, { detached: true, stdio: 'ignore' }).unref();

// Is Steam itself up? 'off', 'signin' (open, but not signed in yet) or 'on'. From tasklist's steam.exe lines
// and what Steam notes in the registry (its process and the signed-in user). After a crash that note still
// names the old process, so it only counts when that process is one of the running ones.
function steamStateFrom(tasks, reg) {
  const pids = [...tasks.matchAll(/"steam\.exe","(\d+)"/gi)].map(m => +m[1]);
  if (!pids.length) return 'off';
  const value = name => {
    const m = new RegExp('\\b' + name + '\\s+REG_DWORD\\s+0x([0-9a-f]+)', 'i').exec(reg);
    return m ? parseInt(m[1], 16) : null;
  };
  const pid = value('pid'),
    user = value('ActiveUser');
  if (pid === null || user === null) return 'on'; // Windows doesn't say
  return pids.includes(pid) && user ? 'on' : 'signin';
}
const output = (exe, args) =>
  new Promise(resolve =>
    execFile(exe, args, { windowsHide: true, timeout: 5000 }, (err, out) => resolve(err ? '' : String(out))),
  );
async function steamState() {
  const [tasks, reg] = await Promise.all([
    output('tasklist', ['/FI', 'IMAGENAME eq steam.exe', '/FO', 'CSV', '/NH']),
    output('reg', ['query', 'HKCU\\Software\\Valve\\Steam\\ActiveProcess']),
  ]);
  return steamStateFrom(tasks, reg);
}
async function findSteam() {
  const m = /SteamExe\s+REG_SZ\s+(.+)/.exec(
    await output('reg', ['query', 'HKCU\\Software\\Valve\\Steam', '/v', 'SteamExe']),
  );
  return (
    [m && path.normalize(m[1].trim()), 'C:\\Program Files (x86)\\Steam\\steam.exe'].find(p => p && fs.existsSync(p)) ||
    null
  );
}

// Steam first: a Steam Frame connects through Steam, and vrstartup.exe doesn't start it (headset test,
// 2026-12-23: SteamVR crashed and took Steam with it, and SteamVR alone never saw the headset). Opens Steam
// if it's closed and waits until it's signed in, at most waitMs (you may have to sign in).
let steamAt = -Infinity;
async function ensureSteam({ steam, steamExe, run, every, waitMs, now }) {
  const state = await steam();
  if (state === 'on') return;
  if (state === 'off' && now - steamAt >= 60000) {
    const exe = steamExe || (await findSteam());
    if (!exe) return log('Steam not found: SteamVR starts without it');
    steamAt = now;
    log('Steam was closed: starting it (the headset connects through it)');
    run(exe, ['-silent']);
  }
  for (const end = Date.now() + waitMs; Date.now() < end;) {
    await new Promise(r => setTimeout(r, every));
    if ((await steam()) === 'on') return log('Steam is ready');
  }
  log('Steam is not signed in yet: carrying on without it');
}

// Starts SteamVR if it isn't running, with its own vrstartup.exe, and Steam before it if that is closed.
// Answers 'running' (already on), 'started', 'starting' (started in the last minute: not again),
// or 'missing' (SteamVR isn't installed). The options are for tests.
let startedAt = -Infinity,
  pending = false; // pending: waiting for Steam before SteamVR
async function startSteamVR({
  isRunning = steamVRRunning,
  vrcmd = VRCMD,
  run = startDetached,
  now = Date.now(),
  steam = steamState,
  steamExe = null,
  every = 1000,
  waitMs = 120000,
} = {}) {
  if (process.env.XRVP_TEST && run === startDetached) return 'running'; // tests never start the real SteamVR
  const steamFirst = () =>
    ensureSteam({ steam, steamExe, run, every, waitMs, now }).catch(e => log('Steam start failed:', e.message));
  if (await isRunning()) {
    steamFirst();
    return 'running';
  } // not waited for: the panel says what's going on
  if (pending || now - startedAt < 60000) return 'starting';
  const exe = vrcmd && path.join(path.dirname(vrcmd), 'vrstartup.exe');
  if (!exe || !fs.existsSync(exe)) {
    log('SteamVR not found: it needs installing from Steam');
    return 'missing';
  }
  log('SteamVR was not running: starting it');
  startedAt = now;
  pending = true;
  steamFirst()
    .then(async () => {
      pending = false;
      if (await isRunning()) return; // Steam or you started it meanwhile
      run(exe);
    })
    .catch(e => {
      pending = false;
      log('SteamVR start failed:', e.message);
    });
  return 'started';
}

// Closes SteamVR and starts it again. Ending its small window (vrmonitor.exe) makes the rest close by itself, in
// order; asking that window to close doesn't. The options are for tests.
async function restartSteamVR({
  isRunning = steamVRRunning,
  end = () => output('taskkill', ['/IM', 'vrmonitor.exe', '/F']),
  start = () => {
    startedAt = -Infinity; // closed on purpose: no waiting a minute
    return startSteamVR();
  },
  every = 500,
  waitMs = 15000,
} = {}) {
  if (process.env.XRVP_TEST) return 'running'; // tests never close the real SteamVR
  await end();
  for (const stop = Date.now() + waitMs; await isRunning();) {
    if (Date.now() >= stop) return 'still running';
    await new Promise(r => setTimeout(r, every));
  }
  return start();
}

module.exports = {
  openSteamVRDesktop,
  hideSteamVRMenu,
  startSteamVR,
  restartSteamVR,
  steamVRRunning,
  steamState,
  steamStateFrom,
  findVrcmd,
  DESKTOP_VIEW,
};
