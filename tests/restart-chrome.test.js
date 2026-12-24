// Restart my browser (app/windows.js restartOwnChrome): Chrome is closed and started again on the same
// profile with --restore-last-session; any other Chrome is left alone. Uses its own hidden Chromes on
// test profiles, never yours. Windows only; skipped if Chrome isn't installed.
const os = require('os');
const fs = require('fs');
const path = require('path');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'xrvp-restart-'));
process.env.LOCALAPPDATA = tmp;
process.env.XRVP_LOG = path.join(tmp, 'test.log');

const test = require('node:test');
const assert = require('node:assert/strict');
const { spawn, execFileSync } = require('child_process');
const { findBrowser } = require('../app/paths');
const { restartOwnChrome } = require('../app/windows');

const exe = findBrowser();
const skip =
  process.platform !== 'win32' ? 'Windows only' : !exe || !/chrome\.exe$/i.test(exe) ? 'needs Chrome' : false;
const wait = ms => new Promise(r => setTimeout(r, ms));
const HIDDEN = '--headless=new --no-first-run';
const startChrome = dir =>
  spawn(exe, [...HIDDEN.split(' '), '--user-data-dir=' + dir, 'about:blank'], { stdio: 'ignore' });
const running = child => child.exitCode === null && child.signalCode === null;
// The browser processes (not helpers) on a profile, with their command lines.
const onProfile = dir => {
  const ps =
    "Get-CimInstance Win32_Process -Filter \"Name='chrome.exe'\" | Where-Object { ($_.CommandLine -replace '\"','') -like ('*--user-data-dir=' + $env:D + '*') -and $_.CommandLine -notmatch '--type=' } | ForEach-Object { $_.CommandLine }";
  return execFileSync('powershell.exe', ['-NoProfile', '-Command', ps], {
    env: { ...process.env, D: dir },
    encoding: 'utf8',
  })
    .split(/\r?\n/)
    .filter(Boolean);
};
const closeProfile = dir =>
  execFileSync(
    'powershell.exe',
    [
      '-NoProfile',
      '-Command',
      "Get-CimInstance Win32_Process -Filter \"Name='chrome.exe'\" | Where-Object { ($_.CommandLine -replace '\"','') -like ('*--user-data-dir=' + $env:D + '*') } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }",
    ],
    { env: { ...process.env, D: dir } },
  );

test(
  'restarts the Chrome on that profile with your last session, and leaves any other Chrome alone',
  { skip },
  async () => {
    const mine = path.join(tmp, 'mine'),
      other = path.join(tmp, 'other');
    const a = startChrome(mine),
      b = startChrome(other);
    try {
      await wait(3000);
      assert.ok(running(a) && running(b), 'both Chromes started');
      assert.equal(await restartOwnChrome({ dataDir: mine, extra: HIDDEN, ms: 60000 }), 'ok');
      for (let i = 0; i < 30 && running(a); i++) await wait(500);
      assert.ok(!running(a), 'the old Chrome is closed');
      let again = [];
      for (let i = 0; i < 30 && !again.length; i++) {
        await wait(500);
        again = onProfile(mine);
      }
      assert.ok(
        again.some(l => /--restore-last-session/.test(l)),
        'started again with your last session: ' + again.join(' | '),
      );
      assert.ok(running(b), 'the other Chrome is still open');
    } finally {
      closeProfile(mine);
      closeProfile(other);
      await wait(1000);
    }
  },
);

test('no Chrome on that profile: says so, starts nothing', { skip }, async () => {
  const none = path.join(tmp, 'none');
  assert.equal(await restartOwnChrome({ dataDir: none, extra: HIDDEN, ms: 60000 }), 'notfound');
  assert.deepEqual(onProfile(none), []);
});

test.after(() => fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }));
