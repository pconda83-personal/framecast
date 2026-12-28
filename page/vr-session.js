// page/vr-session.js: one VR session, from Chrome's yes (page/vr-start.js) until it ends. It holds what the other parts
// share, `vr`, and runs them each frame:
//   vr-front.js    where forward is, the menu's place, the messages     vr-input.js   your controllers
//   vr-video.js    the video: starting it, copying it, when it dies     vr-actions.js what each button does
//   vr-draw.js     the picture (with vr-labels.js, renderer.js)
// One part of the page script: page/index.js joins the parts, in order, into one function.

// `vr`: what the parts share. A part keeps what only it needs to itself.
function newVR(video, modeId, { session, arSupported, arBlocked, seeNow, roomNow }) {
  const canSee = session.environmentBlendMode === 'alpha-blend' || session.environmentBlendMode === 'additive';
  const mode = modeById(modeId),
    page = videoPage(),
    resume = takeFlag('xrvpResume');
  return {
    session,
    video,
    mode,
    page,
    app: window.__xrvpApp,
    // Passthrough (page/vr-actions.js): how your room can be shown in this session.
    canSee,
    canSwitch: !canSee && arSupported && !arBlocked,
    arBlocked,
    keyed: !canSee && arSupported && !ON_HEADSET, // SteamVR does this only for a picture it streams from a PC
    roomOpen: false, // SteamVR shows it now: only while asked, as it can change colours in the video too
    // What you chose, remembered.
    screenMode: savedScreenMode(),
    adult18: false, // this video is private (More → Private video)
    resume, // VR restarted by itself: carry on as it was
    hands: (resume && sessionStorage.getItem('xrvpHands')) || 'tips', // your controllers: 'tips', 'plain' or 'hidden'
    notice: null, // two lines in place of the menu, when nothing can play
    lastHead: null,
    controllers: {}, // the real Steam Frame controllers, once loaded; simple shapes until then
    quality: null, // YouTube's best quality while in VR (page/quality.js)
    dropped: false, // SteamVR stopped showing the picture just after the start: VR starts again
    endedByUs: false,
    screen: { dist: 3.5, width: SCREEN_WIDTH, y: 0 },
    // 180/360 zoom and turn/tilt, 3D depth, rotation, passthrough
    view: {
      zoom: 1,
      depth: 0,
      yaw: 0,
      pitch: 0,
      rot: savedRotation(page),
      room: canSee && roomNow && !seeNow && mode.fov !== 360,
      see: canSee && seeNow,
    },
    st: {
      lastTime: -1,
      uploaded: false, // the picture was copied at least once
      error: null, // why VR ended, for the page
      faced: '', // when the picture was last turned to face you: '', 'start' or 'video'
      menu: null, // where the menu is, or null
      menuUntil: 0,
      menuDirty: true, // needs drawing again
      sheet: null, // open above it: 'more', 'leave' or 'formats'
      hits: new Map(),
      rays: [],
      hover: null,
      ad: null, // the card while an ad plays (page/vr-ad.js)
      toast: null, // the press message while the menu is hidden: { words, until, at }
    },
  };
}

// This video's web page and title, for Like / Favourite. A video file played on the app's own
// page (from the extension) gives its page in the address (?page=, else ?video=).
function videoPage() {
  const q = new URLSearchParams(location.search);
  return {
    url: location.protocol === 'file:' ? q.get('page') || q.get('video') : location.href,
    title: (q.get('title') || document.title || '').trim(),
  };
}

// Every end Framecast asks for goes through session.end, so an end that didn't is SteamVR's (recoverVR).
function noteOurEnd(vr) {
  const { session } = vr,
    chromeEnd = session.end.bind(session);
  window.__xrvp.session = session;
  session.end = () => {
    vr.endedByUs = true;
    return chromeEnd();
  };
  session.addEventListener('end', () => {
    if (window.__xrvp.session === session) window.__xrvp.session = null;
  });
}

// This session's log (page/vr-log.js). If SteamVR took the view away from Chrome, a notice in VR
// can't be seen: end VR, say what to do on the page, and show the PC desktop in the headset.
// Visibility is logged and otherwise left alone: closing the SteamVR menu whenever the player was covered made
// SteamVR switch the view over and over (the picture flickered).
function watchSession(vr) {
  const { session, st } = vr;
  const end = () => session.end().catch(() => {}),
    trouble = makeTrouble(vr);
  return makeVRLog(session, vr.video, {
    // Playing on to an empty headset helps nobody. In the Framecast Browser VR starts again by itself, once;
    // in your Computer Browser Chrome only starts VR on a click.
    onDropped: () => {
      vlog('SteamVR dropped the picture just after the start');
      if (window.__xrvpCastHere || lost.length)
        st.error = expected('SteamVR dropped the picture. Press Cast in VR again.');
      else vr.dropped = true;
      end();
    },
    onProblem: () => {
      st.error = expected("SteamVR didn't show the video. Restart SteamVR, then press Cast in VR again.");
      vfail(st.error);
      end();
      askApp('dashboard');
    },
    onSecond: s => {
      if (vr.quality) vr.quality.second(s);
      trouble.second(s);
    },
    // SteamVR covered the player (its passthrough on ⧉, its menu) and handed the view back: show the menu, so you
    // can see you're back.
    onBack: () => {
      vlog('VR back from SteamVR: showing our menu');
      vr.showMenu();
      vr.flash('Back in Framecast', 2000);
    },
  });
}

