// page/quality.js: the best picture quality the headset can show smoothly.
// One part of the page script: page/index.js joins the parts, in order, into one function.

// ---------- Best quality ----------
// YouTube picks a quality for the size of the page's player, often 720p or less. In the headset the
// picture is much bigger (and a 180° / 360° video is spread all around you), so that looks soft.
// This asks YouTube's own player for a higher quality, through the player's functions on the page
// (the ones its settings menu uses).
//
// The very highest the video has, 8K included: whether a PC keeps up with 8K depends on the PC.
// (In one headset test, 2026-12-05, 8K 360° dropped VR from 90 to about 57 frames a second.) So:
//   - it asks for the highest there is (QUALITY_CAP is 8K, YouTube's 'highres'). Not on the headset itself: its browser
//     has no help from the video chip, and showed 12 of 25 pictures a second at 8K, all 25 at 4K (headset, 2026-12-25),
//   - and if the video doesn't play smoothly it steps down one quality, as often as needed, never
//     below 720p (QUALITY_FLOOR). Smooth beats sharp in VR. Three things count: the headset falling
//     behind, the PC dropping video frames (can't decode 8K fast enough), and waiting for the internet
//     (we ask YouTube for one quality, so it can't lower it by itself). Each step down is logged
//     and shown in VR with its reason, and kept for this tab, so the next start doesn't stutter again,
//   - but the first seconds don't count: the browser is still busy starting VR, and nearly every step down in the
//     founder's logs (2026-12-24 to 26) came in seconds 3 to 6 of a video that then played smoothly,
//   - and once it has played smoothly for a while it goes back up one step. A quality it had to leave twice is
//     too much for this PC, headset or internet: it isn't tried again on this tab.

// YouTube's names, highest first.
const QUALITIES = ['highres', 'hd2880', 'hd2160', 'hd1440', 'hd1080', 'hd720', 'large', 'medium', 'small', 'tiny'];
const QUALITY_CAP = ON_HEADSET ? 'hd2160' : 'highres';
const QUALITY_FLOOR = 'hd720';
const SLOW_SECONDS = 3; // this many slow seconds in a row: one step down
const BUFFERING_SECONDS = 5; // this many seconds in a row waiting for the internet: one step down
// Chrome also counts a frame as dropped when the PC's screen is too slow to show it: a 60-a-second video on a 50 Hz
// screen loses 10 a second at every quality, so a lower one only looks worse (headset test, 2026-12-24: 4K went
// down to 720p, with 50 new pictures a second all along). This many a second is smooth: leave the quality alone.
const SMOOTH_FPS = 45;
const SETTLE_MS = 6000; // after a step down, give YouTube this long to switch before judging again
const WARM_UP_SECONDS = 5; // the first seconds a video plays in VR: not judged
const RAISE_AFTER_SECONDS = 30; // this many smooth seconds in a row: one step up again
const MOST_TRIES = 2; // times a quality may turn out too much before it's left alone
const SAVED_CAP = 'xrvpQualityCap'; // sessionStorage: the quality stepped down to, for this tab
const SAVED_LEFT = 'xrvpQualityLeft'; // sessionStorage: how often each quality was too much, { hd2160: 1 }
// Why it stepped down: for the log, and the short message in VR.
const STEP_DOWN_WHY = {
  headset: { log: 'VR was falling behind', say: 'VR was falling behind' },
  video: { log: 'the PC was dropping video frames', say: 'video was stuttering' },
  internet: { log: 'the video kept waiting for the internet', say: 'internet too slow' },
};
// The names people know, for the message in VR.
const QUALITY_NAMES = { highres: '8K', hd2880: '5K', hd2160: '4K', hd1440: '1440p', hd1080: '1080p', hd720: '720p' };
const qualityName = q => QUALITY_NAMES[q] || q;
// The video's shown and dropped frames so far (Chrome counts them), for spotting a PC that can't keep up.
const videoFrames = video => {
  const q = video.getVideoPlaybackQuality ? video.getVideoPlaybackQuality() : null;
  return { total: q ? q.totalVideoFrames : 0, dropped: q ? q.droppedVideoFrames : 0 };
};
const qualityRank = q => {
  const i = QUALITIES.indexOf(q);
  return i < 0 ? QUALITIES.length : i;
}; // lower is better

// YouTube's player on this page, if it is one with those functions.
const ytPlayer = () => {
  const p = document.getElementById('movie_player');
  return p && typeof p.getAvailableQualityLevels === 'function' && typeof p.setPlaybackQualityRange === 'function'
    ? p
    : null;
};

// Asks for the highest quality at or below cap. Returns what was asked for ('hd2160', ...), or ''
// if there was nothing to do: not YouTube, YouTube doesn't know the qualities yet, or it's already set.
function bestQuality(cap = QUALITY_CAP) {
  const p = ytPlayer();
  if (!p) return '';
  const best = (p.getAvailableQualityLevels() || []).find(q => q !== 'auto' && qualityRank(q) >= qualityRank(cap)); // highest first
  if (!best || (p.getPlaybackQuality && p.getPlaybackQuality() === best)) return '';
  p.setPlaybackQualityRange(best, best);
  return best;
}

