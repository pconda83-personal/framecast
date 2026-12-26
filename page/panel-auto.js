// page/panel-auto.js: VR that starts by itself, for a video sent from the extension: the app asks whether the main video
// is ready (autoReady), then says go (autoGo).
// One part of the page script: page/index.js joins the parts, in order, into one function.
const PLAY_BUTTONS =
  'button[aria-label*="play" i], [role="button"][aria-label*="play" i], .vjs-big-play-button, .jw-display-icon-display, .plyr__control--overlaid, .ytp-large-play-button, [class*="play-button" i], [class*="playButton" i], [class*="big-play" i]';

function makeAutoStart(panel) {
  const { go, host } = panel;
  const began = Date.now(),
    waited = () => Date.now() - began;

  // Why VR can't start by itself yet ('' = it can).
  function whyNotYet() {
    const v = panel.chosen,
      err = siteError();
    if (err) return 'the site shows an error: ' + err;
    if (!v) return 'no main video yet';
    if (active) return 'already in VR';
    if (go.disabled) return 'Cast in VR is unavailable';
    if (v.readyState < 2) return 'the video is loading';
    if (v.videoHeight < 480) return `the picture is small (${v.videoHeight}p)`;
    if (v.mediaKeys) return 'the video is protected (DRM)'; // it goes back to Chrome instead
    if (findSiteVRButton()) return 'the site has its own VR button'; // let the user choose
    if (isFinite(v.duration) && v.duration < 90) return 'a short video (probably an ad)';
    if (!pictureLayout(v).sure && waited() <= 8000) return 'working out the format';
    return '';
  }

  // Many sites load their video only once you press play. While VR waits to start by itself, the
  // page presses it for you, once each: after 3 s the video itself, after 5 s the site's play button
  // (when there's no video yet). VR then starts once the video has loaded.
  const pressed = { video: false, button: false };
  function pressPlay(why) {
    if (why === 'the video is loading' && !pressed.video && waited() > 3000 && panel.chosen?.paused) {
      pressed.video = true;
      vlog('pressing play on the video so it loads');
      panel.chosen.play().catch(e => vlog('play refused:', e.message));
    }
    if (why !== 'no main video yet' || pressed.button || waited() <= 5000) return;
    const button = [...document.querySelectorAll(PLAY_BUTTONS)].find(b => b.offsetParent && !host.contains(b));
    if (!button) return;
    pressed.button = true;
    vlog('pressing the site’s play button so the video loads');
    button.click();
  }

  let lastWhy = null; // each new reason is logged once, so launcher.log shows what a page waited for
  window.__xrvp.autoReady = () => {
    const why = whyNotYet();
    pressPlay(why);
    if (why && why !== lastWhy) vlog('auto VR waiting:', why);
    lastWhy = why;
    return !why;
  };
  window.__xrvp.autoGo = () => {
    if (!window.__xrvp.autoReady()) return false;
    vlog('starting VR automatically');
    go.click();
    return true;
  };
}
