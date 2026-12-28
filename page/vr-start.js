// page/vr-start.js: from your press of Cast in VR to a running VR session: is everything ready, asking Chrome for VR, and
// starting VR again when SteamVR ends it. The session itself is page/vr-session.js.
// One part of the page script: page/index.js joins the parts, in order, into one function.
let active = null; // the video that is in VR now, and what other parts may do with it; null outside VR

// A failure worth an error report (the app keeps it, private details removed: app/errors.js).
// Problems that are not bugs (no headset, a site that blocks VR) are marked expected and skipped.
const vreport = (where, e) => {
  try {
    if (e && !e.expected && window.__xrvpError)
      window.__xrvpError(where, { name: e.name, message: e.message, stack: e.stack });
  } catch {}
};
const expected = (message, more) => Object.assign(new Error(message), { expected: true }, more);
// counted: the app counted this one already (app/actions.js), so the panel doesn't count it again.
const counted = (message, more) => expected(message, { counted: true, ...more });
// You pressed Cast in VR and the player didn't load. Always kept, bug or not (SteamVR not ready,
// SteamVR took the view), so the error log shows how often VR fails to load and why.
const vfail = e => vreport("VR didn't load", { name: e.name, message: e.message, stack: e.stack });

const wait = ms => new Promise(done => setTimeout(done, ms));
// A flag for the next VR on this page: takeFlag reads it and clears it.
const takeFlag = key => {
  const on = sessionStorage.getItem(key) === '1';
  sessionStorage.removeItem(key);
  return on;
};

// The next VR on this page starts with your room showing: 'partial', 'full', or 'none' for not.
const showRoomNext = want => {
  if (want !== 'none') sessionStorage.setItem(want === 'partial' ? 'xrvpRoomNow' : 'xrvpSeeNow', '1');
};

// VR ended without you leaving: SteamVR took it. On the Steam Frame every ⧉ press does (its own
// passthrough, going on and going off), so VR starts again each time, and the second ⧉ brings the
// video back. Not a fourth time within a minute: then something is wrong, and the page's Cast in VR
// is there to start again.
let lost = []; // when SteamVR ended VR, in the last minute
function recoverVR(vr) {
  const now = performance.now();
  lost = lost.filter(t => now - t < 60000);
  if (lost.length >= 3) return vlog('VR ended without you leaving, 4 times in a minute: not starting it again');
  lost.push(now);
  vlog('VR ended without you leaving (SteamVR took it): starting it again');
  // Your room was showing: it must again. On the Steam Frame SteamVR ends the first VR within a second, so without this
  // passthrough never came on there (2026-12-26).
  if (vr.canSee) showRoomNext(passthroughNow(vr.view));
  sessionStorage.setItem('xrvpResume', '1'); // you were watching: keep playing (page/vr-video.js)
  askApp('vrrestart');
}

// onAsk(text): words for the panel just before Chrome may ask about VR ('' once it's asked).
// Two quick presses must not ask for VR twice: the second fails ("already an active session", headset 2026-12-24).
let startingVR = false;
async function enterVR(...how) {
  if (startingVR) return vlog('VR is already starting: this press is ignored');
  startingVR = true;
  try {
    return await enterVROnce(...how);
  } finally {
    startingVR = false;
  }
}
async function enterVROnce(video, modeId, onAsk = () => {}) {
  if (active) return;
  sampleLooks(video);
  vlog('Cast in VR clicked; mode', modeId, 'video', video.videoWidth + 'x' + video.videoHeight);
  if (!navigator.xr) throw new Error('WebXR is not available in this browser.');
  if (window.__xrvpCastHere) await checkFramecastReady();
  // SteamVR just started, or the headset was asleep: Chrome says "no headset" for a few seconds.
  // Wait up to 4 s for it (Chrome only lets VR start within a few seconds of your click).
  if (!(await waitForHeadset(4000))) throw await whyNoHeadset();
  await clearTheWay();
  return runVR(video, modeId, await askForVR(onAsk));
}

// Cast here: the app must be open (buttons, controllers, likes) and the extension as new as the app's,
// else VR doesn't start (extension/background.js ready). No answer within 2 s: VR starts anyway.
async function checkFramecastReady() {
  const ready = await Promise.race([askApp('ready'), wait(2000).then(() => 'ok')]);
  if (ready === 'noapp') throw counted('Open Framecast first, then press Cast in VR.');
  // null: the extension can't be reached from this page (it was reloaded since the page opened).
  if (ready === null) throw counted('Reload this page, then press Cast in VR.');
  if (ready === 'reloading') throw counted('Framecast was updated. Reload this page, then press Cast in VR.');
  if (ready === 'oldextension')
    throw counted(
      'Chrome still uses Framecast’s old folder. In Framecast: Home → Add the browser button, and add the new one.',
    );
}

// True once Chrome sees a VR headset, checked every half second for up to ms.
async function waitForHeadset(ms) {
  for (let end = performance.now() + ms, said = false; ;) {
    if (await navigator.xr.isSessionSupported('immersive-vr').catch(() => false)) return true;
    if (performance.now() >= end) return false;
    if (!said) {
      said = true;
      vlog('waiting for SteamVR to see the headset');
    }
    await wait(500);
  }
}