// For one VR session: asks now, and again each time the video starts playing (after an ad, or
// the next video), since YouTube chooses again for each one. Stops when signal aborts.
// Returns second({frames, late, worn}): the VR log calls it once a second with that second's headset
// frames, and whether the headset is on your head; it steps the quality down when the video keeps not playing smoothly
// (and tells onStepDown(text) why, for a short message in VR), and up again when it does.
function keepBestQuality(video, signal, { onStepDown = () => {} } = {}) {
  const saved = sessionStorage.getItem(SAVED_CAP);
  let cap = QUALITIES.includes(saved) ? saved : QUALITY_CAP; // stepped down earlier on this tab: start there
  let slowSeconds = 0,
    bufferingSeconds = 0,
    smoothSeconds = 0,
    playedSeconds = 0,
    waitUntil = 0,
    last = videoFrames(video);
  const ask = () => {
    const q = bestQuality(cap);
    if (q) vlog('quality: asked YouTube for', q);
  };
  ask();
  video.addEventListener('playing', ask, { signal });
  const nextVideo = () => {
    playedSeconds = 0; // or an ad's end: its first seconds don't count either
    ask();
  };
  video.addEventListener('loadeddata', nextVideo, { signal });

  // For the log: the quality YouTube really plays and its video format, each time that changes.
  let logged = '';
  const logPlaying = () => {
    const p = ytPlayer();
    if (!p || !p.getPlaybackQuality) return;
    const { codecs = 'unknown format' } = (p.getStatsForNerds && p.getStatsForNerds()) || {},
      now = `${p.getPlaybackQuality()}, ${codecs}`;
    if (now !== logged) vlog('quality: playing', (logged = now));
  };

  const qualityNow = p => (p && p.getPlaybackQuality ? p.getPlaybackQuality() : '');
  const qualitiesOf = p => (p.getAvailableQualityLevels() || []).filter(q => q !== 'auto'); // highest first
  const timesLeft = () => JSON.parse(sessionStorage.getItem(SAVED_LEFT) || '{}');
  function changeTo(quality, now) {
    slowSeconds = bufferingSeconds = smoothSeconds = 0;
    cap = quality;
    sessionStorage.setItem(SAVED_CAP, cap); // a restart, a reopen or the next video starts here, not at 8K again
    waitUntil = now + SETTLE_MS;
    ask();
  }

  // One step down from what is playing now (at time now), for this reason ('headset', 'video' or 'internet').
  function stepDown(reason, now) {
    slowSeconds = bufferingSeconds = 0;
    const p = ytPlayer(),
      playing = qualityNow(p);
    const lower = playing && qualitiesOf(p).find(q => qualityRank(q) > qualityRank(playing));
    if (!lower || qualityRank(lower) > qualityRank(QUALITY_FLOOR)) return; // nothing lower we'd use
    const left = timesLeft();
    sessionStorage.setItem(SAVED_LEFT, JSON.stringify({ ...left, [playing]: (left[playing] || 0) + 1 }));
    vlog('quality: stepped down from', playing, 'to', lower, 'because', STEP_DOWN_WHY[reason].log);
    onStepDown(`Lowered to ${qualityName(lower)}: ${STEP_DOWN_WHY[reason].say}`);
    changeTo(lower, now);
  }
  // One step up, after a step down and a smooth while since.
  function stepUp(now) {
    smoothSeconds = 0;
    const p = ytPlayer(),
      playing = qualityNow(p);
    if (!playing || playing !== cap) return; // at its best, or YouTube is still switching
    const higher = qualitiesOf(p).findLast(
      q => qualityRank(q) < qualityRank(cap) && qualityRank(q) >= qualityRank(QUALITY_CAP),
    );
    if (!higher || (timesLeft()[higher] || 0) >= MOST_TRIES) return;
    vlog('quality: smooth for', RAISE_AFTER_SECONDS, 's: back up from', playing, 'to', higher);
    changeTo(higher, now);
  }

  return {
    second({ frames, late, worn = false }, now = performance.now()) {
      const v = videoFrames(video),
        shown = v.total - last.total,
        dropped = v.dropped - last.dropped;
      last = v;
      logPlaying();
      if (signal.aborted || video.paused || !video.videoWidth || now < waitUntil) return; // no picture yet: still loading
      if (++playedSeconds <= WARM_UP_SECONDS) return;
      // SteamVR draws a few frames a second while the headset is asleep or off your head (headset test,
      // 2026-12-05): not the video's fault, so leave the quality alone. On your head it is: 8K ran at 10 to 15
      // frames a second on the Steam Frame, and stayed there (headset test, 2026-12-25).
      if (frames < 30 && !worn) {
        slowSeconds = bufferingSeconds = smoothSeconds = 0;
        return;
      }
      // Waiting for the internet: YouTube can't adjust by itself, since we asked for one quality.
      bufferingSeconds = video.readyState < video.HAVE_FUTURE_DATA ? bufferingSeconds + 1 : 0;
      if (bufferingSeconds >= BUFFERING_SECONDS) return stepDown('internet', now);
      // The headset falling behind (over 15% of its frames late), or the PC dropping video frames
      // (over 10%, and too few left to look smooth: it can't decode this quality fast enough, while the headset
      // itself keeps up).
      const headsetSlow = late / frames > 0.15,
        videoSlow = shown >= 10 && dropped / shown > 0.1 && shown - dropped < SMOOTH_FPS;
      const slow = headsetSlow || videoSlow;
      slowSeconds = slow ? slowSeconds + 1 : 0;
      smoothSeconds = slow || bufferingSeconds ? 0 : smoothSeconds + 1;
      if (slowSeconds >= SLOW_SECONDS) stepDown(videoSlow ? 'video' : 'headset', now);
      else if (smoothSeconds >= RAISE_AFTER_SECONDS) stepUp(now);
    },
  };
}
