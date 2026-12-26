// page/ads.js: skips a YouTube ad as soon as YouTube shows its own Skip button.
// One part of the page script: page/index.js joins the parts, in order, into one function.

// ---------- Skip ads ----------
// Only the Skip button YouTube itself offers (after its countdown) is pressed. Ads without one
// still play. YouTube ignores clicks made by page code, so the app presses it with a real mouse
// click (app/actions.js 'skipad'), finding the button itself. The ad is cast like any video until then.
// Casting from your own Chrome: Windows presses it ('skipadhere'), and only while you're in VR. When
// that fails 3 times on one ad, it stops trying: the ad plays on. Framecast Go presses it with Chromium's own
// tools (its extension/skip-ad.js). In VR a line says what happens, so nobody hunts for a button.
// These names must match SKIP_AD in app/actions.js (tests/playing-well.browser.test.js checks it).
const SKIP_AD = '.ytp-skip-ad-button, .ytp-ad-skip-button, .ytp-ad-skip-button-modern';

// Looks twice a second. After asking, it waits 1.5 s before asking again, so one Skip button is
// pressed once. Outside the app (no app to ask) it clicks the button itself.
function skipAds() {
  let waiting = false,
    failed = 0,
    told = '';
  const tell = words => {
    if (!active || told === words) return;
    told = words;
    active.say(words, 5000);
  };
  setInterval(async () => {
    if (!active || !document.querySelector('.ad-showing')) told = '';
    else if (failed < 3) tell('Ad: skipped for you when it can be');
    const button = document.querySelector(SKIP_AD);
    if (!button || !button.offsetParent) {
      failed = 0;
      return;
    } // none, or not shown yet
    const here = window.__xrvpCastHere;
    if (waiting || failed >= 3 || (here && !active)) return;
    waiting = true;
    const result = window.__xrvpApp
      ? await (here ? askApp('skipadhere', button.className) : askApp('skipad', location.href))
      : (button.click(), 'clicked here');
    if (here) failed = result === 'pressed' && !button.offsetParent ? 0 : failed + 1;
    vlog('ad: Skip offered:', result);
    if (failed >= 3) tell('Ad: your video starts after it');
    setTimeout(() => {
      waiting = false;
    }, 1500);
  }, 500);
}
