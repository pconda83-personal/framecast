// Headset check: casts real videos to the headset through the running Framecast app, the same way
// Go straight to VR does, and checks that each one really plays in VR. Writes a pass/fail report.
//
//   node scripts/headset-check.js [--beta] [--seconds 60] [youtube links...]
//
// Needs: SteamVR running, the Steam Frame awake (on your head, or its sleep turned off), and the
// Framecast app (or Framecast Beta with --beta) already open. It connects to the app's own Chrome
// (its debugging port, which only this PC can reach), never closes it, and plays with sound muted.
//
// For each video it checks:
//   - VR starts within 30 s, and the player is really shown (visibility "visible") within 8 s
//   - the start is steady ("VR steady after …" in launcher.log) and frames are smooth (timing lines)
//   - the video keeps moving for the whole time, and YouTube shows no "Something went wrong"
//   - Pause, Play, Forward 10 s and Back 10 s change the real video (the player's own buttons)
//   - SteamVR's own log names no problem ([steamvr] lines)
// The report goes to the console and to headset-check.log beside launcher.log.
const fs = require('fs');
const path = require('path');
const puppeteer = require('puppeteer-core');

const args = process.argv.slice(2);
const beta = args.includes('--beta');
const seconds = Number(args[args.indexOf('--seconds') + 1]) || 60;
const links = args.filter(a => /^https?:/.test(a));
// Default videos: a normal flat YouTube video (Big Buck Bunny, Blender Foundation) and a 360° one.
const VIDEOS = links.length ? links : [
  'https://www.youtube.com/watch?v=aqz-KE-bpKQ',
  'https://www.youtube.com/watch?v=vpMNkolKO40',
];

const DATA = path.join(process.env.LOCALAPPDATA, beta ? 'Framecast-Beta' : 'Framecast');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const report = [];
const say = line => { console.log(line); report.push(line); };

// The app's folder (where launcher.log is), from the setup it recorded.
function appLog() {
  try { return path.join(JSON.parse(fs.readFileSync(path.join(DATA, 'setup.json'), 'utf8')).dir, 'launcher.log'); }
  catch { return null; }
}
const logSince = (file, from) => { try { return fs.readFileSync(file, 'utf8').slice(from); } catch { return ''; } };
const logSize = file => { try { return fs.statSync(file).size; } catch { return 0; } };

// The tab with VR running (the page script's session), waiting up to ms for one.
async function findVRPage(browser, ms) {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(500)) {
    for (const p of await browser.pages()) {
      if (await p.evaluate(() => !!(window.__xrvp && window.__xrvp.session)).catch(() => false)) return p;
    }
  }
  return null;
}

