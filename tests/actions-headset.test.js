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
global.fetch = async () => { throw new Error('offline in tests'); };
const steamvr = require('../app/steamvr');
const steamvrLog = require('../app/steamvr-log');
const usage = require('../app/usage');
let steam = 'running', headset = 'off';
steamvr.startSteamVR = async () => steam;   // before actions.js takes it
steamvrLog.headsetState = () => headset;
const counted = [];
usage.problem = kind => counted.push(kind);
const { makeAppAction } = require('../app/actions');
const act = makeAppAction({ browser: { pages: async () => [] }, exe: 'not-started', goHome: async () => {}, openPage: async () => {} });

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

test('the Framecast button\'s early start never checks the headset or counts anything', async () => {
  headset = 'off';
  for (steam of ['running', 'started']) assert.equal(await act('startsteamvr', 'early'), steam);
  assert.deepEqual(counted.splice(0), []);
});
