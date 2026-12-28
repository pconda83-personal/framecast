// page/vr-video.js: the video while it is in VR: starting it once VR runs smoothly, copying its picture, and what to do
// when the site switches videos or its player dies.
// One part of the page script: page/index.js joins the parts, in order, into one function.

function makeVRVideo(vr) {
  const { session, st, view, r, vrlog } = vr;
  const over = () => !active || active.session !== session; // VR ended meanwhile

  // ---------- following one video ----------
  const sessionDone = new AbortController();
  session.addEventListener('end', () => sessionDone.abort());
  let videoDone; // stops everything that follows one video, when VR switches to another
  let passUrl = location.href; // the page passthrough was chosen on

  // YouTube's cube-map 360° videos (page/formats.js youTubeFormat): asked again for each new video.
  const checkCube = () => {
    const cube = youTubeFormat().cube;
    if (cube !== !!view.cube) vlog(cube ? 'picture: YouTube cube map (360°)' : 'picture: panorama');
    view.cube = cube;
  };
  function followVideo() {
    const { video } = vr;
    videoDone = new AbortController();
    const signal = AbortSignal.any([sessionDone.signal, videoDone.signal]);
    vr.captions = makeCaptions(video, r); // subtitles under the picture (page/captions.js)
    vr.quality = keepBestQuality(video, signal, { onStepDown: text => vr.flash(text, 5000, true) }); // say why, in VR
    checkCube();
    video.addEventListener(
      'loadeddata',
      () => {
        checkCube();
        // The next video starts with no passthrough too (an ad before this one, or a restart, isn't a next video).
        if (location.href !== passUrl) view.room = view.see = false;
        passUrl = location.href;
        st.menuDirty = true;
      },
      { signal },
    );
    watchPlayer(video, signal, playerDied);
    if (video.requestVideoFrameCallback) video.requestVideoFrameCallback(() => onVideoFrame(video));
  }

  // Many sites start their videos muted. You pressed Cast to watch it, so it has sound, from the first second.
  function soundOn(video) {
    if (!video.muted && video.volume > 0) return;
    vlog('sound: it was', video.muted ? 'muted' : 'at 0%', '- turned on');
    document.getElementById('movie_player')?.unMute?.(); // YouTube keeps its own switch, and would put the video's back
    unmute(video);
    video.volume ||= 0.5;
  }
  const playOrAsk = then =>
    vr.video.play().then(then, e => {
      vlog('the video did not start by itself:', e.message);
      if (!active) return;
      // Chrome plays some videos only without sound until you press something: better that than none.
      if (e.name === 'NotAllowedError' && !vr.video.muted) {
        vr.video.muted = true;
        vr.flash('Sound is off: push the right stick up', 6000);
        playOrAsk(then);
        return;
      }
      vr.showMenu();
      vr.flash('Press A or ▶ to play', 6000);
    });
  const hideMenuIfIdle = () => {
    if (!st.hover && !st.sheet && !vr.notice) st.menu = null;
  };

  // ---------- another video, or none ----------
  // The page's real video, when the one being cast is gone: a playable one other than it.
  const otherVideo = () => {
    const v = pickVideo();
    return v && v !== vr.video && v.readyState >= 2 ? v : null;
  };
  function switchTo(video) {
    vlog('switching VR to another video on the page:', video.videoWidth + 'x' + video.videoHeight);
    videoDone.abort();
    vr.video = active.video = video;
    active.auto = true; // auto: the panel corrects the format once the picture is clear
    sampleLooks(video);
    vr.mode = modeById(guessMode(video)); // the old format was for the old video
    Object.assign(st, { uploaded: false, lastTime: -1, triedReadable: false, makingReadable: false, menuDirty: true });
    vr.notice = null;
    frames.fresh = true;
    vrlog.setVideo(video);
    followVideo();
    soundOn(video);
    playOrAsk(hideMenuIfIdle);
  }

  // The site's player died (page/recover.js): reload it here, inside VR; if that can't work, open
  // the page again at the same moment and start VR there (at most once every 5 minutes); after
  // that, end VR and say to open it in your Chrome. Answers true when the same video plays on.
  async function playerDied(at, why, playing) {
    vlog('site player stopped at', at.toFixed(1), 's:', why);
    if (over()) return false;
    const other = otherVideo();
    if (other) {
      switchTo(other);
      return false;
    }
    if (await reloadHere(at, playing)) return true;
    if (over()) return false;
    if (window.__xrvpCastHere) return waitForVideo(playing);
    if (/^https?:$/.test(location.protocol) && mayRecover(Date.now(), undefined, 'reopen')) {
      await openAgain(at, playing);
      return false;
    }
    st.error = expected(
      "This site keeps stopping the video in the Framecast browser. Open it in your Chrome, where you're signed in, then press the Framecast button.",
      { wantChrome: true },
    );
    session.end().catch(() => {});
    return false;
  }
  async function reloadHere(at, playing) {
    const { video } = vr;
    const canReload = document.getElementById('movie_player') || (video.error && /^https?:/.test(video.currentSrc));
    if (!canReload || !mayRecover(Date.now(), undefined, 'here')) return false;
    vr.flash('The site stopped the video. Reloading it…', 15000); // you see why the picture froze
    if (await reloadInPlace(video, at, playing)) {
      vlog('reloaded it in VR at', at.toFixed(1), 's');
      vr.flash('Video back', 1500);
      return true;
    }
    vlog("reloading it in VR didn't work");
    return false;
  }
  // In your own Chrome the app can't open the page again: say so in VR, never a silent dark player,
  // and carry on by itself if a video turns up.
  async function waitForVideo(playing) {
    vlog('nothing to play: saying so in VR');
    vr.notice = ['The video stopped', 'Leave VR, reload the page, then press Framecast again.'];
    st.menuDirty = true;
    for (;;) {
      await wait(1000);
      if (over()) return false;
      const next = otherVideo();
      if (next) {
        switchTo(next);
        return false;
      }
      if (vr.video.readyState >= 2) {
        vr.notice = null;
        st.menuDirty = true;
        if (playing) vr.video.play().catch(() => {});
        return true;
      }
    }
  }
  // Say it before VR closes, so the restart isn't a surprise; the new session says it's back.
  async function openAgain(at, playing) {
    vlog('opening it again at', at.toFixed(1), 's, then VR');
    vr.flash('The site stopped the video. Restarting VR to reload it…', 4000);
    await wait(2000);
    if (playing) sessionStorage.setItem('xrvpResume', '1'); // you were watching: keep playing
    sessionStorage.setItem('xrvpReloaded', '1');
    askApp('reopen', { url: location.href, t: Math.floor(at), mode: vr.mode.id });
  }

  // ---------- the start ----------
  // The video waits, paused and not drawn, until VR runs smoothly (page/steady.js). Then it plays by
  // itself: one press of Framecast is all you do. If it's still loading it waits for that first, up to
  // 5 s (starting while still loading stuttered). After VR restarted on its own (passthrough, or SteamVR
  // taking it) it carries on as it was: playing, or paused if you had paused it.
  function startWhenSteady() {
    const reloaded = takeFlag('xrvpReloaded'); // VR restarted to reload a stopped video
    const wasPlaying = !vr.video.paused;
    vr.video.pause();
    if (!vr.resume) soundOn(vr.video); // after a restart: as you left it
    return makeSteadyStart(
      () => session.visibilityState === 'visible',
      ms => {
        const after = 'VR steady after ' + Math.round(ms);
        st.toast = null; // "Starting your video…"
        if (reloaded) vr.flash('Reloaded: back where you were', 3000);
        if (!vr.resume) return playFirst(after);
        vlog(after, wasPlaying ? 'ms: playing on' : 'ms: still paused, as you left it');
        if (wasPlaying) vr.video.play().catch(() => {});
        else vr.showMenu();
      },
    );
  }
  function playFirst(after) {
    const { video } = vr,
      loading = video.readyState < 4;
    vlog(after, loading ? 'ms: playing once it has loaded' : 'ms: playing');
    const start = () => {
      clearTimeout(late);
      video.removeEventListener('canplaythrough', start);
      st.toast = null;
      if (active && vr.video === video && video.paused) playOrAsk(hideMenuIfIdle);
    };
    const late = loading ? setTimeout(start, 5000) : 0;
    if (!loading) return start();
    vr.message('Loading your video…', 5000);
    video.addEventListener('canplaythrough', start, { once: true });
  }

  // ---------- the picture ----------
  // Copy the video's picture only when it has a new frame. The headset draws 90 times a second and
  // most videos have 30 frames a second; copying the full picture on every headset frame made VR
  // miss frames (and SteamVR flicker) while the page was busy loading. If the browser never tells
  // us about new frames (frames.seen stays old), it falls back to copying whenever the time moved.
  const frames = { fresh: true, seen: 0 };
  function onVideoFrame(v) {
    if (v !== vr.video) return;
    frames.fresh = true;
    frames.seen = performance.now();
    vrlog.videoFrame();
    if (active) v.requestVideoFrameCallback(() => onVideoFrame(v));
  }
  // False when the picture can't be shown, and VR ends.
  function copyPicture() {
    const { video } = vr,
      began = performance.now();
    const isNew = frames.fresh || (began - frames.seen > 250 && video.currentTime !== st.lastTime);
    if (st.makingReadable || video.readyState < 2 || (!isNew && st.uploaded)) return true;
    try {
      r.upload(r.videoTex, video);
      vrlog.copied(performance.now() - began);
      st.uploaded = true;
      if (!vr.resume) st.shownAt ||= began;
      st.lastTime = video.currentTime;
      frames.fresh = false;
      return true;
    } catch (e) {
      // A video from another site: reload it in readable mode (once) while VR keeps running.
      if (e.name === 'SecurityError' && !st.triedReadable) {
        reloadReadable(video, e);
        return true;
      }
      vlog('video upload failed:', e.name, e.message);
      vreport('VR video upload', e);
      st.error = e;
      session.end();
      return false;
    }
  }
  function reloadReadable(video, why) {
    st.triedReadable = st.makingReadable = true;
    makeReadable(video).then(ok => {
      st.makingReadable = false;
      st.uploaded = false;
      if (ok || !active) return;
      st.error = why;
      session.end();
    });
  }

  return { followVideo, startWhenSteady, copyPicture };
}
