// A pretend headset for testing on this PC without wearing one: SteamVR's own "null" driver, which
// shows what the headset would see in a window on the desktop. For developers, not part of the app.
//
//   node scripts/pretend-headset.js on       SteamVR uses the pretend headset (your real one is ignored)
//   node scripts/pretend-headset.js off      back to your real headset
//   node scripts/pretend-headset.js          says which is set
//
// It changes Steam\config\steamvr.vrsettings, which SteamVR rewrites when it closes: so close SteamVR
// first, and start it again afterwards. Only the settings below are touched; "off" puts back exactly
// what was there before (kept in steamvr.vrsettings.framecast.json beside it).
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const STEAM = process.env.STEAM_DIR || 'C:\\Program Files (x86)\\Steam';
const FILE = path.join(STEAM, 'config', 'steamvr.vrsettings');
const SAVED = FILE + '.framecast.json';
// [section, key, value]: SteamVR starts with no headset, using the null driver, in a small window.
const PRETEND = [
  ['steamvr', 'requireHmd', false],
  ['steamvr', 'forcedDriver', 'null'],
  ['steamvr', 'activateMultipleDrivers', true],
  ['driver_null', 'enable', true],
  ['driver_null', 'windowX', 100],
  ['driver_null', 'windowY', 100],
  ['driver_null', 'windowWidth', 1280],
  ['driver_null', 'windowHeight', 720],
  ['driver_null', 'renderWidth', 1280],
  ['driver_null', 'renderHeight', 1440],
  ['driver_null', 'displayFrequency', 60],
];

const steamVRRunning = () => {
  try {
    return /vrserver\.exe/i.test(execSync('tasklist /FI "IMAGENAME eq vrserver.exe"', { encoding: 'utf8' }));
  } catch {
    return false;
  }
};
const read = () => JSON.parse(fs.readFileSync(FILE, 'utf8'));
const write = s => fs.writeFileSync(FILE, JSON.stringify(s, null, 3) + '\n');
const isOn = s => !!(s.steamvr && s.steamvr.forcedDriver === 'null');

const want = process.argv[2];
const settings = read();
if (!want) {
  console.log('Pretend headset:', isOn(settings) ? 'on' : 'off');
  process.exit(0);
}
if (!['on', 'off'].includes(want)) {
  console.log('Use: on, off, or nothing to see which is set');
  process.exit(1);
}
// STEAM_DIR points at another Steam folder (a copy, in a test), so a running SteamVR doesn't matter.
if (!process.env.STEAM_DIR && steamVRRunning()) {
  console.log('Close SteamVR first: it rewrites its settings when it closes.');
  process.exit(1);
}

if (want === 'on') {
  if (isOn(settings)) {
    console.log('Already on.');
    process.exit(0);
  }
  // What was there before (undefined: nothing), so "off" can put it back.
  const before = PRETEND.map(([sec, key]) => [sec, key, settings[sec] ? settings[sec][key] : undefined]);
  fs.writeFileSync(SAVED, JSON.stringify(before));
  for (const [sec, key, value] of PRETEND) (settings[sec] = settings[sec] || {})[key] = value;
  write(settings);
  console.log('Pretend headset on. Start SteamVR: a window on the desktop shows what the headset would.');
} else {
  if (!isOn(settings)) {
    console.log('Already off.');
    process.exit(0);
  }
  const before = fs.existsSync(SAVED)
    ? JSON.parse(fs.readFileSync(SAVED, 'utf8'))
    : PRETEND.map(([sec, key]) => [sec, key]);
  for (const [sec, key, value] of before) {
    if (!settings[sec]) continue;
    if (value === undefined || value === null) delete settings[sec][key];
    else settings[sec][key] = value;
    if (!Object.keys(settings[sec]).length) delete settings[sec];
  }
  write(settings);
  fs.rmSync(SAVED, { force: true });
  console.log('Pretend headset off: SteamVR uses your real headset again.');
}
