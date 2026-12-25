// page/vr-log.js: the VR player's log: what happened in each VR session, for launcher.log.
// One part of the page script: page/index.js joins the parts, in order, into one function.

// ---------- VR log ----------
// Every line goes through the app (window.__xrvpLog) into launcher.log on this PC, tagged [page].
// Only states, sizes and counts are written: never page addresses or video titles.
const vlog = (...a) => {
  try {
    window.__xrvpLog && window.__xrvpLog(a.join(' '));
  } catch {}
};
// Asks the app to do something (app/actions.js). Never throws: outside the app it answers null.
const askApp = (action, arg) =>
  (window.__xrvpApp ? window.__xrvpApp(action, arg) : Promise.resolve(null)).catch(() => null);

const WORN_MOVES = 0.001; // metres in a second: more than this and the headset is on a head, not a table

// Follows one VR session and writes, for launcher.log:
//   start      how VR started: visibility, passthrough or not, video size
//   visibility each change, with the time since start and how long the player was covered
//   timing     once a second for the first 30 s: headset frames drawn, late ones (a frame missed),
//              the worst gap, and new video frames (for finding flicker and stutter)
//   video      stalls, size changes and errors in the first 30 s (errors always)
//   SteamVR    if the player is still covered 3 s after a change in the first 15 s, it asks the
//              app what SteamVR's own log says (app/steamvr-log.js) and passes the answer to
//              onProblem(text), so the player can tell you instead of showing nothing. Later on,
//              onBack() when SteamVR hands the view back after covering it (its passthrough on ⧉)
//   held       1.5 s after the start, and again at 4 s, it asks the app whether SteamVR still shows this
//              browser's picture (vrheld): Chrome says 'visible' even when it doesn't. If not, onDropped()
//   end        how long it ran, frames drawn, time covered, and the problem found, if any
// The session code calls frame(t) on every headset frame, videoFrame() on each new video frame,
// and end() when the session ends. onSecond({frames, late, worn}) gets each second's headset frames for
// the whole session (page/quality.js uses it to keep VR smooth).
function makeVRLog(
  session,
  video,
  { onProblem = () => {}, onDropped = () => {}, onSecond = () => {}, onBack = () => {} } = {},
) {
  const t0 = performance.now();
  const at = () => ((performance.now() - t0) / 1000).toFixed(1) + ' s';
  const total = { frames: 0, video: 0, covered: 0, coveredSince: 0, lost: false, problem: '' };
  const sec = {
    start: 0,
    last: 0,
    at: 0,
    n: 0,
    late: 0,
    worst: 0,
    video: 0,
    copy: 0,
    draw: 0,
    busy: 0,
    head: null,
    worn: false,
  };
  const quiet = new AbortController(); // removes the listeners below when the session ends
  let checkTimer = 0,
    checked = false;
  const heldTimers = [1500, 4000].map(ms =>
    setTimeout(async () => {
      const answer = await askApp('vrheld');
      if (!answer || !answer.dropped || checked || quiet.signal.aborted) return;
      checked = true;
      total.problem = 'SteamVR dropped the picture';
      onDropped();
    }, ms),
  );

  vlog(
    'VR session started; visibility',
    session.visibilityState,
    'blend',
    session.environmentBlendMode || 'opaque',
    'video',
    video.videoWidth + 'x' + video.videoHeight,
  );

  // 'visible': you're watching. 'visible-blurred': something of SteamVR's is in front (its menu,
  // or SteamVR gave the view to another app). 'hidden': the player isn't shown at all.
  function onVisibility() {
    const state = session.visibilityState,
      now = performance.now();
    if (state === 'visible') {
      const was = total.coveredSince ? ` (covered ${((now - total.coveredSince) / 1000).toFixed(1)} s)` : '';
      if (total.coveredSince) total.covered += now - total.coveredSince;
      total.coveredSince = 0;
      clearTimeout(checkTimer);
      vlog('VR visibility -> visible at', at() + was);
      if (was && now - t0 > 15000) onBack(); // SteamVR handed the view back after covering it
      return;
    }
    if (!total.coveredSince) total.coveredSince = now;
    vlog('VR visibility ->', state, 'at', at());
    // Still covered 3 s later, early on: ask once what SteamVR's log says.
    clearTimeout(checkTimer);
    if (!checked && now - t0 < 15000) checkTimer = setTimeout(askSteamVR, 3000);
  }
  async function askSteamVR() {
    if (session.visibilityState === 'visible' || checked) return;
    checked = true;
    const problem = await askApp('vrcheck');
    vlog('VR still covered after 3 s; SteamVR log says:', problem || 'nothing wrong (probably the SteamVR menu)');
    if (problem) {
      total.problem = problem;
      onProblem(problem);
    }
  }
  session.addEventListener('visibilitychange', onVisibility, { signal: quiet.signal });

  // The video, early on: stalls and size changes (a site switching from an ad to the video, or
  // to another quality). An error is always written.
  const follow = () => {
    for (const ev of ['waiting', 'stalled', 'resize', 'playing'])
      video.addEventListener(
        ev,
        () => {
          if (performance.now() - t0 < 31000) vlog('video', ev, video.videoWidth + 'x' + video.videoHeight, 'at', at());
        },
        { signal: quiet.signal },
      );
    // A video that breaks is a problem to report, with what kind it is (not its address).
    video.addEventListener(
      'error',
      () => {
        const what = video.error ? video.error.code + ' ' + video.error.message : '',
          kind = /^blob:/.test(video.currentSrc) ? 'streamed in pieces' : 'one file';
        vlog('video error', what, kind);
        vreport('the video broke', { name: 'VideoError', message: what + ', ' + kind });
      },
      { signal: quiet.signal },
    );
  };
  follow();

  // How long the page's scripts, ours included, kept the browser busy without a break (Chrome tells of 50 ms and more).
  const busy = new PerformanceObserver(list => list.getEntries().forEach(e => (sec.busy += e.duration)));
  busy.observe({ type: 'longtask' });
  quiet.signal.addEventListener('abort', () => busy.disconnect());

  return {
    // A WebGL canvas: write it if the graphics card takes the context away (the screen goes blank).
    watchGL(canvas) {
      canvas.addEventListener('webglcontextlost', () => vlog('WebGL context lost at', at()), { signal: quiet.signal });
    },
    videoFrame() {
      total.video++;
    },
    // VR switched to another video on the page.
    setVideo(v) {
      video = v;
      follow();
    },
    // The video was copied to the graphics chip, in this many ms.
    copied(ms) {
      sec.copy = Math.max(sec.copy, ms);
    },
    // One headset frame was drawn, in this many ms.
    drew(ms) {
      sec.draw = Math.max(sec.draw, ms);
    },
    // Every headset frame, with where your head is. A gap over 20 ms means at least one frame was missed (90 Hz is 11 ms).
    frame(t, head) {
      if (!head !== total.lost) {
        total.lost = !head;
        vlog(head ? 'head position back at' : 'head position lost at', at());
      }
      if (head) {
        sec.head ||= head;
        // A head is never quite still; a headset on a table is.
        if (Math.hypot(head.x - sec.head.x, head.y - sec.head.y, head.z - sec.head.z) > WORN_MOVES) sec.worn = true;
      }
      total.frames++;
      if (!sec.start) sec.start = sec.at = t;
      if (sec.last) {
        const gap = t - sec.last;
        sec.n++;
        if (gap > 20) sec.late++;
        sec.worst = Math.max(sec.worst, gap);
      }
      sec.last = t;
      if (t - sec.at < 1000) return;
      if (t - sec.start <= 31000) {
        vlog(
          `timing ${Math.round((t - sec.start) / 1000)}s: frames ${sec.n}, late ${sec.late}, worst ${Math.round(sec.worst)} ms,`,
          `video frames ${total.video - sec.video}, ${session.visibilityState}, video ${video.videoWidth}x${video.videoHeight} ready ${video.readyState},`,
          `copy ${sec.copy.toFixed(1)} ms, draw ${sec.draw.toFixed(1)} ms, page busy ${Math.round(sec.busy)} ms, ${sec.worn ? 'worn' : 'still'}`,
        );
      }
      onSecond({ frames: sec.n, late: sec.late, worn: sec.worn });
      Object.assign(sec, {
        at: t,
        n: 0,
        late: 0,
        worst: 0,
        video: total.video,
        copy: 0,
        draw: 0,
        busy: 0,
        head: null,
        worn: false,
      });
    },
    // The session ended: one summary line, then the app adds SteamVR's side (app/steamvr-log.js).
    end() {
      quiet.abort();
      heldTimers.forEach(clearTimeout);
      clearTimeout(checkTimer);
      if (total.coveredSince) total.covered += performance.now() - total.coveredSince;
      vlog(
        'VR session ended after',
        at() + ':',
        'frames',
        total.frames,
        'video frames',
        total.video,
        'covered',
        (total.covered / 1000).toFixed(1),
        's' + (total.problem ? ', problem: ' + total.problem : ''),
      );
      askApp('vrended');
    },
  };
}
