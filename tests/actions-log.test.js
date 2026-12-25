// Every app action a button calls (app/actions.js) is written to launcher.log, so when a button
// "does nothing" the log shows whether the app was asked at all. Runs the real actions with a pretend
// browser, in a temporary data folder; only actions that open nothing on this PC are called.
const os = require('os');
const fs = require('fs');
const path = require('path');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'xrvp-actions-'));
process.env.LOCALAPPDATA = tmp;
process.env.XRVP_LOG = path.join(tmp, 'test.log');
process.env.XRVP_FROZEN_MS = '300'; // a frozen window is noticed quickly here

const test = require('node:test');
const assert = require('node:assert/strict');
global.fetch = async () => {
  throw new Error('offline in tests');
}; // likes and update checks stay on this PC
const { makeAppAction } = require('../app/actions');

const browser = { pages: async () => [] };
const act = makeAppAction({ browser, exe: 'not-started', goHome: async () => {}, openPage: async () => {} });
const logText = () => fs.readFileSync(process.env.XRVP_LOG, 'utf8');

// The buttons' actions (App home, the page panel, the VR menu), with an argument that keeps them on this PC.
const ACTIONS = [
  ['settings'],
  ['setsetting', { name: 'straight', value: true }],
  ['favs'],
  ['history'],
  ['clearhistory'],
  ['adult'],
  ['setadult', { on: false }],
  ['setpin', ''],
  ['mostliked'],
  ['recentliked'],
  ['errors'],
  ['copyreport', 'none'],
  ['dismiss', 'none'],
  ['update'],
  ['skipupdate', '9.9.9'],
  ['updates', 'off'],
  ['openinchrome', 'javascript:alert(1)'],
  ['backtochrome', { url: 'not a web address' }],
  ['backtomine', 'javascript:alert(1)'],
];

test('each action a button calls is written to the log', async () => {
  for (const [action, arg] of ACTIONS) {
    await act(action, arg).catch(() => {});
    assert.match(logText(), new RegExp('app button: ' + action + '\\b'), action + ' is logged');
  }
});

test("a link that isn't a web address is refused, not opened", async () => {
  assert.equal(await act('openinchrome', 'javascript:alert(1)'), 'bad url');
  assert.equal(await act('backtochrome', { url: 'file:///C:/x' }), 'bad url');
  assert.equal(await act('framecast', { url: 'javascript:alert(1)' }), 'bad url');
  assert.equal(await act('backtomine', { url: 'file:///C:/x', why: 'stops' }), 'bad url');
});

test('YOUTUBE: the app presses Cast in VR once per video you picked, only on YouTube, only once Chrome is in front', async () => {
  const did = [];
  const here = makeAppAction({
    browser,
    exe: 'not-started',
    goHome: async () => {},
    openPage: async () => {},
    open: args => did.push(args[0]),
    focusChrome: async () => did.push('in front'),
    press: async button => did.push('press ' + button) && 'pressed',
  });
  const url = 'https://www.youtube.com/watch?v=aaaaaaaaaaa';
  assert.equal(await here('presscast', { button: 'b', url }), 'not picked', 'you picked nothing');
  await here('backtomine', { url, why: 'youtube' });
  assert.match(did[0], /watch/, 'it opens in your Chrome');
  assert.equal(await here('presscast', { button: 'b', url: 'https://example.com/' }), 'not picked', 'another site');
  assert.equal(await here('presscast', { button: 'b', url }), 'pressed');
  assert.deepEqual(did.slice(1), ['in front', 'press b']);
  assert.equal(await here('presscast', { button: 'b', url }), 'not picked', 'once');
  await here('backtomine', { url, why: 'youtube' });
  await here('vrstarting');
  assert.equal(await here('presscast', { button: 'b', url }), 'not picked', 'you had started VR yourself');
  await here('backtomine', { url, why: 'stops' });
  assert.equal(await here('presscast', { button: 'b', url }), 'not picked', 'a page sent back for another reason');
});

test('YOUTUBE: a video that must stay in the Framecast Browser says so (your Chrome could not show it, or it was playing here)', async () => {
  const opened = [];
  const here = makeAppAction({
    browser,
    exe: 'not-started',
    goHome: async () => {},
    openPage: async (url, extra) => opened.push(extra.stay),
  });
  await here('reopen', { url: 'https://example.com/v', t: 5 });
  assert.deepEqual(opened, [true]);
  const source = fs.readFileSync(path.join(__dirname, '..', 'app', 'actions.js'), 'utf8');
  assert.match(
    source,
    /action === 'framecast'[\s\S]{0,400}stay: true/,
    'also when your Chrome could not read the video',
  );
});

test('VR ended by SteamVR: the app presses Cast in VR on that page again, a moment later', async () => {
  let pressed = 0;
  const page = {
    evaluate: async fn => {
      global.window = { __xrvp: { session: null, autoGo: () => ++pressed > 0 } };
      try {
        return fn();
      } finally {
        delete global.window;
      }
    },
  };
  assert.equal(await act('vrrestart', null, page), 'ok');
  assert.equal(pressed, 0, 'not straight away: SteamVR is still switching');
  await new Promise(r => setTimeout(r, 1200));
  assert.equal(pressed, 1);
  assert.match(logText(), /VR started again after SteamVR ended it/);
});

// Lost SteamVR (page/panel.js): the app restarts its window, but not twice in 2 minutes, and only
// for a web address. These cases stop before anything starts, so the test app keeps running.
test('restart the window: refused for a bad link, and soon after the last restart', async () => {
  assert.equal(await act('restartwindow', { url: 'javascript:alert(1)' }), 'bad url');
  const { DATA } = require('../app/paths');
  fs.mkdirSync(DATA, { recursive: true });
  fs.writeFileSync(path.join(DATA, 'restarted.json'), JSON.stringify({ at: Date.now() - 60000 }));
  assert.equal(await act('restartwindow', { url: 'https://example.com/v', t: 12 }), 'recent');
  assert.match(logText(), /lost SteamVR again soon after a restart/);
});

// After VR: a window that draws is left alone; one that doesn't answer is frozen (restarted, but here
// just restarted above, so it's only logged and this test app keeps running).
test('after leaving VR: a frozen window is noticed, a working one left alone', async () => {
  const shot = { pages: async () => [{ screenshot: async () => Buffer.alloc(1) }] };
  makeAppAction({ browser: shot, exe: 'x', goHome: async () => {}, openPage: async () => {} }).watchAfterVR(null);
  const frozen = { pages: () => new Promise(() => {}) }; // never answers
  makeAppAction({ browser: frozen, exe: 'x', goHome: async () => {}, openPage: async () => {} }).watchAfterVR({
    url: 'https://example.com/v',
    t: 5,
  });
  await new Promise(r => setTimeout(r, 3000 + 300 + 200));
  assert.equal((logText().match(/window froze after VR/g) || []).length, 1, 'only the frozen one');
});

test('restart the window: the new copy gets the page, --trusted, and waits for this one', () => {
  const { restartArgs } = require('../app/actions');
  const args = restartArgs('framecast-beta:open?url=x');
  assert.match(args[0], /launcher\.js$/, 'from source, Node runs launcher.js');
  assert.deepEqual(args.slice(1), ['framecast-beta:open?url=x', '--trusted', '--after=' + process.pid]);
});

test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
