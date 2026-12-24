// Reconnecting your Chrome to VR without restarting it (app/windows.js reconnectOwnChromeVR). Chrome talks to
// SteamVR from a small helper process. One that started before SteamVR never notices it (headset test,
// 2026-12-23); ending just that helper makes Chrome start a new one, and the browser and its tabs stay open.
// Uses its own hidden Chromes on test profiles, never yours. Windows only; skipped if Chrome isn't installed.
const os = require('os');
const fs = require('fs');
const path = require('path');
const http = require('http');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'xrvp-reconnect-'));
process.env.LOCALAPPDATA = tmp;
process.env.XRVP_LOG = path.join(tmp, 'test.log');

const test = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('child_process');
const { findBrowser } = require('../app/paths');
const { reconnectOwnChromeVR } = require('../app/windows');
let puppeteer = null;
try {
  puppeteer = require('puppeteer-core');
} catch {}

const exe = findBrowser();
const skip =
  process.platform !== 'win32'
    ? 'Windows only'
    : !exe || !puppeteer || !/chrome\.exe$/i.test(exe)
      ? 'needs Chrome and npm install'
      : false;
const wait = ms => new Promise(r => setTimeout(r, ms));
// The VR helper processes of one Chrome.
const helpers = browser =>
  execFileSync(
    'powershell.exe',
    [
      '-NoProfile',
      '-Command',
      `Get-CimInstance Win32_Process -Filter "Name='chrome.exe' AND ParentProcessId=${browser.process().pid}" | Where-Object { $_.CommandLine -match 'XRDeviceService' } | ForEach-Object { $_.ProcessId }`,
    ],
    { encoding: 'utf8' },
  )
    .split(/\s+/)
    .filter(Boolean)
    .map(Number);
const askVR = page => page.evaluate(() => navigator.xr.isSessionSupported('immersive-vr').then(() => 'answered')); // yes or no, as this PC is
async function helperOf(browser) {
  for (let i = 0; i < 20; i++) {
    const h = helpers(browser);
    if (h.length) return h;
    await wait(500);
  }
  return [];
}

test('Chrome gets a new VR helper; the browser, its tab and any other Chrome stay as they are', { skip }, async () => {
  const server = http.createServer((q, s) => {
    s.setHeader('Content-Type', 'text/html');
    s.end('<title>tab</title><input id="typed">');
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const open = async name => {
    const browser = await puppeteer.launch({
      executablePath: exe,
      headless: true,
      userDataDir: path.join(tmp, name),
      args: ['--no-first-run'],
    });
    const page = await browser.newPage();
    await page.goto('http://127.0.0.1:' + server.address().port);
    await askVR(page);
    return { browser, page };
  };
  const mine = await open('mine'),
    other = await open('other');
  try {
    await mine.page.type('#typed', 'half a comment');
    const before = await helperOf(mine.browser),
      others = await helperOf(other.browser);
    assert.ok(before.length && others.length, 'both Chromes have a VR helper');
    assert.equal(await reconnectOwnChromeVR({ dataDir: path.join(tmp, 'mine'), ms: 60000 }), 'ok');
    assert.equal(await askVR(mine.page), 'answered', 'Chrome still answers about VR');
    let after = []; // the old one can still be listed for a moment while Windows removes it
    for (let i = 0; i < 40 && (!after.length || after.some(p => before.includes(p))); i++) {
      await wait(500);
      await askVR(mine.page);
      after = helpers(mine.browser);
    }
    assert.ok(after.length && !after.some(p => before.includes(p)), 'a new helper: ' + before + ' -> ' + after);
    assert.equal(await mine.page.$eval('#typed', e => e.value), 'half a comment', 'nothing typed is lost');
    assert.deepEqual(helpers(other.browser), others, 'the other Chrome is left alone');
  } finally {
    await mine.browser.close();
    await other.browser.close();
    server.close();
  }
});

test('no such Chrome: says so', { skip }, async () => {
  assert.equal(await reconnectOwnChromeVR({ dataDir: path.join(tmp, 'none'), ms: 60000 }), 'notfound');
});

test.after(() => fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }));
