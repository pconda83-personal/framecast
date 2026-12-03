// SteamVR helpers: show the desktop view in the headset, and close the SteamVR menu.
const fs = require('fs');
const path = require('path');
const { execFile, execFileSync } = require('child_process');
const { log } = require('./log');


// SteamVR's own command-line tool (vrcmd.exe), found from the active OpenXR runtime.
function findVrcmd() {
  const roots = [];
  try {   // SteamVR's folder, from the active OpenXR runtime
    const out = execFileSync('reg', ['query', 'HKLM\\SOFTWARE\\Khronos\\OpenXR\\1', '/v', 'ActiveRuntime'], { encoding: 'utf8', windowsHide: true });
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
  if (!VRCMD) { log('vrcmd not found; cannot open the SteamVR desktop view'); return Promise.resolve(); }
  return new Promise(resolve => execFile(VRCMD, ['--showdashboard', DESKTOP_VIEW], { windowsHide: true, timeout: 10000 },
    (err, stdout) => {
      const why = String(stdout || '').trim().split('\n').pop();
      log('SteamVR desktop view', err ? 'failed: ' + (why || err.message) : 'opened');
      resolve();
    }));
}

// Closes the SteamVR menu (what pressing the Steam button does when it's open),
// so the video isn't hidden behind the desktop view.
function hideSteamVRMenu() {
  if (!VRCMD) { log('vrcmd not found; cannot close the SteamVR menu'); return Promise.resolve(); }
  return new Promise(resolve => execFile(VRCMD, ['--hidedashboard'], { windowsHide: true, timeout: 8000 },
    err => { log('SteamVR menu', err ? 'close failed: ' + err.message : 'closed'); resolve(); }));
}

module.exports = { openSteamVRDesktop, hideSteamVRMenu, findVrcmd, DESKTOP_VIEW };
