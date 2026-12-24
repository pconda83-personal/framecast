// scripts/pretend-headset.js on a made-up Steam folder: "on" sets SteamVR's null driver, "off" puts
// back exactly what was there, other settings untouched.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const SCRIPT = path.join(__dirname, '..', 'scripts', 'pretend-headset.js');
const run = (dir, ...args) => execFileSync(process.execPath, [SCRIPT, ...args], { env: { ...process.env, STEAM_DIR: dir }, encoding: 'utf8' });

test('pretend headset: on, then off puts the settings back exactly', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pretend-'));
  const file = path.join(dir, 'config', 'steamvr.vrsettings');
  fs.mkdirSync(path.dirname(file));
  const before = { steamvr: { requireHmd: true, mirrorView: false }, audio: { on: 1 } };   // forcedDriver absent
  fs.writeFileSync(file, JSON.stringify(before));
  try {
    assert.match(run(dir), /off/);
    run(dir, 'on');
    const on = JSON.parse(fs.readFileSync(file, 'utf8'));
    assert.equal(on.steamvr.forcedDriver, 'null');
    assert.equal(on.steamvr.requireHmd, false);
    assert.equal(on.driver_null.enable, true);
    assert.equal(on.steamvr.mirrorView, false, 'other settings kept');
    assert.match(run(dir, 'on'), /Already on/);
    run(dir, 'off');
    assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')), before);
    assert.ok(!fs.existsSync(file + '.framecast.json'), 'its note is removed');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
