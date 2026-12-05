// page/recover.js: when the site's player dies during VR, start again at the same moment.
// One part of the page script: page/index.js joins the parts, in order, into one function.

  // ---------- Recover a dead player ----------
  // Sometimes the site's own player gives up while you watch: YouTube shows "Something went wrong.
  // Refresh or try again later" and empties its video. VR kept showing the last picture, and Play,
  // the timeline and the skip buttons pressed against nothing.
  //
  // watchPlayer() notices that (checked once a second) and calls onDead(seconds), with the moment to
  // go back to. The session then asks the app to open the page again at that moment and start VR
  // there (the 'reopen' action). In the app's Chrome YouTube does this every minute or so, so there is
  // no limit on how often; only a video that fails again within 20 s of a restart, twice in a row,
  // stops with a message instead of starting over and over.

  // YouTube's error screen, when it shows.
  const siteError = () => {
    const e = document.querySelector('.ytp-error');
    return e && e.offsetParent ? (e.innerText || '').split('\n')[0].trim() : '';
  };

  // The player is dead when the site shows its error, or the video has had nothing loaded and isn't
  // loading anything, for 3 s in a row. (While a video loads, networkState is LOADING: a site switching
  // to the next video, or Framecast reloading it in readable mode, isn't a dead player.)
  // seconds: the last moment that played (YouTube remembers it too).
  function watchPlayer(video, signal, onDead) {
    let lastGood = video.currentTime || 0, emptyFor = 0, done = false;
    const timer = setInterval(() => {
      if (done) return;
      const idle = video.networkState === video.NETWORK_EMPTY || video.networkState === video.NETWORK_NO_SOURCE;
      if (video.readyState >= 2 && video.currentTime > 0) { lastGood = video.currentTime; emptyFor = 0; }
      else if (video.readyState === 0 && idle) emptyFor++;
      else emptyFor = 0;
      const error = siteError();
      if (!error && emptyFor < 3) return;
      done = true;
      const yt = document.getElementById('movie_player');
      const ytTime = yt && typeof yt.getCurrentTime === 'function' ? yt.getCurrentTime() : 0;
      onDead(Math.max(lastGood, ytTime || 0), error || 'the video stopped loading');
    }, 1000);
    signal.addEventListener('abort', () => clearInterval(timer));
  }

  // May this video be started again now? No, if the last two restarts each failed again within 20 s
  // (it isn't going to play). Kept per video address in sessionStorage, which survives the reload.
  function mayRecover(now = Date.now(), video = location.pathname + location.search) {
    const key = 'xrvpRecovered:' + video, last = JSON.parse(sessionStorage.getItem(key) || '{"at":0,"quick":0}');
    const quick = last.at && now - last.at < 20000 ? last.quick + 1 : 0;   // failed again soon after the last restart
    if (quick >= 2) return false;
    sessionStorage.setItem(key, JSON.stringify({ at: now, quick }));
    return true;
  }