// One video, start to end. Returns the list of problems ([] = passed).
async function checkVideo(home, url, log) {
  const problems = [], from = logSize(log), t0 = Date.now();
  // The app opens the video in its own tab (this one), so the page goes away mid-call: that's fine.
  await home.evaluate(u => window.__xrvpApp('play', u), url).catch(() => {});

  // VR on, in the tab the app opened the video in.
  let page = await findVRPage(home.browser(), 30000);
  if (!page) return ['VR did not start within 30 s'];
  say(`  VR started after ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  await page.evaluate(() => { const v = window.__xrvp.vrActive && window.__xrvp.vrActive(); if (v) v.video.muted = true; });

  // Shown? Moving? Watched once a second for the whole time.
  const sample = () => page.evaluate(() => {
    const a = window.__xrvp.vrActive && window.__xrvp.vrActive(), s = window.__xrvp.session, v = a ? a.video : document.querySelector('video');
    const e = document.querySelector('.ytp-error'), yt = document.getElementById('movie_player');
    return { vis: s ? s.visibilityState : 'ended', t: v ? v.currentTime : -1, paused: v ? v.paused : true,
      error: e && e.offsetParent ? e.innerText.split('\n')[0] : '', quality: yt && yt.getPlaybackQuality ? yt.getPlaybackQuality() : '' };
  }).catch(() => ({ vis: 'page gone', t: -1 }));
  let first = await sample(), visibleAt = null, stalls = 0, last = first;
  for (let i = 0; i < seconds; i++) {
    await sleep(1000);
    const s = await sample();
    if (s.vis === 'visible' && visibleAt === null) visibleAt = i + 1;
    if (i > 6 && !s.paused && Math.abs(s.t - last.t) < 0.2) stalls++;
    if (s.error) { problems.push(`YouTube error at ${s.t.toFixed(0)} s: ${s.error}`); break; }
    if (s.vis === 'ended' || s.vis === 'page gone') {
      // If the site's player died, Framecast opens the video again and VR comes back by itself.
      const since = Date.now(), again = await findVRPage(home.browser(), 25000);
      if (!again) { problems.push(`VR ended by itself after ${i + 1} s and didn't come back`); break; }
      say(`  the page was opened again; VR back after ${((Date.now() - since) / 1000).toFixed(1)} s`);
      page = again;
      await page.evaluate(() => { const v = window.__xrvp.vrActive && window.__xrvp.vrActive(); if (v) v.video.muted = true; }).catch(() => {});
      first = last = await sample();
      continue;
    }
    last = s;
  }
  if (visibleAt === null || visibleAt > 8) problems.push(`the player was not shown (visible) within 8 s (${visibleAt === null ? 'never' : visibleAt + ' s'})`);
  if (stalls > 3) problems.push(`the video stood still for ${stalls} s`);
  say(`  shown after ${visibleAt ?? '-'} s, played to ${last.t.toFixed(0)} s, quality ${last.quality || 'n/a'}`);

  // The player's own buttons, on the real video (Beta 23 and later have the press hook).
  const buttons = await page.evaluate(async () => {
    const a = window.__xrvp.vrActive && window.__xrvp.vrActive();
    if (!a || !a.press) return 'no press hook (older version): skipped';
    const v = a.video, wait = ms => new Promise(r => setTimeout(r, ms)), bad = [];
    a.press('play'); await wait(800); if (!v.paused) bad.push('Pause');
    a.press('play'); await wait(1500); if (v.paused) bad.push('Play');
    let t = v.currentTime; a.press('fwd'); await wait(2500); if (v.currentTime - t < 8) bad.push(`Forward (${t.toFixed(0)} -> ${v.currentTime.toFixed(0)})`);
    t = v.currentTime; a.press('back'); await wait(2500); if (t - v.currentTime < 7) bad.push(`Back (${t.toFixed(0)} -> ${v.currentTime.toFixed(0)})`);
    return bad.length ? 'not working: ' + bad.join(', ') : 'ok';
  }).catch(e => 'failed: ' + e.message);
  say(`  buttons: ${buttons}`);
  if (/^not working|^failed/.test(buttons)) problems.push('buttons ' + buttons);

  // What the logs say about this start.
  const text = logSince(log, from);
  const newer = !/older version/.test(buttons);   // Beta 23 and later hold the video until VR is steady
  if (newer && !/VR steady after/.test(text)) problems.push('no "VR steady" line in launcher.log');
  const timing = [...text.matchAll(/timing (\d+)s: frames (\d+), late (\d+)/g)].map(m => ({ s: +m[1], frames: +m[2], late: +m[3] }));
  if (timing.length > 5 && timing.filter(x => x.frames < 30).length > timing.length / 2) {
    problems.push('the headset was asleep (SteamVR drew under 30 frames a second): wear it, or turn its sleep off, and run again');
  }
  const rough = timing.filter(x => x.s > 2 && x.frames >= 30 && x.frames < 80);
  if (rough.length > 2) problems.push(`frames dropped in ${rough.length} seconds (under 80 a second)`);
  const steamvr = (text.match(/\[steamvr\] .* -- (.+)/) || [])[1];
  if (steamvr) problems.push('SteamVR: ' + steamvr);
  if (/site player stopped/.test(text)) say('  note: the site player stopped and Framecast reopened it');
  for (const m of text.matchAll(/quality: the headset is falling behind at (\S+), now (\S+)/g)) say(`  note: quality stepped down from ${m[1]} to ${m[2]} to keep VR smooth`);

  await page.evaluate(() => window.__xrvp.session && window.__xrvp.session.end()).catch(() => {});
  await sleep(3000);
  return problems;
}

(async () => {
  let port;
  try { port = fs.readFileSync(path.join(DATA, 'profile', 'DevToolsActivePort'), 'utf8').split('\n')[0].trim(); }
  catch { console.error(`Open Framecast${beta ? ' Beta' : ''} first (its window must be open).`); process.exit(2); }
  const browser = await puppeteer.connect({ browserURL: 'http://127.0.0.1:' + port, defaultViewport: null })
    .catch(() => { console.error(`Framecast${beta ? ' Beta' : ''} isn't running. Open it first.`); process.exit(2); });
  const [home] = await browser.pages();
  const log = appLog();
  say(`Headset check, ${new Date().toISOString()}, Framecast${beta ? ' Beta' : ''}, ${seconds} s a video`);
  if (!(await home.evaluate(() => navigator.xr.isSessionSupported('immersive-vr')).catch(() => false))) {
    say('FAIL: Chrome sees no headset. Start SteamVR and wake the Steam Frame.');
  } else {
    let passed = 0;
    for (const url of VIDEOS) {
      say(`\n${url}`);
      const problems = await checkVideo(home, url, log).catch(e => ['check failed: ' + e.message]);
      say(problems.length ? '  FAIL: ' + problems.join('; ') : '  PASS');
      if (!problems.length) passed++;
    }
    say(`\n${passed} of ${VIDEOS.length} passed`);
  }
  if (log) fs.writeFileSync(path.join(path.dirname(log), 'headset-check.log'), report.join('\n') + '\n');
  browser.disconnect();
})();
