// Playback test: plays each video in videos.json in the headset through the running Framecast app,
// and measures how smoothly it plays. Dev tool only (scripts/ is never in the release ZIP).
//
//   node scripts/playback-test/run.js [--beta] [--seconds 60] [links...]
//
// Needs: SteamVR running, the Steam Frame awake (worn, or its sleep turned off), and Framecast (or
// Framecast Beta with --beta) open. Sound is muted. Links on the command line replace videos.json.
//
// For each video, once a second for the whole time, it records:
//   - speed: how far the video moved per real second (1.00 = playing normally; less = choppy or stopped)
//   - video frames shown and dropped (Chrome's own count), split by whether the page was hidden:
//     if drops only climb while hidden, the "dropped frames" signal is false, and the quality
//     step-down that uses it (page/quality.js) is stepping down for nothing
//   - stalls (Chrome waiting for data), pauses nobody asked for, and site or video errors
//   - from launcher.log: headset frames that were late, quality step-downs, VR restarts
// The table goes to the console; each video is added as one line to playback-results.jsonl beside
// launcher.log, so runs can be compared over time.
const fs = require('fs');
const path = require('path');
const { sleep, appLog, logSize, logSince, connect, findVRPage, playWhenSteady } = require('./framecast');

const args = process.argv.slice(2);
const beta = args.includes('--beta');
const seconds = Number(args[args.indexOf('--seconds') + 1]) || 60;
const links = args.filter(a => /^https?:/.test(a));
const VIDEOS = links.length
  ? links.map(url => ({ name: url, url }))
  : require('./videos.json').videos.filter(v => v.url);

// Watches the video from inside the page: counts stalls, pauses and errors as they happen.
function watch(page) {
  return page.evaluate(() => {
    const v = window.__xrvp.vrActive().video;
    const w = (window.__pt = { waiting: 0, pauses: 0, errors: [] });
    v.addEventListener('waiting', () => w.waiting++);
    v.addEventListener('pause', () => w.pauses++);
    v.addEventListener('error', () => w.errors.push('video error ' + (v.error ? v.error.code : '')));
  });
}

// One look at the video.
function sample(page) {
  return page
    .evaluate(() => {
      const a = window.__xrvp.vrActive && window.__xrvp.vrActive(),
        s = window.__xrvp.session;
      if (!a || !s) return { ended: true };
      const v = a.video,
        q = v.getVideoPlaybackQuality(),
        e = document.querySelector('.ytp-error');
      const yt = document.getElementById('movie_player');
      return {
        t: v.currentTime,
        paused: v.paused,
        shown: q.totalVideoFrames,
        dropped: q.droppedVideoFrames,
        hidden: document.visibilityState === 'hidden',
        size: v.videoWidth + 'x' + v.videoHeight,
        quality: yt && yt.getPlaybackQuality ? yt.getPlaybackQuality() : '',
        siteError: e && e.offsetParent ? e.innerText.split('\n')[0] : '',
        pt: window.__pt,
      };
    })
    .catch(() => ({ ended: true }));
}

