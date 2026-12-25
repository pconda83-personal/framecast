// BACKGROUND: Framecast without a window (app/background.js), so the button in your own Chrome works with Framecast
// closed. The real app is started with --quiet, on a port and a data folder of its own; XRVP_TEST keeps it away
// from SteamVR, the registry and your Chrome. No browser opens.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const ROOT = path.join(__dirname, '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'xrvp-quiet-'));
process.env.XRVP_LOG = path.join(tmp, 'app.log');
const { sync } = require('../app/autostart');
const { makeGetReady, whenChanged } = require('../app/get-ready');

const PORT = 47893;
const env = { ...process.env, LOCALAPPDATA: tmp, XRVP_TEST: '1', XRVP_PORT: String(PORT) };
const wait = ms => new Promise(r => setTimeout(r, ms));
const started = [];
// Runs node; its exit code and output once it ends.
const node = args => {
  const p = spawn(process.execPath, args, { cwd: ROOT, env, windowsHide: true });
  started.push(p);
  let out = '';
  p.stdout.on('data', d => (out += d));
  p.stderr.on('data', d => (out += d));
  p.done = new Promise(r => p.on('close', code => r({ code, out: out.trim() })));
  return p;
};
const log = () => (fs.existsSync(process.env.XRVP_LOG) ? fs.readFileSync(process.env.XRVP_LOG, 'utf8') : '');
const until = async (check, what) => {
  for (let i = 0; i < 150; i++, await wait(200)) if (await check()) return;
  throw new Error('timed out waiting for ' + what + '; the log:\n' + log());
};
const origin = 'chrome-extension://' + require('../app/setup').extensionId();
const saveSettings = settings => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(path.join(path.dirname(file), 'library.json'), JSON.stringify({ settings }));
};
const ask = (where, body) =>
  fetch(`http://127.0.0.1:${PORT}${where}`, {
    method: 'POST',
    headers: { Origin: origin, 'Content-Type': 'application/json' },
    body: JSON.stringify(body || {}),
  });
const file = path.join(tmp, 'Framecast', 'instance.json');
const alive = p => p.exitCode === null;
const skip =
  process.platform !== 'win32'
    ? 'Windows only'
    : require('../app/paths').findBrowser()
      ? false
      : 'needs Chrome (or Edge)';
test.after(async () => {
  for (const p of started) if (alive(p)) p.kill();
  await wait(300);
  fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
});

test(
  'BACKGROUND: with no window it answers your Chrome at once and takes its casts; one is enough; opening Framecast replaces it',
  { skip },
  async () => {
    saveSettings({ background: true });
    const quiet = node(['launcher.js', '--quiet']);
    await until(() => /background: ready/.test(log()) && fs.existsSync(file), 'the background app');
    assert.equal((await (await ask('/ping')).json()).app, 'framecast', 'the extension sees Framecast is open');
    const settings = await (await ask('/action', { action: 'settings' })).json();
    assert.equal(settings.result.minclip, 30, 'the player gets its settings');
    assert.equal((await ask('/open', { kind: 'casthere', url: 'https://example.com/watch', protocol: 1 })).status, 200);
    await until(
      () => /cast here: playing in the Computer Browser on example\.com - Framecast has no window open/.test(log()),
      'the cast',
    );
    assert.equal((await ask('/action', { action: 'clearhistory' })).status, 403, 'still only the short list');

    assert.equal((await node(['launcher.js', '--quiet']).done).code, 0, 'a second one stops by itself');
    assert.ok(alive(quiet));
    // The helper starting the app with a cast: the one already there takes it.
    const cast = 'framecast://open?kind=casthere&url=' + encodeURIComponent('https://example.org/');
    assert.equal((await node(['launcher.js', '--trusted', cast]).done).code, 0);
    await until(() => /Computer Browser on example\.org/.test(log()), 'the second cast');
    assert.ok(alive(quiet), 'and stays');

    // Framecast opened: the first thing its window does.
    const opened = await node(['-e', "require('./app/instance').handOver(null).then(r => console.log(r))"]).done;
    assert.equal(opened.out, 'false', 'the window opens');
    assert.ok(!alive(quiet) || (await quiet.done), 'the one without a window has ended');
    assert.ok(!fs.existsSync(file), 'and left nothing behind');
  },
);

test(
  'BACKGROUND: a cast with nothing running needs no window; and it never takes the place of an open one',
  { skip },
  async () => {
    fs.rmSync(process.env.XRVP_LOG, { force: true });
    const cast = 'framecast://open?kind=casthere&url=' + encodeURIComponent('https://example.net/');
    const quiet = node(['launcher.js', '--trusted', cast]);
    await until(() => /Computer Browser on example\.net/.test(log()) && fs.existsSync(file), 'the cast');
    assert.doesNotMatch(log(), /opened start page/);
    quiet.kill();
    await quiet.done;
    fs.rmSync(file, { force: true });

    const window = node([
      '-e',
      "require('./app/instance').listen(r => console.log('asked', JSON.stringify(r)), () => process.exit(3))",
    ]);
    await until(() => fs.existsSync(file), 'the window');
    assert.equal((await node(['launcher.js', '--quiet']).done).code, 0);
    assert.ok(alive(window), 'the window stays');
    window.kill();
    assert.equal((await window.done).out, '', 'and was asked nothing: it did not jump to its home page');
    fs.rmSync(file, { force: true });
  },
);

