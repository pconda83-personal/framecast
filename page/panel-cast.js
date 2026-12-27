// page/panel-cast.js: Cast in VR is pressed: starting VR, and what the panel says or does when it doesn't work.
// One part of the page script: page/index.js joins the parts, in order, into one function.

const seesHeadset = async () =>
  !!navigator.xr && (await navigator.xr.isSessionSupported('immersive-vr').catch(() => false));

function makeCastButton(panel) {
  const { $, go, say, sayErr, castHere } = panel;
  const format = $('.mode');

  go.addEventListener('click', async () => {
    // Still waiting for the headset: VR can't start, and a try would end the wait. Its words stay on the panel.
    if (panel.saying === 'headset' && !(await seesHeadset()))
      return vlog('Cast in VR pressed before the headset is ready: still waiting');
    panel.stopWaiting(); // this try says how it went
    const v = panel.chosen;
    if (!v) return openEmbedded();
    if (v.mediaKeys && castHere) return castToBigScreen(v);
    logChoice(v);
    sayErr('');
    if (!v.videoWidth && !(await hasPicture(v))) {
      vlog('not starting VR: sound, but no picture');
      return panel.refresh(); // the panel says why (page/steps.js)
    }
    if (adShowing() && !(await askSkipForYou()) && !(await afterAd())) return;
    go.disabled = true;
    go.textContent = 'Starting VR…';
    try {
      const err = await enterVR(v, format.value, words => {
        panel.saying = words ? 'question' : '';
        say(words);
      });
      if (err) await vrStopped(err, v);
    } catch (e) {
      await vrDidNotStart(e, v);
    }
    panel.refresh();
  });

  // Settings → Skip ads is off: VR starts once the ad is over, by itself. false: press Cast in VR again.
  async function afterAd() {
    vlog('ad: Cast in VR waits until it is over');
    panel.waitingForAd = true;
    panel.sayAbout('ad', 'An ad is playing. VR starts by itself when it’s over.');
    panel.refresh();
    const over = await adOver();
    panel.waitingForAd = false;
    panel.saying = '';
    say('');
    panel.refresh();
    vlog('ad:', over ? 'over, starting VR' : 'stopped waiting');
    return over;
  }

  function openEmbedded() {
    if (!panel.embed) return;
    vlog('opening embedded player from', new URL(panel.embed).hostname);
    location.href = youTubeWatch(panel.embed) || panel.embed;
  }

  function logChoice(v) {
    const { videos } = panel;
    vlog('chosen video', describeVideo(v, videos.indexOf(v)), 'score', score(v).toFixed(1), 'of', videos.length);
    const { layout, sbs, tb, wrap = {} } = pictureLayout(v),
      alike = n => n && n.toFixed(2);
    vlog('format', format.value, 'picture', layout, 'sbs', alike(sbs), 'tb', alike(tb), 'wrap', JSON.stringify(wrap));
    pictureFormat(v).then(stored => vlog('picture stored as', stored));
  }

  // A protected video in your Computer Browser: Framecast's player can't draw it, so the big screen.
  function castToBigScreen(v) {
    countProblem('drm');
    countProblem('drm', 'bigscreen');
    say('Put on your headset: the video is on SteamVR’s desktop view. Esc leaves full screen.');
    watchBigScreen(v).then(r => r === 'missing' && say('SteamVR isn’t installed. Install it from Steam (it’s free).'));
  }

  const placeIn = v => ({ url: location.href, t: v.currentTime || 0 });

  // VR started, then stopped with an error.
  async function vrStopped(err, v) {
    if (err.wantChrome) window.__xrvpWantChrome = true; // shows Open in Computer Browser
    const blocked = err.name === 'SecurityError';
    // Cast here (your Computer Browser) and the site won't let the browser read its video: the
    // Framecast Browser can, so the page opens there at this moment and casts from there.
    if (blocked && castHere && (await window.__xrvpApp('framecast', placeIn(v))) === 'ok') {
      countProblem('blocked');
      countProblem('blocked', 'framecast');
      return sayErr('This site won’t let your browser show its video in VR. Opening it in the Framecast Browser…');
    }
    countProblem(blocked ? 'blocked' : 'other');
    sayErr(
      blocked
        ? 'This site blocks other code from reading its video (or it is DRM-protected), so it cannot be shown in VR.'
        : 'VR stopped: ' + err.message,
    );
  }

  // The Framecast Browser lost its link to SteamVR: the app restarts its own window and reopens this page,
  // at this moment, once in a while. True: it is doing that now.
  async function restartWindow(v) {
    const r = await window.__xrvpApp('restartwindow', placeIn(v)).catch(() => null);
    countProblem('lostlinkapp');
    if (r !== 'restarting') return false;
    countProblem('lostlinkapp', 'restart');
    sayErr('Framecast’s window lost its link to SteamVR. Restarting it, then back to this video…');
    return true;
  }

  // VR didn't start at all.
  async function vrDidNotStart(e, v) {
    panel.saying = ''; // Chrome's question (if any) is over
    vlog('enter VR failed:', e.name, e.message);
    vfail(e); // every failed start is logged (page/vr-start.js)
    const { problem, lostLink, words } = whyNoVR(e, castHere, !!localStorage.getItem('xrvpPlainAllowed')),
      ownWindow = lostLink && !castHere && !!window.__xrvpApp; // one the app can restart
    if (ownWindow && (await restartWindow(v))) return;
    // SteamVR off or missing, or the headset off: already counted by the app (app/actions.js, startsteamvr).
    if (!e.counted && !ownWindow) countProblem(problem);
    sayErr(words, lostLink && castHere);
    const click = castHere && wordsForNextClick(e);
    if (click) panel.waitForClick(false, click);
  }
}
