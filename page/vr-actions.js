// page/vr-actions.js: what each button in VR does, whether pointed at in the menu or pressed on a controller. One small
// function per button. One part of the page script: page/index.js joins the parts, in order, into one function.

const DONE = 'done'; // an action that answers this shows nothing after it; any other leaves the menu open, updated
const SCREEN_WIDTH = 6.5; // metres, at 3.5 metres: about 85° wide, most of the view
const between = (low, x, high) => Math.min(high, Math.max(low, x));

// The picture's size: a screen's width, or how far a picture around you is zoomed in.
const sizeScreen = (vr, by) => {
  vr.screen.width = between(1, vr.screen.width * by, 40);
};
const zoomAround = (vr, by) => {
  vr.view.zoom = between(0.4, vr.view.zoom * by, 2.5);
};
// Every way to move through the video in VR ends here. Never during an ad: YouTube plays it in the same <video>, so
// moving would jump past it, and only YouTube's own Skip may do that. Answers whether it moved.
function seekTo(vr, t) {
  const { video } = vr;
  if (adShowing()) {
    vr.say('Ad: you can move again after it');
    return false;
  }
  video.currentTime = Math.max(0, isFinite(video.duration) ? Math.min(video.duration - 0.5, t) : t);
  return true;
}
const seekBy = (vr, seconds) => seekTo(vr, vr.video.currentTime + seconds);
const passthroughNow = view => (view.see ? 'full' : view.room ? 'partial' : 'none');

// auto: Framecast chose it, and may correct it; otherwise you did, and it's remembered.
function useFormat(vr, id, auto = false) {
  vr.mode = modeById(id);
  active.auto = auto;
  if (auto) forgetMode();
  else rememberMode(id);
  if (window.__xrvp.onModeChange) window.__xrvp.onModeChange(id);
}
// The next or previous format. The order is worked out once, at the first press, and kept: worked out again each time, it
// starts from the format you're on, so presses only went back and forth between two formats.
function stepFormat(vr, step, quiet) {
  const order = (vr.st.formatCycle ||= formatOrder(vr.video, vr.mode.id));
  useFormat(vr, order[(order.indexOf(vr.mode.id) + step + order.length) % order.length]);
  if (quiet) vr.say(vr.mode.short);
}

const SAVED_WORDS = {
  like: { true: '👍 Liked', false: 'Like removed' },
  fav: { true: '♡ Saved to Favourites', false: 'Removed from Favourites' },
};
function save(vr, kind, quiet) {
  const { app, page, st } = vr;
  if (!app || !st.saved) return vr.say("This video can't be saved");
  app(kind, { name: page.title, url: page.url }).then(on => {
    if (on === 'adult') return vr.say(NO_ADULT_LIKES);
    st.saved = { ...st.saved, [kind]: on };
    st.menuDirty = true;
    if (quiet) vr.say(SAVED_WORDS[kind][!!on]);
  });
}

// A quarter turn: 1 to the right, 3 to the left. Remembered per video: one filmed sideways stays fixed next time.
const rotationKey = page => (page.url ? 'xrvpRot:' + page.url : null);
const savedRotation = page => (Number(rotationKey(page) && localStorage.getItem(rotationKey(page))) || 0) % 4;
function rotate(vr, quarters, quiet) {
  const { view } = vr,
    key = rotationKey(vr.page);
  view.rot = (view.rot + quarters) % 4;
  if (key && view.rot) localStorage.setItem(key, String(view.rot));
  else if (key) localStorage.removeItem(key);
  if (quiet) vr.say(view.rot ? `${quarters === 3 ? '↺' : '↻'} Rotated ${view.rot * 90}°` : 'Not rotated');
}

const SCREEN_WORDS = {
  normal: 'Screen: normal',
  lying: 'Lying down: the screen follows when you settle',
  locked: 'Locked: the screen moves with your head',
};
// The next of Normal, Lying down, Locked; the screen and menu move at once.
function nextScreenMode(vr) {
  vr.screenMode = SCREEN_MODES[(SCREEN_MODES.indexOf(vr.screenMode) + 1) % SCREEN_MODES.length];
  localStorage.setItem('xrvpScreen', vr.screenMode);
  Object.assign(vr.view, { yaw: 0, pitch: 0 });
  vr.place(vr.lastHead);
  vr.st.menu = null;
  vr.showMenu();
  vr.say(SCREEN_WORDS[vr.screenMode]);
}
// Where you look now, normal size and tilt. (Rotation stays: it fixes the video.)
function resetView(vr, quiet) {
  const { st } = vr;
  st.faced = '';
  Object.assign(vr.view, { yaw: 0, pitch: 0, zoom: 1 });
  vr.screen.width = SCREEN_WIDTH;
  if (vr.screenMode === 'lying') {
    vr.place(vr.lastHead);
    if (st.menu) {
      st.menu = null;
      vr.showMenu();
    }
  }
  if (quiet) vr.say('Reset view');
}

const toggleSheet = (vr, id) => {
  vr.st.sheet = vr.st.sheet === id ? null : id;
};
const leaveTo = (vr, ...what) => {
  vr.session.end();
  if (vr.app) vr.app(...what);
  return DONE;
};

