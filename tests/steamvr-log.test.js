// SteamVR's side of a VR start (app/steamvr-log.js): which lines of SteamVR's log are kept, how
// they are shortened (no folders, no Chrome command line), what they say went wrong, and reading
// only what SteamVR added since VR was started. The sample lines are real ones from vrserver.txt.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'xrvp-steamvr-'));
process.env.XRVP_LOG = path.join(dir, 'launcher.log'); // the app's log goes here, not the app folder
const {
  summarize,
  diagnose,
  makeWatcher,
  findServerLog,
  headsetState,
  chromaKey,
  neverConnected,
  staleChrome,
} = require('../app/steamvr-log');

const T = 'Fri Dec 04 2026 22:42:';
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const VRCMD = 'C:\\Program Files (x86)\\Steam\\steamapps\\common\\SteamVR\\bin\\win64\\vrcmd.exe';
const LINES = {
  connect: `${T}20.862 [Info] - New Connect message from ${CHROME} (VRApplication_OpenXRInstance) (Args: --type=utility --user-data-dir=C:\\Users\\Someone\\AppData\\Local\\Framecast-Beta\\profile /prefetch:14) 27464 `,
  scene: `${T}21.060 [Info] - Changing app type for 27464: chrome: Transition from VRApplication_OpenXRInstance to VRApplication_OpenXRScene`,
  dropped: `${T}21.295 [Info] - Process 27464: chrome disconnected (Thread(0x000002104E1024A0/0x000)`,
  back: `${T}21.360 [Info] - New Connect message from ${CHROME} (VRApplication_OpenXRInstance) (Args: --type=utility) 27464 `,
  vrcmd: `${T}22.045 [Info] - New Connect message from ${VRCMD} (VRApplication_Background) (Args: --hidedashboard) 53584 `,
  menu: `${T}22.100 [Info] - vrlink: received EVTYPE_OPEN_DASHBOARD open_dashboard`,
  asked: `${T}22.090 [Info] - vrlink: received VTE_DASHBOARD_REQUEST_C_TO_S reason=vrcmd`,
  gone: `${T}50.882 [Info] - Doing NoMoreSceneAppTransition because system.generated.openxr.google chrome 158.chrome.exe exited after 57.413272 seconds`,
  noise: `${T}21.081 [Info] - vrlink: CreateSwapTextureSet: 6072x3036(27) 9`,
};

test('each kept SteamVR line becomes a short sentence with its time', () => {
  assert.equal(summarize(LINES.connect), '22:42:20.862 chrome connected as OpenXRInstance');
  assert.equal(summarize(LINES.scene), '22:42:21.060 chrome: OpenXRInstance -> OpenXRScene');
  assert.equal(summarize(LINES.dropped), '22:42:21.295 chrome disconnected');
  assert.equal(summarize(LINES.vrcmd), '22:42:22.045 vrcmd --hidedashboard');
  assert.equal(summarize(LINES.menu), '22:42:22.100 SteamVR menu opened');
  assert.equal(summarize(LINES.asked), '22:42:22.090 SteamVR menu asked for by vrcmd');
  assert.equal(summarize(LINES.gone), '22:42:50.882 VR app ended after 57 s');
});

test("ROOM COLOUR: SteamVR's setting is read from the last line about it in its log", () => {
  const file = path.join(dir, 'colour.txt');
  const says = (...lines) => {
    fs.writeFileSync(file, lines.map(l => `${T}21.000 [Info] - vrlink: ${l}\n`).join(''));
    return chromaKey(file);
  };
  const on = 'Host chroma key settings: mode 2, color 5, noise floor 77';
  assert.deepEqual(says(on, 'something else'), { mode: 2, color: 5, spread: 77 });
  assert.deepEqual(says(on, 'Host chroma key settings: mode 0, color 2, noise floor 0'), {
    mode: 0,
    color: 2,
    spread: 0,
  });
  assert.equal(says('something else'), null);
  assert.equal(chromaKey(path.join(dir, 'missing.txt')), null);
});

test('everything else is skipped, and no folder or command line is ever kept', () => {
  assert.equal(summarize(LINES.noise), null);
  assert.equal(summarize(''), null);
  for (const line of Object.values(LINES)) {
    const out = summarize(line) || '';
    assert.doesNotMatch(out, /Users|Someone|Program Files|user-data-dir|\\/);
  }
});

test('diagnose: Chrome losing the view right after starting is found', () => {
  const lines = ['connect', 'scene', 'dropped', 'back', 'vrcmd'].map(k => summarize(LINES[k]));
  assert.match(diagnose(lines), /Chrome lost the VR view right after starting/);
});

