/* global window */
// Pressing YouTube's Skip while you cast from your own Chrome (app/windows.js pressSkipAd). YouTube ignores
// clicks made by page code, and the app can't click inside your Chrome the way it does in its own window, so
// the press goes through Windows' accessibility tools: a real press, without moving your mouse.
// Uses its own Chrome on a test profile, placed off the screen. Windows only; skipped if Chrome isn't installed.
const os = require('os');
const fs = require('fs');
const path = require('path');
const http = require('http');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'xrvp-skipad-'));
process.env.LOCALAPPDATA = tmp;
process.env.XRVP_LOG = path.join(tmp, 'test.log');

const test = require('node:test');
const assert = require('node:assert/strict');
const { findBrowser } = require('../app/paths');
const { pressSkipAd } = require('../app/windows');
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

test('Skip ad in your own Chrome is a real press, and nothing else on the page can be pressed', { skip }, async () => {
  const server = http.createServer((q, s) => {
    s.setHeader('Content-Type', 'text/html');
    s.end(`<title>ad</title>
    <button class="buy" onclick="window.bought = true">Buy</button>
    <button class="ytp-skip-ad-button extra" onclick="window.skipped = event.isTrusted; this.remove()">Skip</button>`);
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const dataDir = path.join(tmp, 'mine');
  const browser = await puppeteer.launch({
    executablePath: exe,
    headless: false,
    userDataDir: dataDir,
    args: ['--no-first-run', '--window-position=-3000,-3000', '--window-size=700,500'],
  });
  try {
    const [page] = await browser.pages();
    await page.goto('http://127.0.0.1:' + server.address().port);
    assert.equal(await pressSkipAd('buy', { dataDir }), 'not a Skip button');
    assert.equal(await pressSkipAd("ytp-skip-ad-button'; exit", { dataDir }), 'not a Skip button');
    assert.equal(await pressSkipAd('ytp-skip-ad-button extra', { dataDir, ms: 30000 }), 'pressed');
    await page.waitForFunction(() => 'skipped' in window, { timeout: 5000 });
    assert.equal(await page.evaluate(() => window.skipped), true, 'a real press, which YouTube accepts');
    assert.equal(await page.evaluate(() => window.bought), undefined);
    assert.equal(await pressSkipAd('ytp-skip-ad-button extra', { dataDir, ms: 30000 }), 'no button', 'the ad is gone');
  } finally {
    await browser.close();
    server.close();
  }
});
test.after(() => fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }));
