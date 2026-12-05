// page/quality.js: the best picture quality in VR. Asks YouTube for its highest quality.
// One part of the page script: page/index.js joins the parts, in order, into one function.

  // ---------- Best quality ----------
  // YouTube picks a quality for the size of the page's player, often 720p or less. In the headset the
  // picture is much bigger (and a 180° / 360° video is spread all around you), so that looks soft.
  // This asks YouTube's own player for the highest quality the video has, through the player's
  // functions on the page (the ones its settings menu uses).

  // YouTube's player on this page, if it is one with those functions.
  const ytPlayer = () => {
    const p = document.getElementById('movie_player');
    return p && typeof p.getAvailableQualityLevels === 'function' && typeof p.setPlaybackQualityRange === 'function' ? p : null;
  };

  // Asks for the highest quality. Returns what was asked for ('hd2160', ...), or '' if there was
  // nothing to do: not YouTube, YouTube doesn't know the qualities yet, or it's already the best.
  function bestQuality() {
    const p = ytPlayer();
    if (!p) return '';
    const best = (p.getAvailableQualityLevels() || []).find(q => q !== 'auto');   // highest first
    if (!best || (p.getPlaybackQuality && p.getPlaybackQuality() === best)) return '';
    p.setPlaybackQualityRange(best, best);
    return best;
  }

  // For one VR session: asks now, and again each time the video starts playing (after an ad, or
  // the next video), since YouTube chooses again for each one. Stops when signal aborts.
  function keepBestQuality(video, signal) {
    const ask = () => { const q = bestQuality(); if (q) vlog('quality: asked YouTube for', q); };
    ask();
    video.addEventListener('playing', ask, { signal });
    video.addEventListener('loadeddata', ask, { signal });
  }