// (vr, { quiet, frac, value }): quiet: pressed on a controller, so say what it did and don't open the menu.
// frac: how far along the time bar. value: what follows the colon in 'fmt:180sbs' and 'pass:full'.
const VR_ACTIONS = {
  play: ({ video }) => {
    if (video.paused) video.play().catch(() => {});
    else video.pause();
  },
  back: vr => void seekBy(vr, -10),
  fwd: vr => void seekBy(vr, 10),
  bar: (vr, { frac }) => {
    if (isFinite(vr.video.duration)) seekTo(vr, frac * vr.video.duration);
  },
  slower: ({ video }) => {
    video.playbackRate = between(0.5, video.playbackRate - 0.25, 2);
  },
  faster: ({ video }) => {
    video.playbackRate = between(0.5, video.playbackRate + 0.25, 2);
  },
  subs: vr => vr.captions.toggle(), // the site's own subtitles switch
  like: (vr, { quiet }) => save(vr, 'like', quiet),
  fav: (vr, { quiet }) => save(vr, 'fav', quiet),
  // Makes this video private (its 18+ mark), or not (app/library.js).
  adult18: vr => {
    vr.adult18 = !vr.adult18;
    askApp('markadultvideo', { name: document.title, url: location.href, on: vr.adult18 });
    vr.say(vr.adult18 ? 'Private: hidden until you turn on private videos' : 'Not private');
  },

  mode: (vr, { quiet }) => stepFormat(vr, 1, quiet),
  modeprev: (vr, { quiet }) => stepFormat(vr, -1, quiet),
  fmt: (vr, { value }) => {
    useFormat(vr, value);
    vr.st.sheet = null;
  },
  fmtauto: vr => {
    forgetMode(); // first: the guess would answer the remembered one
    useFormat(vr, guessMode(vr.video), true);
    vr.st.sheet = null;
    vr.say('Auto: ' + vr.mode.short);
  },

  small: vr => (vr.mode.kind === 'sphere' ? zoomAround(vr, 1 / 1.1) : sizeScreen(vr, 1 / 1.15)),
  big: vr => (vr.mode.kind === 'sphere' ? zoomAround(vr, 1.1) : sizeScreen(vr, 1.15)),
  dless: ({ mode, view }) => {
    if (mode.stereo) view.depth = Math.max(-0.06, view.depth - 0.004);
  },
  dmore: ({ mode, view }) => {
    if (mode.stereo) view.depth = Math.min(0.06, view.depth + 0.004);
  },
  rotate: (vr, { quiet }) => rotate(vr, 1, quiet),
  rotr: (vr, { quiet }) => rotate(vr, 1, quiet),
  rotl: (vr, { quiet }) => rotate(vr, 3, quiet),
  reset: (vr, { quiet }) => resetView(vr, quiet),
  screenmode: vr => nextScreenMode(vr),
  passnext: (vr, { quiet }) => {
    // The left bumper steps through them; More has a button for each.
    const order = ON_HEADSET
      ? ['none', roomFor(vr)]
      : vr.mode.fov === 360
        ? ['none', 'full']
        : ['none', 'partial', 'full'];
    return passthrough(vr, order[(order.indexOf(passthroughNow(vr.view)) + 1) % order.length], quiet);
  },
  pass: (vr, { value, quiet }) => passthrough(vr, value, quiet),

  // Until the trigger opens it again.
  hide: ({ st }) => {
    st.menu = st.sheet = null;
    return DONE;
  },
  // Skip ad, on the card while an ad plays (page/vr-ad.js): presses YouTube's own Skip.
  skipad: vr => {
    pressSkip().then(gone => active && !gone && vr.say('Skip did not work: your video starts after the ad', 4000));
    return DONE;
  },
  more: vr => toggleSheet(vr, 'more'),
  // Framecast Go's left stick, clicked: More, where Passthrough is.
  openmore: vr => {
    toggleSheet(vr, 'more');
    vr.showMenu();
  },
  leave: vr => toggleSheet(vr, 'leave'),
  formats: vr => toggleSheet(vr, 'formats'),
  stay: ({ st }) => {
    st.sheet = null;
  },
  // B or a bumper, held: the Leave VR menu (✕ toggles it, above).
  leavehold: vr => {
    vr.st.sheet = 'leave';
    vr.showMenu();
  },
  labels: vr => {
    vr.labelsOn = !vr.labelsOn;
    localStorage.setItem('xrvpLabels', vr.labelsOn ? '1' : '0');
    vr.say(vr.labelsOn ? 'Labels on' : 'Labels off');
  },
  // The browser you cast from, on this page: the Framecast Browser, or (Cast here) this tab in your own Chrome.
  chrome: vr =>
    leaveTo(vr, window.__xrvpCastHere ? 'backtotab' : 'browser', { url: location.href, t: vr.video.currentTime || 0 }),
  apphome: vr => leaveTo(vr, 'home', 'fromvr'),
};