// What the app knows about this video, and the controllers' models. All of it may come late, or not at all.
function askAboutVideo({ app, page, r, st, controllers, ...vr }, setPrivate) {
  const soon = (asked, use) =>
    asked
      .then(answer => {
        use(answer);
        st.menuDirty = true;
      })
      .catch(() => {});
  soon(askApp('isadult', location.href), setPrivate);
  if (!app) return;
  app('vrstarted', vr.mode.id).catch(() => {}); // counted for Help improve Framecast (app/usage.js)
  for (const hand of ['left', 'right'])
    loadController(app, r, hand)
      .then(c => {
        vlog('controller model', hand, c ? 'ready' : 'missing: simple shapes instead');
        if (c) controllers[hand] = c;
      })
      .catch(e => vlog('controller model failed', hand, e.message));
  if (!page.url) return;
  soon(app('saved', page.url), saved => (st.saved = saved));
  app('watched', { name: page.title, url: page.url }); // History (app/library.js)
}

// What other parts of the page may do with the video in VR (page/panel.js, page/ads.js), and what tests press and read.
const activeFrom = vr => ({
  session: vr.session,
  video: vr.video,
  auto: true,
  modeId: () => vr.mode.id,
  setMode: id => {
    vr.mode = modeById(id);
    vr.st.menuDirty = true;
  },
  say: vr.say,
  press: (id, frac, quiet) => doAction(vr, id, frac, quiet),
  peek: () => ({
    notice: vr.notice && vr.notice.join(' '),
    mode: vr.mode.id,
    menu: !!vr.st.menu,
    sheet: vr.st.sheet,
    hands: vr.hands,
    screen: vr.screenMode,
    placed: !!vr.view.anchor,
    adult18: vr.adult18,
    zoom: vr.view.zoom,
    depth: vr.view.depth,
    rot: vr.view.rot,
    room: vr.view.room,
    see: vr.view.see,
    pass: passthroughNow(vr.view),
    width: vr.screen.width,
    subs: vr.captions.on(),
    toast: vr.st.toast && vr.st.toast.words,
    flash: vr.st.flash,
    dark: vr.st.dark,
    ad: vr.st.ad && { words: vr.st.ad.words, skip: vr.st.ad.skip },
  }),
});

// The first frame. The first time ever: the menu, with the main buttons in its top line (their labels show with it).
// After that only a quiet line until the video starts.
function firstFrame(vr) {
  vr.st.started = true;
  vlog('first VR frame drawn; inputs', vr.session.inputSources.length);
  if (localStorage.getItem('xrvpControlsTip') === '1') {
    if (!vr.resume) vr.message('Starting your video…', 15000);
    return;
  }
  localStorage.setItem('xrvpControlsTip', '1');
  vr.showMenu();
  vr.flash('A play/pause · B menu · X like · Y favourite · ⧉ all the controls', 8000);
}

// Runs VR. Answers when it ends: why, when something went wrong.
async function runVR(video, modeId, start) {
  const vr = newVR(video, modeId, start),
    { session, st } = vr;
  noteOurEnd(vr);
  vr.vrlog = watchSession(vr);
  try {
    Object.assign(vr, await startDrawing(session, vr.vrlog));
  } catch (e) {
    session.end().catch(() => {}); // never leave a blank VR session running
    throw e;
  }
  Object.assign(vr, makeFront(vr), makeAdCard(vr));
  active = activeFrom(vr);
  const { followVideo, startWhenSteady, copyPicture } = makeVRVideo(vr);
  followVideo();
  const steady = startWhenSteady(),
    handleInput = makeInput(vr),
    draw = makeDrawing(vr);
  askAboutVideo(vr, on => (vr.adult18 = !!on));

  function drawFrame(t, frame) {
    let pose = frame.getViewerPose(vr.ref);
    vr.vrlog.frame(t, pose && pose.transform.position);
    if (!pose) return;
    const showVideo = steady(t); // false for the first moments, while VR settles
    pose = vr.faceYou(frame, pose, showVideo ? 'video' : 'start');
    if (!pose) return;
    vr.lastHead = pose.transform;
    if (!st.started) firstFrame(vr);
    vr.keepUp(pose.transform);
    if (showVideo && !copyPicture()) return;
    handleInput(frame);
    if (!active) return;
    vr.tidyFront(pose.transform, performance.now());
    vr.tidyAd(pose.transform, performance.now());
    draw(frame, pose, showVideo);
  }
  function onFrame(t, frame) {
    if (!active) return;
    session.requestAnimationFrame(onFrame);
    const began = performance.now();
    drawFrame(t, frame);
    vr.vrlog.drew(performance.now() - began);
  }

  const wakePage = quietPage();
  return new Promise(resolve => {
    session.addEventListener('end', () => {
      wakePage();
      vr.vrlog.end();
      active = null;
      vr.gl.getExtension('WEBGL_lose_context')?.loseContext();
      resolve(st.error);
      if (st.restart) restartVR(vr);
      else if ((vr.dropped || !vr.endedByUs) && !st.error) recoverVR(vr);
    });
    session.requestAnimationFrame(onFrame);
  });
}

// Passthrough pressed in plain VR: start again, see-through (page/vr-start.js askForVR reads the flag).
function restartVR(vr) {
  sessionStorage.setItem('xrvpResume', '1'); // you were watching: keep playing
  setTimeout(async () => {
    if (ON_HEADSET) await askApp('vragain'); // Framecast Go: its browser needs a moment first
    enterVR(vr.video, vr.mode.id).catch(e => {
      vlog('VR restart failed:', e.message);
      vreport('vr restart', e);
    });
  }, 0);
}
