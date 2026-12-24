// Casts a video to SteamVR the way Cast here does, without the headset on: pair it with the pretend
// headset (scripts/pretend-headset.js). For developers, not part of the app.
//
//   node scripts/vr-cast-test.js [video file] [seconds]
//
// SteamVR must be running. A separate Chrome window (its own throwaway profile, so your Chrome and a
// running Framecast are left alone) opens a local page with the video, loads the player built from
// page/*.js, and presses Cast in VR with a real mouse click. The player's questions to the app are
// answered by a stand-in for the extension's relay, and printed. Ends with "VR worked" (exit 0) once
// the player drew a frame in VR, or "VR did not start" (exit 1).
/* global document, window */ // used by the functions that run inside the page
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const puppeteer = require('puppeteer-core');
process.env.XRVP_LOG = path.join(os.tmpdir(), 'vr-cast-test.log'); // the app's own log lines go here, not in launcher.log
const { findBrowser } = require('../app/paths');
const { hideSteamVRMenu } = require('../app/steamvr');
const { writeExtensionPlayer } = require('../page');

const VIDEO = path.resolve(process.argv[2] || path.join(__dirname, '..', 'tests', 'fixtures', 'flat-62s.webm'));
const SECONDS = Number(process.argv[3]) || 20; // how long VR runs before the test ends it
const wait = ms => new Promise(r => setTimeout(r, ms));

// The page: just the video, served from this PC.
const PAGE =
  '<!doctype html><title>VR cast test</title><body style="margin:0;background:#111"><video src="/video" controls autoplay muted loop style="width:960px"></video>';
const server = http.createServer((req, res) => {
  if (req.url === '/video') {
    res.writeHead(200, { 'content-type': 'video/' + path.extname(VIDEO).slice(1) });
    return fs.createReadStream(VIDEO).pipe(res);
  }
  res.writeHead(200, { 'content-type': 'text/html' });
  res.end(PAGE);
});

// Stands in for extension/relay.js and the app: answers the player's questions (null for the rest)
// and prints each one, so the output reads like the app's launcher.log. Closing the SteamVR menu is
// done for real, by the app's own code, else the menu would cover the video.
const RELAY = `addEventListener('message', e => {
  const d = e.data;
  if (e.source !== window || !d || d.source !== 'framecast-player') return;
  const answers = { settings: { minclip: 30, straight: false, countdown: 5 }, startsteamvr: 'running', isadult: false };
  console.log('app ' + d.action + ' ' + (d.action === 'log' ? d.arg : JSON.stringify(d.arg ?? '')));
  const answer = d.action === 'hidedash' ? window.__testHideMenu() : Promise.resolve(answers[d.action] ?? null);
  answer.then(result => postMessage({ source: 'framecast-relay', id: d.id, result }, location.origin));
});`;

// The Cast in VR button's middle, in the page or in a shadow root (the panel).
function castButton() {
  const roots = [document, ...[...document.querySelectorAll('*')].filter(e => e.shadowRoot).map(e => e.shadowRoot)];
  for (const root of roots)
    for (const b of root.querySelectorAll('button')) {
      if (/Cast in VR/i.test(b.textContent)) {
        const r = b.getBoundingClientRect();
        return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
      }
    }
  return null;
}

async function main() {
  if (!fs.existsSync(VIDEO)) throw new Error('No such video: ' + VIDEO);
  if (!findBrowser()) throw new Error('Chrome not found');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'vr-cast-test-'));
  writeExtensionPlayer(tmp); // tmp/player.js: the same file the extension gets
  const browser = await puppeteer.launch({
    executablePath: findBrowser(),
    headless: false,
    defaultViewport: null,
    ignoreDefaultArgs: true,
    args: [
      `--user-data-dir=${path.join(tmp, 'profile')}`,
      '--no-first-run',
      '--no-default-browser-check',
      '--autoplay-policy=no-user-gesture-required',
      '--window-size=1100,800',
    ],
  });
  let drawn = false;
  try {
    await new Promise(r => server.listen(0, '127.0.0.1', r));
    // Allow VR without Chrome's prompt, as the app does. One call: each call refuses whatever it leaves out.
    await (await browser.target().createCDPSession()).send('Browser.grantPermissions', { permissions: ['vr', 'ar'] });
    const page = (await browser.pages())[0];
    page.on('console', m => {
      const t = m.text();
      console.log(t);
      if (/first VR frame drawn/.test(t)) drawn = true;
    });
    page.on('pageerror', e => console.log('page error:', e.message));
    await page.exposeFunction('__testHideMenu', () => hideSteamVRMenu().then(() => 'ok'));
    await page.evaluateOnNewDocument(RELAY);
    await page.evaluateOnNewDocument(fs.readFileSync(path.join(tmp, 'player.js'), 'utf8'));
    await page.goto(`http://127.0.0.1:${server.address().port}/`);
    await wait(3000); // the player picks the video
    page.evaluate(() => {
      window.__xrvp.show();
    }); // as pressing the extension button (not awaited: it waits for a click)
    await wait(3000);
    const at = await page.evaluate(castButton);
    if (!at) throw new Error('No Cast in VR button on the page');
    await page.bringToFront(); // Chrome only starts VR for the page in front
    await page.mouse.click(at.x, at.y);
    await wait(SECONDS * 1000);
    await page
      .evaluate(() => {
        const vr = window.__xrvp.vrActive();
        return vr && vr.session.end();
      })
      .catch(() => {});
    await wait(1000);
  } finally {
    await browser.close();
    server.close();
    setTimeout(() => fs.rmSync(tmp, { recursive: true, force: true }), 2000); // after Chrome lets go of the profile
  }
  console.log(drawn ? 'VR worked' : 'VR did not start');
  process.exitCode = drawn ? 0 : 1;
}

main().catch(e => {
  console.log('error:', e.message);
  process.exitCode = 1;
});
