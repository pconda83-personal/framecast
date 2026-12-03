// Opens a dedicated Chrome/Edge window for XR Video Player and adds the
// "Play in VR" panel (inject.js) to every page it shows.
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');
const puppeteer = require('puppeteer-core');

// The log is for troubleshooting, so it names sites but not the pages or videos you watched:
// every web address in a message is cut down to its site name. It is kept under ~512 KB.
const LOG = path.join(__dirname, 'launcher.log');
const siteOnly = s => String(s).replace(/\b(?:https?|xrplayer):\/\/[^\s"'<>]*/gi, u => {
  try { return new URL(u).hostname || 'link'; } catch { return 'link'; }
});
try {
  if (fs.statSync(LOG).size > 512 * 1024) {
    const keep = fs.readFileSync(LOG, 'utf8').slice(-256 * 1024);
    fs.writeFileSync(LOG, keep.slice(keep.indexOf('\n') + 1));
  }
} catch {}
const log = (...a) => fs.appendFileSync(LOG, `[${new Date().toISOString()}] ${siteOnly(a.join(' '))}\n`);

const BROWSERS = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  path.join(process.env.LOCALAPPDATA || '', 'Google\\Chrome\\Application\\chrome.exe'),
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
];

// Windows clipboard access for the Paste link / Copy link buttons.
// Text goes through stdin/stdout only, never into a command line.
const { execFile } = require('child_process');
function clipboard(op, text) {
  const ps = op === 'write'
    ? '[Console]::InputEncoding=[Text.Encoding]::UTF8; Set-Clipboard -Value ([Console]::In.ReadToEnd())'
    : '[Console]::OutputEncoding=[Text.Encoding]::UTF8; Get-Clipboard -Raw';
  return new Promise(resolve => {
    const child = execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps],
      { windowsHide: true, timeout: 5000, encoding: 'utf8' },
      (err, stdout) => resolve(err ? '' : (op === 'write' ? 'ok' : String(stdout || '').trim())));
    if (op === 'write') child.stdin.end(String(text || ''));
    else child.stdin.end();
  });
}

// ---------- links passed in (from the Chrome extension or the command line) ----------
// Accepts  xrplayer://open?url=...&kind=video|page&t=<seconds>&title=...&page=...
// or a plain http(s) address. Only http/https addresses are allowed, so a link
// can't make the app open local files or other kinds of links.
const webUrl = s => {
  try { const u = new URL(String(s || '').trim()); return u.protocol === 'http:' || u.protocol === 'https:' ? u.href : null; }
  catch { return null; }
};
function cleanRequest(r) {
  if (!r) return null;
  if (r.kind === 'home') return { kind: 'home', url: '', t: 0, title: '', page: '' };
  const url = webUrl(r.url);
  if (!url) return null;
  const t = Math.max(0, Math.min(1e6, parseFloat(r.t) || 0));
  return {
    url, t,
    confirm: !!r.confirm,   // ask before opening (it came from a link a website could have made)
    kind: r.kind === 'video' ? 'video' : 'page',
    title: String(r.title || '').slice(0, 300),
    page: webUrl(r.page),
  };
}
function requestFromArgs(argv) {
  for (const raw of argv) {
    const a = String(raw || '').trim();
    if (!a) continue;
    if (/^xrplayer:/i.test(a)) {
      try { return cleanRequest(Object.fromEntries(new URL(a).searchParams)); } catch { return null; }
    }
    const r = cleanRequest({ url: a });
    if (r) return r;
  }
  return null;
}
// ---------- single instance ----------
// The running app listens on 127.0.0.1 with a random port and a secret token kept in
// %LOCALAPPDATA%\XRVideoPlayer\instance.json. A second launch hands its link over and quits.
const http = require('http');
const crypto = require('crypto');
const DATA = path.join(process.env.LOCALAPPDATA || __dirname, 'XRVideoPlayer');
const INSTANCE = path.join(DATA, 'instance.json');

function handOver(request) {
  let info;
  try { info = JSON.parse(fs.readFileSync(INSTANCE, 'utf8')); } catch { return Promise.resolve(false); }
  const body = JSON.stringify({ token: info.token, request });
  return new Promise(resolve => {
    const req = http.request({ host: '127.0.0.1', port: info.port, path: '/open', method: 'POST', timeout: 3000,
      headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) } },
      res => { res.resume(); resolve(res.statusCode === 200); });
    req.on('error', () => resolve(false));
    req.on('timeout', () => { req.destroy(); resolve(false); });
    req.end(body);
  });
}

