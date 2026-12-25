// Passthrough without restarting VR (app/room-colour.js): what SteamVR is told, when, and that it's put back.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

process.env.XRVP_LOG = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'xrvp-colour-')), 'launcher.log');
const { makeRoomColour } = require('../app/room-colour');

// A pretend SteamVR: keeps the settings vrcmd.exe is given, and reads them back the way it prints them.
function pretend({ settings = {}, live = true } = {}) {
  const runs = [];
  const run = async args => {
    runs.push(args);
    let out = '';
    for (let i = 0; i < args.length;) {
      const [option, name] = [args[i], args[i + 1]];
      if (option.startsWith('--set-')) {
        settings[name] = Number(args[i + 2]);
        i += 3;
      } else {
        if (name in settings) out += `${name}=${settings[name]}\r\n`;
        i += 2;
      }
    }
    return out;
  };
  const of = version => {
    const key = `system.generated.openxr.google chrome ${version}.chrome.exe.`;
    return ['Mode', 'Color', 'NoiseFloor'].map(n => settings[key + 'chromaKey' + n]);
  };
  const state = () => {
    const [mode, color, spread] = of(159);
    return live ? { mode, color, spread } : null;
  };
  return { settings, runs, of, colour: makeRoomColour({ vrcmd: 'vrcmd.exe', run, state, waitMs: 100 }) };
}

test('ROOM COLOUR: exact magenta only until passthrough is chosen, then near-magenta, and SteamVR as before after VR', async () => {
  const s = pretend();
  assert.equal(await s.colour('ready', 'own', 159), true);
  assert.deepEqual(s.of(159), [2, 5, 0], 'pink in a video stays solid');
  assert.equal(await s.colour('room', 'own', 159), true);
  assert.deepEqual(s.of(159), [2, 5, 0.3]);
  await s.colour('ready', 'own', 159);
  assert.deepEqual(s.of(159), [2, 5, 0], 'None again');
  await s.colour('off', 'own');
  assert.deepEqual(s.of(159), [0, 2, 0.3], "SteamVR's defaults");
});

test('ROOM COLOUR: your own setting comes back after VR; one left over from Framecast does not', async () => {
  const key = 'system.generated.openxr.google chrome 159.chrome.exe.chromaKey';
  const mine = pretend({ settings: { [key + 'Mode']: 1, [key + 'Color']: 3, [key + 'NoiseFloor']: 0.1 } });
  await mine.colour('ready', 'own', 159);
  await mine.colour('off', 'own');
  assert.deepEqual(mine.of(159), [1, 3, 0.1]);
  const left = pretend({ settings: { [key + 'Mode']: 2, [key + 'Color']: 5, [key + 'NoiseFloor']: 0.3 } });
  await left.colour('ready', 'own', 159);
  await left.colour('off', 'own');
  assert.deepEqual(left.of(159), [0, 2, 0.3]);
});

test('ROOM COLOUR: follows the Chrome version, and two browsers never undo each other', async () => {
  const s = pretend();
  await s.colour('ready', 'framecast', 160);
  assert.deepEqual(s.of(160), [2, 5, 0], 'a Chrome update needs nothing');
  await s.colour('off', 'framecast');
  await s.colour('ready', 'framecast', 159);
  await s.colour('ready', 'own', 159); // your Chrome starts VR, and only then the other one's VR ends
  await s.colour('off', 'framecast');
  assert.deepEqual(s.of(159), [2, 5, 0]);
});

test('ROOM COLOUR: no when SteamVR does not confirm it or vrcmd is missing, and a website can only send a version number', async () => {
  const silent = pretend({ live: false });
  assert.equal(await silent.colour('room', 'own', 159), false, 'VR has not started');
  await silent.colour('ready', 'own', 159);
  assert.equal(await silent.colour('room', 'own', 159), false, 'an older SteamVR, or another headset');
  assert.equal(await makeRoomColour({ vrcmd: null })('ready', 'own', 159), false);
  const s = pretend();
  for (const bad of ['159.x --set-settings-int a', '159', -1, 1.5, null, undefined, 1e9])
    assert.equal(await s.colour('ready', 'own', bad), false);
  for (const bad of ['constructor', 'toString', undefined]) assert.equal(await s.colour(bad, 'own', 159), false);
  assert.equal(s.runs.length, 0, 'nothing reached SteamVR');
});