async function testVideo(home, video, log) {
  const from = logSize(log),
    t0 = Date.now();
  // The app opens the video in its own tab, so this page may go away mid-call: that's fine.
  await home.evaluate(u => window.__xrvpApp('play', u), video.url).catch(() => {});
  const page = await findVRPage(home.browser(), 30000);
  if (!page) return { problem: 'VR did not start within 30 s' };
  const startS = (Date.now() - t0) / 1000;
  const steadyMs = await playWhenSteady(page, log, from);
  await watch(page).catch(() => {});
  await sleep(2000); // let it get going before measuring

  const r = { startS, steadyMs, shown: 0, dropped: 0, droppedHidden: 0, hiddenS: 0, stillS: 0 };
  let last = await sample(page),
    first = last,
    n = 0;
  for (; n < seconds; n++) {
    await sleep(1000);
    const s = await sample(page);
    if (s.ended) {
      r.problem = `VR ended after ${n + 1} s`;
      break;
    }
    if (s.siteError) {
      r.problem = 'site error: ' + s.siteError;
      break;
    }
    const drops = s.dropped - last.dropped;
    if (s.hidden) {
      r.hiddenS++;
      r.droppedHidden += drops;
    }
    if (!s.paused && s.t - last.t < 0.2) r.stillS++;
    last = s;
  }
  // Speed: video seconds moved per real second (pauses count against it: we never pause).
  r.speed = n ? (last.t - first.t) / n : 0;
  r.fps = n ? (last.shown - first.shown) / n : 0;
  r.dropped = last.dropped - first.dropped;
  r.droppedPct = last.shown > first.shown ? (100 * r.dropped) / (last.shown - first.shown) : 0;
  Object.assign(r, {
    size: last.size,
    quality: last.quality,
    waiting: last.pt ? last.pt.waiting : 0,
    pauses: last.pt ? last.pt.pauses : 0,
    errors: last.pt ? last.pt.errors : [],
  });

  // What the log says about this run.
  const text = logSince(log, from);
  const timing = [...text.matchAll(/timing \d+s: frames (\d+), late (\d+)/g)].map(m => [+m[1], +m[2]]);
  const frames = timing.reduce((a, x) => a + x[0], 0);
  r.latePct = frames ? (100 * timing.reduce((a, x) => a + x[1], 0)) / frames : null;
  r.asleep = timing.length > 5 && timing.filter(x => x[0] < 30).length > timing.length / 2;
  r.stepDowns = [...text.matchAll(/quality: stepped down from (\S+) to (\S+) because (.+)/g)].map(
    m => `${m[1]}→${m[2]} (${m[3].trim()})`,
  );
  r.restarts = (text.match(/VR ended without you leaving|site player stopped/g) || []).length;

  await page.evaluate(() => window.__xrvp.session && window.__xrvp.session.end()).catch(() => {});
  await sleep(3000);
  return r;
}

// Plain-words verdict for one video: what looks wrong, or [] when it played well.
function verdict(r) {
  if (r.problem) return [r.problem];
  const bad = [];
  if (r.asleep) bad.push('headset asleep: wear it or turn its sleep off, then run again');
  if (r.speed < 0.95) bad.push(`played at ${r.speed.toFixed(2)}× speed (choppy or stopping)`);
  if (r.stillS > 2) bad.push(`stood still ${r.stillS} s`);
  if (r.pauses) bad.push(`paused by itself ${r.pauses}×`);
  if (r.droppedPct > 5) bad.push(`${r.droppedPct.toFixed(1)}% of video frames dropped`);
  if (r.dropped && r.droppedHidden === r.dropped) bad.push('all drops were while the page was hidden: false signal');
  if (r.latePct > 10) bad.push(`${r.latePct.toFixed(0)}% of headset frames late`);
  if (r.stepDowns.length) bad.push('quality stepped down: ' + r.stepDowns.join(', '));
  if (r.errors.length) bad.push(r.errors.join(', '));
  return bad;
}

(async () => {
  const browser = await connect(beta);
  const [home] = await browser.pages();
  const log = appLog(beta);
  const when = new Date().toISOString();
  console.log(`Playback test, ${when}, Framecast${beta ? ' Beta' : ''}, ${seconds} s a video`);
  if (!(await home.evaluate(() => navigator.xr.isSessionSupported('immersive-vr')).catch(() => false))) {
    console.log('Chrome sees no headset. Start SteamVR and wake the Steam Frame.');
    return browser.disconnect();
  }
  const lines = [];
  for (const video of VIDEOS) {
    console.log(`\n${video.name}\n  ${video.url}`);
    const r = await testVideo(home, video, log).catch(e => ({ problem: 'test failed: ' + e.message }));
    if (!r.problem) {
      console.log(
        `  ${r.size} ${r.quality}, speed ${r.speed.toFixed(2)}×, ${r.fps.toFixed(0)} fps shown, ` +
          `${r.droppedPct.toFixed(1)}% dropped (${r.droppedHidden} of ${r.dropped} while hidden, page hidden ${r.hiddenS} s), ` +
          `stalls ${r.waiting}, headset late ${r.latePct === null ? '-' : r.latePct.toFixed(0) + '%'}, steady ${r.steadyMs ?? '-'} ms`,
      );
    }
    const bad = verdict(r);
    console.log(bad.length ? '  NOT SMOOTH: ' + bad.join('; ') : '  SMOOTH');
    lines.push(JSON.stringify({ when, beta, name: video.name, url: video.url, ...r, verdict: bad }));
  }
  if (log) fs.appendFileSync(path.join(path.dirname(log), 'playback-results.jsonl'), lines.join('\n') + '\n');
  console.log(log ? `\nResults added to ${path.join(path.dirname(log), 'playback-results.jsonl')}` : '');
  browser.disconnect();
})();