test('diagnose: a healthy start, or one that only shows the menu, is not a problem', () => {
  assert.equal(diagnose(['connect', 'scene', 'vrcmd', 'menu'].map(k => summarize(LINES[k]))), '');
  assert.equal(diagnose(['connect', 'scene', 'gone'].map(k => summarize(LINES[k]))), ''); // ended normally
  assert.equal(diagnose([]), '');
});

test('diagnose: Chrome connecting but never becoming the VR app is reported', () => {
  assert.equal(diagnose([summarize(LINES.connect)]), 'Chrome never became the VR app');
});

test('diagnose: a drop followed by a real restart of VR is not a problem', () => {
  const lines = ['connect', 'scene', 'dropped', 'back', 'scene'].map(k => summarize(LINES[k]));
  assert.equal(diagnose(lines), '');
});

test('the watcher reads only what SteamVR added after mark(), and writes it to the app log', () => {
  const file = path.join(dir, 'vrserver.txt');
  fs.writeFileSync(file, LINES.dropped + '\n'); // from an earlier start: must not count
  const w = makeWatcher(file);
  assert.deepEqual(w.read(), { lines: [], problem: '' }); // nothing before mark()
  w.mark();
  fs.appendFileSync(file, [LINES.connect, LINES.noise, LINES.scene, LINES.dropped, LINES.back].join('\r\n') + '\r\n');
  const r = w.report('4 s after VR started');
  assert.equal(r.lines.length, 4);
  assert.match(r.problem, /lost the VR view/);
  const written = fs.readFileSync(process.env.XRVP_LOG, 'utf8');
  assert.match(written, /\[steamvr\] 4 s after VR started: 4 lines -- Chrome lost the VR view/);
  assert.match(written, /\[steamvr\]\s+22:42:21.295 chrome disconnected/);
});

test('the watcher: SteamVR restarted (its log started over) is read from the top', () => {
  const file = path.join(dir, 'restart.txt');
  fs.writeFileSync(file, 'x'.repeat(5000) + '\n');
  const w = makeWatcher(file);
  w.mark();
  fs.writeFileSync(file, LINES.connect + '\n' + LINES.scene + '\n'); // shorter: a new log
  assert.equal(w.read().lines.length, 2);
});

test('the watcher: no SteamVR log found says so in the app log, and never throws', () => {
  const w = makeWatcher(null);
  w.mark();
  assert.deepEqual(w.report('VR ended'), { lines: [], problem: '' });
  assert.match(fs.readFileSync(process.env.XRVP_LOG, 'utf8'), /\[steamvr\] its log \(vrserver.txt\) was not found/);
  const gone = makeWatcher(path.join(dir, 'missing.txt'));
  gone.mark();
  assert.deepEqual(gone.read(), { lines: [], problem: '' });
});

test("SteamVR's log is found next to Steam, from where vrcmd.exe is", () => {
  const steam = path.join(dir, 'Steam'),
    bin = path.join(steam, 'steamapps', 'common', 'SteamVR', 'bin', 'win64');
  fs.mkdirSync(bin, { recursive: true });
  fs.mkdirSync(path.join(steam, 'logs'));
  fs.writeFileSync(path.join(steam, 'logs', 'vrserver.txt'), '');
  assert.equal(findServerLog(path.join(bin, 'vrcmd.exe')), path.join(steam, 'logs', 'vrserver.txt'));
});

test('the player closes the SteamVR menu once, before VR starts, never again on a visibility change', () => {
  // Closing it after VR started made SteamVR switch the view twice, and closing it on every
  // "covered" made it switch over and over: both made the start flicker.
  const src = fs.readFileSync(path.join(__dirname, '..', 'page', 'vr-session.js'), 'utf8');
  // The one other place: the desktop Framecast itself opened for Chrome's passthrough question (NO MENU SWITCH test).
  assert.equal(src.match(/askApp\('hidedash'\)/g).length, 2);
  assert.equal(src.match(/if \(desktop\) askApp\('hidedash'\)/g).length, 1);
  assert.ok(
    src.indexOf("await askApp('hidedash')") < src.indexOf("requestSession('immersive-ar')"),
    'closed before VR is asked for',
  );
  assert.doesNotMatch(src, /The SteamVR menu is open/);
});

test("headsetState: the last headset line in SteamVR's log says whether the Steam Frame is connected", () => {
  // Real lines from vrserver.txt (headset test, 2026-12-12: the headset was off).
  const off =
    'Sat Dec 12 2026 19:30:09.067 [Info] - Refusing connect from 18100: chrome because VRInitError_Driver_WirelessHmdNotConnected';
  const none =
    'Sat Dec 12 2026 19:29:52.864 [Info] - No connected devices found. Returning best error VRInitError_Driver_WirelessHmdNotConnected';
  const on = 'Fri Dec 11 2026 21:18:55.861 [Info] - vrlink: Connection active at 39.141431';
  const asleep = 'Fri Dec 11 2026 22:04:45.076 [Info] - vrlink: Connection inactive at 2788.356484';
  const file = path.join(dir, 'headset.txt');
  for (const [lines, want] of [
    [[none], 'off'],
    [[none, on], 'on'],
    [[on, asleep], 'off'],
    [[on, asleep, on], 'on'],
    [[on, off], 'off'],
    [[LINES.noise], ''],
    [[], ''],
  ]) {
    fs.writeFileSync(file, lines.concat(LINES.noise).join('\r\n') + '\r\n');
    assert.equal(headsetState(file), want, lines.join(' | '));
  }
  assert.equal(headsetState(path.join(dir, 'missing.txt')), '', 'no log: unknown, never throws');
  assert.equal(headsetState(null), '');
});

