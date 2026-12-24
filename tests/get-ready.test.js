// Getting VR ready before you press anything (app/get-ready.js): when the headset connects to this PC, SteamVR is
// started and your Chrome reconnected to it, so one press of the Framecast button is enough. Steam's log and
// SteamVR are pretend here: nothing starts on this PC. The log lines are real ones (Steam Frame, 2026-12-23).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'xrvp-ready-'));
process.env.XRVP_LOG = path.join(dir, 'launcher.log');
const { headsetLink, makeGetReady } = require('../app/get-ready');
test.after(() => fs.rmSync(dir, { recursive: true, force: true }));

const file = path.join(dir, 'remote_connections.txt');
const CONNECT = '[2026-12-23 21:30:35] Connect event: frame_0A1B2C3D\n';
const GONE = '[2026-12-13 23:05:59] Disconnect event: frame_0A1B2C3D\n';
const NOISE = '[2026-12-23 21:30:36] Dongle VR Mode Event: RT_EVENT_RF_THER_RANGE (00080001)\n';
const DECK = '[2026-12-20 22:00:55] Client 1000000000000000001 (DeckOLED) disconnected: told us it was offline\n';

// One pretend PC: what it's asked to do is noted in did.
function pc() {
  const p = { did: [], link: false, steamvr: false, headset: '' };
  p.tick = makeGetReady({
    link: () => p.link,
    running: async () => p.steamvr,
    state: () => p.headset,
    start: async () => {
      p.did.push('start SteamVR');
    },
    reconnect: async () => {
      p.did.push('reconnect Chrome');
      return 'ok';
    },
  });
  return p;
}

test("Steam's log says whether the headset is connected: the last such line counts, other devices don't", () => {
  for (const [text, want] of [
    ['', false],
    [CONNECT + NOISE + DECK, true],
    [CONNECT + GONE + NOISE, false],
    [GONE + CONNECT, true],
  ]) {
    fs.writeFileSync(file, text);
    assert.equal(headsetLink(file), want);
  }
  fs.writeFileSync(file, CONNECT + NOISE.repeat(6000)); // hours later: far from the end
  assert.equal(headsetLink(file), true);
  assert.equal(headsetLink(path.join(dir, 'none.txt')), false);
});

test('the headset connects: SteamVR starts, and once it sees the headset your Chrome is reconnected; each once', async () => {
  const p = pc();
  await p.tick();
  assert.deepEqual(p.did, [], 'no headset: nothing starts');
  p.link = true;
  await p.tick();
  await p.tick();
  assert.deepEqual(p.did, ['start SteamVR']);
  p.steamvr = true;
  p.headset = 'off';
  await p.tick();
  p.headset = 'on';
  await p.tick();
  await p.tick();
  assert.deepEqual(p.did, ['start SteamVR', 'reconnect Chrome']);
});

test('you close SteamVR: it stays closed until the headset connects again', async () => {
  const p = pc();
  Object.assign(p, { link: true, steamvr: true, headset: 'on' });
  await p.tick();
  p.did.length = 0;
  p.steamvr = false;
  await p.tick();
  await p.tick();
  assert.deepEqual(p.did, [], 'not started against your wish');
  p.link = false;
  await p.tick();
  p.link = true;
  await p.tick();
  assert.deepEqual(p.did, ['start SteamVR']);
});

test('you start SteamVR yourself, or start it again: your Chrome is reconnected each time', async () => {
  const p = pc();
  Object.assign(p, { steamvr: true, headset: 'on' });
  await p.tick();
  p.steamvr = false;
  await p.tick();
  p.steamvr = true;
  await p.tick();
  assert.deepEqual(p.did, ['reconnect Chrome', 'reconnect Chrome']);
});
