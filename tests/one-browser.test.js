// Two browsers, one headset (app/one-browser.js): SteamVR drops the picture of the browser that connected last.
// The log lines are SteamVR's own, from the headset test of 24 December 2026, shortened.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'xrvp-one-'));
process.env.XRVP_LOG = path.join(dir, 'test.log');
test.after(() => fs.rmSync(dir, { recursive: true, force: true }));
const { connectedChromes, inTheWay, makeOneBrowser } = require('../app/one-browser');
const { makeWatcher } = require('../app/steamvr-log');

const T = 'Thu Dec 24 2026 10:06:43.960 [Info] - ';
const EXE = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PROFILE = {
  own: '',
  framecast: ' --user-data-dir=C:\\Users\\Someone\\AppData\\Local\\Framecast-Beta\\profile --no-pre-read-main-dll',
};
const start = `${T}vrserver 2.19.7 startup with PID=8268, config=C:\\Steam\\config\n`;
const connect = (who, pid) =>
  `${T}New Connect message from ${EXE} (VRApplication_OpenXRInstance) (Args: --type=utility${PROFILE[who]} --mojo)\n` +
  `${T}AppInfoManager.ProcessConnected BEGIN ${pid} ${EXE} 9 system.generated.openxr.google chrome 159.chrome.exe\n`;
const leave = pid => `${T}Process ${pid}: chrome disconnected (Thread(0x00000223C9F82CA0/0x000)\n`;
const scene = pid =>
  `${T}Changing app type for ${pid}: chrome: Transition from VRApplication_OpenXRInstance to VRApplication_OpenXRScene\n` +
  `${T}AppInfoManager.ProcessConnected BEGIN ${pid} ${EXE} 10 system.generated.openxr.google chrome 159.chrome.exe\n`;

// A pretend SteamVR: ending a Chrome's VR part writes that it left, then that a new one connected, as Chrome does.
function pretend(text, { back = true } = {}) {
  const file = path.join(dir, `log-${Math.random()}.txt`);
  fs.writeFileSync(file, text);
  const ended = [];
  const putFirst = makeOneBrowser({
    file,
    chrome: async () => true,
    every: 5,
    waitMs: 150,
    end: pid => {
      const { who } = connectedChromes(fs.readFileSync(file, 'utf8')).find(c => c.pid === pid);
      ended.push(pid);
      if (back) fs.appendFileSync(file, leave(pid) + connect(who, pid + 1000));
    },
  });
  return { putFirst, ended, order: () => connectedChromes(fs.readFileSync(file, 'utf8')).map(c => c.who) };
}

test('CLASH: which Chromes are connected, in order, also after SteamVR starts again', () => {
  const text = start + connect('own', 1) + connect('framecast', 2) + scene(2);
  assert.deepEqual(connectedChromes(text), [
    { pid: 1, who: 'own' },
    { pid: 2, who: 'framecast' },
  ]);
  assert.deepEqual(connectedChromes(text + leave(1)), [{ pid: 2, who: 'framecast' }]);
  assert.deepEqual(connectedChromes(text + start), []);
  assert.deepEqual(connectedChromes(''), []);
});

test('CLASH: workflow 1, casting from the Framecast Browser with your Chrome connected first: yours moves behind', async () => {
  const p = pretend(start + connect('own', 1) + connect('framecast', 2));
  assert.equal(await p.putFirst('framecast'), 'moved');
  assert.deepEqual(p.ended, [1]);
  assert.deepEqual(p.order(), ['framecast', 'own']);
});

test('CLASH: workflow 2, casting from your Computer Browser after the Framecast Browser: that one moves behind', async () => {
  const p = pretend(start + connect('framecast', 1) + connect('own', 2));
  assert.equal(await p.putFirst('own'), 'moved');
  assert.deepEqual(p.ended, [1]);
  assert.deepEqual(p.order(), ['own', 'framecast']);
});

test('CLASH: going back and forth between the two browsers: the one that casts is first each time', async () => {
  const p = pretend(start + connect('own', 1) + connect('framecast', 2));
  for (const who of ['framecast', 'own', 'framecast']) {
    assert.equal(await p.putFirst(who), 'moved');
    assert.equal(p.order()[0], who);
  }
});

test('CLASH: nothing in the way: no browser is touched', async () => {
  for (const [who, text] of [
    ['own', start + connect('own', 1)],
    ['framecast', start + connect('framecast', 1) + connect('own', 2)],
  ]) {
    const p = pretend(text);
    assert.equal(await p.putFirst(who), 'first');
    assert.deepEqual(p.ended, []);
  }
  const p = pretend(start + connect('own', 1));
  assert.equal(await p.putFirst('framecast'), 'not connected', 'never seen by SteamVR: your Chrome is left alone');
  assert.deepEqual(p.ended, []);
  assert.deepEqual(inTheWay([], 'own'), []);
});

test("CLASH: the other browser can't be moved: said so, without waiting long", async () => {
  const p = pretend(start + connect('own', 1) + connect('framecast', 2), { back: false });
  const t = Date.now();
  assert.equal(await p.putFirst('framecast'), 'failed');
  assert.ok(Date.now() - t < 1000);
});

test('CLASH: the picture counts as dropped only when the browser that casts left, not the other one', () => {
  const file = path.join(dir, 'held.txt');
  fs.writeFileSync(file, start);
  const w = makeWatcher(file);
  w.mark();
  fs.appendFileSync(file, scene(2) + leave(1) + connect('own', 3));
  assert.equal(w.read().problem, '', 'your Chrome reconnected: the picture is fine');
  w.mark(); // the next start
  fs.appendFileSync(file, scene(2) + leave(2) + connect('framecast', 2));
  assert.match(w.read().problem, /lost the VR view/);
});
