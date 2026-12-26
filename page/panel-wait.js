// page/panel-wait.js: between your press on the Framecast button and VR: waiting for the video, for SteamVR and the
// headset, and for the click Chrome needs. Mostly for Cast here (your Computer Browser).
// One part of the page script: page/index.js joins the parts, in order, into one function.

// Seconds counted down before a video casts by itself (Go straight to VR), so you can stop it:
// Settings → Go straight to VR → Countdown (3-30), this until the app has answered.
const CAST_COUNTDOWN = 5;
const HEADSET_WAIT_MS = 5 * 60000;
const RECONNECT_MS = 4000; // connected this long, not seen: Chrome opened before SteamVR; the app reconnects it (once)
const LINK_WAIT_MS = 15000; // headset connected this long, still not seen by Chrome: its link to SteamVR is broken
const LOADING_MOST_MS = 10000;

const stillClicked = () => !!navigator.userActivation && navigator.userActivation.isActive;

// What to say while SteamVR gets ready. s: the app's answer to 'vrstatus' (app/actions.js).
function headsetWords(s, lostLink, reconnected) {
  const connected = s.headset === 'on';
  if (s.steamvr === 'missing') return 'SteamVR isn’t installed. Install it from Steam (it’s free).';
  if (s.steam === 'off' && !connected) return 'Steam is closed, and your headset connects through it. Starting Steam…';
  if (s.steam === 'signin' && !connected)
    return 'Waiting for Steam. If it asks, sign in on your PC. This says when to click.';
  if (s.steamvr === 'off') return 'Starting SteamVR… Put on your headset. This says when to click.';
  if (lostLink)
    return 'Your headset is connected, but your browser can’t see it. Restart your browser (keep SteamVR running). Your tabs open again.';
  if (!connected)
    return 'SteamVR is on. Turn on your headset and put it on (it may be asleep). This says when to click.';
  return reconnected ? 'Connecting your browser to VR…' : 'Headset connected. Getting VR ready…';
}