test('staleChrome: your Chrome used VR in a SteamVR session that has ended since it started', () => {
  const d = path.join(dir, 'stale');
  fs.mkdirSync(d);
  const now = path.join(d, 'vrserver.txt'),
    before = path.join(d, 'vrserver.previous.txt');
  // Real lines (headset test, 2026-12-12): your Chrome, and the Framecast Browser (names its profile folder).
  const mine = t =>
    `${t} [Info] - New Connect message from ${CHROME} (VRApplication_OpenXRInstance) (Args: --type=utility --utility-sub-type=device.mojom.XRDeviceService --lang=en-US) 18100 `;
  const app = t =>
    `${t} [Info] - New Connect message from ${CHROME} (VRApplication_OpenXRInstance) (Args: --type=utility --user-data-dir=C:\\Users\\Someone\\AppData\\Local\\Framecast-Beta\\profile) 27464 `;
  const at = s => new Date(s).getTime();
  fs.writeFileSync(before, [LINES.noise, mine('Fri Dec 11 2026 21:41:13.854')].join('\r\n'));
  fs.writeFileSync(now, mine('Sat Dec 12 2026 21:08:47.485'));
  // Started after the earlier session: fine while SteamVR runs; once it's off, the current one has ended too
  assert.equal(staleChrome(at('Sat Dec 12 2026 19:38:17'), true, now), false);
  assert.equal(staleChrome(at('Sat Dec 12 2026 19:38:17'), false, now), true);
  // Open since before the earlier session, which it used: broken, SteamVR running or not
  assert.equal(staleChrome(at('Fri Dec 11 2026 20:00:00'), true, now), true);
  // Used VR only before it started (that was another Chrome): fine
  assert.equal(staleChrome(at('Fri Dec 11 2026 22:00:00'), true, now), false);
  // Only the Framecast Browser used the earlier session: your Chrome never linked to it
  fs.writeFileSync(before, app('Fri Dec 11 2026 21:38:44.545'));
  assert.equal(staleChrome(at('Fri Dec 11 2026 20:00:00'), true, now), false);
  // No logs, or no log found: never stale
  assert.equal(staleChrome(0, false, path.join(d, 'missing.txt')), false);
  assert.equal(staleChrome(0, false, null), false);
});

test('makeLinkCheck: broken only once the headset has been connected for 15 s without a break', async () => {
  const { makeLinkCheck } = require('../app/steamvr-log');
  let on = true,
    state = 'on',
    time = 1000;
  const broken = makeLinkCheck({ running: async () => on, state: () => state, now: () => time });
  assert.equal(await broken(), false);
  time += 14000;
  assert.equal(await broken(), false);
  state = 'off';
  assert.equal(await broken(), false, 'headset off: starts over');
  state = 'on';
  time += 2000;
  assert.equal(await broken(), false);
  time += 15000;
  assert.equal(await broken(), true);
  on = false;
  assert.equal(await broken(), false, 'SteamVR off: not the link');
});

test('the headset connected hours ago: still known, however much SteamVR wrote since', () => {
  const file = path.join(dir, 'long.txt');
  fs.writeFileSync(
    file,
    'Wed Dec 23 2026 21:32:38.873 [Info] - vrlink: Connection active at 2.721384\n' + (LINES.noise + '\n').repeat(8000),
  );
  assert.ok(fs.statSync(file).size > 512 * 1024);
  assert.equal(headsetState(file), 'on');
});

test('STUCK: whether a headset has connected at all since SteamVR started', () => {
  const file = path.join(dir, 'never.txt');
  const off = `${T}21.000 [Info] - No connected devices found. Returning best error VRInitError_Driver_WirelessHmdNotConnected\n`;
  fs.writeFileSync(file, off);
  assert.equal(neverConnected(file), true);
  fs.writeFileSync(
    file,
    off + `${T}22.000 [Info] - vrlink: Connection active at 1.404187\n${T}30.000 [Info] - other\n`,
  );
  assert.equal(neverConnected(file), false);
  assert.equal(neverConnected(path.join(dir, 'gone.txt')), false, 'no log: never restart on a guess');
});
