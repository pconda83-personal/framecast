// page/recover.js: when the site's player dies during VR, start again at the same moment.
// One part of the page script: page/index.js joins the parts, in order, into one function.

  // ---------- Recover a dead player ----------
  // Sometimes the site's own player gives up while you watch: YouTube shows "Something went wrong.
  // Refresh or try again later" and empties its video. VR kept showing the last picture, and Play,
  // the timeline and the skip buttons pressed against nothing.
  //
  // watchPlayer() notices that (checked once a second) and calls onDead(seconds, why, playing), with
  // the moment to go back to. The session then tries, in order:
  //   1. here, inside VR: YouTube loads the same video again in its own player (reloadInPlace). VR
  //      keeps running, so nothing flashes (with Room on, every VR restart flashed your room).
  //   2. the app opens the page again at that moment and starts VR there (the 'reopen' action): at
  //      most once every 5 minutes, as each one restarts VR.
  //   3. VR ends and says to open the video in your Chrome, where you're signed in.
  // In the app's Chrome YouTube stops like this every minute or so, so step 1 has no limit on how
  // often; only a video that fails again within 20 s of it, twice in a row, moves on to step 2.

  // YouTube's error screen, when it shows.
  const siteError = () => {
    const e = document.querySelector('.ytp-error');
    return e && e.offsetParent ? (e.innerText || '').split('\n')[0].trim() : '';
  };

  // The player is dead when the site shows its error, or the video has had nothing loaded and isn't
  // loading anything, for 3 s in a row. Or the browser couldn't decode it (video.error): it never plays on by
  // itself, but still says it is half loaded (DeoVR on the headset, 2026-12-24: 20 s of waiting). (While a video loads, networkState is LOADING: a site switching
  // to the next video, or Framecast reloading it in readable mode, isn't a dead player.)
  // seconds: the last moment that played (YouTube remembers it too).
  function watchPlayer(video, signal, onDead) {
    let lastGood = video.currentTime || 0, emptyFor = 0, done = false, playing = !video.paused;
    const timer = setInterval(() => {
      if (done) return;
      const idle = video.networkState === video.NETWORK_EMPTY || video.networkState === video.NETWORK_NO_SOURCE;
      if (video.readyState >= 2 && video.currentTime > 0) { lastGood = video.currentTime; emptyFor = 0; playing = !video.paused; }
      else if (video.error || (video.readyState === 0 && idle)) emptyFor++;
      else emptyFor = 0;
      const error = siteError();
      if (!error && emptyFor < 3) return;
      done = true;
      const yt = document.getElementById('movie_player');
      const ytTime = yt && typeof yt.getCurrentTime === 'function' ? yt.getCurrentTime() : 0;
      // onDead answers true when the video plays again here: then keep watching it.
      Promise.resolve(onDead(Math.max(lastGood, ytTime || 0), error || (video.error ? 'the browser could not decode the video' : 'the video stopped loading'), playing))
        .then(back => { if (back) { done = false; emptyFor = 0; } });
    }, 1000);
    signal.addEventListener('abort', () => clearInterval(timer));
  }

  // Step 1, a video that broke and is one file: load the same file again at that moment. (One streamed in pieces, a
  // blob: address, only the site's own player can load again.)
  async function reloadFile(video, at, playing) {
    if (!video.error || !/^https?:/.test(video.currentSrc)) return false;
    video.load();
    for (let i = 0; i < 40 && !video.error; i++) {
      await new Promise(r => setTimeout(r, 250));
      if (video.readyState < 1) continue;
      if (Math.abs(video.currentTime - at) > 2 && !video.seeking) video.currentTime = at;
      if (video.readyState < 2 || video.seeking) continue;
      if (playing) await video.play().catch(() => {});
      return true;
    }
    return false;
  }

  // Step 1 (YouTube): load the same video again in YouTube's own player, at that moment. The
  // <video> stays the same, so VR keeps drawing it. true if it has a picture again within 15 s.
  async function reloadInPlace(video, at, playing) {
    const yt = document.getElementById('movie_player');
    const id = (location.search.match(/[?&]v=([\w-]{11})/) || [])[1];
    if (!yt || typeof yt.loadVideoById !== 'function' || !id) return reloadFile(video, at, playing);
    yt.loadVideoById({ videoId: id, startSeconds: Math.floor(at) });
    for (let i = 0; i < 60; i++) {
      await new Promise(r => setTimeout(r, 250));
      if (siteError()) return false;
      if (video.readyState >= 2 && video.currentTime >= Math.floor(at) - 1) {
        if (!playing) video.pause();   // it was paused: stay paused
        return true;
      }
    }
    return false;
  }

  // May this video be recovered this way now (kind: 'here', step 1, or 'reopen', step 2)?
  //   here:   no, if the last two each failed again within 20 s (it isn't going to play)
  //   reopen: no, if the last reopen was less than 5 minutes ago
  // Kept per video address in sessionStorage, which survives the reload.
  function mayRecover(now = Date.now(), video = location.pathname + location.search, kind = 'here') {
    const key = 'xrvpRecovered:' + kind + ':' + video, last = JSON.parse(sessionStorage.getItem(key) || '{"at":0,"quick":0}');
    if (kind === 'reopen' && last.at && now - last.at < 5 * 60000) return false;
    const quick = last.at && now - last.at < 20000 ? last.quick + 1 : 0;   // failed again soon after the last one
    if (quick >= 2) return false;
    sessionStorage.setItem(key, JSON.stringify({ at: now, quick }));
    return true;
  }
