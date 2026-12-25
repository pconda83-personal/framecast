/* global window, document */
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
const { pressSkipAd, pressCast } = require('../app/windows');
const pageScript = require('../page');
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

// The whole step after you pick a YouTube video in Framecast: it's open in your Chrome, and nobody clicks there.
test('YOUTUBE: picked in Framecast, VR starts in your own Chrome with no click there', { skip }, async () => {
  for (const [name, why] of [
    ['go', 'no random id'],
    ['buy', 'another button'],
    ["xrvp-cast-0123456789abcdef'; exit", 'code'],
  ])
    assert.equal(await pressCast(name), 'not the Cast button', why);
  const server = http.createServer((q, s) => {
    const video = q.url === '/v.webm';
    s.setHeader('Content-Type', video ? 'video/webm' : 'text/html');
    if (video) return fs.createReadStream(path.join(__dirname, 'fixtures', 'flat-62s.webm')).pipe(s);
    s.end('<title>video</title><video src="/v.webm" width="640" height="360" muted autoplay loop></video>');
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const dataDir = path.join(tmp, 'picked');
  const LATE_MS = 4000; // the button shows up this late: a heavy page, or a busy PC
  const browser = await puppeteer.launch({
    executablePath: exe,
    headless: false,
    userDataDir: dataDir,
    args: ['--no-first-run', '--window-position=-3000,-3000', '--window-size=1100,800'],
  });
  try {
    const [page] = await browser.pages();
    await page.exposeFunction('__press', button => pressCast(button, { dataDir }));
    await page.evaluateOnNewDocument(late => {
      window.__xrvpCastHere = true;
      window.__xrvpShown = true; // the extension shows the panel (extension/background.js showWhenLoaded)
      window.__vr = [];
      window.__xrvpApp = async (action, arg) => {
        if (action === 'ready') return 'ok';
        if (action === 'presscast') {
          const go = document.querySelector('[data-xrvp]').shadowRoot.querySelector('.go');
          go.classList.toggle('ready'); // the panel does this whenever the video gets ready: it must still be found
          go.id = '';
          setTimeout(() => (go.id = arg), late);
          return window.__press(arg);
        }
        return action === 'settings' ? { straight: false, minclip: 0 } : null;
      };
      Object.defineProperty(navigator, 'xr', {
        value: {
          isSessionSupported: async mode => mode === 'immersive-vr',
          requestSession: async () => {
            window.__vr.push(navigator.userActivation.isActive);
            throw new DOMException('no headset in this test', 'NotSupportedError');
          },
        },
      });
    }, LATE_MS);
    await page.evaluateOnNewDocument(pageScript());
    await page.goto('http://127.0.0.1:' + server.address().port);
    const cdp = await page.createCDPSession(); // reading with userGesture: false never counts as a click
    const read = async expression =>
      (await cdp.send('Runtime.evaluate', { expression, userGesture: false, returnByValue: true })).result.value;
    for (let i = 0; i < 120 && !(await read('window.__vr.length')); i++) await new Promise(r => setTimeout(r, 250));
    assert.equal(await read('window.__vr[0]'), true, 'VR is asked for, and Chrome counts the press as a click');
  } finally {
    await browser.close();
    server.close();
  }
});
test.after(() => fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }));
