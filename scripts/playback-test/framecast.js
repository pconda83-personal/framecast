// Shared by the headset scripts: reach the running Framecast app's own Chrome (its debugging port,
// which only this PC can reach), find its log, and find the tab with VR running. Dev tool only:
// scripts/ is never in the release ZIP.
const fs = require('fs');
const path = require('path');
const puppeteer = require('puppeteer-core');

const sleep = ms => new Promise(r => setTimeout(r, ms));
const dataDir = beta => path.join(process.env.LOCALAPPDATA, beta ? 'Framecast-Beta' : 'Framecast');

// The app's launcher.log (in the app's folder, which setup.json records).
function appLog(beta) {
  try {
    return path.join(JSON.parse(fs.readFileSync(path.join(dataDir(beta), 'setup.json'), 'utf8')).dir, 'launcher.log');
  } catch {
    return null;
  }
}
const logSize = file => {
  try {
    return fs.statSync(file).size;
  } catch {
    return 0;
  }
};
const logSince = (file, from) => {
  try {
    return fs.readFileSync(file, 'utf8').slice(from);
  } catch {
    return '';
  }
};

// Connects to the running app, or exits with a short reason.
async function connect(beta) {
  const name = `Framecast${beta ? ' Beta' : ''}`;
  let port;
  try {
    port = fs
      .readFileSync(path.join(dataDir(beta), 'profile', 'DevToolsActivePort'), 'utf8')
      .split('\n')[0]
      .trim();
  } catch {
    console.error(`Open ${name} first (its window must be open).`);
    process.exit(2);
  }
  return puppeteer.connect({ browserURL: 'http://127.0.0.1:' + port, defaultViewport: null }).catch(() => {
    console.error(`${name} isn't running. Open it first.`);
    process.exit(2);
  });
}

// The tab with VR running (the page script's session), waiting up to ms for one.
async function findVRPage(browser, ms) {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(500)) {
    for (const p of await browser.pages()) {
      if (await p.evaluate(() => !!(window.__xrvp && window.__xrvp.session)).catch(() => false)) return p;
    }
  }
  return null;
}

// VR opens paused until you press play: wait for "VR steady" in the log (up to 15 s), then press
// ▶ the way the VR menu does, muted. Returns how long the steady start took, or null.
async function playWhenSteady(page, log, from) {
  const t0 = Date.now();
  let steadyMs = null;
  while (Date.now() - t0 < 15000) {
    const m = logSince(log, from).match(/VR steady after (\d+) ms/);
    if (m) {
      steadyMs = +m[1];
      break;
    }
    await sleep(250);
  }
  await page
    .evaluate(() => {
      const a = window.__xrvp.vrActive && window.__xrvp.vrActive();
      if (!a) return;
      a.video.muted = true;
      if (a.video.paused) a.press ? a.press('play') : a.video.play();
    })
    .catch(() => {});
  return steadyMs;
}

module.exports = { sleep, appLog, logSize, logSince, connect, findVRPage, playWhenSteady };