function makeWaiting(panel) {
  const { $, host, go, say, castHere } = panel;
  const ask = (...what) => window.__xrvpApp(...what).catch(() => null);

  // Go straight to VR: a short countdown on the page first, which you can cancel.
  // The app asks, then presses Cast in VR itself (a real click, which Chrome needs to start VR).
  // Answers true to go ahead, false if you cancelled.
  window.__xrvp.castSoon = () =>
    new Promise(done => {
      const box = $('.countdown');
      let left = panel.prefs.countdown || CAST_COUNTDOWN;
      const count = () => {
        box.querySelector('span').textContent = `Casting in ${left}…`;
      };
      const finish = ok => {
        clearInterval(timer);
        box.style.display = 'none';
        done(ok);
      };
      panel.open();
      count();
      box.style.display = '';
      const timer = setInterval(() => (--left > 0 ? count() : finish(true)), 1000);
      $('.stopcast').onclick = () => {
        vlog('countdown cancelled');
        finish(false);
      };
    });

  // ---------- the click ----------
  // One click to VR (Cast here): Chrome starts VR only within a few seconds of a click on the page
  // (the toolbar button counts too, when all is ready: askForClick, below), so your next click on a video does it all:
  // picks that video, plays it and casts it, in the format the panel worked out. anywhere: any click on the page counts
  // (after Go straight to VR's countdown). A click elsewhere stays yours (links, menus).
  let armed = null; // listens for that click
  const disarm = () => {
    if (armed) removeEventListener('click', armed, true);
    armed = null;
  };
  const videoAt = (x, y) =>
    panel.videos.find(v => {
      const r = v.getBoundingClientRect();
      return r.width && x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
    });
  panel.waitForClick = (anywhere, words) => {
    disarm();
    panel.sayAbout(
      'click',
      words || (anywhere ? 'Click anywhere on the page to start VR' : 'Ready! Click the video to watch it in VR'),
    );
    armed = e => {
      if (e.composedPath().includes(host) || active) return; // the panel's own buttons do their own thing
      if (e.composedPath().some(el => el.matches?.(SKIP_AD))) return; // YouTube's Skip lies on the video
      const v = videoAt(e.clientX, e.clientY);
      if (!anywhere && !v) return;
      e.preventDefault();
      e.stopPropagation(); // the site's player doesn't get it too (it would pause)
      if (v && v !== panel.chosen) panel.choose(v);
      say('');
      if (panel.chosen?.paused) panel.chosen.play().catch(() => {});
      go.click();
    };
    addEventListener('click', armed, true);
  };
  panel.stopWaiting = () => {
    waitRun++;
    disarm();
    panel.saying = '';
  };

  // ---------- the headset ----------
  // Before the panel asks for your click: wait until Chrome sees the headset, saying what it waits for.
  // SteamVR can take a minute to start, and a click before it's ready fails after 4 s (enterVR).
  // Answers true when it's time to click, false if you pressed Cast in VR meanwhile. True too when the
  // app doesn't answer or after 5 minutes: the click then says what's wrong.
  let waitRun = 0;
  async function headsetReady() {
    const run = ++waitRun,
      began = Date.now();
    let connectedAt = 0,
      said = '',
      reconnected = false;
    const tell = words => {
      if (words === said) return;
      said = words;
      panel.sayAbout('headset', words);
      vlog('before your click:', words);
    };
    const connectedFor = () => (connectedAt ? Date.now() - connectedAt : 0);
    while (Date.now() - began < HEADSET_WAIT_MS) {
      if (!navigator.xr || (await seesHeadset())) break;
      const s = window.__xrvpApp && (await ask('vrstatus'));
      if (!s) break;
      if (run !== waitRun) return false;
      connectedAt = s.headset === 'on' ? connectedAt || Date.now() : 0;
      if (castHere && !reconnected && connectedFor() >= RECONNECT_MS) {
        reconnected = true;
        tell('Connecting your browser to VR…');
        if ((await ask('reconnectvr')) === 'ok') connectedAt = Date.now(); // give it time again
      } else {
        const lostLink = connectedFor() >= LINK_WAIT_MS;
        tell(headsetWords(s, lostLink, reconnected));
        $('.restart').style.display = lostLink && castHere ? '' : 'none';
      }
      await wait(1000);
      if (run !== waitRun) return false;
    }
    if (run !== waitRun) return false;
    if (said) {
      panel.saying = armed ? 'click' : '';
      say('');
      $('.restart').style.display = 'none';
    }
    return true;
  }

  // ---------- the Framecast button ----------
  // Cast here (your Computer Browser): the panel shows only once you press the Framecast button (the
  // extension calls show(), or leaves a note for after the page reloads). SteamVR starts now if it's
  // off, so it's ready by your click; then one click on the video casts. With Go straight to VR on,
  // a countdown first, then any click.
  window.__xrvp.show = async () => {
    window.__xrvp.loading(true);
    try {
      await askForClick();
    } finally {
      panel.setPreparing(false);
    }
  };
  // The panel, saying that the video is loading (Framecast Go: from the moment the page starts loading one).
  window.__xrvp.loading = on => {
    host.style.display = on ? '' : 'none';
    if (on) panel.open();
    panel.setPreparing(on);
  };

  async function askForClick() {
    // Chrome sees the headset now: nothing to mend or wait for, so your press can start VR itself (below).
    const sees = await seesHeadset();
    if (castHere && !sees && (await mendStaleLink())) return;
    if (window.__xrvpApp) ask('startsteamvr', 'early');
    await panel.prefsLoaded;
    for (let i = 0; i < 40 && !panel.chosen; i++) await wait(250); // the video, up to 10 s
    if (active) return;
    const { chosen } = panel;
    if (!chosen) return vlog('no video found on this page'); // the panel's steps say what to do (page/steps.js)
    // One click: the press on the Framecast button counts as a click on this page for about 5 s (the extension
    // calls this straight from it), so VR starts now. Not after a reload, or a wait: Chrome then wants a new click.
    if (sees && stillClicked()) {
      vlog('Framecast button: starting VR from your press');
      panel.setPreparing(false);
      if (chosen.paused && !chosen.mediaKeys) chosen.play().catch(() => {});
      return go.click();
    }
    if (sees) await videoLoaded();
    panel.setPreparing(false); // from here on the words under the button say what it waits for
    // A protected video goes to the big screen instead, which needs no VR from Chrome.
    if (!panel.chosen?.mediaKeys && (!(await headsetReady()) || active)) return;
    if (await castPicked()) return;
    if (panel.prefs.straight) {
      vlog('Framecast button: casting after the countdown');
      if (!(await window.__xrvp.castSoon()) || active) return;
      if (stillClicked()) return go.click();
    }
    vlog(
      'a click is needed:',
      sees
        ? 'Chrome no longer counts the press (a page that just loaded, or a slow one)'
        : 'VR was not ready at the press',
    );
    panel.waitForClick(panel.prefs.straight);
  }

  // Your Chrome was open across a SteamVR restart, after using VR: its link to SteamVR is broken (only
  // a restart mends it), so restart it now rather than after a failed try. You're asked first (relay.js);
  // the panel shows again on this page once your tabs are back (xrvpShowFor). True: it is restarting.
  async function mendStaleLink() {
    if (!(await ask('stalechrome'))) return false;
    countProblem('stalelink');
    sessionStorage.setItem('xrvpShowFor', location.href);
    say(
      'Your browser was open when SteamVR last closed, so it needs a restart to reach SteamVR. Your tabs open again.',
    );
    if ((await ask('restartbrowser', 'stalelink')) === 'ok') return true; // the app counts the restart
    sessionStorage.removeItem('xrvpShowFor'); // you said no (or it failed): carry on; Restart my browser shows if VR fails
    say('');
    return false;
  }

  // A playing video that has no picture yet: a press now would only show you a black screen in VR.
  async function videoLoaded() {
    const began = Date.now(),
      loading = () => panel.chosen && !panel.chosen.paused && panel.chosen.readyState < 2;
    while (loading() && Date.now() - began < LOADING_MOST_MS) await wait(200);
  }

  // A video you picked in Framecast and that opened here (app/youtube.js): the app presses Cast in VR for you,
  // through Windows, as Chrome wants a click on this page. The app knows whether you did pick one, and does it
  // once. The button gets a random id first, so nothing else on the page can be pressed. false: click it yourself.
  async function castPicked() {
    if (!castHere || !panel.chosen || panel.chosen.mediaKeys) return false;
    const id = [...crypto.getRandomValues(new Uint8Array(8))].map(b => b.toString(16).padStart(2, '0')).join('');
    go.id = 'xrvp-cast-' + id;
    const pressed = (await ask('presscast', go.id)) === 'pressed';
    go.removeAttribute('id');
    if (pressed) vlog('picked in Framecast: starting VR by itself');
    return pressed;
  }
}