// Chrome sees no headset: what to do about it, as an error for the panel. The app starts SteamVR if it's off.
async function whyNoHeadset() {
  const steam = await askApp('startsteamvr');
  if (steam === 'missing')
    return counted("SteamVR isn't installed. Install it from Steam (it's free), then press Cast in VR again.");
  if (steam === 'started' || steam === 'starting')
    return counted('Starting SteamVR. Put on the headset, wait until SteamVR shows, then press Cast in VR again.');
  // SteamVR's log says the headset is off, asleep or out of range (app/steamvr-log.js).
  if (steam === 'noheadset')
    return counted('Turn on your headset (it may be asleep). Once SteamVR shows it, press Cast in VR again.', {
      noHeadset: true,
    });
  // SteamVR runs, yet this Chrome sees no headset: after SteamVR cut it off (or restarted), Chrome
  // keeps a broken link until it restarts itself (headset test, 2026-12-06). lostSteamVR: the panel
  // restarts the window (or offers to, in your Computer Browser).
  return expected(
    "SteamVR isn't ready. Start SteamVR and put on the headset (it may be asleep), then press Cast in VR again.",
    { lostSteamVR: steam === 'running' },
  );
}

// Just before asking for VR: nothing of ours, of SteamVR's or of the other browser's in the way.
async function clearTheWay() {
  if (window.__xrvp.session) {
    // left over from an earlier failed start: it would block a new one
    await window.__xrvp.session.end().catch(() => {});
    window.__xrvp.session = null;
  }
  askApp('vrstarting'); // the app notes where SteamVR's log is now, to read what it adds (app/steamvr-log.js)
  // Close the SteamVR menu first (you usually start from its desktop view), and only then start VR,
  // so SteamVR switches the view once. Closing it after VR started made it switch twice, the menu
  // and the video taking turns for the first second (the start flicker). Never closed again after.
  // At most 0.7 s: Chrome only starts VR within a few seconds of your click, and a busy SteamVR can
  // keep vrcmd waiting much longer. VR starts anyway; the menu just may stay open.
  // Meanwhile the app makes sure this browser comes first in SteamVR, before the other one (app/one-browser.js).
  await Promise.all([Promise.race([askApp('hidedash'), wait(700)]), Promise.race([askApp('vrfirst'), wait(1500)])]);
}

// Asks Chrome for VR. Plain VR, unless your room is wanted: a see-through (AR) session flickered between the room and the
// video as it started (headset tests, 2026-12-05 and 2026-12-24). So from a PC every video starts in plain VR, and AR is
// only for when you just pressed passthrough and VR restarts for it (page/vr-actions.js).
// On the headset itself, where that restart took 3 seconds, every video starts in AR, with your room hidden behind the
// picture: passthrough is there at the first press. It started smoothly there (headset, 2026-12-26).
// Chrome asks once per site before VR (Allow or Block), and separately the first time you press passthrough,
// only in your Computer Browser: the Framecast Browser allows both by itself (app/browser.js). A page can't ask Chrome
// whether it will ask, so the site remembers the answers.
const remember = key => localStorage.setItem(key, '1'),
  known = key => localStorage.getItem(key) === '1';
async function askForVR(onAsk) {
  const seeNow = takeFlag('xrvpSeeNow'),
    roomNow = takeFlag('xrvpRoomNow');
  const arSupported = !known('xrvpNoAR') && (await navigator.xr.isSessionSupported('immersive-ar').catch(() => false));
  vlog('passthrough can be shown here:', arSupported ? 'yes' : 'no');
  const castHere = !!window.__xrvpCastHere;
  const hint = first => {
    if (castHere && first) onAsk('Chrome asks once for this site: choose Allow.');
  };
  let session = null,
    arBlocked = false;
  if (arSupported && (seeNow || roomNow || ON_HEADSET)) {
    hint(!ON_HEADSET && !known('xrvpARAllowed') && !known('xrvpARBlocked')); // Framecast Go's browser allows it by itself
    session = await askForSeeThrough(castHere);
    arBlocked = castHere && !session && (seeNow || roomNow); // refused before you asked: a press tries once more
  }
  if (!session) {
    hint(!known('xrvpPlainAllowed'));
    session = await navigator.xr.requestSession('immersive-vr');
    if (arBlocked) remember('xrvpARBlocked'); // VR works, passthrough doesn't: no "choose Allow" next time
  }
  remember('xrvpPlainAllowed');
  if (castHere) onAsk('');
  return { session, arSupported, arBlocked, seeNow, roomNow };
}

// A see-through session, or null when it's blocked: then plain VR again. It's tried at each press (a blocked site refuses
// at once, with no question), so allowing it later is enough. Chrome asks on the computer screen, so meanwhile the app
// shows your desktop in the headset.
async function askForSeeThrough(castHere) {
  let desktop = false; // your desktop is open in the headset, for Chrome's question
  const asking =
    castHere && !ON_HEADSET && !known('xrvpARAllowed')
      ? setTimeout(() => {
          desktop = true;
          askApp('backtotab');
        }, 700)
      : 0;
  try {
    const session = await navigator.xr.requestSession('immersive-ar');
    if (desktop) askApp('hidedash'); // the desktop we opened for the question; a normal start never closes it here
    remember('xrvpARAllowed');
    localStorage.removeItem('xrvpARBlocked');
    return session;
  } catch (e) {
    vlog('AR session refused:', e.message);
    if (castHere) localStorage.removeItem('xrvpARAllowed');
    // Chrome starts VR only within about 5 s of a click, and answering its question can take longer.
    if (castHere && navigator.userActivation && !navigator.userActivation.isActive)
      throw counted('Passthrough wasn’t allowed. Click the video to watch it without.', { needsClick: true });
    return null;
  } finally {
    clearTimeout(asking);
  }
}
