// app/buttons.js and app/vr-input: the Steam Frame buttons Chrome doesn't pass on, read from SteamVR
// by a helper and sent to the VR page. The real helper needs SteamVR and a headset (docs/CONTROLS.md
// has the headset test); here a stand-in script prints what it would, and the real one is checked
// for failing politely without SteamVR.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const LOG = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'fc-buttons-')), 'test.log');
process.env.XRVP_LOG = LOG;
const buttons = require('../app/buttons');
const INPUT = path.join(__dirname, '..', 'app', 'vr-input');
const win = process.platform === 'win32' ? false : 'needs Windows PowerShell';

// A page that records what the app sends it.
const fakePage = () => {
  const got = [];
  return {
    got,
    evaluate: async (fn, a, d) => {
      got.push([a, d]);
    },
  };
};
const exited = child => new Promise(r => child.on('exit', r));
const logText = () => (fs.existsSync(LOG) ? fs.readFileSync(LOG, 'utf8') : '');

test('each helper line reaches the page as onButton(action, down); presses are logged', { skip: win }, async () => {
  const script = path.join(path.dirname(LOG), 'fake.ps1');
  fs.writeFileSync(
    script,
    "Write-Output 'app framecast.player'; Write-Output 'ready'; Write-Output 'down like'; Write-Output 'up like'; Write-Output 'down rotateright'\n",
  );
  const page = fakePage();
  await exited(buttons.start(page, { script }));
  await new Promise(r => setTimeout(r, 100));
  assert.deepEqual(page.got, [
    ['like', true],
    ['like', false],
    ['rotateright', true],
  ]);
  const log = logText();
  assert.match(log, /buttons: app framecast\.player/);
  assert.match(log, /buttons: ready/);
  assert.match(log, /button: like/);
  assert.match(log, /button: rotateright/);
  assert.doesNotMatch(log, /button: up/, 'let-gos are not logged');
});

test('the real helper, without SteamVR: says why, and stops', { skip: win }, async () => {
  const page = fakePage();
  await exited(buttons.start(page, { dll: path.join(os.tmpdir(), 'no-such-openvr_api.dll') }));
  assert.match(logText(), /buttons: error can't load/);
  assert.deepEqual(page.got, []);
});

test('stop ends the helper', { skip: win }, async () => {
  const script = path.join(path.dirname(LOG), 'wait.ps1');
  fs.writeFileSync(script, "Write-Output 'ready'; Start-Sleep 30\n");
  const child = buttons.start(fakePage(), { script });
  await new Promise(r => setTimeout(r, 1500));
  const done = exited(child);
  buttons.stop();
  await done;
  assert.ok(child.killed);
});

test(
  'Cast here (no page): presses wait until take() collects them; take() waits for one, else answers empty',
  { skip: win },
  async () => {
    const script = path.join(path.dirname(LOG), 'cast.ps1');
    fs.writeFileSync(
      script,
      "Write-Output 'ready'; Write-Output 'down rotateright'; Write-Output 'up rotateright'; Start-Sleep 30\n",
    );
    const child = buttons.start(null, { script });
    assert.deepEqual(await buttons.take(15000), [['rotateright', true]], 'waits for the first press');
    await new Promise(r => setTimeout(r, 300));
    assert.deepEqual(await buttons.take(100), [['rotateright', false]], 'then the ones since');
    assert.deepEqual(await buttons.take(100), [], 'none: empty after the wait');
    const older = buttons.take(5000),
      newer = buttons.take(5000);
    assert.deepEqual(await older, [], 'a newer take answers the older one');
    const done = exited(child);
    buttons.stop();
    assert.deepEqual(await newer, [], 'stop answers the waiting take');
    await done;
  },
);

test('Cast here: nobody collecting keeps only the latest 50 presses', { skip: win }, async () => {
  const script = path.join(path.dirname(LOG), 'many.ps1');
  fs.writeFileSync(script, '1..60 | ForEach-Object { Write-Output "down a$_" }\n');
  await exited(buttons.start(null, { script }));
  await new Promise(r => setTimeout(r, 200));
  const got = await buttons.take(100);
  assert.equal(got.length, 50);
  assert.deepEqual(got[0], ['a11', true]);
  assert.deepEqual(got.at(-1), ['a60', true]);
  buttons.stop();
});

test('SteamVR files: actions, Frame default bindings and the app manifest agree', () => {
  const read = f => JSON.parse(fs.readFileSync(path.join(INPUT, f), 'utf8'));
  const actions = read('actions.json'),
    binds = read('bindings_frame_controller.json'),
    app = read('framecast.vrmanifest');
  const names = actions.actions.map(a => a.name);
  const bound = binds.bindings['/actions/player'].sources.map(s => s.inputs.click.output);
  assert.deepEqual(
    [...bound].sort(),
    [...names].sort(),
    'every action has a default button, and nothing else is bound',
  );
  for (const n of names) assert.ok(actions.localization[0][n], "a name in SteamVR's bindings screen: " + n);
  assert.equal(actions.default_bindings[0].binding_url, 'bindings_frame_controller.json');
  assert.equal(binds.controller_type, 'frame_controller');
  assert.equal(app.applications[0].app_key, 'framecast.player');
  assert.equal(app.applications[0].action_manifest_path, 'actions.json', 'relative: the app folder can move');
  // The default buttons agreed in docs/CONTROLS.md.
  const by = Object.fromEntries(
    binds.bindings['/actions/player'].sources.map(s => [s.inputs.click.output.split('/').pop(), s.path]),
  );
  assert.deepEqual(by, {
    like: '/user/hand/right/input/x',
    favourite: '/user/hand/right/input/y',
    menu: '/user/hand/right/input/bumper',
    fullpassthrough: '/user/hand/left/input/bumper',
    rotateleft: '/user/hand/left/input/dpad_left',
    rotateright: '/user/hand/left/input/dpad_right',
    formatnext: '/user/hand/left/input/dpad_up',
    formatprev: '/user/hand/left/input/dpad_down',
  });
});
