// page/steady.js: start the video only once VR runs smoothly.
// One part of the page script: page/index.js joins the parts, in order, into one function.

  // ---------- Steady start ----------
  // For the first second or so of VR, SteamVR switches the view over to Chrome and Chrome catches up:
  // frames come late and something of SteamVR's covers the player. Playing the video through that
  // looked like flicker and stutter. So the video waits, paused and not drawn, until VR has run
  // smoothly for half a second (every frame on time, nothing in front), or 4 seconds at most.
  //
  // makeSteadyStart(isVisible) returns tick(t): call it on every VR frame with the frame's time (ms).
  // It answers false while waiting and true from then on; onSteady(ms) is called once, when it turns.
  function makeSteadyStart(isVisible, onSteady = () => {}, { needMs = 500, maxMs = 4000, lateMs = 20 } = {}) {
    let first = 0, last = 0, smoothSince = 0, ready = false;
    return t => {
      if (ready) return true;
      if (!first) first = smoothSince = t;
      const onTime = last && t - last <= lateMs && isVisible();
      last = t;
      if (!onTime) smoothSince = t;   // a late frame or a cover starts the half second again
      if (t - smoothSince >= needMs || t - first >= maxMs) { ready = true; onSteady(t - first); }
      return ready;
    };
  }