test('BACKGROUND: Framecast closed: stays ready without its window, unless you turned that off or another copy takes over', async () => {
  const { afterClose, willBeReplaced } = require('../app/background');
  const calls = [];
  const start = args => calls.push(args);
  const before = process.env.XRVP_TEST;
  delete process.env.XRVP_TEST;
  try {
    assert.equal(afterClose({ start, on: false }), false, 'turned off');
    assert.equal(afterClose({ start, on: true }), true);
    assert.deepEqual(calls, [['--quiet', '--after=' + process.pid]]);
    willBeReplaced();
    assert.equal(afterClose({ start, on: true }), false, 'restarting, or replaced by another copy');
  } finally {
    if (before !== undefined) process.env.XRVP_TEST = before;
  }
});

test("BACKGROUND: the switch adds Framecast to Windows' startup apps and takes it off again, and touches nothing when it's right", async () => {
  let value = null;
  const did = [];
  const ask = async ([what, , , , ...rest]) => {
    if (what === 'query') return value;
    did.push(what);
    if (what === 'add') value = '    Framecast    REG_SZ    ' + rest[rest.indexOf('/d') + 1];
    else value = null;
    return '';
  };
  const exe = 'D:\\Apps\\Framecast\\Framecast.exe';
  assert.equal(await sync(true, { ask, exe }), 'on');
  assert.match(value, /"D:\\Apps\\Framecast\\Framecast\.exe" --quiet$/);
  assert.equal(await sync(true, { ask, exe }), 'same');
  assert.equal(await sync(true, { ask, exe: 'E:\\New\\Framecast.exe' }), 'on', 'the folder moved');
  assert.equal(await sync(false, { ask, exe }), 'off');
  assert.equal(await sync(false, { ask, exe }), 'same');
  assert.deepEqual(did, ['add', 'add', 'delete']);
  assert.equal(await sync(true, { ask, exe: null }), 'source', 'run from source: left alone');
  const uninstall = fs.readFileSync(path.join(ROOT, 'app', 'uninstall.ps1'), 'utf8');
  assert.match(
    uninstall,
    /Remove-ItemProperty 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run' -Name \$name/,
  );
});

test('ONLY WHEN YOU ASK: for a new user nothing starts with Windows or stays after closing', async () => {
  fs.rmSync(path.join(path.dirname(file), 'library.json'), { force: true });
  const code = "console.log(require('./app/library').settings().background)";
  assert.equal((await node(['-e', code]).done).out, 'false'); // a data folder without settings
});

test('ONLY WHEN YOU ASK: started by Windows from before, with that off now: it ends at once', { skip }, async () => {
  fs.rmSync(process.env.XRVP_LOG, { force: true });
  saveSettings({ background: false });
  assert.equal((await node(['launcher.js', '--quiet']).done).code, 0);
  assert.doesNotMatch(log(), /background: ready/);
});

test('ONLY WHEN YOU ASK: opening Framecast starts SteamVR at once, headset or not, and once', async () => {
  const did = [];
  let up = false;
  const look = opened =>
    makeGetReady({
      opened,
      link: () => false,
      running: async () => up,
      state: () => '',
      start: async () => did.push('start'),
      reconnect: async () => 'ok',
    });
  const tick = look(true);
  await tick();
  await tick();
  assert.deepEqual(did, ['start'], 'once: if you close SteamVR it stays closed');
  await look(false)();
  up = true;
  await look(true)();
  assert.deepEqual(did, ['start'], 'not without being opened, nor when SteamVR is already on');
});

test('ONLY WHEN YOU ASK: after a cast it closes by itself, but never during a long film', async () => {
  const { finished } = require('../app/background');
  const hour = 60 * 60 * 1000,
    yes = async () => true,
    no = async () => false;
  assert.equal(await finished({ on: false, idle: 2 * hour, running: yes }), false, 'SteamVR is on: a long film');
  assert.equal(await finished({ on: false, idle: 2 * hour, running: no }), true);
  assert.equal(await finished({ on: false, idle: 1000, running: no }), false, 'just used');
  assert.equal(await finished({ on: true, idle: 2 * hour, running: no }), false, 'kept ready, as you chose');
});

test('BACKGROUND: all day with no headset it does next to nothing; turning the headset on starts SteamVR', async () => {
  let link = false,
    looked = 0;
  const did = [];
  const tick = makeGetReady({
    onlyLinked: true,
    link: () => link,
    running: async () => (looked++, false),
    state: () => '',
    start: async () => did.push('start'),
    reconnect: async () => 'ok',
  });
  await tick();
  await tick();
  assert.equal(looked, 0, 'SteamVR not even looked for');
  link = true;
  await tick();
  await tick();
  assert.deepEqual(did, ['start'], 'once');
  const f = path.join(tmp, 'steam.txt');
  let reads = 0;
  const read = whenChanged(f, () => ++reads);
  read();
  fs.writeFileSync(f, 'a');
  read();
  read();
  assert.equal(reads, 1, "Steam's log is read again only when it has changed");
});
