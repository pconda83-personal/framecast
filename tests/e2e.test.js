// End to end, for real: the real Framecast app (launcher.js) and the real extension in a real Chrome,
// talking over the real port. A video page is served from this PC; the test presses the extension's
// button and follows the click through both logs:
//   button → card on the page → countdown → the extension finds the video → the app opens it
//   Open in app first → the app opens the website to adjust (no VR)
//
// What it stands in for, and why:
//   - Pressing the toolbar button: Chrome has no way to click it from a test, so the test calls the
//     same function (background.js clickButton). Clicking also lets the extension read that page;
//     the test's copy of the extension is allowed to read 127.0.0.1 pages instead.
//   - The headset: the app runs its window hidden (XRVP_TEST) with no VR, so VR itself isn't started.
//   - This PC: the app uses a temporary data folder and skips its registry setup (XRVP_TEST).
//   - The port: the test's app and extension use a port of their own (PORT), so a Framecast already
//     running on this PC is left alone.
// Skipped if Chrome isn't installed.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const net = require('net');
const path = require('path');
const http = require('http');
const { spawn, execFileSync } = require('child_process');
const { findBrowser } = require('../app/paths');

const ROOT = path.join(__dirname, '..');
// How long a step may take: GitHub's Windows machines are much slower than a PC, especially the first time.
const SLOW = 45000;
const PORT = 47899;   // the test's own port (normally 47810: app/channel.js, extension/channel.js)
const exe = findBrowser();
let puppeteer = null;
try { puppeteer = require('puppeteer-core'); } catch {}
const portFree = () => new Promise(res => {
  const s = net.createServer().once('error', () => res(false)).listen(PORT, '127.0.0.1', () => s.close(() => res(true)));
});
const wait = ms => new Promise(r => setTimeout(r, ms));
const until = async (check, what, ms = 20000) => {
  for (const end = Date.now() + ms; Date.now() < end; await wait(200)) if (await check()) return;
  throw new Error('timed out waiting for: ' + what);
};

let skip = process.platform !== 'win32' ? 'Windows only' : !exe || !puppeteer ? 'needs Chrome (or Edge) and npm install' : false;
if (skip && process.env.CI && process.platform === 'win32') throw new Error('End-to-end test: ' + skip);

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'xrvp-e2e-'));
const APP_LOG = path.join(tmp, 'app.log');
const appLog = () => { try { return fs.readFileSync(APP_LOG, 'utf8'); } catch { return ''; } };
let server, base, app, browser, extId;
const extLog = [];   // the extension's service-worker console ([Framecast] #ref …)

