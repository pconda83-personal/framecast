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
  let version = 0; // the Chrome whose VR is on: the last one set
  const tell = async args => {
    runs.push(args);
    let out = '';
    for (let i = 0; i < args.length;) {
      const [option, name] = [args[i], args[i + 1]];
      if (option.startsWith('--set-')) {
        settings[name] = Number(args[i + 2]);
        version = +/chrome (\d+)/.exec(name)[1];
        i += 3;
      } else {
        if (name in settings) out += `${name}=${settings[name]}\r\n`;
        i += 2;
      }
    }
    return out;
  };
  const of = v => {
    const key = `system.generated.openxr.google chrome ${v}.chrome.exe.`;
    return ['Mode', 'Color', 'NoiseFloor'].map(n => settings[key + 'chromaKey' + n]);
  };
  const state = () => {
    const [mode, color, spread] = of(version);
    return live ? { mode, color, spread } : null;
  };
  return { settings, runs, of, colour: makeRoomColour({ vrcmd: 'vrcmd.exe', tell, state, waitMs: 100 }) };
}

const OURS = [2, 2, 0.31],
  STANDARD = [0, 2, 0.3];

test("ROOM COLOUR: SteamVR's setting is touched only while your room shows, then it's as before", async () => {
  const s = pretend();
  assert.equal(await s.colour('room', 'own', 159), true);
  assert.deepEqual(s.of(159), OURS);
  await s.colour('off', 'own');
  assert.deepEqual(s.of(159), STANDARD);
  await s.colour('room', 'own', 160);
  assert.deepEqual(s.of(160), OURS, 'a Chrome update needs nothing');
});

test('ROOM COLOUR: your own setting comes back; one left over from Framecast does not', async () => {
  const key = 'system.generated.openxr.google chrome 159.chrome.exe.chromaKey';
  for (const [found, after] of [
    [
      [1, 3, 0.1],
      [1, 3, 0.1],
    ],
    [
      [2, 2, 0.3],
      [2, 2, 0.3],
    ],
    [OURS, STANDARD],
  ]) {
    const s = pretend({
      settings: { [key + 'Mode']: found[0], [key + 'Color']: found[1], [key + 'NoiseFloor']: found[2] },
    });
    await s.colour('room', 'own', 159);
    await s.colour('off', 'own');
    assert.deepEqual(s.of(159), after);
  }
});

test('ROOM COLOUR: two browsers never undo each other', async () => {
  const s = pretend();
  await s.colour('room', 'framecast', 159);
  await s.colour('room', 'own', 159); // and only then the other one's VR ends
  await s.colour('off', 'framecast');
  assert.deepEqual(s.of(159), OURS);
  await s.colour('off', 'own');
  assert.deepEqual(s.of(159), STANDARD);
});

test('ROOM COLOUR: no when SteamVR does not confirm it or vrcmd is missing, and a website can only send a version number', async () => {
  const silent = pretend({ live: false }); // an older SteamVR, or another headset
  assert.equal(await silent.colour('room', 'own', 159), false);
  assert.deepEqual(silent.of(159), STANDARD, 'undone');
  assert.equal(await makeRoomColour({ vrcmd: null })('room', 'own', 159), false);
  const s = pretend();
  for (const bad of ['159.x --set-settings-int a', '159', -1, 1.5, null, undefined, 1e9])
    assert.equal(await s.colour('room', 'own', bad), false);
  for (const bad of ['constructor', 'toString', undefined]) assert.equal(await s.colour(bad, 'own', 159), false);
  assert.equal(s.runs.length, 0, 'nothing reached SteamVR');
});
