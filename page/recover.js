// page/recover.js: when the site's player dies during VR, start again at the same moment.
// One part of the page script: page/index.js joins the parts, in order, into one function.

  // ---------- Recover a dead player ----------
  // Sometimes the site's own player gives up while you watch: YouTube shows "Something went wrong.
  // Refresh or try again later" and empties its video. VR kept showing the last picture, and Play,
  // the timeline and the skip buttons pressed against nothing.
  //
  // watchPlayer() notices that (checked once a second) and calls onDead(seconds), with the moment to
  // go back to. The session then asks the app to open the page again at that moment and start VR
  // there (the 'reopen' action). At most twice in 5 minutes for one page, so a video that keeps
  // failing stops with a message instead of starting over and over.

  // YouTube's error screen, when it shows.
  const siteError = () => {
    const e = document.querySelector('.ytp-error');
    return e && e.offsetParent ? (e.innerText || '').split('\n')[0].trim() : '';
  };

  // The player is dead when the site shows its error, or the video has had nothing loaded for 3 s in
  // a row (it had a picture before). seconds: the last moment that played (YouTube remembers it too).
  function watchPlayer(video, signal, onDead) {
    let lastGood = video.currentTime || 0, emptyFor = 0, done = false;
    const timer = setInterval(() => {
      if (done) return;
      if (video.readyState >= 2 && video.currentTime > 0) { lastGood = video.currentTime; emptyFor = 0; }
      else if (video.readyState === 0) emptyFor++;
      const error = siteError();
      if (!error && emptyFor < 3) return;
      done = true;
      const yt = document.getElementById('movie_player');
      const ytTime = yt && typeof yt.getCurrentTime === 'function' ? yt.getCurrentTime() : 0;
      onDead(Math.max(lastGood, ytTime || 0), error || 'the video stopped loading');
    }, 1000);
    signal.addEventListener('abort', () => clearInterval(timer));
  }

  // May this page be started again now? Counts the restarts of the last 5 minutes, per page, in
  // sessionStorage (it survives the reload). Two are allowed.
  function mayRecover(now = Date.now()) {
    const key = 'xrvpRecovered', recent = JSON.parse(sessionStorage.getItem(key) || '[]').filter(t => now - t < 5 * 60000);
    if (recent.length >= 2) return false;
    sessionStorage.setItem(key, JSON.stringify([...recent, now]));
    return true;
  }
