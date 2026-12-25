// Cast in VR found no headset (app/actions.js, startsteamvr): with SteamVR running, SteamVR's log
// says whether the headset is off ('noheadset', counted) or not (then Chrome lost its link). SteamVR
// and its log are pretend here, so nothing starts on this PC.
const os = require('os');
const fs = require('fs');
const path = require('path');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'xrvp-headset-'));
process.env.LOCALAPPDATA = tmp;
process.env.XRVP_LOG = path.join(tmp, 'test.log');

const test = require('node:test');
const assert = require('node:assert/strict');
global.fetch = async () => {
  throw new Error('offline in tests');
};
const steamvr = require('../app/steamvr');
const steamvrLog = require('../app/steamvr-log');
const usage = require('../app/usage');
const windows = require('../app/windows');
let chromeStart = 1000,
  restartAnswer = 'ok',
  stale = false;
const restarts = [];
windows.ownChromeStart = async () => chromeStart; // your Chrome: pretend, never touched here
windows.restartOwnChrome = async () => {
  restarts.push(1);
  return restartAnswer;
};
steamvrLog.staleChrome = (start, running) => stale && start === chromeStart && typeof running === 'boolean';
let reconnected = 0;
windows.reconnectOwnChromeVR = async () => {
  reconnected++;
  return 'ok';
};
let steam = 'running',
  headset = 'off';
steamvr.startSteamVR = async () => steam; // before actions.js takes it
steamvrLog.headsetState = () => headset;
const counted = [];
usage.problem = (kind, fix) => counted.push(fix ? kind + '.' + fix : kind);
const coloured = []; // what SteamVR's room colour is asked, and for which browser
require('../app/room-colour').makeRoomColour =
  () =>
  async (...asked) => {
    coloured.push(asked);
    return true;
  };
const { makeAppAction } = require('../app/actions');
const act = makeAppAction({
  browser: { pages: async () => [] },
  exe: 'not-started',
  goHome: async () => {},
  openPage: async () => {},
});

test('ROOM COLOUR: both browsers get it, each under its own name, and it is off before VR starts and after it ends', async () => {
  for (const [page, who] of [
    [{}, 'framecast'], // the Framecast Browser's calls come with its page
    [undefined, 'own'], // your Computer Browser's come through the extension
  ]) {
    await act('vrstarting', undefined, page);
    assert.equal(await act('roomcolour', { want: 'room', chrome: 159 }, page), true);
    await act('vrended', undefined, page);
    assert.deepEqual(
      coloured.splice(0).map(a => a.slice(0, 3)),
      [
        ['off', who],
        ['room', who, 159],
        ['off', who],
      ],
    );
  }
});

test('SteamVR running and its log says the headset is off: noheadset, counted once', async () => {
  assert.equal(await act('startsteamvr'), 'noheadset');
  assert.deepEqual(counted.splice(0), ['noheadset']);
});

test('the headset is on, or the log does not say: running (the lost link), nothing counted here', async () => {
  for (headset of ['on', '']) {
    assert.equal(await act('startsteamvr'), 'running');
    assert.deepEqual(counted.splice(0), []);
  }
});

test("the Framecast button's early start never checks the headset or counts anything", async () => {
  headset = 'off';
  for (steam of ['running', 'started']) assert.equal(await act('startsteamvr', 'early'), steam);
  assert.deepEqual(counted.splice(0), []);
});

test("the panel's SteamVR line: off, not installed, or on with what the log says of the headset", async () => {
  let up = false,
    vrcmd = 'vrcmd.exe';
  let steamApp = 'on';
  steamvr.steamState = async () => steamApp;
  steamvr.steamVRRunning = async () => up;
  steamvr.findVrcmd = () => vrcmd;
  assert.deepEqual(await act('vrstatus'), { steamvr: 'off', headset: '', steam: 'on' });
  vrcmd = null;
  assert.deepEqual(await act('vrstatus'), { steamvr: 'missing', headset: '', steam: 'on' });
  up = true;
  for (headset of ['on', 'off', '']) assert.deepEqual(await act('vrstatus'), { steamvr: 'on', headset, steam: 'on' });
  for (steamApp of ['off', 'signin'])
    assert.equal((await act('vrstatus')).steam, steamApp, 'the panel can say Steam is the problem');
  assert.doesNotMatch(
    fs.readFileSync(process.env.XRVP_LOG, 'utf8'),
    /app button: vrstatus/,
    'asked every 5 s: not logged',
  );
  assert.deepEqual(counted.splice(0), [], 'nothing counted');
});

test('the Framecast button asks whether your Chrome was open across a SteamVR restart', async () => {
  steamvr.steamVRRunning = async () => true;
  stale = false;
  assert.equal(await act('stalechrome'), false);
  stale = true;
  assert.equal(await act('stalechrome'), true);
  chromeStart = null; // your Chrome isn't running (the page asking is in another browser)
  assert.equal(await act('stalechrome'), false);
  chromeStart = 1000;
  assert.deepEqual(counted.splice(0), [], 'the panel counts it, not the app');
});

test('Restart my browser: counted by why, only when the restart happened', async () => {
  assert.equal(await act('restartbrowser', 'stalelink'), 'ok');
  assert.equal(await act('restartbrowser', 'anything else'), 'ok');
  restartAnswer = 'notfound';
  assert.equal(await act('restartbrowser', 'lostlink'), 'notfound');
  assert.equal(restarts.length, 3);
  assert.deepEqual(counted.splice(0), ['stalelink.restart', 'lostlink.restart']);
});

test('reconnecting your Chrome to VR: a site can ask through the extension, but not over and over', async () => {
  assert.ok(require('../app/instance').CAST_HERE_ACTIONS.has('reconnectvr'));
  assert.equal(await act('reconnectvr'), 'ok');
  assert.equal(await act('reconnectvr'), 'recent');
  assert.equal(reconnected, 1);
});
