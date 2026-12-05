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
  //   - it asks for the highest there is (QUALITY_CAP is 8K, YouTube's 'highres'),
  //   - and if the headset falls behind (late frames for 3 seconds in a row) it steps down one
  //     quality, as often as needed, never below 720p (QUALITY_FLOOR). Smooth beats sharp in VR.

  // YouTube's names, highest first.
  const QUALITIES = ['highres', 'hd2880', 'hd2160', 'hd1440', 'hd1080', 'hd720', 'large', 'medium', 'small', 'tiny'];
  const QUALITY_CAP = 'highres';
  const QUALITY_FLOOR = 'hd720';
  const qualityRank = q => { const i = QUALITIES.indexOf(q); return i < 0 ? QUALITIES.length : i; };   // lower is better

  // YouTube's player on this page, if it is one with those functions.
  const ytPlayer = () => {
    const p = document.getElementById('movie_player');
    return p && typeof p.getAvailableQualityLevels === 'function' && typeof p.setPlaybackQualityRange === 'function' ? p : null;
  };

  // Asks for the highest quality at or below cap. Returns what was asked for ('hd2160', ...), or ''
  // if there was nothing to do: not YouTube, YouTube doesn't know the qualities yet, or it's already set.
  function bestQuality(cap = QUALITY_CAP) {
    const p = ytPlayer();
    if (!p) return '';
    const best = (p.getAvailableQualityLevels() || []).find(q => q !== 'auto' && qualityRank(q) >= qualityRank(cap));   // highest first
    if (!best || (p.getPlaybackQuality && p.getPlaybackQuality() === best)) return '';
    p.setPlaybackQualityRange(best, best);
    return best;
  }

  // For one VR session: asks now, and again each time the video starts playing (after an ad, or
  // the next video), since YouTube chooses again for each one. Stops when signal aborts.
  // Returns second({frames, late}): the VR log calls it once a second with that second's headset
  // frames; it steps the quality down when the headset keeps falling behind.
  function keepBestQuality(video, signal) {
    let cap = QUALITY_CAP, slowSeconds = 0, waitUntil = 0;
    const ask = () => { const q = bestQuality(cap); if (q) vlog('quality: asked YouTube for', q); };
    ask();
    video.addEventListener('playing', ask, { signal });
    video.addEventListener('loadeddata', ask, { signal });

    return {
      second({ frames, late }, now = performance.now()) {
        if (signal.aborted || video.paused || now < waitUntil) return;
        // Under 30 frames a second isn't the video being too heavy: SteamVR draws a few a second while
        // the headset is asleep or off your head (seen in a headset test, 2026-12-05). Leave quality alone.
        if (frames < 30) { slowSeconds = 0; return; }
        slowSeconds = frames && late / frames > 0.15 ? slowSeconds + 1 : 0;   // over 15% of frames late
        if (slowSeconds < 3) return;
        slowSeconds = 0;
        const p = ytPlayer(), playing = p && p.getPlaybackQuality ? p.getPlaybackQuality() : '';
        const lower = playing && (p.getAvailableQualityLevels() || []).find(q => q !== 'auto' && qualityRank(q) > qualityRank(playing));
        if (!lower || qualityRank(lower) > qualityRank(QUALITY_FLOOR)) return;                  // nothing lower we'd use
        cap = lower;
        waitUntil = now + 6000;   // give YouTube time to switch before judging again
        vlog('quality: the headset is falling behind at', playing + ', now', lower);
        ask();
      },
    };
  }
