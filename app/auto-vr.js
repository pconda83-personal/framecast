// Starts VR for you on a page that just opened, as soon as its video is ready. Part of app/browser.js.
const { log } = require('./log');
const { focusAppWindow } = require('./windows');
const { startSteamVR } = require('./steamvr');
const { makeLinkCheck } = require('./steamvr-log');

// restart({ url, t }): restarts the app's window there; answers 'restarting' when it does.
function makeAutoVR({ restart }) {
  let current = 0; // the page waited for now: a newer one, or stop(), ends the wait
  const stop = () => ++current;
  // Waits (up to 30 s) for the page's main video, then presses Cast in VR for you. The press comes
  // from the app as a real user gesture, which Chrome requires before it starts VR.
  // countdown: the page counts down first and you can cancel (a page opened in view from App home).
  async function start(page, countdown) {
    const run = stop();
    // SteamVR off: start it, and wait up to 90 s for it to see the headset before pressing Cast in VR.
    const steam = await startSteamVR();
    const until = Date.now() + (steam === 'started' || steam === 'starting' ? 90000 : 30000);
    const linkBroken = makeLinkCheck();
    let linkCheckedAt = 0;
    let noHeadset = 0; // when the video was ready but SteamVR didn't see the headset yet (0: not so)
    while (run === current && Date.now() < until) {
      await new Promise(r => setTimeout(r, 250)); // check often: VR starts the moment the video is ready
      if (run !== current) return;
      const ready = await page
        .evaluate(
          () =>
            window.__xrvp &&
            (window.__xrvp.session ? 'in vr' : !!(window.__xrvp.autoReady && window.__xrvp.autoReady())),
        )
        .catch(() => false);
      if (ready === 'in vr') {
        log('auto VR: VR is already on');
        return;
      } // started another way (Go straight to VR, you)
      if (
        ready &&
        steam !== 'running' &&
        !(await page.evaluate(() => navigator.xr.isSessionSupported('immersive-vr')).catch(() => false))
      ) {
        // SteamVR still starting, or the headset is off or asleep: after 5 s say so, so the wait isn't a mystery
        if (!noHeadset) noHeadset = Date.now();
        else if (noHeadset > 0 && Date.now() - noHeadset > 5000) {
          noHeadset = -1;
          log('auto VR: the video is ready; waiting for SteamVR to see the headset');
          await page
            .evaluate(
              () =>
                window.__xrvp.needsYou &&
                window.__xrvp.needsYou(
                  'The video is ready. Waiting for SteamVR to see your headset: turn it on and put it on (it may be asleep). VR starts as soon as SteamVR shows it ready.',
                ),
            )
            .catch(() => {});
        }
        // The headset is connected but this window can't see it: only a new window can. Checked every 2 s.
        if (Date.now() - linkCheckedAt > 2000) {
          linkCheckedAt = Date.now();
          if (await linkBroken()) {
            const t = await page
              .evaluate(() => {
                const v = document.querySelector('video');
                return v ? v.currentTime : 0;
              })
              .catch(() => 0);
            if (run !== current) return;
            if ((await restart({ url: page.url(), t })) === 'restarting') {
              log('auto VR: this window cannot see the connected headset: restarting it');
              return;
            }
          }
        }
        continue;
      }
      if (ready && countdown) {
        const go = await page.evaluate(() => window.__xrvp.castSoon()).catch(() => false);
        if (run !== current) return;
        if (!go) {
          log('auto VR: you stopped the countdown');
          return;
        }
      }
      if (ready) {
        const ok = await page
          .evaluate(() => window.__xrvp.autoGo())
          .catch(e => {
            log('auto VR failed:', e.message);
            return false;
          });
        log(ok ? 'started VR automatically' : 'auto VR: not ready after all');
        if (ok) return;
      }
    }
    if (run !== current) return;
    // The video was ready but the headset never showed up: say that, not "no video"
    log(
      noHeadset
        ? 'auto VR: the video is ready but SteamVR never saw the headset'
        : 'auto VR: no main video found in time; showing the panel to sort it out',
    );
    await page
      .evaluate(headset => {
        if (window.__xrvp.needsYou)
          window.__xrvp.needsYou(
            headset
              ? 'The video is ready, but SteamVR doesn’t see your headset. Turn it on and put it on (it may be asleep), wait until SteamVR shows it ready, then press Cast in VR.'
              : 'We couldn’t start this video in VR by ourselves. Play it here or pick it in the list, check the format, then press Cast in VR.',
          );
      }, !!noHeadset)
      .catch(() => {});
    await page.bringToFront().catch(() => {});
    focusAppWindow(); // the app's window, in front of your Chrome
  }

  return { start, stop };
}

module.exports = { makeAutoVR };
