// The app's own Chrome window left open by an app that stopped (GitHub error report #1: "The browser is
// already running for …\profile"). The app must recognise that message and close only that window, never
// another Chrome. Starts two real hidden Chromes: one on the app's profile, one on another.
// Windows only; skipped if Chrome isn't installed.
const os = require('os');
const fs = require('fs');
const path = require('path');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'xrvp-leftover-'));
process.env.LOCALAPPDATA = tmp;   // the app's profile folder goes in here (app/paths.js)
process.env.XRVP_LOG = path.join(tmp, 'test.log');

const test = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('child_process');
const { findBrowser, PROFILE } = require('../app/paths');
const { profileBusy } = require('../app/browser');
const { closeLeftoverWindow } = require('../app/windows');

const exe = findBrowser();
const skip = process.platform !== 'win32' ? 'Windows only' : !exe ? 'needs Chrome (or Edge)' : false;
const wait = ms => new Promise(r => setTimeout(r, ms));
// quoted: the folder in quotes, as Chrome writes it when it restarts itself (after an update)
const startChrome = (dir, quoted) => quoted
  ? spawn(exe, ['--headless=new', '--no-first-run', `--user-data-dir="${dir}"`, 'about:blank'], { stdio: 'ignore', argv0: `"${exe}"`, windowsVerbatimArguments: true })
  : spawn(exe, ['--headless=new', '--no-first-run', '--user-data-dir=' + dir, 'about:blank'], { stdio: 'ignore' });
const running = child => child.exitCode === null && child.signalCode === null;

test('both wordings of "the profile is in use" are recognised', () => {
  assert.ok(profileBusy(new Error('The browser is already running for C:\\x\\profile. Use a different `userDataDir`')));
  assert.ok(profileBusy(new Error('Opening in existing browser session.')));
  assert.ok(!profileBusy(new Error('Failed to launch the browser process!')));
});

for (const quoted of [false, true]) test(`closes the app's leftover window${quoted ? ' (its folder in quotes, after Chrome restarted itself)' : ''}, and leaves any other Chrome alone`, { skip }, async () => {
  const leftover = startChrome(PROFILE, quoted);
  const other = startChrome(path.join(tmp, 'someone-elses-profile'));
  try {
    await wait(3000);
    assert.ok(running(leftover) && running(other), 'both Chromes started');
    assert.equal(await closeLeftoverWindow(60000), '', 'closing it worked');   // Windows' process list is slow while every test runs
    for (let i = 0; i < 30 && running(leftover); i++) await wait(500);   // slower when every test runs at once
    assert.ok(!running(leftover), 'the app\'s leftover window is closed');
    assert.ok(running(other), 'the other Chrome is still open');
  } finally {
    // With Chrome's own helper processes (/T), which otherwise keep the profile folder locked.
    for (const c of [leftover, other]) if (running(c)) spawn('taskkill', ['/PID', String(c.pid), '/T', '/F'], { stdio: 'ignore' });
    await wait(2000);
  }
});

test.after(() => fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }));
