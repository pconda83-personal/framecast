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
const { startSteamVR, steamStateFrom } = require('../app/steamvr');
test.after(() => fs.rmSync(dir, { recursive: true, force: true }));

// A pretend SteamVR folder: bin\win64 with vrcmd.exe and vrstartup.exe.
const bin = path.join(dir, 'bin', 'win64');
fs.mkdirSync(bin, { recursive: true });
for (const f of ['vrcmd.exe', 'vrstartup.exe']) fs.writeFileSync(path.join(bin, f), '');
const vrcmd = path.join(bin, 'vrcmd.exe');

const settle = () => new Promise(r => setTimeout(r, 60));

test('SteamVR running: left alone', async () => {
  const ran = [];
  assert.equal(
    await startSteamVR({ isRunning: async () => true, vrcmd, steam: async () => 'on', launch: e => ran.push(e) }),
    'running',
  );
  assert.deepEqual(ran, []);
});

test('SteamVR off: started with vrstartup.exe, once; not again within a minute', async () => {
  const ran = [],
    off = async () => false;
  assert.equal(
    await startSteamVR({ isRunning: off, vrcmd, steam: async () => 'on', launch: e => ran.push(e), now: 1000000 }),
    'started',
  );
  await settle(); // it checks Steam first
  assert.deepEqual(ran, [path.join(bin, 'vrstartup.exe')]);
  assert.equal(
    await startSteamVR({ isRunning: off, vrcmd, steam: async () => 'on', launch: e => ran.push(e), now: 1030000 }),
    'starting',
  );
  assert.equal(ran.length, 1, 'not started twice');
  assert.equal(
    await startSteamVR({ isRunning: off, vrcmd, steam: async () => 'on', launch: e => ran.push(e), now: 1070000 }),
    'started',
    'a minute later it tries again',
  );
  await settle();
  assert.match(fs.readFileSync(process.env.XRVP_LOG, 'utf8'), /SteamVR was not running: starting it/);
});

test('SteamVR not installed: says so, starts nothing', async () => {
  const ran = [];
  assert.equal(
    await startSteamVR({
      isRunning: async () => false,
      vrcmd: null,
      steam: async () => 'on',
      launch: e => ran.push(e),
      now: 9e9,
    }),
    'missing',
  );
  assert.deepEqual(ran, []);
});

// Steam closed (it goes down with SteamVR when that crashes): a Steam Frame can't connect without it.
// SteamVR's log then says "WirelessHmdNotConnectedAndNoSteam" (headset test, 2026-12-23).
const steamExe = path.join(dir, 'steam.exe');
fs.writeFileSync(steamExe, '');

test('Steam closed: Steam is started first, and SteamVR only once Steam is signed in', async () => {
  const ran = [];
  let steam = 'off';
  const opts = {
    isRunning: async () => false,
    vrcmd,
    steamExe,
    steam: async () => steam,
    launch: e => ran.push(path.basename(e)),
    every: 5,
    now: 20e9,
  };
  assert.equal(await startSteamVR(opts), 'started', 'answers at once, so the panel can say what is happening');
  await settle();
  assert.deepEqual(ran, ['steam.exe'], 'SteamVR waits for Steam');
  steam = 'signin';
  await settle();
  assert.deepEqual(ran, ['steam.exe'], 'Steam is up but nobody is signed in yet');
  steam = 'on';
  await settle();
  assert.deepEqual(ran, ['steam.exe', 'vrstartup.exe']);
});

test('SteamVR already running but Steam closed: Steam is started, once', async () => {
  const ran = [];
  const opts = {
    isRunning: async () => true,
    vrcmd,
    steamExe,
    steam: async () => 'off',
    launch: e => ran.push(path.basename(e)),
    every: 5,
    waitMs: 20,
  };
  assert.equal(await startSteamVR({ ...opts, now: 30e9 }), 'running');
  assert.equal(await startSteamVR({ ...opts, now: 30e9 + 5000 }), 'running');
  await settle();
  assert.deepEqual(ran, ['steam.exe']);
});

test('is Steam up? After a crash Windows still names the old Steam as running: that one does not count', () => {
  const list = pid => `"steam.exe","${pid}","Console","1","200,000 K"`;
  const reg = (pid, user) =>
    `    pid    REG_DWORD    0x${pid.toString(16)}\r\n    ActiveUser    REG_DWORD    0x${user.toString(16)}\r\n`;
  assert.equal(steamStateFrom('INFO: No tasks are running', reg(25240, 107)), 'off');
  assert.equal(steamStateFrom(list(500), reg(25240, 107)), 'signin', 'a new Steam that has not signed in yet');
  assert.equal(steamStateFrom(list(500), reg(500, 0)), 'signin');
  assert.equal(steamStateFrom(list(500), reg(500, 107)), 'on');
  assert.equal(steamStateFrom(list(500), ''), 'on', 'Windows does not say: Steam runs, so carry on');
});