test.before(async () => {
  if (skip) return;
  if (!(await portFree())) { skip = 'test port ' + PORT + ' is in use'; return; }

  // A video page: a 62-second test picture, big enough to count as the main video.
  server = http.createServer((req, res) => {
    if (req.url === '/flat.webm') {   // with byte ranges, as video players ask for
      const file = path.join(__dirname, 'fixtures', 'flat-62s.webm'), size = fs.statSync(file).size;
      const m = /bytes=(\d+)-(\d*)/.exec(req.headers.range || '');
      const start = m ? +m[1] : 0, end = m && m[2] ? +m[2] : size - 1;
      res.writeHead(m ? 206 : 200, { 'Content-Type': 'video/webm', 'Accept-Ranges': 'bytes', 'Content-Length': end - start + 1,
        ...(m ? { 'Content-Range': `bytes ${start}-${end}/${size}` } : {}) });
      return fs.createReadStream(file, { start, end }).pipe(res);
    }
    res.writeHead(200, { 'Content-Type': 'text/html' });
    res.end('<title>Test video</title><body style="margin:0"><video id="v" src="/flat.webm" width="640" height="360" muted autoplay></video></body>');
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  base = 'http://127.0.0.1:' + server.address().port;

  // The real app, hidden, with its own data folder and log.
  app = spawn(process.execPath, [path.join(ROOT, 'launcher.js')], {
    cwd: ROOT, stdio: 'ignore', windowsHide: true,
    env: { ...process.env, LOCALAPPDATA: tmp, XRVP_LOG: APP_LOG, XRVP_TEST: '1', XRVP_PORT: String(PORT) },
  });
  // Up to a minute: slow when every test file runs at once, each with its own Chrome.
  await until(() => /opened start page/.test(appLog()), 'the app to start', 60000)
    .catch(e => { e.message += '; its log:\n' + appLog(); throw e; });

  // A copy of the extension that talks to the test's port and may read this test's pages (see the top).
  const ext = path.join(tmp, 'extension');
  fs.cpSync(path.join(ROOT, 'extension'), ext, { recursive: true });
  const channel = path.join(ext, 'channel.js');
  fs.writeFileSync(channel, fs.readFileSync(channel, 'utf8').replace('port: 47810', 'port: ' + PORT));
  const manifest = JSON.parse(fs.readFileSync(path.join(ext, 'manifest.json'), 'utf8'));
  manifest.host_permissions.push('http://127.0.0.1/*');
  fs.writeFileSync(path.join(ext, 'manifest.json'), JSON.stringify(manifest, null, 2));

  browser = await puppeteer.launch({ executablePath: exe, headless: true, enableExtensions: true,
    args: ['--no-first-run', '--autoplay-policy=no-user-gesture-required'] });
  extId = await browser.installExtension(ext);
  await extension(() => true);   // its service worker is up and listened to
});

// Runs fn(arg) in the extension's service worker. Chrome can stop and restart that worker at any
// time (it did on GitHub's slower machines, leaving an old handle without the chrome.* functions),
// so this finds the live one each time, waits until it's ready, and listens to each one's console.
const listened = new WeakSet();
async function extension(fn, arg) {
  for (let i = 0; i < 40; i++) {
    const target = browser.targets().find(t => t.type() === 'service_worker' && t.url().startsWith('chrome-extension://' + extId));
    const worker = target && await target.worker().catch(() => null);
    if (worker && await worker.evaluate(() => typeof chrome !== 'undefined' && !!chrome.tabs).catch(() => false)) {
      if (!listened.has(worker)) { listened.add(worker); worker.on('console', m => extLog.push(m.text())); }
      return worker.evaluate(fn, arg);
    }
    await wait(250);
  }
  throw new Error("the extension's service worker isn't running");
}

test.after(async () => {
  if (browser) await browser.close().catch(() => {});
  if (app && app.pid) { try { execFileSync('taskkill', ['/PID', String(app.pid), '/T', '/F'], { stdio: 'ignore' }); } catch {} }
  if (server) server.close();
  await wait(500);
  fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
});

// Opens the video page and presses the extension's button; returns the page and this click's reference.
let presses = 0;
async function pressButton() {
  const page = await browser.newPage();
  const url = base + '/watch?n=' + ++presses;   // its own address, so the button acts on this tab
  await page.goto(url);
  await page.bringToFront();   // Chrome holds back video in background tabs (the welcome page opened on install)
  await page.waitForFunction(() => document.getElementById('v').readyState >= 1 && document.getElementById('v').duration > 60);
  await extension(async u => {
    const [tab] = await chrome.tabs.query({ url: u });
    clickButton(tab);   // eslint-disable-line no-undef -- background.js: the button's own function
  }, url);
  await page.waitForFunction(() => document.querySelector('[data-framecast-card]'));
  // This click's reference, from the extension's log (the card keeps it out of the page's reach).
  const clicked = extLog.filter(l => l.includes('button clicked: showing the card')).at(-1) || '';
  const ref = (/#([a-z0-9]{4}) /.exec(clicked) || [])[1];
  assert.ok(ref, 'the click is logged with a reference');
  return { page, ref };
}
const card = (page, fn) => page.evaluate(new Function('return (' + fn + ')(document.querySelector("[data-framecast-card]").shadowRoot)'));

test('the button → the card → countdown → the app opens the video (followed in both logs)', async t => {
  if (skip) return t.skip(skip);
  const { page, ref } = await pressButton();
  await page.waitForFunction(() => !document.querySelector('[data-framecast-card]').shadowRoot.getElementById('found').hidden, { timeout: SLOW });
  assert.ok(await card(page, root => root.getElementById('fmt').textContent), 'the card shows a format');

  // Nobody touches the card: it casts by itself after 4 seconds.
  await until(() => new RegExp('#' + ref + ' opened video').test(appLog()), 'the app to open the video', SLOW);
  const ours = extLog.filter(l => l.includes('#' + ref)).join('\n');
  assert.match(ours, /button clicked: showing the card/);
  assert.match(ours, /card shows/);
  assert.match(ours, /sent to the app/);
  assert.match(appLog(), new RegExp('#' + ref + ' .*from extension: video|from extension: video .*#' + ref));
  assert.doesNotMatch(appLog(), /versions differ/, 'app and extension agree on the version');
  await page.close();
});

test('Open in app first: the app opens the website to adjust, without VR', async t => {
  if (skip) return t.skip(skip);
  await extension(() => chrome.storage.local.set({ castWay: 'app', seenCountdown: true }));
  const { page, ref } = await pressButton();
  await page.waitForFunction(() => !document.querySelector('[data-framecast-card]').shadowRoot.getElementById('found').hidden, { timeout: SLOW });
  assert.match(await card(page, root => root.getElementById('castlabel').textContent), /^Open in app/);
  await card(page, root => root.getElementById('send').click());
  await until(() => new RegExp('#' + ref + ' opened (video|page) .*\\(to adjust\\)').test(appLog()), 'the app to open it to adjust', SLOW);
  assert.match(extLog.filter(l => l.includes('#' + ref)).join('\n'), /sent to the app/);
  await page.close();
});
