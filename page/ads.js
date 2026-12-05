// page/ads.js: skips a YouTube ad as soon as YouTube shows its own Skip button.
// One part of the page script: page/index.js joins the parts, in order, into one function.

  // ---------- Skip ads ----------
  // Only the Skip button YouTube itself offers (after its countdown) is pressed. Ads without one
  // still play. YouTube ignores clicks made by page code, so the app presses it with a real mouse
  // click (app/actions.js 'skipad'), finding the button itself.
  // These names must match SKIP_AD in app/actions.js (tests/page.browser.test.js checks it).
  const SKIP_AD = '.ytp-skip-ad-button, .ytp-ad-skip-button, .ytp-ad-skip-button-modern';

  // Looks twice a second. After asking, it waits 1.5 s before asking again, so one Skip button is
  // pressed once. Outside the app (no app to ask) it clicks the button itself.
  function skipAds() {
    let waiting = false;
    setInterval(async () => {
      const button = document.querySelector(SKIP_AD);
      if (waiting || !button || !button.offsetParent) return;   // none, or not shown yet
      waiting = true;
      const result = window.__xrvpApp ? await askApp('skipad', location.href) : (button.click(), 'clicked here');
      vlog('ad: Skip pressed,', result);
      setTimeout(() => { waiting = false; }, 1500);
    }, 500);
  }
