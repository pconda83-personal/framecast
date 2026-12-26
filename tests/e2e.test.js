// End to end, for real: the real Framecast app (launcher.js) and the real extension in a real Chrome,
// talking over the real port. A video page is served from this PC; the test presses the extension's
// button and follows the click through both logs:
//   right-click → Open this page in Framecast → the extension pauses the page's video and sends the page → the app opens that page
//   (in view, where it finds the video and counts down, as Cast on App home does)
//
// What it stands in for, and why:
//   - The right-click menu: Chrome has no way to click it from a test, so the test calls the same
//     function (background.js openInFramecast). (The toolbar button casts from the tab: Cast here.) It reads that page;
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

// XRVP_E2E_ROOT: a built app folder (dist/Framecast Beta), to test exactly what people get (scripts/verify.js).
const ROOT = path.resolve(process.env.XRVP_E2E_ROOT || path.join(__dirname, '..'));
// The built Alpha uses names of its own inside pages (scripts/alpha.js); this test then looks for those.
const BETA =
  fs.existsSync(path.join(ROOT, 'channel.json')) &&
  JSON.parse(fs.readFileSync(path.join(ROOT, 'channel.json'), 'utf8')).channel === 'beta';
const own = code => (BETA ? require('../scripts/beta-extension').ownNames(String(code)) : String(code));
// How long a step may take: GitHub's Windows machines are much slower than a PC, especially the first time.
const SLOW = 45000;
const PORT = +process.env.XRVP_E2E_PORT || 47899; // the test's own port (normally 47810: app/channel.js, extension/channel.js)
const exe = findBrowser();
let puppeteer = null;
try {
  puppeteer = require('puppeteer-core');
} catch {}
const portFree = () =>
  new Promise(res => {
    const s = net
      .createServer()
      .once('error', () => res(false))
      .listen(PORT, '127.0.0.1', () => s.close(() => res(true)));
  });
const wait = ms => new Promise(r => setTimeout(r, ms));
const until = async (check, what, ms = 20000) => {
  for (const end = Date.now() + ms; Date.now() < end; await wait(200)) if (await check()) return;
  throw new Error('timed out waiting for: ' + (typeof what === 'function' ? what() : what));
};

let skip =
  process.platform !== 'win32' ? 'Windows only' : !exe || !puppeteer ? 'needs Chrome (or Edge) and npm install' : false;
if (skip && process.env.CI && process.platform === 'win32') throw new Error('End-to-end test: ' + skip);

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'xrvp-e2e-'));
const APP_LOG = path.join(tmp, 'app.log');
const appLog = () => {
  try {
    return fs.readFileSync(APP_LOG, 'utf8');
  } catch {
    return '';
  }
};
let server, base, app, browser, extId;
const extLog = []; // the extension's service-worker console ([Framecast] #ref …)

