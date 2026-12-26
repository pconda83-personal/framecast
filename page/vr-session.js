// page/vr-session.js: the VR session: starting it, controllers, buttons, the frame loop.
// One part of the page script: page/index.js joins the parts, in order, into one function.
// ---------- VR session ----------
let active = null;
// A failure worth an error report (the app keeps it, private details removed: app/errors.js).
// Problems that are not bugs (no headset, a site that blocks VR) are marked expected and skipped.
const vreport = (where, e) => {
  try {
    if (e && !e.expected && window.__xrvpError)
      window.__xrvpError(where, { name: e.name, message: e.message, stack: e.stack });
  } catch {}
};
const expected = message => Object.assign(new Error(message), { expected: true });
// You pressed Cast in VR and the player didn't load. Always kept, bug or not (SteamVR not ready,
// SteamVR took the view), so the error log shows how often VR fails to load and why.
const vfail = e => vreport("VR didn't load", { name: e.name, message: e.message, stack: e.stack });

// True once Chrome sees a VR headset, checked every half second for up to ms.
async function waitForHeadset(ms) {
  for (let end = performance.now() + ms, said = false; ;) {
    if (await navigator.xr.isSessionSupported('immersive-vr').catch(() => false)) return true;
    if (performance.now() >= end) return false;
    if (!said) {
      said = true;
      vlog('waiting for SteamVR to see the headset');
    }
    await new Promise(r => setTimeout(r, 500));
  }
}

// Asks the app for SteamVR's room colour (app/room-colour.js): 'room' or 'off'. True when it's done.
const roomColour = async want => {
  const m = /Chrome\/(\d+)/.exec(navigator.userAgent);
  return (await askApp('roomcolour', { want, chrome: m ? +m[1] : 0 })) === true;
};

const ROOM_WAIT_MS = 1000; // from SteamVR's yes until the video makes way for your room
const FADE_MS = 250; // to black, before passthrough restarts VR
const FADE_IN_MS = 600; // from black, as the video starts