function listen(onOpen) {
  const token = crypto.randomBytes(24).toString('hex');
  const server = http.createServer((req, res) => {
    if (req.method !== 'POST' || req.url !== '/open') { res.writeHead(404); return res.end(); }
    let data = '';
    req.on('data', c => { data += c; if (data.length > 1e5) req.destroy(); });
    req.on('end', async () => {
      let msg = {};
      try { msg = JSON.parse(data); } catch {}
      if (msg.token !== token) { res.writeHead(403); return res.end(); }
      res.writeHead(200); res.end('ok');
      onOpen(cleanRequest(msg.request));
    });
  });
  server.listen(0, '127.0.0.1', () => {
    fs.mkdirSync(DATA, { recursive: true });
    fs.writeFileSync(INSTANCE, JSON.stringify({ port: server.address().port, token, pid: process.pid }));
  });
  listenForExtension(onOpen);
  return server;
}

// The Chrome extension talks to the open app here (a fixed port on this PC only).
// Only requests from our own extension are accepted (its IDs: setup.js). Web pages and other
// extensions can't fake that Origin, so they can't make the app open pages.
const EXT_PORT = 47810;
const ALLOWED_ORIGINS = new Set(require('./setup.js').allowedIds().map(id => 'chrome-extension://' + id));
function listenForExtension(onOpen) {
  const server = http.createServer((req, res) => {
    const origin = String(req.headers.origin || '');
    if (!ALLOWED_ORIGINS.has(origin)) { res.writeHead(403); return res.end(); }
    const cors = { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Headers': 'Content-Type' };
    if (req.method === 'OPTIONS') { res.writeHead(204, cors); return res.end(); }
    if (req.method === 'GET' && req.url === '/ping') { res.writeHead(200, cors); return res.end('xr-video-player'); }
    if (req.method !== 'POST' || req.url !== '/open') { res.writeHead(404, cors); return res.end(); }
    let data = '';
    req.on('data', c => { data += c; if (data.length > 1e5) req.destroy(); });
    req.on('end', () => {
      let msg = null;
      try { msg = cleanRequest(JSON.parse(data)); } catch {}
      if (!msg) { res.writeHead(400, cors); return res.end('bad request'); }
      res.writeHead(200, cors); res.end('ok');
      log('from extension:', msg.kind, msg.url);
      onOpen(msg);
    });
  });
  server.on('error', e => log('extension port', EXT_PORT, 'unavailable:', e.message));
  server.listen(EXT_PORT, '127.0.0.1');
}

let welcome = false;   // first run: the start page shows how to add the extension

async function main() {
  const args = process.argv.slice(2);
  const wanted = requestFromArgs(args.filter(a => a !== '--trusted'));
  // Only our extension's helper passes --trusted. Anything else (an xrplayer:// link, which any
  // website can try to open) shows the address and waits for you to click Open.
  if (wanted && wanted.kind !== 'home' && !args.includes('--trusted')) wanted.confirm = true;
  if (await handOver(wanted)) { log('handed to running app:', wanted ? wanted.url : '(start page)'); return process.exit(0); }

  // First run (or the folder moved): register the extension helper, the xrplayer:// link and shortcuts.
  try {
    const s = require('./setup.js').setup();
    if (s.changed) log(s.firstRun ? 'first run: set up the extension helper, link and shortcuts' : 'setup updated for this folder');
    welcome = s.firstRun;
  } catch (e) { log('setup failed:', e.message); }

  const exe = BROWSERS.find(p => fs.existsSync(p));
  if (!exe) throw new Error('Chrome or Edge not found.');
  const INJECT = fs.readFileSync(path.join(__dirname, 'inject.js'), 'utf8');
  const START = pathToFileURL(path.join(__dirname, 'start.html')).href;
  const profile = path.join(process.env.LOCALAPPDATA || __dirname, 'XRVideoPlayer', 'profile');

  const browser = await puppeteer.launch(launchOptions(exe, profile)).catch(async e => {
    // The app's browser is already open but didn't answer in time: try handing over again.
    if (/existing browser session/i.test(String(e && e.message))) {
      for (let i = 0; i < 6; i++) {
        await new Promise(r => setTimeout(r, 1000));
        if (await handOver(wanted)) { log('handed to running app (retry):', wanted ? wanted.url : '(start page)'); process.exit(0); }
      }
      log('the app window is open but not responding; close it and try again');
      process.exit(1);
    }
    throw e;
  });
  log('started', exe);
  return run(browser, wanted, INJECT, START, exe);
}

function launchOptions(exe, profile) {
  return ({
    executablePath: exe,
    headless: false,
    defaultViewport: null,
    ignoreDefaultArgs: true,
    args: [
      `--user-data-dir=${profile}`,
      '--no-first-run',
      '--no-default-browser-check',
      '--hide-crash-restore-bubble',
      '--start-maximized',
      '--autoplay-policy=no-user-gesture-required',
      // Lets the VR renderer read video from any site (normally blocked across sites).
      '--disable-web-security',
      '--disable-site-isolation-trials',
      '--disable-features=IsolateOrigins,site-per-process',
      // Hides Chrome's "unsupported command-line flag" bar for the flags above (this window
      // is only for watching videos; the start page says not to sign in to accounts here).
      '--test-type',
      'about:blank',
    ],
  });
}

// Opens the SteamVR menu on its desktop view (what the Steam button does), so you can
// see your PC desktop in the headset without pressing anything.
function openSteamVRDesktop() {
  return new Promise(resolve => execFile('python', ['-I', path.join(__dirname, 'steamvr-desktop.py')],
    { windowsHide: true, timeout: 10000 }, (err, stdout) => {
      log('SteamVR desktop view:', err ? 'failed (' + (err.code ?? err.message) + ')' : String(stdout).trim());
      resolve();
    }));
}

// Closes the SteamVR menu (what pressing the Steam button does when it's open), using
// SteamVR's own command-line tool, so the video isn't hidden behind the desktop view.
function findVrcmd() {
  const roots = [];
  try {   // SteamVR's folder, from the active OpenXR runtime
    const out = require('child_process').execFileSync('reg', ['query', 'HKLM\\SOFTWARE\\Khronos\\OpenXR\\1', '/v', 'ActiveRuntime'], { encoding: 'utf8', windowsHide: true });
    const m = out.match(/ActiveRuntime\s+REG_\w+\s+(.+)/);
    if (m && /steamvr/i.test(m[1])) roots.push(path.dirname(m[1].trim()));
  } catch {}
  roots.push('C:\\Program Files (x86)\\Steam\\steamapps\\common\\SteamVR');
  for (const r of roots) {
    const p = path.join(r, 'bin', 'win64', 'vrcmd.exe');
    if (fs.existsSync(p)) return p;
  }
  return null;
}
const VRCMD = findVrcmd();
function hideSteamVRMenu() {
  if (!VRCMD) { log('vrcmd not found; cannot close the SteamVR menu'); return Promise.resolve(); }
  return new Promise(resolve => execFile(VRCMD, ['--hidedashboard'], { windowsHide: true, timeout: 8000 },
    err => { log('SteamVR menu', err ? 'close failed: ' + err.message : 'closed'); resolve(); }));
}

async function run(browser, wanted, INJECT, START, exe) {
  // Allow VR on every site in this app's own browser profile, so Chrome doesn't ask
  // "wants to use virtual reality devices" for each website. Your normal Chrome is not changed.
  try {
    const cdp = await browser.target().createCDPSession();
    await cdp.send('Browser.grantPermissions', { permissions: ['vr', 'ar'] });
    log('VR allowed for all sites in the app');
  } catch (e) { log('could not pre-allow VR:', e.message); }

  // Buttons in the app: close it, or close it and bring up your normal Chrome.
  const appAction = async (action, arg) => {
    log('app button:', action);
    if (action === 'home') {
      try {
        const [page] = await browser.pages();
        if (page) { await openRequest(page, { kind: 'home' }); await page.bringToFront(); }
      } catch (e) { log('home failed:', e.message); }
      execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', path.join(__dirname, 'focus-chrome.ps1'), '-App'],
        { windowsHide: true, timeout: 8000 }, () => {});
      if (arg === 'fromvr') await openSteamVRDesktop();   // so you see the app's window in the headset
      return 'ok';
    }
    if (action === 'openinchrome') {
      let url = '';
      try { const u = new URL(String(arg || '')); if (/^https?:$/.test(u.protocol)) url = u.href; } catch {}
      if (!url) return 'bad url';
      // Your own Chrome (its normal profile): opens as a new tab in your open window.
      require('child_process').spawn(exe, [url], { detached: true, stdio: 'ignore' }).unref();
      log('opened in normal Chrome:', new URL(url).hostname);
      return 'ok';
    }
    if (action === 'extsetup') {
      // Adding the extension: Chrome's extensions page in your own Chrome, and the folder to load,
      // shown selected in File Explorer (it can be dragged onto that page).
      require('child_process').spawn(exe, ['chrome://extensions/'], { detached: true, stdio: 'ignore' }).unref();
      require('child_process').spawn('explorer.exe', ['/select,', path.join(__dirname, 'chrome-extension')], { detached: true, stdio: 'ignore' }).unref();
      log('extension setup: opened the extensions page and the folder');
      return path.join(__dirname, 'chrome-extension');
    }
    if (action === 'chrome') {
      // Bring your open Chrome window to the front; only if none is open, start Chrome.
      const code = await new Promise(resolve => execFile('powershell.exe',
        ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', path.join(__dirname, 'focus-chrome.ps1')],
        { windowsHide: true, timeout: 8000 }, err => resolve(err ? (err.code ?? 1) : 0)));
      log('back to Chrome:', code === 0 ? 'brought Chrome to the front' : code === 2 ? 'no Chrome window, starting it' : 'focus failed (' + code + ')');
      if (code === 2) require('child_process').spawn(exe, [], { detached: true, stdio: 'ignore' }).unref();
    }
    if (action === 'chrome' || action === 'dashboard') await openSteamVRDesktop();
    if (action === 'hidedash') { await hideSteamVRMenu(); return 'ok'; }
    if (action === 'close') setTimeout(() => browser.close().catch(() => process.exit(0)), 300);
    return 'ok';
  };
  const setup = async page => {
    try {
      await page.setBypassCSP(true);
      await page.exposeFunction('__xrvpLog', msg => log('[page]', msg)).catch(() => {});
      await page.exposeFunction('__xrvpClipboard', clipboard).catch(() => {});
      await page.exposeFunction('__xrvpApp', appAction).catch(() => {});
      await page.evaluateOnNewDocument(INJECT);
      await page.evaluate(INJECT).catch(() => {});
    } catch (e) { log('setup failed:', e.message); }
  };
  browser.on('targetcreated', async t => {
    if (t.type() !== 'page') return;
    const p = await t.page().catch(() => null);
    if (p) await setup(p);
  });
  // A video file plays on the start page (resuming at t); a web page opens as it is,
  // and the panel jumps its video to t once it loads.
  async function openRequest(page, req) {
    if (!req || req.kind === 'home') {
      autoRun++;
      await page.goto(START + (welcome ? '?welcome=1' : ''));   // first run: show how to add the extension
      welcome = false;
      log('opened start page'); return;
    }
    if (req.confirm) {
      autoRun++;
      const q = new URLSearchParams({ confirm: req.url, kind: req.kind, t: String(req.t), title: req.title, page: req.page || '' });
      await page.goto(START + '?' + q.toString());
      log('asked before opening a link to', new URL(req.url).hostname);
      return;
    }
    if (req.kind === 'video') {
      const q = new URLSearchParams({ video: req.url, t: String(req.t), title: req.title, page: req.page || '' });
      await page.goto(START + '?' + q.toString());
    } else {
      await page.goto(req.url, { waitUntil: 'domcontentloaded' }).catch(e => log('page load:', e.message));
      if (req.t > 0) await page.evaluate(t => { window.__xrvpResumeAt = t; }, req.t).catch(() => {});
    }
    log('opened', req.kind, req.url, req.t ? 'at ' + req.t + 's' : '');
    autoStartVR(page);
  }
  // Waits (up to 45 s) for the page's main video, then presses Play in VR for you. The press comes
  // from the app as a real user gesture, which Chrome requires before it starts VR.
  let autoRun = 0;
  async function autoStartVR(page) {
    const run = ++autoRun;
    const until = Date.now() + 45000;
    while (run === autoRun && Date.now() < until) {
      await new Promise(r => setTimeout(r, 1000));
      if (run !== autoRun) return;
      const ready = await page.evaluate(() => !!(window.__xrvp && window.__xrvp.autoReady && window.__xrvp.autoReady())).catch(() => false);
      if (ready) {
        const ok = await page.evaluate(() => window.__xrvp.autoGo()).catch(e => { log('auto VR failed:', e.message); return false; });
        log(ok ? 'started VR automatically' : 'auto VR: not ready after all');
        if (ok) return;
      }
    }
    if (run === autoRun) log('auto VR: no main video found in time; press Play in VR yourself');
  }

  const [first] = await browser.pages();  await setup(first);
  await openRequest(first, wanted);

  // A new video replaces whatever is open: one tab, any VR session there ends.
  listen(async req => {
    try {
      const pages = await browser.pages();
      let page = pages[0];
      for (const p of pages.slice(1)) await p.close().catch(() => {});
      if (!page) { page = await browser.newPage(); await setup(page); }
      await openRequest(page, req);
      await page.bringToFront();
      execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', path.join(__dirname, 'focus-chrome.ps1'), '-App'],
        { windowsHide: true, timeout: 8000 }, () => {});
    } catch (e) { log('open failed:', e.message); }
  });

  browser.on('disconnected', () => {
    log('browser closed');
    try { if (JSON.parse(fs.readFileSync(INSTANCE, 'utf8')).pid === process.pid) fs.unlinkSync(INSTANCE); } catch {}
    process.exit(0);
  });
}

main().catch(e => { log('error:', e.stack || e.message); process.exit(1); });