test.before(async () => {
  if (skip) return;
  if (!(await portFree())) {
    skip = 'test port ' + PORT + ' is in use';
    return;
  }

  // A video page: a 62-second test picture, big enough to count as the main video.
  server = http.createServer((req, res) => {
    if (req.url === '/flat.webm') {
      // with byte ranges, as video players ask for
      const file = path.join(__dirname, 'fixtures', 'flat-62s.webm'),
        size = fs.statSync(file).size;
      const m = /bytes=(\d+)-(\d*)/.exec(req.headers.range || '');
      const start = m ? +m[1] : 0,
        end = m && m[2] ? +m[2] : size - 1;
      res.writeHead(m ? 206 : 200, {
        'Content-Type': 'video/webm',
        'Accept-Ranges': 'bytes',
        'Content-Length': end - start + 1,
        ...(m ? { 'Content-Range': `bytes ${start}-${end}/${size}` } : {}),
      });
      return fs.createReadStream(file, { start, end }).pipe(res);
    }
    res.writeHead(200, { 'Content-Type': 'text/html' });
    res.end(
      '<title>Test video</title><body style="margin:0"><video id="v" src="/flat.webm" width="640" height="360" muted autoplay></video></body>',
    );
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  base = 'http://127.0.0.1:' + server.address().port;

  // The real app, hidden, with its own data folder and log.
  app = spawn(process.execPath, [path.join(ROOT, 'launcher.js')], {
    cwd: ROOT,
    stdio: 'ignore',
    windowsHide: true,
    env: { ...process.env, LOCALAPPDATA: tmp, XRVP_LOG: APP_LOG, XRVP_TEST: '1', XRVP_PORT: String(PORT) },
  });
  // Up to a minute: slow when every test file runs at once, each with its own Chrome.
  await until(() => /opened start page/.test(appLog()), 'the app to start', 60000).catch(e => {
    e.message += '; its log:\n' + appLog();
    throw e;
  });

  // A copy of the extension that talks to the test's port and may read this test's pages (see the top).
  const ext = path.join(tmp, 'extension');
  fs.cpSync(path.join(ROOT, 'extension'), ext, { recursive: true });
  const channel = path.join(ext, 'channel.js');
  fs.writeFileSync(channel, fs.readFileSync(channel, 'utf8').replace(/4781[012]/, PORT));
  // Built: the player must already be in it. From source: made here, as the build does.
  if (!process.env.XRVP_E2E_ROOT) require('../page').writeExtensionPlayer(ext);
  const manifest = JSON.parse(fs.readFileSync(path.join(ext, 'manifest.json'), 'utf8'));
  manifest.host_permissions.push('http://127.0.0.1/*', 'https://www.youtube.com/*');
  fs.writeFileSync(path.join(ext, 'manifest.json'), JSON.stringify(manifest, null, 2));

  browser = await puppeteer.launch({
    executablePath: exe,
    headless: true,
    enableExtensions: true,
    args: ['--no-first-run', '--autoplay-policy=no-user-gesture-required'],
  });
  extId = (await browser.installExtension(ext)).id;
  await extension(() => true); // its service worker is up and listened to
});

// Runs fn(arg) in the extension's service worker. Chrome can stop and restart that worker at any
// time (it did on GitHub's slower machines, leaving an old handle without the chrome.* functions),
// so this finds the live one each time, waits until it's ready, and listens to each one's console.
const listened = new WeakSet();
async function extension(fn, arg) {
  for (let i = 0; i < 40; i++) {
    const target = browser
      .targets()
      .find(t => t.type() === 'service_worker' && t.url().startsWith('chrome-extension://' + extId));
    const worker = target && (await target.worker().catch(() => null));
    if (worker && (await worker.evaluate(() => typeof chrome !== 'undefined' && !!chrome.tabs).catch(() => false))) {
      if (!listened.has(worker)) {
        listened.add(worker);
        worker.on('console', m => extLog.push(m.text()));
      }
      return worker.evaluate(fn, arg);
    }
    await wait(250);
  }
  throw new Error("the extension's service worker isn't running");
}

test.after(async () => {
  if (browser) await browser.close().catch(() => {});
  if (app && app.pid) {
    try {
      execFileSync('taskkill', ['/PID', String(app.pid), '/T', '/F'], { stdio: 'ignore' });
    } catch {}
  }
  if (server) server.close();
  await wait(500);
  fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
});

// Opens the video page and picks Open this page in Framecast; returns the page and this click's reference.
let presses = 0;
async function openFromMenu() {
  const page = await browser.newPage();
  const url = base + '/watch?n=' + ++presses; // its own address, so the button acts on this tab
  await page.goto(url);
  await page.bringToFront(); // Chrome holds back video in background tabs (the welcome page opened on install)
  await page.waitForFunction(() => document.getElementById('v').currentTime > 1, { timeout: SLOW });
  await extension(async u => {
    const [tab] = await chrome.tabs.query({ url: u });
    tab.ref = newRef(); // eslint-disable-line no-undef -- background.js, as the menu's handler does
    log(tab, 'right-click menu', { item: 'page' }); // eslint-disable-line no-undef
    await openInFramecast(tab); // eslint-disable-line no-undef -- background.js: Open this page in Framecast
  }, url);
  const clicked = extLog.filter(l => l.includes('right-click menu')).at(-1) || '';
  const ref = (/#([a-z0-9]{4}) /.exec(clicked) || [])[1];
  assert.ok(ref, 'the click is logged with a reference');
  return { page, url, ref };
}

test('right-click → Open in Framecast → the page opens in the app, from where you were (followed in both logs)', async t => {
  if (skip) return t.skip(skip);
  const { page, ref } = await openFromMenu();
  assert.ok(await page.evaluate(() => document.getElementById('v').paused), 'the video in Chrome is paused');
  await until(
    () => new RegExp('#' + ref + ' opened page .* at \\d').test(appLog()),
    'the app to open the page, at its time',
    SLOW,
  );
  assert.match(extLog.filter(l => l.includes('#' + ref)).join('\n'), /sent to the app/);
  assert.match(appLog(), new RegExp('from extension: page .*#' + ref));
  assert.doesNotMatch(appLog(), /versions differ/, 'app and extension agree on the version');
  await page.close();
});

// The check Cast here makes just before VR, with nothing pretended: every other test answers /ping itself,
// so none saw that Chrome's request was refused and VR stopped at "Open Framecast first".
test('before VR, the extension sees that the app is open', async t => {
  if (skip) return t.skip(skip);
  assert.equal(await extension(() => ready()), 'ok'); // eslint-disable-line no-undef -- background.js
});

// The whole way, from the toolbar button to VR: only the headset is pretend (and Chrome's permission
// question, which a test can't click). It appears a few seconds late, as when SteamVR was closed.
test('the Framecast button → the panel → wait for the headset → one click starts VR', async t => {
  if (skip) return t.skip(skip);
  const page = await browser.newPage();
  page.on('dialog', d => d.dismiss().catch(() => {}));
  await page.evaluateOnNewDocument(() => {
    window.__sees = false;
    window.__vr = 0;
    Object.defineProperty(navigator, 'xr', {
      value: {
        isSessionSupported: async mode => mode === 'immersive-vr' && window.__sees,
        requestSession: async () => {
          window.__vr++;
          throw new DOMException('no real headset in this test', 'NotSupportedError');
        },
      },
    });
  });
  const url = base + '/watch?cast=1';
  await page.setViewport({ width: 1600, height: 900 });
  await page.goto(url);
  await page.bringToFront();
  await extension(async u => {
    chrome.permissions.request = async () => true;
    const [tab] = await chrome.tabs.query({ url: u });
    clickButton(tab); // eslint-disable-line no-undef -- background.js, what the toolbar button runs
  }, url);
  const panel = () => {
    const h = document.querySelector('[data-xrvp]');
    return h && h.style.display !== 'none' ? h.shadowRoot.querySelector('.msg').textContent : null;
  };
  const until1 = (fn, what) => until(() => page.evaluate(own(`(${fn})()`)).catch(() => null), what, SLOW); // the tab reloads once
  await until1(() => {
    const h = document.querySelector('[data-xrvp]');
    return !!h && h.style.display !== 'none';
  }, 'the panel to show');
  await until1(
    () => document.querySelector('[data-xrvp]').shadowRoot.querySelector('.msg').textContent,
    'the panel to say what it waits for',
  );
  assert.doesNotMatch(
    await page.evaluate(own(`(${panel})()`)),
    /Click the video/,
    'no click asked for before the headset is there',
  );
  await page.evaluate(() => {
    window.__sees = true;
  });
  await until1(
    () =>
      /Click the video to watch it in VR/.test(
        document.querySelector('[data-xrvp]').shadowRoot.querySelector('.msg').textContent,
      ),
    'the panel to ask for the click',
  );
  await page.mouse.click(200, 150);
  await until1(
    () => window.__vr === 1,
    () => 'VR to start on that one click; the app log: ' + appLog().slice(-1500),
  );
  assert.doesNotMatch(appLog(), /Open Framecast first/);
  // Report this problem, asked for as the panel does: a filled-in email to support opens in a new tab.
  await page.evaluate(
    own(
      "window.postMessage({ source: 'framecast-player', id: 987654, action: 'report', arg: 'drm' }, location.origin)",
    ),
  );
  let report;
  await until(
    async () =>
      (report = (await browser.pages()).find(p => p.url().startsWith(`chrome-extension://${extId}/report.html`))),
    'the email page to open',
    SLOW,
  );
  await until(
    () =>
      report
        .evaluate(() =>
          /panel in your own browser: drm\nApp: Framecast.* button \d+\.\d+/.test(
            document.getElementById('message').value,
          ),
        )
        .catch(() => false),
    'the email to be filled in',
    SLOW,
  );
  assert.ok(
    !(await report.evaluate(() => document.getElementById('message').value)).includes('127.0.0.1'),
    'the site is not named',
  );
  await report.evaluate(() => addEventListener('click', e => e.preventDefault())); // read the link, open nothing
  const gmail = new URL(
    await report.evaluate(() => {
      const a = document.getElementById('gmail');
      a.click();
      return a.href;
    }),
  );
  assert.equal(gmail.searchParams.get('to'), 'support@framecastvr.com');
  assert.match(gmail.searchParams.get('body'), /^What happened:/);
  await report.close();
  await page.close();
});

// One click: the headset is ready, so the press on the toolbar button starts VR by itself. The press is
// a real one (Chrome's own Extensions.triggerAction), and nothing clicks the page. Puppeteer's evaluate counts
// as a click, so the page is only read with userGesture off, and left alone for 6 s before the press.
// firstTime: the player isn't in the page yet (a new site, or just after an extension update). It must go in
// without a reload: a reload makes Chrome want a new click.
for (const firstTime of [false, true])
  test(
    firstTime
      ? 'VR ready, player not in the page yet: the first press starts VR too, with no reload'
      : 'VR ready: one press of the Framecast button starts VR, with no click on the page',
    async t => {
      if (skip) return t.skip(skip);
      if (firstTime)
        await extension(async () => {
          await chrome.scripting.unregisterContentScripts();
        });
      const page = await browser.newPage();
      page.on('dialog', d => d.dismiss().catch(() => {}));
      await page.evaluateOnNewDocument(firstTime => {
        window.__vr = [];
        window.__modes = [];
        // On the new site the headset has passthrough, as the Steam Frame does: one question covers it and VR.
        Object.defineProperty(navigator, 'xr', {
          value: {
            isSessionSupported: async mode => mode === 'immersive-vr' || firstTime,
            requestSession: async mode => {
              window.__modes.push(mode);
              window.__vr.push(navigator.userActivation.isActive);
              throw new DOMException('no real headset in this test', 'NotSupportedError');
            },
          },
        });
      }, firstTime);
      const url = base + '/watch?one=1';
      await page.goto(url);
      await page.bringToFront();
      const cdp = await page.createCDPSession(),
        whole = await browser.target().createCDPSession();
      const read = async expression =>
        (await cdp.send('Runtime.evaluate', { expression: own(expression), userGesture: false, returnByValue: true }))
          .result.value;
      const press = async () => {
        const { targetInfos } = await whole.send('Target.getTargets', { filter: [{ type: 'tab' }] });
        await whole.send('Extensions.triggerAction', {
          id: extId,
          targetId: targetInfos.find(x => x.url === url).targetId,
        });
      };
      if (firstTime) assert.equal(await read('!!window.__xrvp'), false, 'the page has no player');
      else if (!(await read('!!window.__xrvp'))) {
        // the first press on a site adds the player and reloads the page
        await press();
        await until(() => read('!!window.__xrvp').catch(() => false), 'the player to load', SLOW);
      }
      await until(() => read('document.querySelector("video").readyState > 1').catch(() => false), 'the video', SLOW);
      await wait(6000);
      assert.equal(await read('navigator.userActivation.isActive'), false, 'nothing counts as a click any more');
      const before = await read('window.__vr.length'),
        loaded = await read('performance.timeOrigin');
      await press();
      await until(
        async () => (await read('window.__vr.length').catch(() => 0)) > before,
        () => 'VR to start from the button; the app log: ' + appLog().slice(-1500) + extLog.slice(-6).join('\n'),
        10000,
      );
      assert.equal(await read('window.__vr.at(-1)'), true, 'Chrome counts the press as your click');
      if (firstTime)
        assert.equal(
          await read(`window.__modes[${before}]`),
          'immersive-vr',
          'a new site: plain VR is asked for, with your press still counting',
        );
      assert.equal(await read('performance.timeOrigin'), loaded, 'the page was not reloaded');
      await page.close();
    },
  );

// The real thing: Chrome drops the player from your sites when the extension updates (or you press its ↻).
test('the extension updated: the player is back on the sites you use, before you press anything', async t => {
  if (skip) return t.skip(skip);
  // Read from one of the extension's own pages: a handle on its old worker never answers after the update.
  const there = async () => {
    const page = await browser.newPage();
    try {
      await page.goto('chrome-extension://' + extId + '/welcome.html');
      return (
        await page.evaluate(async () => (await chrome.scripting.getRegisteredContentScripts()).map(s => s.id))
      ).sort();
    } finally {
      await page.close().catch(() => {});
    }
  };
  const before = await there();
  assert.deepEqual(before, ['casthere-127.0.0.1', 'castrelay-127.0.0.1'], 'registered by the presses above');
  // Loading its folder again is what ↻ does. (chrome.runtime.reload() turns a test-loaded extension off.)
  assert.equal((await browser.installExtension(path.join(tmp, 'extension'))).id, extId);
  let now = [];
  await until(
    async () => (now = await there().catch(e => [e.message])).length === 4,
    () => 'the player to be registered again; now: ' + now,
    10000,
  );
  // On every site this copy may read: YouTube too, though it was never pressed there (see the top).
  assert.deepEqual(now, [
    'casthere-127.0.0.1',
    'casthere-www.youtube.com',
    'castrelay-127.0.0.1',
    'castrelay-www.youtube.com',
  ]);
});

// Skip ads off: VR starts when the ad is over, long after Chrome would have forgotten your press (about 5 s).
test('ads: the extension keeps your press while VR waits for an ad, on YouTube only', async t => {
  if (skip) return t.skip(skip);
  const pressAndWait = async url => {
    const page = await browser.newPage();
    await page.setRequestInterception(true);
    page.on('request', r => r.respond({ contentType: 'text/html', body: '<button>Cast</button>' }));
    await page.goto(url);
    await page.bringToFront();
    await extension(async u => {
      const [tab] = await chrome.tabs.query({ url: u });
      await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['relay.js'] });
    }, url);
    const cdp = await page.createCDPSession();
    const run = expression =>
      cdp.send('Runtime.evaluate', { expression, userGesture: false }).then(r => r.result.value); // puppeteer's own counts as a press
    await run(`document.querySelector('button').onclick = () => setInterval(() =>
      postMessage({ source: ${JSON.stringify(own("'framecast-player'").slice(1, -1))}, id: 'x', action: 'keeppress' }, '*'), 2000)`);
    await page.click('button');
    await wait(8000);
    const kept = await run('navigator.userActivation.isActive');
    await page.close();
    return kept;
  };
  const [youTube, other] = await Promise.all([
    pressAndWait('https://www.youtube.com/watch?v=e2e'),
    pressAndWait(base + '/other'),
  ]);
  assert.equal(youTube, true, 'VR could still start');
  assert.equal(other, false, 'no other site gets this');
});