// VR ended without you leaving: SteamVR took it. On the Steam Frame every ⧉ press does (its own
// passthrough, going on and going off), so VR starts again each time, and the second ⧉ brings the
// video back. Not a fourth time within a minute: then something is wrong, and the page's Cast in VR
// is there to start again.
let lost = []; // when SteamVR ended VR, in the last minute
function recoverVR() {
  const now = performance.now();
  lost = lost.filter(t => now - t < 60000);
  if (lost.length >= 3) return vlog('VR ended without you leaving, 4 times in a minute: not starting it again');
  lost.push(now);
  vlog('VR ended without you leaving (SteamVR took it): starting it again');
  sessionStorage.setItem('xrvpResume', '1'); // you were watching: keep playing (see enterVR)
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
  // Cast here: the app must be open (buttons, controllers, likes) and the extension as new as the app's,
  // else VR doesn't start (extension/background.js ready). No answer within 2 s: VR starts anyway.
  if (window.__xrvpCastHere) {
    const ready = await Promise.race([askApp('ready'), new Promise(r => setTimeout(() => r('ok'), 2000))]);
    if (ready === 'noapp')
      throw Object.assign(expected('Open Framecast first, then press Cast in VR.'), { counted: true });
    // null: the extension can't be reached from this page (it was reloaded since the page opened).
    if (ready === null) throw Object.assign(expected('Reload this page, then press Cast in VR.'), { counted: true });
    if (ready === 'oldextension')
      throw Object.assign(
        expected(
          'Framecast was updated: open chrome://extensions, press ↻ on Framecast, reload this page, then press Cast in VR.',
        ),
        { counted: true },
      );
  }
  // SteamVR just started, or the headset was asleep: Chrome says "no headset" for a few seconds.
  // Wait up to 4 s for it (Chrome only lets VR start within a few seconds of your click).
  if (!(await waitForHeadset(4000))) {
    const steam = await askApp('startsteamvr'); // the app starts SteamVR if it's off
    // counted: the app counted these (app/actions.js; SteamVR already starting isn't a problem), so the
    // panel doesn't count them again.
    if (steam === 'missing')
      throw Object.assign(
        expected("SteamVR isn't installed. Install it from Steam (it's free), then press Cast in VR again."),
        { counted: true },
      );
    if (steam === 'started' || steam === 'starting')
      throw Object.assign(
        expected('Starting SteamVR. Put on the headset, wait until SteamVR shows, then press Cast in VR again.'),
        { counted: true },
      );
    // SteamVR's log says the headset is off, asleep or out of range (app/steamvr-log.js).
    if (steam === 'noheadset')
      throw Object.assign(
        expected('Turn on your headset (it may be asleep). Once SteamVR shows it, press Cast in VR again.'),
        { noHeadset: true, counted: true },
      );
    // SteamVR runs, yet this Chrome sees no headset: after SteamVR cut it off (or restarted), Chrome
    // keeps a broken link until it restarts itself (headset test, 2026-12-06). lostSteamVR: the panel
    // restarts the window (or offers to, in your Computer Browser).
    throw Object.assign(
      expected(
        "SteamVR isn't ready. Start SteamVR and put on the headset (it may be asleep), then press Cast in VR again.",
      ),
      { lostSteamVR: steam === 'running' },
    );
  }

  // A session left over from an earlier failed start would block a new one.
  if (window.__xrvp.session) {
    try {
      await window.__xrvp.session.end();
    } catch {}
    window.__xrvp.session = null;
  }
  askApp('vrstarting'); // the app notes where SteamVR's log is now, to read what it adds (app/steamvr-log.js)
  // Close the SteamVR menu first (you usually start from its desktop view), and only then start VR,
  // so SteamVR switches the view once. Closing it after VR started made it switch twice, the menu
  // and the video taking turns for the first second (the start flicker). Never closed again after.
  // At most 0.7 s: Chrome only starts VR within a few seconds of your click, and a busy SteamVR can
  // keep vrcmd waiting much longer. VR starts anyway; the menu just may stay open.
  // Meanwhile the app makes sure this browser comes first in SteamVR, before the other one (app/one-browser.js).
  await Promise.all([
    Promise.race([askApp('hidedash'), new Promise(r => setTimeout(r, 700))]),
    Promise.race([askApp('vrfirst'), new Promise(r => setTimeout(r, 1500))]),
  ]);
  // Plain VR, unless your room is wanted. A see-through (AR) session puts your real room behind the
  // player, and in the headset test (2026-12-05) it showed through while SteamVR switched over: the
  // room and the video took turns for the first second. So every video starts in plain VR (no Room
  // remembered); AR only when you just pressed Room / Passthrough in plain VR (VR restarts in AR, below).
  // The same in your Computer Browser since 2026-12-24: from 1.51 it started see-through there, so passthrough
  // could switch at once, but every start flickered between the room and the video. The founder chose a calm
  // start; the first press of passthrough restarts VR.
  let session = null;
  const seeNow = sessionStorage.getItem('xrvpSeeNow') === '1',
    roomNow = sessionStorage.getItem('xrvpRoomNow') === '1';
  sessionStorage.removeItem('xrvpSeeNow');
  sessionStorage.removeItem('xrvpRoomNow');
  const arSupported =
    localStorage.getItem('xrvpNoAR') !== '1' &&
    (await navigator.xr.isSessionSupported('immersive-ar').catch(() => false));
  // Chrome asks once per site before VR (Allow or Block), and separately the first time you press passthrough,
  // only in your Computer Browser: the Framecast Browser allows both by itself (app/browser.js). It asks on the
  // computer screen, so for passthrough the app shows your desktop in the headset until you've answered.
  // Blocked: plain VR again. It's tried at each press (a blocked site refuses at once, with no question), so
  // allowing it later is enough. A page can't ask Chrome whether it will ask, so the site remembers the answers.
  const castHere = !!window.__xrvpCastHere;
  const remember = key => localStorage.setItem(key, '1'),
    known = key => localStorage.getItem(key) === '1';
  const hint = first => {
    if (castHere && first) onAsk('Chrome asks once for this site: choose Allow.');
  };
  let arBlocked = false;
  if (arSupported && (seeNow || roomNow)) {
    hint(!known('xrvpARAllowed') && !known('xrvpARBlocked'));
    let desktop = false; // your desktop is open in the headset, for Chrome's question
    const asking =
      castHere && !known('xrvpARAllowed')
        ? setTimeout(() => {
            desktop = true;
            askApp('backtotab');
          }, 700)
        : 0;
    try {
      session = await navigator.xr.requestSession('immersive-ar');
      clearTimeout(asking);
      if (desktop) askApp('hidedash'); // the desktop we opened for the question; a normal start never closes it here
      remember('xrvpARAllowed');
      localStorage.removeItem('xrvpARBlocked');
    } catch (e) {
      clearTimeout(asking);
      vlog('AR session refused:', e.message);
      if (castHere) {
        arBlocked = true;
        localStorage.removeItem('xrvpARAllowed');
      }
      // Chrome starts VR only within about 5 s of a click, and answering its question can take longer.
      if (castHere && navigator.userActivation && !navigator.userActivation.isActive)
        throw Object.assign(expected('Passthrough wasn’t allowed. Click the video to watch it without.'), {
          needsClick: true,
          counted: true,
        });
    }
  }
  if (!session) {
    hint(!known('xrvpPlainAllowed'));
    session = await navigator.xr.requestSession('immersive-vr');
    if (arBlocked) remember('xrvpARBlocked'); // VR works, passthrough doesn't: no "choose Allow" next time
  }
  remember('xrvpPlainAllowed');
  if (castHere) onAsk('');
  window.__xrvp.session = session;
  // Every end Framecast asks for goes through here, so an end that didn't is SteamVR's (see recoverVR).
  let endedByUs = false;
  const chromeEnd = session.end.bind(session);
  session.end = () => {
    endedByUs = true;
    return chromeEnd();
  };
  session.addEventListener('end', () => {
    if (window.__xrvp.session === session) window.__xrvp.session = null;
  });
  const canSee = session.environmentBlendMode === 'alpha-blend' || session.environmentBlendMode === 'additive';
  const canSwitch = !canSee && arSupported && !arBlocked; // plain VR now, but Room / Passthrough can restart it see-through
  // Plain VR, but SteamVR can put your room wherever the picture is green (app/room-colour.js). Then passthrough needs
  // no restart, which flickered for seconds (headset tests, 2026-12-24). False once SteamVR has said no.
  let keyed = !canSee && arSupported;
  let roomOpen = false; // SteamVR does it now: only while your room shows, as it can change colours in the video too
  // This session's log (page/vr-log.js). If SteamVR took the view away from Chrome, a notice in VR
  // can't be seen: end VR, say what to do on the page, and show the PC desktop in the headset.
  let quality = null; // set below (keepBestQuality); the log tells it each second how VR is keeping up
  let dropped = false; // SteamVR stopped showing the picture just after the start: VR starts again
  const vrlog = makeVRLog(session, video, {
    // Playing on to an empty headset helps nobody. In the Framecast Browser VR starts again by itself, once;
    // in your Computer Browser Chrome only starts VR on a click.
    onDropped: () => {
      vlog('SteamVR dropped the picture just after the start');
      if (window.__xrvpCastHere || lost.length)
        st.error = expected('SteamVR dropped the picture. Press Cast in VR again.');
      else dropped = true;
      session.end().catch(() => {});
    },
    onProblem: () => {
      st.error = expected("SteamVR didn't show the video. Restart SteamVR, then press Cast in VR again.");
      vfail(st.error);
      session.end().catch(() => {});
      askApp('dashboard');
    },
    onSecond: s => quality && quality.second(s),
    // SteamVR covered the player (its passthrough on ⧉, its menu) and handed the view back: close
    // whatever of SteamVR's may still be in front, and show the menu so you can see you're back.
    onBack: () => {
      vlog('VR back from SteamVR: showing our menu');
      showMenu(null);
      flash('Back in Framecast', 2000);
    },
  });
  let gl, front, ref, r; // front: SteamVR's own idea of forward; ref: yours (faceYou, below)
  try {
    const canvas = document.createElement('canvas');
    vrlog.watchGL(canvas);
    gl = canvas.getContext('webgl2', { xrCompatible: true, antialias: false, alpha: false });
    await gl.makeXRCompatible();
    // Render at the headset's full resolution (Chrome's default is lower). Chrome allows no more than SteamVR
    // recommends: on the Frame itself that is 1728 pixels an eye, unless the app's vrpreferences.json asks for more.
    const native = XRWebGLLayer.getNativeFramebufferScaleFactor
      ? XRWebGLLayer.getNativeFramebufferScaleFactor(session)
      : 1;
    const scale = Math.min(2, Math.max(1, native));
    // antialias: smooth edges. SteamVR on a PC asks for about 3000 pixels an eye and shrinks them, which smooths the
    // controllers' edges by itself; at the headset's 1728 they were jagged (founder, 2026-12-25). For the same reason
    // the menu and labels get smaller copies of their pictures there (makeTex).
    const baseLayer = new XRWebGLLayer(session, gl, { framebufferScaleFactor: scale, antialias: ON_HEADSET });
    session.updateRenderState({ baseLayer });
    front = ref = await session.requestReferenceSpace('local');
    vlog('render scale', scale, 'framebuffer', baseLayer.framebufferWidth + 'x' + baseLayer.framebufferHeight);
    r = createRenderer(gl);
  } catch (e) {
    session.end().catch(() => {}); // never leave a blank VR session running
    throw e;
  }

  const menuCanvas = document.createElement('canvas');
  menuCanvas.width = MENU_W;
  menuCanvas.height = MENU_H;
  const mctx = menuCanvas.getContext('2d');
  const menuTex = r.makeTex(ON_HEADSET);
  // Subtitles under the picture (page/captions.js), and YouTube's best quality while in VR
  // (page/quality.js). Both stop when the session ends.
  let captions = makeCaptions(video, r);
  const sessionDone = new AbortController();
  session.addEventListener('end', () => sessionDone.abort());
  // Everything that follows one video, stopped when VR switches to another (switchTo).
  let videoDone;
  let passUrl = location.href; // the page passthrough was chosen on
  const followVideo = () => {
    videoDone = new AbortController();
    const signal = AbortSignal.any([sessionDone.signal, videoDone.signal]);
    quality = keepBestQuality(video, signal, { onStepDown: text => flash(text, 5000, true) }); // say why, in VR
    video.addEventListener(
      'loadeddata',
      () => {
        checkCube();
        // The next video starts with no passthrough too (an ad before this one, or a restart, isn't a next video).
        if (location.href !== passUrl) view.room = view.see = false;
        passUrl = location.href;
        st.menuDirty = true;
      },
      { signal },
    );
    watchPlayer(video, signal, playerDied);
  };
  // The page's real video, when the one being cast is gone: a playable one other than it.
  const otherVideo = () => {
    const v = pickVideo();
    return v && v !== video && v.readyState >= 2 ? v : null;
  };
  const switchTo = v => {
    vlog('switching VR to another video on the page:', v.videoWidth + 'x' + v.videoHeight);
    videoDone.abort();
    video = active.video = v;
    active.auto = true; // auto: the panel corrects the format once the picture is clear
    captions = makeCaptions(v, r);
    sampleLooks(v);
    mode = modeById(guessMode(v)); // the old format was for the old video
    Object.assign(st, { uploaded: false, lastTime: -1, triedReadable: false, makingReadable: false, menuDirty: true });
    ui.notice = null;
    frames.fresh = true;
    vrlog.setVideo(v);
    followVideo();
    checkCube();
    if (v.requestVideoFrameCallback) v.requestVideoFrameCallback(() => onVideoFrame(v));
    v.play().then(
      () => {
        if (!st.hover && !st.sheet) st.menu = null;
      },
      () => {
        if (active) {
          showMenu(null);
          flash('Press A or ▶ to play', 6000);
        }
      },
    );
  };
  // The site's player died (page/recover.js): reload it here, inside VR; if that can't work, open
  // the page again at the same moment and start VR there (at most once every 5 minutes); after
  // that, end VR and say to open it in your Chrome.
  const playerDied = async (at, why, playing) => {
    vlog('site player stopped at', at.toFixed(1), 's:', why);
    if (!active || active.session !== session) return false;
    const other = otherVideo();
    if (other) {
      switchTo(other);
      return false;
    }
    if (
      (document.getElementById('movie_player') || (video.error && /^https?:/.test(video.currentSrc))) &&
      mayRecover(Date.now(), undefined, 'here')
    ) {
      flash('The site stopped the video. Reloading it…', 15000); // you see why the picture froze
      if (await reloadInPlace(video, at, playing)) {
        vlog('reloaded it in VR at', at.toFixed(1), 's');
        flash('Video back', 1500);
        return true;
      }
      vlog("reloading it in VR didn't work");
    }
    if (!active || active.session !== session) return false; // VR ended meanwhile
    // In your own Chrome the app can't open the page again: say so in VR, never a silent dark player,
    // and carry on by itself if a video turns up.
    if (window.__xrvpCastHere) {
      vlog('nothing to play: saying so in VR');
      ui.notice = ['The video stopped', 'Leave VR, reload the page, then press Framecast again.'];
      st.menuDirty = true;
      while (active && active.session === session) {
        await new Promise(r => setTimeout(r, 1000));
        if (!active || active.session !== session) return false;
        const next = otherVideo();
        if (next) {
          switchTo(next);
          return false;
        }
        if (video.readyState >= 2) {
          ui.notice = null;
          st.menuDirty = true;
          if (playing) video.play().catch(() => {});
          return true;
        }
      }
      return false;
    }
    if (/^https?:$/.test(location.protocol) && mayRecover(Date.now(), undefined, 'reopen')) {
      vlog('opening it again at', at.toFixed(1), 's, then VR');
      // Say it before VR closes, so the restart isn't a surprise; the new session says it's back.
      flash('The site stopped the video. Restarting VR to reload it…', 4000);
      await new Promise(r => setTimeout(r, 2000));
      if (playing) sessionStorage.setItem('xrvpResume', '1'); // you were watching: keep playing
      sessionStorage.setItem('xrvpReloaded', '1');
      askApp('reopen', { url: location.href, t: Math.floor(at), mode: mode.id });
      return false;
    }
    st.error = Object.assign(
      expected(
        "This site keeps stopping the video in the Framecast browser. Open it in your Chrome, where you're signed in, then press the Framecast button.",
      ),
      { wantChrome: true },
    );
    session.end().catch(() => {});
    return false;
  };
  // The pointer beams, in the app's look: soft white that fades in from the controller and glows at
  // the tip; the app's blue when it's on a button. Drawn while the menu shows.
  const beamTex = { idle: r.makeTex(false), hot: r.makeTex(false) },
    tipTex = r.makeTex(false);
  const LINE_COLOR = [0.54, 0.7, 1, 0.85]; // the lines from the labels to their buttons
  for (const [k, rgb] of [
    ['idle', '255,255,255'],
    ['hot', '138,180,255'],
  ]) {
    const c = document.createElement('canvas');
    c.width = 16;
    c.height = 256;
    const g = c.getContext('2d');
    const along = g.createLinearGradient(0, 256, 0, 0); // bottom: the controller end, clear; top: the tip
    along.addColorStop(0, `rgba(${rgb},0)`);
    along.addColorStop(0.4, `rgba(${rgb},.35)`);
    along.addColorStop(1, `rgba(${rgb},.9)`);
    g.fillStyle = along;
    g.fillRect(0, 0, 16, 256);
    g.globalCompositeOperation = 'destination-in'; // soft edges across, like a thin glow
    const across = g.createLinearGradient(0, 0, 16, 0);
    across.addColorStop(0, 'rgba(0,0,0,0)');
    across.addColorStop(0.5, 'rgba(0,0,0,1)');
    across.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = across;
    g.fillRect(0, 0, 16, 256);
    r.upload(beamTex[k], c);
  }
  {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d'),
      glow = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    glow.addColorStop(0, 'rgba(255,255,255,1)');
    glow.addColorStop(0.28, 'rgba(255,255,255,.95)');
    glow.addColorStop(0.45, 'rgba(138,180,255,.55)');
    glow.addColorStop(1, 'rgba(37,99,235,0)');
    g.fillStyle = glow;
    g.fillRect(0, 0, 64, 64);
    r.upload(tipTex, c);
  }
  // Labels beside the controller buttons: On (the default) or Off, remembered.
  let labelsOn = localStorage.getItem('xrvpLabels') !== '0';
  // Where the screen sits (More → Screen), remembered. normal: level in front, as always. lying
  // (Lying down): where you look, square to your head; it glides to where you look once you've settled
  // somewhere else (followHead, page/math.js). locked: fixed in front of your eyes, moving with your head.
  const SCREEN_MODES = ['normal', 'lying', 'locked'];
  let screenMode = localStorage.getItem('xrvpScreen');
  if (!SCREEN_MODES.includes(screenMode)) screenMode = 'normal';
  let follow = null; // Lying down: where the screen is, and whether you've looked away (followHead)
  const headOf = h => ({
    p: [h.position.x, h.position.y, h.position.z],
    q: [h.orientation.x, h.orientation.y, h.orientation.z, h.orientation.w],
  });
  // place(): the screen where you look now (Lying down, Locked), or level in front (Normal).
  const place = head => {
    follow = screenMode === 'lying' && head ? { ...headOf(head), away: null, glide: null } : null;
    view.anchor = screenMode !== 'normal' && head ? new Float32Array(head.matrix) : null;
  };
  // The video starts where you look. SteamVR's forward is wherever you faced when you last centred it, so the video
  // could start behind you (founder, headset, 2026-12-26). Everything is placed from ref, so turn and move that.
  const faceYou = pose => {
    const turn = facing(pose.transform.matrix);
    ref = ref.getOffsetReferenceSpace(new XRRigidTransform(turn.position, turn.orientation));
    vlog('facing you: turned', Math.round(turn.degrees), 'degrees');
    if (st.toast) st.toast.at = null;
    if (st.menu) st.menu = null; // placed again below, with the head's new numbers
  };
  // You centred the view in SteamVR: its forward is right again, and yours is asked for at the next frame.
  front.addEventListener('reset', () => {
    ref = front;
    st.faced = '';
  });
  // Is this video private (More → Private video; its 18+ mark)? Asked from the app once VR starts.
  let adult18 = false;
  askApp('isadult', location.href)
    .then(on => {
      adult18 = !!on;
      st.menuDirty = true;
    })
    .catch(() => {});
  loadInter().then(() => {
    callouts.clear();
    st.menuDirty = true;
  }); // redraw in Inter once it's here
  // The sheet open above the bar (More, Leave or Formats), or none; drawn with the bar.
  const sheetCanvas = document.createElement('canvas');
  const sheetTex = r.makeTex(ON_HEADSET);
  const callouts = new Map(); // 'right A' -> texture: the label beside that button (page/controls.js)
  const toastCanvas = document.createElement('canvas');
  toastCanvas.width = TOAST_W;
  toastCanvas.height = TOAST_H;
  const toastTex = r.makeTex(ON_HEADSET);

  let mode = modeById(modeId);
  // Passthrough, one of three (the founder's choice, 2026-12-24): none, which every video starts with; partial, your
  // room around the video (2D and 180° only: a 360° video fills the view); full, only your room, the video hidden.
  // view.room is partial, view.see is full; never both.
  const screen = { dist: 3.5, width: 6.5, y: 0 }; // ~85° wide: fills most of the view
  const view = {
    zoom: 1,
    depth: 0,
    yaw: 0,
    pitch: 0,
    rot: 0,
    room: canSee && roomNow && !seeNow && mode.fov !== 360,
    see: canSee && seeNow,
  }; // 180/360 zoom and turn/tilt, 3D depth, rotation
  // YouTube's cube-map 360° videos (page/formats.js youTubeFormat): asked again for each new video.
  const checkCube = () => {
    const cube = youTubeFormat().cube;
    if (cube !== !!view.cube) vlog(cube ? 'picture: YouTube cube map (360°)' : 'picture: panorama');
    view.cube = cube;
  };
  checkCube();
  const st = {
    lastTime: -1,
    faced: '', // when the picture was last turned to face you: '', 'start' or 'video'
    uploaded: false,
    error: null,
    prev: {},
    hits: new Map(),
    menu: null,
    menuUntil: 0,
    hover: null,
    menuDirty: true,
    lastMenuDraw: 0,
    cursor: null,
    rays: [],
    startedAt: performance.now(),
    holds: {}, // B / the right bumper held down: { at, warned, fired } (hold = Leave VR)
    sticks: {}, // each stick direction's repeat state (page/controls.js stickRepeat)
    toast: null, // the press message while the menu is hidden: { words, until, at }
    bumperAt: -Infinity, // when a bumper was last pressed or let go (Chrome's click that comes with it is ignored)
    bumperDown: false,
    emptyClick: null, // the last click on nothing: { at, menu, sheet } (the menu before it), in case it was a bumper's
  };
  const ui = { notice: null };
  active = {
    session,
    video,
    auto: true,
    modeId: () => mode.id,
    setMode: id => {
      mode = modeById(id);
      st.menuDirty = true;
    },
  };
  followVideo();
  if (window.__xrvpApp) window.__xrvpApp('vrstarted', mode.id).catch(() => {}); // counted for Help improve Framecast (app/usage.js)
  // The video waits, paused and not drawn, until VR runs smoothly (page/steady.js). Then it plays by
  // itself: one press of Framecast is all you do. If it's still loading it waits for that first, up to
  // 5 s (starting while still loading stuttered). After VR restarted on its own (Room or Passthrough,
  // or SteamVR taking it) it carries on as it was: playing, or paused if you had paused it.
  const resume = sessionStorage.getItem('xrvpResume') === '1';
  sessionStorage.removeItem('xrvpResume');
  const reloaded = sessionStorage.getItem('xrvpReloaded') === '1'; // VR restarted to reload a stopped video
  sessionStorage.removeItem('xrvpReloaded');
  const wasPlaying = !video.paused;
  video.pause();
  const steady = makeSteadyStart(
    () => session.visibilityState === 'visible',
    ms => {
      st.toast = null; // "Starting your video…"
      if (reloaded) flash('Reloaded: back where you were', 3000);
      if (resume && wasPlaying) {
        vlog('VR steady after', Math.round(ms), 'ms: playing on');
        video.play().catch(() => {});
        return;
      }
      if (resume) {
        vlog('VR steady after', Math.round(ms), 'ms: still paused, as you left it');
        showMenu(null);
        return;
      }
      const loading = video.readyState < 4,
        waited = video;
      vlog('VR steady after', Math.round(ms), loading ? 'ms: playing once it has loaded' : 'ms: playing');
      const start = () => {
        clearTimeout(late);
        waited.removeEventListener('canplaythrough', start);
        st.toast = null;
        if (!active || waited !== video || active.video !== video || !video.paused) return;
        video.play().then(
          () => {
            if (!st.hover && !st.sheet && !ui.notice) st.menu = null;
          },
          e => {
            // nothing over the picture; the trigger shows the menu
            vlog('the video did not start by itself:', e.message);
            if (active) {
              showMenu(null);
              flash('Press A or ▶ to play', 6000);
            }
          },
        );
      };
      const late = loading ? setTimeout(start, 5000) : 0;
      if (loading) {
        message('Loading your video…', 5000);
        video.addEventListener('canplaythrough', start, { once: true });
      } else start();
    },
  );

  // Copy the video's picture only when it has a new frame. The headset draws 90 times a second and
  // most videos have 30 frames a second; copying the full picture on every headset frame made VR
  // miss frames (and SteamVR flicker) while the page was busy loading. If the browser never tells
  // us about new frames (frames.seen stays old), it falls back to copying whenever the time moved.
  const frames = { fresh: true, seen: 0 };
  const onVideoFrame = v => {
    if (v !== video) return;
    frames.fresh = true;
    frames.seen = performance.now();
    vrlog.videoFrame();
    if (active) v.requestVideoFrameCallback(() => onVideoFrame(v));
  };

  if (video.requestVideoFrameCallback) {
    const v = video;
    v.requestVideoFrameCallback(() => onVideoFrame(v));
  }

  // This video's web page and title, for Like / Favourite. A video file played on the app's own
  // page (from the extension) gives its page in the address (?page=, else ?video=).
  const q = new URLSearchParams(location.search);
  const pageUrl = location.protocol === 'file:' ? q.get('page') || q.get('video') : location.href;
  const pageTitle = (q.get('title') || document.title || '').trim();
  const app = window.__xrvpApp;
  // Rotation is remembered per video (a phone video filmed sideways stays fixed next time).
  const rotKey = pageUrl ? 'xrvpRot:' + pageUrl : null;
  if (rotKey) view.rot = (Number(localStorage.getItem(rotKey)) || 0) % 4;
  const saveRot = () => {
    if (rotKey) view.rot ? localStorage.setItem(rotKey, String(view.rot)) : localStorage.removeItem(rotKey);
  };
  // The Frame buttons Chrome doesn't pass on (X, Y, bumpers, D-pad) come from the app's helper while VR is on.
  if (app) {
    app('buttons', 'on').catch(() => {});
    session.addEventListener('end', () => app('buttons', 'off').catch(() => {}));
  }
  // The real Steam Frame controllers (page/controllers.js), once loaded; simple shapes until then.
  const controllers = {};
  if (app)
    for (const hand of ['left', 'right']) {
      loadController(app, r, hand)
        .then(c => {
          vlog('controller model', hand, c ? 'ready' : 'missing: simple shapes instead');
          if (c) controllers[hand] = c;
        })
        .catch(e => vlog('controller model failed', hand, e.message));
    }
  if (app && pageUrl)
    app('saved', pageUrl)
      .then(saved => {
        st.saved = saved;
        st.menuDirty = true;
      })
      .catch(() => {});
  if (app && pageUrl) app('watched', { name: pageTitle, url: pageUrl }); // History (app/library.js)
  // A short message in the menu's top line for two seconds ("Not rotated").
  // open: also open the menu to show it (for news you didn't ask for, like a quality step down).
  const flash = (text, ms = 2000, open = false) => {
    st.flash = text;
    st.flashUntil = performance.now() + ms;
    st.flashOpen = open;
    st.menuDirty = true;
  };
  // What a controller press did ("⏸ Paused", "+10 s"): in the menu's top line, and on its own
  // message in front of you while the menu is hidden. Logged, so a headset test shows each press.
  const say = (words, ms = 1500) => {
    flash(words, ms);
    vlog('control:', words);
    message(words, ms);
  };
  // The message in front of you, on its own.
  const message = (words, ms) => {
    if (st.toast && st.toast.words === words) {
      st.toast.until = performance.now() + ms;
      return;
    }
    drawToast(toastCanvas.getContext('2d'), words);
    r.upload(toastTex, toastCanvas);
    st.toast = { words, until: performance.now() + ms, at: st.toast && st.toast.at }; // keeps its place while presses follow
  };
  // Next on a site without an "up next" list: press the site's own Next button, if it has one.

  // quiet: pressed on a controller (not pointed at in the menu): don't open the menu for it.
  const doAction = (id, frac, quiet = false) => {
    const d = video.duration;
    if (id === 'play') video.paused ? video.play().catch(() => {}) : video.pause();
    else if (id === 'back' || id === 'fwd') {
      const t = video.currentTime + (id === 'fwd' ? 10 : -10);
      video.currentTime = Math.max(0, isFinite(d) ? Math.min(d - 0.5, t) : t);
    } else if (id === 'bar' && isFinite(d)) video.currentTime = frac * d;
    else if ((id === 'like' || id === 'fav') && app && st.saved) {
      app(id, { name: pageTitle, url: pageUrl }).then(on => {
        if (on === 'adult') return say(NO_ADULT_LIKES);
        st.saved = { ...st.saved, [id]: on };
        st.menuDirty = true;
        if (quiet)
          say(
            id === 'like'
              ? on
                ? '👍 Liked'
                : 'Like removed'
              : on
                ? '♡ Saved to Favourites'
                : 'Removed from Favourites',
          );
      });
    } else if (id === 'like' || id === 'fav') say("This video can't be saved");
    else if (id.startsWith('fmt:')) {
      // picked from the format list
      mode = modeById(id.slice(4));
      st.sheet = null;
      rememberMode(mode.id);
      active.auto = false;
      window.__xrvp.onModeChange && window.__xrvp.onModeChange(mode.id);
    } else if (id === 'fmtauto') {
      forgetMode();
      active.auto = true;
      mode = modeById(guessMode(video));
      st.sheet = null;
      window.__xrvp.onModeChange && window.__xrvp.onModeChange(mode.id);
      say('Auto: ' + mode.short);
    } else if (id === 'mode' || id === 'modeprev') {
      // next / previous format
      // The order is worked out once, at the first press, and kept: worked out again each time, it
      // starts from the format you're on, so presses only went back and forth between two formats.
      st.formatCycle = st.formatCycle || formatOrder(video, mode.id);
      const order = st.formatCycle,
        step = id === 'mode' ? 1 : order.length - 1;
      mode = modeById(order[(order.indexOf(mode.id) + step) % order.length]);
      rememberMode(mode.id);
      active.auto = false;
      window.__xrvp.onModeChange && window.__xrvp.onModeChange(mode.id);
      if (quiet) say(mode.short);
    } else if (id === 'small') {
      if (mode.kind === 'sphere') view.zoom = Math.max(0.4, view.zoom / 1.1);
      else screen.width = Math.max(1, screen.width / 1.15);
    } else if (id === 'big') {
      if (mode.kind === 'sphere') view.zoom = Math.min(2.5, view.zoom * 1.1);
      else screen.width = Math.min(40, screen.width * 1.15);
    } else if (id === 'dless' && mode.stereo) view.depth = Math.max(-0.06, view.depth - 0.004);
    else if (id === 'dmore' && mode.stereo) view.depth = Math.min(0.06, view.depth + 0.004);
    else if (id === 'hide') {
      st.menu = null;
      st.sheet = null;
      return;
    } // until the trigger opens it again
    else if (id === 'more' || id === 'leave' || id === 'formats')
      st.sheet = st.sheet === id ? null : id; // open / close a sheet
    else if (id === 'stay') st.sheet = null;
    // The browser you cast from, on this page: the Framecast Browser, or (Cast here) this tab in your own Chrome.
    else if (id === 'chrome') {
      session.end();
      if (window.__xrvpApp)
        window.__xrvpApp(window.__xrvpCastHere ? 'backtotab' : 'browser', {
          url: location.href,
          t: video.currentTime || 0,
        });
      return;
    } else if (id === 'apphome') {
      session.end();
      if (window.__xrvpApp) window.__xrvpApp('home', 'fromvr');
      return;
    } else if (id === 'rotate' || id === 'rotr' || id === 'rotl') {
      // a quarter turn; rotl: the other way
      view.rot = (view.rot + (id === 'rotl' ? 3 : 1)) % 4;
      saveRot();
      if (quiet) say(view.rot ? `${id === 'rotl' ? '↺' : '↻'} Rotated ${view.rot * 90}°` : 'Not rotated');
    } else if (id === 'reset') {
      // where you look now, normal size and tilt (rotation stays: it fixes the video)
      st.faced = '';
      Object.assign(view, { yaw: 0, pitch: 0, zoom: 1 });
      screen.width = 6.5;
      if (screenMode === 'lying') {
        place(lastHead);
        if (st.menu) {
          st.menu = null;
          showMenu(lastHead);
        }
      } // Lying down: where you look, now
      if (quiet) say('Reset view');
    } else if (id === 'leavehold')
      st.sheet = 'leave'; // held B / right bumper: the Leave VR menu (✕ toggles it, above)
    else if (id === 'subs')
      captions.toggle(); // the site's own subtitles switch
    else if (id === 'slower' || id === 'faster')
      video.playbackRate = Math.min(2, Math.max(0.5, video.playbackRate + (id === 'faster' ? 0.25 : -0.25)));
    else if (id === 'adult18') {
      // makes this video private (its 18+ mark), or not (app/library.js)
      adult18 = !adult18;
      askApp('markadultvideo', { name: document.title, url: location.href, on: adult18 });
      say(adult18 ? 'Private: hidden until you turn on private videos' : 'Not private');
    } else if (id === 'screenmode') {
      // the next of Normal, Lying down, Locked; the screen and menu move at once
      screenMode = SCREEN_MODES[(SCREEN_MODES.indexOf(screenMode) + 1) % SCREEN_MODES.length];
      localStorage.setItem('xrvpScreen', screenMode);
      Object.assign(view, { yaw: 0, pitch: 0 });
      place(lastHead);
      st.menu = null;
      showMenu(lastHead);
      say(
        {
          normal: 'Screen: normal',
          lying: 'Lying down: the screen follows when you settle',
          locked: 'Locked: the screen moves with your head',
        }[screenMode],
      );
    } else if (id === 'labels') {
      labelsOn = !labelsOn;
      localStorage.setItem('xrvpLabels', labelsOn ? '1' : '0');
      say(labelsOn ? 'Labels on' : 'Labels off');
    } else if (id === 'passnext' || id.startsWith('pass:')) {
      const now = view.see ? 'full' : view.room ? 'partial' : 'none';
      const order = mode.fov === 360 ? ['none', 'full'] : ['none', 'partial', 'full'];
      // The left bumper steps through them; More has a button for each.
      const want = id === 'passnext' ? order[(order.indexOf(now) + 1) % order.length] : id.slice(5);
      if (want === now) return;
      if (want === 'partial' && mode.fov === 360)
        return say('Partial passthrough: not with 360° video, it fills the view');
      if (st.opening) return; // pressed again before your room is there
      if (keyed && !roomOpen) {
        st.opening = true;
        say('Opening your room…');
        const over = () => window.__xrvp.session !== session; // VR ended meanwhile
        roomColour('room').then(async ok => {
          if (over()) return roomColour('off');
          vlog('passthrough without a restart:', ok ? 'yes' : 'no');
          // The headset's camera starts now; the video stays in front of it for a moment.
          if (ok) await new Promise(r => setTimeout(r, ROOM_WAIT_MS));
          if (over()) return;
          st.opening = false;
          keyed = roomOpen = ok; // not ok: VR restarts see-through instead
          doAction('pass:' + want, undefined, quiet);
        });
        return;
      }
      if (canSee || keyed) {
        view.room = want === 'partial';
        view.see = want === 'full';
        if (quiet)
          say(
            {
              none: 'No passthrough',
              partial: 'Partial passthrough: your room around the video',
              full: 'Full passthrough: video hidden',
            }[want],
          );
      } else if (arBlocked)
        return say(
          'Passthrough is blocked here. After VR, click the icon left of the address: Augmented reality, Allow',
        );
      else if (st.restart)
        return; // pressed again while it fades
      else if (!canSwitch) return say("Passthrough isn't available on this headset");
      else {
        // In plain VR: restart VR see-through (pressing a VR button counts as a click, so Chrome lets VR start again).
        // The video carries on from where it is. In your own Chrome only a click lets VR start again, and Chrome never
        // sees the bumper: ending VR for it would leave you outside, unless you pulled the trigger just before.
        if (quiet && window.__xrvpCastHere && navigator.userActivation && !navigator.userActivation.isActive)
          return say('Passthrough: pull the trigger, then choose it in More');
        sessionStorage.setItem(want === 'partial' ? 'xrvpRoomNow' : 'xrvpSeeNow', '1');
        vlog('restarting VR see-through for', want, 'passthrough');
        fadeOut();
        return;
      }
    }
    st.menuDirty = true;
    if (!quiet || id === 'leavehold') showMenu(null);
  };
  // For tests (tests/vr-buttons.browser.test.js): press a button by its id, and read what it changed.
  active.press = doAction;
  active.say = say; // page/ads.js: what happens with an ad
  active.peek = () => ({
    notice: ui.notice && ui.notice.join(' '),
    mode: mode.id,
    menu: !!st.menu,
    sheet: st.sheet,
    labels: labelsOn,
    screen: screenMode,
    placed: !!view.anchor,
    adult18,
    zoom: view.zoom,
    depth: view.depth,
    rot: view.rot,
    room: view.room,
    see: view.see,
    pass: view.see ? 'full' : view.room ? 'partial' : 'none',
    width: screen.width,
    subs: captions.on(),
    toast: st.toast && st.toast.words,
    flash: st.flash,
    dark: st.dark,
  });

  // The first passthrough restarts VR, about half a second in which SteamVR shows its own space. Cutting to that from
  // a bright video flickered (headset test, 2026-12-24), so the picture goes black first. The new VR shows your room
  // from its first frame. (Starting that one black and fading in would flash: SteamVR shows the room for late frames.)
  function fadeOut() {
    st.restart = true;
    st.fadeAt = performance.now();
    st.fadeEnd = setTimeout(endFade, FADE_MS * 3); // no frames are coming: don't wait for them
  }
  function endFade() {
    clearTimeout(st.fadeEnd);
    session.end().catch(() => {});
  }

  // Place the menu in front of where the user is looking, below eye level.
  let lastHead = null;
  function showMenu(head) {
    head = head || lastHead;
    if (!head) return;
    if (!st.menu)
      st.menu = { ...inFront(head, 1.2, 0.38, screenMode !== 'normal'), w: 1.3, h: (1.3 * MENU_H) / MENU_W };
    st.menuUntil = performance.now() + 6000;
    st.menuDirty = true;
  }

  // Grab and drag (like dragging a 360° video on YouTube): hold the trigger or grip away from
  // the menu and move your hand; the picture follows it. A short tap still clicks as before.
  st.grabs = new Map();
  const startGrab = e => {
    if (!(st.menu && st.hits.get(e.inputSource))) st.grabs.set(e.inputSource, { last: null, moved: 0 });
  };
  const endGrab = e => st.grabs.delete(e.inputSource);
  const wasDrag = e => {
    const g = st.grabs.get(e.inputSource);
    return !!g && g.moved > 0.06;
  }; // more than ~3°
  // Holding the trigger on Format for half a second opens the format list (onFrame checks the time).
  session.addEventListener('selectstart', e => {
    const h = st.menu && st.hits.get(e.inputSource);
    st.hold = h && h.target.id === 'mode' ? { src: e.inputSource, at: performance.now(), opened: false } : null;
  });
  session.addEventListener('selectstart', startGrab);
  session.addEventListener('squeezestart', startGrab);
  session.addEventListener('selectend', endGrab);
  session.addEventListener('squeezeend', endGrab);

  session.addEventListener('select', e => {
    if (wasDrag(e)) return; // that was a drag, not a click
    // Chrome also counts a bumper press as a click (seen on the Steam Frame): the helper's bumper
    // press came just before, so this one isn't the trigger. Without this, each bumper press
    // also showed or hid the menu.
    if (performance.now() - st.bumperAt < (st.bumperDown ? BUMPER_HOLD_MS : BUMPER_CLICK_MS))
      return vlog('click ignored: bumper');
    const held = st.hold && st.hold.src === e.inputSource && st.hold.opened;
    st.hold = null;
    if (held) return; // the long press already opened the list
    const h = st.menu && st.hits.get(e.inputSource);
    const hit = h ? h.target : null;
    vlog('click', hit ? hit.id : 'nothing', 'mode', mode.id);
    st.emptyClick = hit ? null : { at: performance.now(), menu: st.menu, sheet: st.sheet };
    if (hit && hit.id !== 'panel') doAction(hit.id, hit.frac);
    else if (st.menu && !hit && st.sheet) {
      st.sheet = null;
      st.menuDirty = true;
    } // click away: close the sheet
    else if (st.menu && !hit)
      st.menu = null; // click away again: hide the menu
    else showMenu(null); // menu hidden: trigger shows it
  });
  // Visibility is logged by page/vr-log.js and nothing else is done with it. Closing the SteamVR
  // menu whenever the player was covered made SteamVR switch the view over and over (the picture
  // flickered). If you open the menu yourself, SteamVR shows it; no card of ours is needed.

  function handleDrag(frame) {
    for (const [src, g] of st.grabs) {
      const pose = src.targetRaySpace && frame.getPose(src.targetRaySpace, ref);
      if (!pose) continue;
      const m = pose.transform.matrix;
      const dx = -m[8],
        dy = -m[9],
        dz = -m[10];
      const az = Math.atan2(dx, -dz),
        el = Math.atan2(dy, Math.hypot(dx, dz)); // right / up are positive
      if (g.last) {
        let da = az - g.last.az;
        if (da > Math.PI) da -= 2 * Math.PI;
        else if (da < -Math.PI) da += 2 * Math.PI;
        const de = el - g.last.el;
        view.yaw -= da * GRAB_GAIN; // picture follows your hand
        view.pitch = Math.max(-1.05, Math.min(1.05, view.pitch + de * GRAB_GAIN));
        g.moved += Math.abs(da) + Math.abs(de);
        if (st.menu) st.menuDirty = true;
      }
      g.last = { az, el };
    }
  }
  const GRAB_GAIN = 1; // 1:1: the picture stays under your hand, like really grabbing it

  // Which stick job a controller has (see the joystick roles in handleInput).
  // The labels beside each button (page/controls.js): a column beside each controller (right of the
  // right one, left of the left one), a line from each label to its button. While the menu is open,
  // or always (Labels on controllers in More, or ⧉). Only on the real controller models, which know where
  // their buttons are. Returns what to draw: { quads: [{ m, tex }], lines: [{ m }] }.
  const LABEL_W_M = 0.2,
    LABEL_ROW_M = 0.03,
    LABEL_GAP_M = 0.05; // label width, row spacing, gap from the controller
  function calloutQuads(frame, head) {
    const quads = [],
      lines = [];
    for (const src of session.inputSources) {
      const hand = src.handedness === 'left' ? 'left' : 'right',
        real = controllers[hand];
      const pose = real && real.parts && src.targetRaySpace && frame.getPose(src.targetRaySpace, ref);
      if (!pose) continue;
      const model = mul(pose.transform.matrix, real.fromAim);
      const at = p => [0, 1, 2].map(i => model[i] * p[0] + model[4 + i] * p[1] + model[8 + i] * p[2] + model[12 + i]);
      const items = CONTROLS[hand].filter(c => real.parts[c.part]);
      if (!items.length) continue;
      const points = items.map(c => at(real.parts[c.part]));
      const mid = [0, 1, 2].map(i => points.reduce((t, p) => t + p[i], 0) / points.length);
      // The labels face your eyes (you look down at your hands): toYou from the controller to your
      // head, right and up across it.
      const nrm = v => {
        const l = Math.hypot(...v) || 1;
        return v.map(x => x / l);
      };
      const toYou = nrm([head.x - mid[0], head.y - mid[1], head.z - mid[2]]);
      const right = nrm(cross([0, 1, 0], toYou)),
        up = cross(toYou, right);
      const side = hand === 'right' ? 1 : -1;
      // Each button's label row, so no two lines cross (page/vr-menu.js labelRows).
      const flat = q =>
        [0, 1, 2].reduce((t, j) => [t[0] + (q[j] - mid[j]) * right[j] * side, t[1] + (q[j] - mid[j]) * up[j]], [0, 0]); // [toward the column, up]
      const rowOf = labelRows(points.map(flat), LABEL_GAP_M, LABEL_ROW_M);
      items.forEach((c, i) => {
        const k = rowOf[i];
        const edge = [0, 1, 2].map(j => mid[j] + right[j] * side * LABEL_GAP_M + up[j] * k); // where the line meets the label
        const key = hand + ' ' + c.key;
        let tex = callouts.get(key);
        if (!tex) {
          const cv = document.createElement('canvas');
          cv.width = CALLOUT_W;
          cv.height = CALLOUT_H;
          drawCallout(cv.getContext('2d'), c.key, c.does, side < 0, c.icon);
          tex = r.makeTex(ON_HEADSET);
          r.upload(tex, cv);
          callouts.set(key, tex);
        }
        const w = LABEL_W_M,
          h = (w * CALLOUT_H) / CALLOUT_W;
        const centre = [0, 1, 2].map(j => edge[j] + (right[j] * side * w) / 2);
        quads.push({ m: panelMatrix({ c: centre, r: right, u: up, n: toYou }, w, h), tex });
        // The line from the button to the label: a thin strip facing you.
        const p = points[i],
          d = nrm([edge[0] - p[0], edge[1] - p[1], edge[2] - p[2]]),
          dl = Math.hypot(...[0, 1, 2].map(j => edge[j] - p[j]));
        const across = nrm(cross(toYou, d)),
          n = cross(d, across);
        lines.push({ m: panelMatrix({ c: [0, 1, 2].map(j => (p[j] + edge[j]) / 2), r: d, u: across, n }, dl, 0.0015) });
      });
    }
    return { quads, lines };
  }

  // B and the right bumper: a short press shows / hides the menu; held, a message warns, then the Leave VR menu opens.
  function holdButton(name, down, now) {
    const h = st.holds[name];
    if (down && !h) st.holds[name] = { at: now, warned: false, fired: false };
    if (!down && h) {
      delete st.holds[name];
      if (!h.fired) {
        vlog('control:', name, 'menu');
        if (st.menu) {
          st.menu = null;
          st.sheet = null;
        } else showMenu(null);
      }
    }
  }
  function checkHolds(now) {
    for (const [name, h] of Object.entries(st.holds)) {
      if (!h.warned && now - h.at > 300) {
        h.warned = true;
        say('Keep holding to leave VR…');
      }
      if (!h.fired && now - h.at >= HOLD_MS) {
        h.fired = true;
        vlog('control:', name, 'held: leave');
        doAction('leavehold', undefined, true);
      }
    }
  }
  // The extra buttons, from the app's helper (app/buttons.js): action name, pressed or let go.
  window.__xrvp.onButton = (action, down) => {
    if (!active) return;
    if (action === 'menu' || action === 'fullpassthrough') {
      // the bumpers: see the click handler
      const now = performance.now(),
        early = st.emptyClick;
      st.bumperAt = now;
      st.bumperDown = down;
      // Its click came first and already showed or hid the menu: put that back, then do the bumper's own job.
      if (down && early && now - early.at < EARLY_CLICK_MS) {
        st.menu = early.menu;
        st.sheet = early.sheet;
        st.menuDirty = true;
        vlog('click undone: bumper');
      }
      st.emptyClick = null;
    }
    const id = HELPER_ACTIONS[action];
    if (!id) return vlog('control: unknown button action', action);
    if (id === 'menuhold') return holdButton('Bumper', down, performance.now());
    if (down) {
      vlog('control:', action);
      doAction(id, undefined, true);
    }
  };
  // Cast here: the app can't reach this page, so it keeps the presses until we collect them (it
  // answers once there are some, or after 10 s with none). No answer (app closed): try again in 2 s.
  if (app && window.__xrvpCastHere)
    (async mine => {
      while (active === mine) {
        // this session only: a next one starts its own
        const presses = await app('buttonpresses').catch(() => null);
        if (!Array.isArray(presses)) {
          await new Promise(r => setTimeout(r, 2000));
          continue;
        }
        if (active === mine) for (const [action, down] of presses) window.__xrvp.onButton(String(action), !!down);
      }
    })(active);

  // The Chrome buttons and sticks (page/controls.js): right A, B, stick; either stick click; left stick.
  function handleGamepad(src, now) {
    const gp = src.gamepad;
    const hand = src.handedness === 'left' ? 'left' : 'right';
    const down = i => !!(gp.buttons[i] && gp.buttons[i].pressed);
    const edge = (k, v) => {
      const was = st.prev[k];
      st.prev[k] = v;
      return v && !was;
    };
    if (hand === 'right') {
      if (edge('A', down(PAD.A))) {
        doAction('play', undefined, true);
        say(video.paused ? '⏸ Paused' : '▶ Playing');
      }
      holdButton('B', down(PAD.B), now);
    }
    if (edge(hand + ' click', down(PAD.STICK))) doAction('reset', undefined, true);
    const x = gp.axes.length >= 4 ? gp.axes[2] : gp.axes[0] || 0;
    const y = gp.axes.length >= 4 ? gp.axes[3] : gp.axes[1] || 0;
    const dirX = x > STICK_ON ? 1 : x < -STICK_ON ? -1 : 0,
      dirY = y < -STICK_ON ? 1 : y > STICK_ON ? -1 : 0; // up = +1
    const repeat = (k, dir, every) => {
      const s = stickRepeat(dir, st.sticks[k], now, every);
      st.sticks[k] = s.state;
      return s.fire;
    };
    if (hand === 'right') {
      if (repeat('skip', dirX)) {
        // back / forward, faster the longer you hold
        const step = skipStep(st.sticks.skip, now) * dirX,
          d = video.duration;
        const t = video.currentTime + step;
        video.currentTime = Math.max(0, isFinite(d) ? Math.min(d - 0.5, t) : t);
        say(`${step > 0 ? '+' : '−'}${Math.abs(step)} s`);
      }
      if (repeat('volume', dirY, [VOLUME_EVERY, VOLUME_EVERY])) {
        video.muted = false;
        video.volume = Math.min(1, Math.max(0, Math.round((video.volume + dirY * VOLUME_STEP) * 100) / 100));
        say(`🔊 ${Math.round(video.volume * 100)}%`);
      }
    } else {
      // Left stick ←→: nothing, so a slip of the thumb can't turn the video (the D-pad turns it).
      if (Math.abs(y) > 0.3) {
        // larger / smaller screen, smoothly
        if (mode.kind === 'screen') screen.width = Math.min(40, Math.max(1, screen.width * (1 - y * 0.015)));
        else view.zoom = Math.min(2.5, Math.max(0.4, view.zoom * (1 - y * 0.01)));
        const size = Math.round((mode.kind === 'screen' ? screen.width / 6.5 : view.zoom) * 100);
        if (now - (st.lastSize || 0) > 150) {
          st.lastSize = now;
          say(`Size ${size}%`);
        }
        st.menuDirty = true;
      }
    }
  }

  function handleInput(frame) {
    handleDrag(frame);
    st.pointer = null;
    st.hits = new Map();
    st.rays = []; // a beam from each controller, while the menu shows
    for (const src of session.inputSources) {
      // pointing ray -> menu hover
      if (st.menu && src.targetRaySpace) {
        const pose = frame.getPose(src.targetRaySpace, ref);
        if (pose) {
          const m = pose.transform.matrix;
          const o = [m[12], m[13], m[14]],
            d = [-m[8], -m[9], -m[10]];
          // The open sheet first (it floats above the bar), then the bar.
          const top = st.sheet ? { p: sheetPanel(st.menu, st.sheet), target: uv => sheetTarget(st.sheet, uv) } : null;
          const onTop = top && hitPanel(top.p, o, d);
          const hit = onTop || hitPanel(st.menu, o, d);
          let ph = null;
          if (hit) {
            ph = { src, target: onTop ? top.target(onTop) : menuTarget(hit), uv: hit, panel: onTop ? top.p : st.menu };
            st.hits.set(src, ph);
            if (!st.pointer || src.handedness === 'right') st.pointer = ph;
          }
          // From just in front of the controller to the panel it's on, or 2.5 m out
          st.rays.push({
            o: add(o, d, 0.03),
            d,
            len: hit ? Math.max(0.05, hit.t - 0.03) : 2.5,
            hot: !!ph && ph.target.id !== 'panel',
          });
        }
      }
      if (src.gamepad) handleGamepad(src, performance.now());
    }
    checkHolds(performance.now());
    const hover = st.pointer ? st.pointer.target.id : null;
    if (hover !== st.hover) {
      st.hover = hover;
      st.menuDirty = true;
    }
    if (st.pointer) st.menuUntil = performance.now() + 6000;
  }

  function onFrame(t, frame) {
    if (!active) return;
    session.requestAnimationFrame(onFrame);
    const began = performance.now();
    drawFrame(t, frame);
    vrlog.drew(performance.now() - began);
  }
  function drawFrame(t, frame) {
    let pose = frame.getViewerPose(ref);
    vrlog.frame(t, pose && pose.transform.position);
    if (!pose) return;
    const showVideo = steady(t); // false for the first moments, while VR settles
    const moment = showVideo ? 'video' : 'start'; // you may look elsewhere while it settles: turn it once more then
    if (st.faced !== moment) {
      const hadMenu = !!st.menu;
      st.faced = moment;
      faceYou(pose);
      pose = frame.getViewerPose(ref);
      if (!pose) return;
      place(pose.transform);
      if (hadMenu) showMenu(pose.transform);
    }
    lastHead = pose.transform;
    if (!st.started) {
      st.started = true;
      st.startedAt = performance.now();
      // The first time ever, the menu, with what the buttons do. After that only a quiet line until the video starts.
      if (localStorage.getItem('xrvpControlsTip') !== '1') showMenu(pose.transform);
      else if (!resume) message('Starting your video…', 15000);
    }
    // Screen: Locked follows your head every frame; Lying down once you've settled somewhere new.
    if (screenMode === 'locked') view.anchor = new Float32Array(pose.transform.matrix);
    else if (follow) view.anchor = poseMatrix(followHead(follow, headOf(pose.transform), performance.now()));
    if (st.started && !st.loggedStart) {
      st.loggedStart = true;
      vlog('first VR frame drawn; inputs', session.inputSources.length);
      // The first time: the main buttons, in the menu's top line (the labels show with the menu).
      if (localStorage.getItem('xrvpControlsTip') !== '1') {
        localStorage.setItem('xrvpControlsTip', '1');
        flash('A play/pause · B menu · X like · Y favourite · ⧉ all the controls', 8000);
      }
    }

    const newFrame = frames.fresh || (performance.now() - frames.seen > 250 && video.currentTime !== st.lastTime);
    if (showVideo && !st.makingReadable && video.readyState >= 2 && (newFrame || !st.uploaded)) {
      try {
        const began = performance.now();
        r.upload(r.videoTex, video);
        vrlog.copied(performance.now() - began);
        st.uploaded = true;
        if (!resume) st.shownAt ||= began;
        st.lastTime = video.currentTime;
        frames.fresh = false;
      } catch (e) {
        // A video from another site: reload it in readable mode (once) while VR keeps running.
        if (e.name === 'SecurityError' && !st.triedReadable) {
          st.triedReadable = st.makingReadable = true;
          makeReadable(video).then(ok => {
            st.makingReadable = false;
            st.uploaded = false;
            if (!ok && active) {
              st.error = e;
              session.end();
            }
          });
        } else {
          st.error = e;
          vlog('video upload failed:', e.name, e.message);
          vreport('VR video upload', e);
          session.end();
          return;
        }
      }
    }
    handleInput(frame);
    if (!active) return;

    const now = performance.now();
    if (st.hold && !st.hold.opened && now - st.hold.at > 500) {
      st.hold.opened = true;
      st.sheet = 'formats';
      st.menuDirty = true;
      showMenu(null);
    }
    if (st.flash && now > st.flashUntil) {
      st.flash = null;
      st.menuDirty = true;
    }
    if (st.toast && (now > st.toast.until || st.menu)) st.toast = null; // with the menu open, its top line says it
    if (st.toast && !st.toast.at) {
      // placed once, in front of you, a little below eye level
      const w = 0.5;
      st.toast.at = panelMatrix(
        inFront(pose.transform, 1.4, 0.22, screenMode !== 'normal'),
        w,
        (w * TOAST_H) / TOAST_W,
      );
    }
    if (ui.notice && !st.menu) showMenu(pose.transform);
    if (st.flashOpen) {
      st.flashOpen = false;
      if (!st.menu) showMenu(pose.transform);
    }
    if (st.menu && !ui.notice && !st.hover && !st.sheet && !video.paused && now > st.menuUntil) st.menu = null;
    if (!st.menu) st.sheet = null;
    if (st.menu && (st.menuDirty || now - st.lastMenuDraw > 500)) {
      const s = {
        notice: ui.notice,
        paused: video.paused,
        modeLabel: mode.short,
        hover: st.hover,
        sphere: mode.kind === 'sphere',
        stereo: !!mode.stereo,
        zoom: view.zoom,
        depth: view.depth,
        yaw: view.yaw,
        rot: view.rot,
        kind: mode.kind,
        canSee: canSee || canSwitch || arBlocked,
        fills: mode.fov === 360,
        pass: view.see ? 'full' : view.room ? 'partial' : 'none',
        subs: captions.on(),
        subsOff: !captions.available(),
        modeId: mode.id,
        autoFormat: active.auto,
        saved: st.saved,
        flash: st.flash,
        title: pageTitle,
        rate: video.playbackRate,
        labels: labelsOn,
        screenMode,
        adult18,
        size: screen.width / 6.5,
        time: video.currentTime,
        duration: video.duration,
        fraction: isFinite(video.duration) && video.duration > 0 ? video.currentTime / video.duration : 0,
      };
      drawMenu(mctx, s);
      r.upload(menuTex, menuCanvas);
      if (st.sheet) {
        const sh = SHEETS[st.sheet];
        if (sheetCanvas.width !== sh.w || sheetCanvas.height !== sh.h) {
          sheetCanvas.width = sh.w;
          sheetCanvas.height = sh.h;
        }
        drawSheet(sheetCanvas.getContext('2d'), st.sheet, s);
        r.upload(sheetTex, sheetCanvas);
      }
      st.menuDirty = false;
      st.lastMenuDraw = now;
    }

    const layer = session.renderState.baseLayer;
    gl.bindFramebuffer(gl.FRAMEBUFFER, layer.framebuffer);
    if (mode.fov === 360) view.room = false; // changed to a 360° format: no room around it any more
    const roomOn = view.room || view.see;
    // Your room shows through where nothing is drawn: alpha 0 in a see-through session, green in a keyed one.
    if (roomOpen && !roomOn && !st.opening) {
      roomOpen = false; // None chosen, the next video, or a 360° format
      roomColour('off');
    }
    if (keyed && roomOn) gl.clearColor(0, 1, 0, 1);
    else gl.clearColor(0, 0, 0, canSee && roomOn ? 0 : 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const p = pose.transform.position;
    const labels = labelsOn ? calloutQuads(frame, p) : { quads: [], lines: [] };
    // Your controllers (page/controllers.js), always; not in Passthrough, where you see the real ones.
    const hands = [];
    if (!view.see)
      for (const src of session.inputSources) {
        const hp = src.targetRaySpace && frame.getPose(src.targetRaySpace, ref);
        const real = controllers[src.handedness];
        if (hp && real) hands.push({ m: mul(hp.transform.matrix, real.fromAim), real });
        else if (hp) hands.push(...controllerModels(hp.transform.matrix));
      }
    const words = !view.see && captions.update(now); // subtitles on screen right now
    const wordsAt =
      words &&
      captionMatrix(mode, screen, view, [p.x, p.y, p.z], r.screenAspect(mode, video.videoWidth, video.videoHeight));
    // Over everything: to black before a restart (fadeOut), and from black as a video first shows.
    st.dark = st.restart
      ? Math.min(1, (now - st.fadeAt) / FADE_MS)
      : Math.max(0, 1 - (now - (st.shownAt || -Infinity)) / FADE_IN_MS);
    r.begin();
    for (const v of pose.views) {
      const vp = layer.getViewport(v);
      gl.viewport(vp.x, vp.y, vp.width, vp.height);
      const pv = mul(v.projectionMatrix, v.transform.inverse.matrix);
      if (!view.see && showVideo)
        r.drawVideo(
          pv,
          v.eye === 'right' && st.sheet !== 'formats' ? 1 : 0, // while you pick, both eyes see the same: a wrong format can't hurt
          mode,
          video.videoWidth,
          video.videoHeight,
          screen,
          [p.x, p.y, p.z],
          view,
        );
      if (words) r.drawQuad(pv, wordsAt, captions.tex);
      if (st.menu) {
        r.drawQuad(pv, panelMatrix(st.menu, st.menu.w, st.menu.h, [0, 0, 0.002]), menuTex);
        if (st.sheet) {
          const sp = sheetPanel(st.menu, st.sheet);
          r.drawQuad(pv, panelMatrix(sp, sp.w, sp.h, [0, 0, 0.002]), sheetTex);
        }
        for (const ray of st.rays)
          r.drawQuad(pv, beamMatrix(ray, [p.x, p.y, p.z]), ray.hot ? beamTex.hot : beamTex.idle);
        for (const h of st.hits.values()) {
          const pp = h.panel || st.menu;
          const off = [(h.uv.u - 0.5) * pp.w, (h.uv.v - 0.5) * pp.h, 0.006];
          r.drawQuad(pv, panelMatrix(pp, 0.03, 0.03, off), tipTex);
        }
      }
      const eye = [v.transform.position.x, v.transform.position.y, v.transform.position.z];
      for (const h of hands)
        h.real ? r.drawModel(pv, h.m, h.real.mesh, h.real.tex, eye) : r.drawSolid(pv, h.m, h.color);
      for (const q of labels.lines) r.drawQuad(pv, q.m, null, LINE_COLOR);
      for (const q of labels.quads) r.drawQuad(pv, q.m, q.tex);
      if (st.toast) r.drawQuad(pv, st.toast.at, toastTex);
      if (st.dark) r.drawQuad(pv, panelMatrix(inFront(pose.transform, 0.2, 0, true), 4, 4), null, [0, 0, 0, st.dark]); // last: over everything
    }
    r.end();
    if (st.restart && st.dark >= 1) endFade();
  }

  const wakePage = quietPage();
  return new Promise(resolve => {
    session.addEventListener('end', () => {
      wakePage();
      vrlog.end();
      active = null;
      const lose = gl.getExtension('WEBGL_lose_context');
      if (lose) lose.loseContext();
      resolve(st.error);
      // Room / Passthrough pressed in plain VR: start again, see-through (enterVR reads the flag).
      if (st.restart) sessionStorage.setItem('xrvpResume', '1'); // you were watching: keep playing
      if (st.restart)
        setTimeout(
          () =>
            enterVR(video, mode.id).catch(e => {
              vlog('VR restart failed:', e.message);
              vreport('vr restart', e);
            }),
          0,
        );
      else if ((dropped || !endedByUs) && !st.error) recoverVR();
    });
    session.requestAnimationFrame(onFrame);
  });
}
