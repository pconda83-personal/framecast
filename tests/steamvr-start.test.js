// Starting SteamVR when it's off (app/steamvr.js startSteamVR): started once, not again within a
// minute, left alone when running, and a clear answer when it isn't installed. Never starts the
// real SteamVR: the running check and the start are pretend ones.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'xrvp-steamvr-start-'));
process.env.XRVP_LOG = path.join(dir, 'launcher.log');
const { startSteamVR } = require('../app/steamvr');
test.after(() => fs.rmSync(dir, { recursive: true, force: true }));

// A pretend SteamVR folder: bin\win64 with vrcmd.exe and vrstartup.exe.
const bin = path.join(dir, 'bin', 'win64');
fs.mkdirSync(bin, { recursive: true });
for (const f of ['vrcmd.exe', 'vrstartup.exe']) fs.writeFileSync(path.join(bin, f), '');
const vrcmd = path.join(bin, 'vrcmd.exe');

test('SteamVR running: left alone', async () => {
  const ran = [];
  assert.equal(await startSteamVR({ isRunning: async () => true, vrcmd, run: e => ran.push(e) }), 'running');
  assert.deepEqual(ran, []);
});

test('SteamVR off: started with vrstartup.exe, once; not again within a minute', async () => {
  const ran = [], off = async () => false;
  assert.equal(await startSteamVR({ isRunning: off, vrcmd, run: e => ran.push(e), now: 1000000 }), 'started');
  assert.deepEqual(ran, [path.join(bin, 'vrstartup.exe')]);
  assert.equal(await startSteamVR({ isRunning: off, vrcmd, run: e => ran.push(e), now: 1030000 }), 'starting');
  assert.equal(ran.length, 1, 'not started twice');
  assert.equal(await startSteamVR({ isRunning: off, vrcmd, run: e => ran.push(e), now: 1070000 }), 'started', 'a minute later it tries again');
  assert.match(fs.readFileSync(process.env.XRVP_LOG, 'utf8'), /SteamVR was not running: starting it/);
});

test('SteamVR not installed: says so, starts nothing', async () => {
  const ran = [];
  assert.equal(await startSteamVR({ isRunning: async () => false, vrcmd: null, run: e => ran.push(e), now: 9e9 }), 'missing');
  assert.deepEqual(ran, []);
});