function doAction(vr, id, frac, quiet = false) {
  const [name, value] = id.split(':');
  const act = Object.hasOwn(VR_ACTIONS, name) ? VR_ACTIONS[name] : () => {};
  if (act(vr, { frac, quiet, value }) === DONE) return;
  vr.st.menuDirty = true;
  if (!quiet) vr.showMenu();
}

// ---------- passthrough ----------
// One of three (the founder's choice, 2026-12-24): none, which every video starts with; partial, your room around the
// video (2D and 180° only: a 360° video fills the view); full, only your room, the video hidden.
// view.room is partial, view.see is full; never both.
// In Framecast Go it is on or off (founder, 2026-12-26): on is your room around the video, or only your room with 360°.
//
// How your room gets there, best first:
//   see-through session (vr.canSee)   the picture is left empty where your room shows
//   room colour (vr.keyed)            plain VR, and SteamVR puts your room wherever the picture is green
//                                     (app/room-colour.js). No restart, which flickered for seconds. False once SteamVR says no
//   restart (vr.canSwitch)            VR ends and starts again see-through. Framecast Go does this once; its next videos
//                                     start see-through (page/vr-start.js)
const ROOM_WAIT_MS = 1000; // from SteamVR's yes until the video makes way for your room
const PASS_WORDS = {
  none: 'No passthrough',
  partial: 'Partial passthrough: your room around the video',
  full: 'Full passthrough: video hidden',
};
const PASS_WORDS_ALONE = {
  none: 'Passthrough off',
  partial: 'Passthrough on: your room around the video',
  full: 'Passthrough on: the 360° video is hidden',
};
const roomFor = vr => (vr.mode.fov === 360 ? 'full' : 'partial'); // what On shows
// Asks the app for SteamVR's room colour: 'room' or 'off'. True when it's done.
const roomColour = async want => {
  const m = /Chrome\/(\d+)/.exec(navigator.userAgent);
  return (await askApp('roomcolour', { want, chrome: m ? +m[1] : 0 })) === true;
};

function passthrough(vr, asked, quiet) {
  const want = asked === 'on' ? roomFor(vr) : asked;
  const { st, view } = vr;
  const sayOnly = words => {
    vr.say(words);
    return DONE;
  };
  if (want === passthroughNow(view)) return DONE;
  if (want === 'partial' && vr.mode.fov === 360)
    return sayOnly('Partial passthrough: not with 360° video, it fills the view');
  if (st.opening || st.restart) return DONE; // pressed again before your room is there
  if (vr.keyed && !vr.roomOpen) {
    openRoom(vr).then(tried => tried && doAction(vr, 'pass:' + want, undefined, quiet));
    return DONE;
  }
  if (vr.canSee || vr.keyed) {
    view.room = want === 'partial';
    view.see = want === 'full';
    if (quiet) vr.say((ON_HEADSET ? PASS_WORDS_ALONE : PASS_WORDS)[want]);
    return undefined;
  }
  if (vr.arBlocked)
    return sayOnly(
      'Passthrough is blocked here. After VR, click the icon left of the address: Augmented reality, Allow',
    );
  if (!vr.canSwitch) return sayOnly("Passthrough isn't available on this headset");
  // Pressing a VR button counts as a click, so Chrome lets VR start again, and the video carries on from where it is. In
  // your own Chrome only a click does, and Chrome never sees the bumper: ending VR for it would leave you outside, unless
  // you pulled the trigger just before. (Framecast Go's extension passes the press on: vragain in its background.js.)
  const passedOn = ON_HEADSET || !window.__xrvpCastHere;
  if (quiet && !passedOn && navigator.userActivation && !navigator.userActivation.isActive)
    return sayOnly('Passthrough: pull the trigger, then choose it in More');
  showRoomNext(want);
  vlog('restarting VR see-through for', want, 'passthrough');
  fadeOut(vr);
  return DONE;
}

// Asks SteamVR for your room without a restart. Answers whether to go on: not when VR ended meanwhile.
async function openRoom(vr) {
  const { st } = vr;
  const over = () => window.__xrvp.session !== vr.session;
  st.opening = true;
  vr.say('Opening your room…');
  const ok = await roomColour('room');
  if (over()) {
    roomColour('off');
    return false;
  }
  vlog('passthrough without a restart:', ok ? 'yes' : 'no');
  if (ok) await wait(ROOM_WAIT_MS); // the headset's camera starts now; the video stays in front of it for a moment
  if (over()) return false;
  st.opening = false;
  vr.keyed = vr.roomOpen = ok; // not ok: VR restarts see-through instead
  return true;
}

// Restarting VR takes about half a second in which SteamVR shows its own space. Cutting to that from
// a bright video flickered (headset test, 2026-12-24), so the picture goes black first. The new VR shows your room
// from its first frame. (Starting that one black and fading in would flash: SteamVR shows the room for late frames.)
const FADE_MS = 250; // to black, before passthrough restarts VR
function fadeOut(vr) {
  Object.assign(vr.st, { restart: true, fadeAt: performance.now() });
  vr.st.fadeEnd = setTimeout(endFade, FADE_MS * 3, vr); // no frames are coming: don't wait for them
}
function endFade(vr) {
  clearTimeout(vr.st.fadeEnd);
  vr.session.end().catch(() => {});
}
