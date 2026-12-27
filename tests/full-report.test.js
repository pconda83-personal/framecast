// Save full report (app/full-report.js): has what led up to a problem, and nothing about who you are or what you watch.
const os = require('os');
const fs = require('fs');
const path = require('path');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'xrvp-full-'));
process.env.LOCALAPPDATA = tmp;
process.env.XRVP_LOG = path.join(tmp, 'launcher.log');

const test = require('node:test');
const assert = require('node:assert/strict');
const errors = require('../app/errors');
const library = require('../app/library');
const { log } = require('../app/log');
const { fullReport, saveFullReport } = require('../app/full-report');
const { hideDeviceDetails } = require('../app/device-details');
const steamvr = path.join(tmp, 'vrserver.txt');
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

test('full report: the problem, and what led up to it in both logs', () => {
  errors.record('VR session', new Error('SteamVR took the view'));
  log('VR STARTED, format 180sbs');
  fs.writeFileSync(steamvr, '19:27:35 [Info] - room view was turned on\n');
  const text = fullReport({ steamvr });
  for (const part of ['SteamVR took the view', 'Fingerprint:', 'VR STARTED, format 180sbs', 'room view was turned on'])
    assert.ok(text.includes(part), 'missing: ' + part);
  assert.match(text, /^Framecast full report[^]*App: \d+\.\d+/);
  assert.match(fullReport({ steamvr: null }), /SteamVR's log =====\n\(not found\)/);
});

test('PRIVACY: a full report holds no address, name, folder, private site, serial number or network address', () => {
  library.markAdult({ name: 'Mine', url: 'https://my-secret.example/' });
  const user = os.userInfo().username;
  log(`opened https://www.example.com/watch?v=SECRETID and my-secret.example for ${user}`);
  const lines = [
    `Config ${os.homedir()}\\AppData\\x.json`,
    'Serial Number: ABCDE12345F7G  at 192.168.7.21:5000, 00:1b:44:11:3a:b7',
    'D:\\Games\\Pat Smith\\bin\\thing.exe  /home/pat/x  owner pat@example.com  id 76561190000000001',
    'Scene steam.app.1234567 then steam.app.7654321 then steam.app.1234567',
  ];
  fs.writeFileSync(steamvr, lines.join('\n'));
  const text = fullReport({ steamvr });
  const secrets = [
    'SECRETID',
    'my-secret',
    os.homedir(),
    'ABCDE12345F7G',
    '192.168',
    '00:1b',
    'Pat Smith',
    '/pat',
    'pat@',
    '7656119',
    '1234567',
  ];
  for (const secret of [...secrets, ...(user.length > 2 ? [user] : [])])
    assert.ok(!text.includes(secret), 'kept: ' + secret);
  assert.match(text, /www\.example\.com/, 'site names stay');
  assert.match(text, /thing\.exe/, 'which program it was stays');
  assert.match(text, /app1 then app2 then app1/, 'and which app was which');
});

test('full report: times, versions and measurements are not taken for private details', () => {
  const line = '19:27:48.012 SteamVR 2.19.7 on 127.0.0.1: GL_NVIDIA_FOO 3456x1728, FPS 72, CHROMAKEY';
  assert.equal(hideDeviceDetails(line), line);
});

test('full report: a very long word from a website does not freeze the app', () => {
  // One log line per kind of text the patterns once tried letter by letter: seconds each.
  for (const word of ['a', 'a.', '-', 'a@']) log(word.repeat(100000));
  const began = performance.now();
  fullReport({ steamvr: null });
  hideDeviceDetails('a'.repeat(200000));
  assert.ok(performance.now() - began < 3000, `took ${Math.round(performance.now() - began)} ms`);
});

test('full report: a long log is cut to its end, quickly', () => {
  fs.writeFileSync(
    steamvr,
    'old line\n' + 'www.example.com frame 1 ok 192.168.1.2\n'.repeat(40000) + 'the newest line',
  );
  const from = Date.now(),
    text = fullReport({ steamvr });
  assert.ok(Date.now() - from < 3000, Date.now() - from + ' ms');
  assert.ok(
    text.endsWith('the newest line') && !text.includes('old line') && text.length < 500000,
    String(text.length),
  );
});

test('full report: saved in Downloads, or in the app folder when there is none; one never replaces another', () => {
  const a = saveFullReport({ folder: tmp, steamvr, now: new Date('2026-12-26T04:05:06Z') });
  assert.equal(a, path.join(tmp, 'Framecast report 2026-12-26 04-05-06.txt'));
  const b = saveFullReport({ folder: path.join(tmp, 'nowhere'), steamvr });
  assert.ok(b !== a && fs.existsSync(b) && b.startsWith(tmp));
});
