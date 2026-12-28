// page/vr-draw.js: the picture in the headset: getting ready to draw, and drawing each frame: the video, the menu, the
// beams, your controllers and the messages. One part of the page script: page/index.js joins the parts, in order, into
// one function.
const FADE_IN_MS = 600; // from black, as the video starts
const MENU_REDRAW_MS = 500; // the time on it moves on

// Gets the session a layer to draw on. Answers { gl, r (page/renderer.js), ref: SteamVR's own idea of forward }.
async function startDrawing(session, vrlog) {
  const canvas = document.createElement('canvas');
  vrlog.watchGL(canvas);
  const gl = canvas.getContext('webgl2', { xrCompatible: true, antialias: false, alpha: false });
  await gl.makeXRCompatible();
  // Render at the headset's full resolution (Chrome's default is lower). Chrome allows no more than SteamVR
  // recommends: on the Frame itself that is 1728 pixels an eye, unless the app's vrpreferences.json asks for more.
  const native = XRWebGLLayer.getNativeFramebufferScaleFactor
    ? XRWebGLLayer.getNativeFramebufferScaleFactor(session)
    : 1;
  const scale = between(1, native, 2);
  // antialias: smooth edges. SteamVR on a PC asks for about 3000 pixels an eye and shrinks them, which smooths the
  // controllers' edges by itself; at the headset's 1728 they were jagged (founder, 2026-12-25). For the same reason
  // the menu and labels get smaller copies of their pictures there (makeTex).
  const baseLayer = new XRWebGLLayer(session, gl, { framebufferScaleFactor: scale, antialias: ON_HEADSET });
  session.updateRenderState({ baseLayer });
  const ref = await session.requestReferenceSpace('local');
  vlog('render scale', scale, 'framebuffer', baseLayer.framebufferWidth + 'x' + baseLayer.framebufferHeight);
  return { gl, ref, r: createRenderer(gl) };
}

// The pointer beams, in the app's look: soft white that fades in from the controller and glows at
// the tip; the app's blue when it's on a button. Answers { idle, hot, tip }.
function beamPictures(r) {
  const picture = (w, h, draw) => {
    const canvas = document.createElement('canvas'),
      tex = r.makeTex(false);
    canvas.width = w;
    canvas.height = h;
    draw(canvas.getContext('2d'));
    r.upload(tex, canvas);
    return tex;
  };
  const fill = (g, gradient, stops, w, h) => {
    for (const [at, color] of stops) gradient.addColorStop(at, color);
    g.fillStyle = gradient;
    g.fillRect(0, 0, w, h);
  };
  const beam = rgb =>
    picture(16, 256, g => {
      // from the controller's end, clear, to the tip
      const along = [0, 0.35, 0.9].map((alpha, i) => [[0, 0.4, 1][i], `rgba(${rgb},${alpha})`]);
      fill(g, g.createLinearGradient(0, 256, 0, 0), along, 16, 256);
      g.globalCompositeOperation = 'destination-in'; // soft edges across, like a thin glow
      const across = [0, 1, 0].map((alpha, i) => [i / 2, `rgba(0,0,0,${alpha})`]);
      fill(g, g.createLinearGradient(0, 0, 16, 0), across, 16, 256);
    });
  const TIP = [
    [0, 'rgba(255,255,255,1)'],
    [0.28, 'rgba(255,255,255,.95)'],
    [0.45, 'rgba(138,180,255,.55)'],
    [1, 'rgba(37,99,235,0)'],
  ];
  return {
    idle: beam('255,255,255'),
    hot: beam('138,180,255'),
    tip: picture(64, 64, g => fill(g, g.createRadialGradient(32, 32, 0, 32, 32, 32), TIP, 64, 64)),
  };
}

// What the menu shows (page/vr-menu.js drawMenu and drawSheet).
function menuState(vr) {
  const { st, view, video, mode, captions } = vr;
  return {
    notice: vr.notice,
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
    canSee: vr.canSee || vr.canSwitch || vr.arBlocked,
    fills: mode.fov === 360,
    pass: passthroughNow(view),
    subs: captions.on(),
    subsOff: !captions.available(),
    modeId: mode.id,
    autoFormat: active.auto,
    saved: st.saved,
    flash: st.flash,
    title: vr.page.title,
    rate: video.playbackRate,
    hands: vr.hands,
    screenMode: vr.screenMode,
    adult18: vr.adult18,
    size: vr.screen.width / SCREEN_WIDTH,
    time: video.currentTime,
    duration: video.duration,
    fraction: isFinite(video.duration) && video.duration > 0 ? video.currentTime / video.duration : 0,
  };
}

// (frame, pose, showVideo) draws one frame.
function makeDrawing(vr) {
  const { session, gl, r, st, view } = vr;
  const ABOVE = [0, 0, 0.002]; // metres in front of the panel's own place
  const beams = beamPictures(r),
    labels = makeLabels(vr);
  const menuCanvas = document.createElement('canvas'),
    menuTex = r.makeTex(ON_HEADSET);
  menuCanvas.width = MENU_W;
  menuCanvas.height = MENU_H;
  const sheetCanvas = document.createElement('canvas'), // the sheet open above the bar (More, Leave or Formats)
    sheetTex = r.makeTex(ON_HEADSET);
  let menuDrawnAt = 0;
  loadInter().then(() => {
    labels.redraw();
    st.menuDirty = true;
  }); // again in Inter, once it's here

  function drawMenuPicture(now) {
    if (!st.menu || !(st.menuDirty || now - menuDrawnAt > MENU_REDRAW_MS)) return;
    const s = menuState(vr);
    drawMenu(menuCanvas.getContext('2d'), s);
    r.upload(menuTex, menuCanvas);
    if (st.sheet) {
      const { w, h } = SHEETS[st.sheet];
      if (sheetCanvas.width !== w || sheetCanvas.height !== h) Object.assign(sheetCanvas, { width: w, height: h });
      drawSheet(sheetCanvas.getContext('2d'), st.sheet, s);
      r.upload(sheetTex, sheetCanvas);
    }
    st.menuDirty = false;
    menuDrawnAt = now;
  }

  // An empty picture. Your room shows where nothing is drawn: alpha 0 in a see-through session, green in a keyed one.
  function clear() {
    if (vr.mode.fov === 360) view.room = false; // changed to a 360° format: no room around it any more
    const roomOn = view.room || view.see;
    if (vr.roomOpen && !roomOn && !st.opening) {
      vr.roomOpen = false; // none chosen, the next video, or a 360° format
      roomColour('off');
    }
    if (vr.keyed && roomOn) gl.clearColor(0, 1, 0, 1);
    else gl.clearColor(0, 0, 0, vr.canSee && roomOn ? 0 : 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  }

  // Your controllers (page/controllers.js), unless you hid them; not in full passthrough, where you see the real ones.
  function handsNow(frame) {
    const hands = [];
    if (view.see || vr.hands === 'hidden') return hands;
    for (const src of session.inputSources) {
      const pose = src.targetRaySpace && frame.getPose(src.targetRaySpace, vr.ref),
        real = vr.controllers[src.handedness];
      if (pose && real) hands.push({ m: mul(pose.transform.matrix, real.fromAim), real });
      else if (pose) hands.push(...controllerModels(pose.transform.matrix));
    }
    return hands;
  }

  // The subtitles on screen right now: where, or null.
  function wordsNow(now, at) {
    if (view.see || !vr.captions.update(now)) return null;
    const { mode, screen, video } = vr;
    return captionMatrix(mode, screen, view, at, r.screenAspect(mode, video.videoWidth, video.videoHeight));
  }

  // Over everything: to black before a restart (fadeOut), and from black as a video first shows.
  const darkness = now =>
    st.restart
      ? Math.min(1, (now - st.fadeAt) / FADE_MS)
      : Math.max(0, 1 - (now - (st.shownAt || -Infinity)) / FADE_IN_MS);

  function drawMenuPanels(pv, at) {
    if (st.ad) r.drawQuad(pv, panelMatrix(st.ad.at), vr.adTex);
    if (st.menu) r.drawQuad(pv, panelMatrix(st.menu, st.menu.w, st.menu.h, ABOVE), menuTex);
    if (st.sheet) {
      const p = sheetPanel(st.menu, st.sheet);
      r.drawQuad(pv, panelMatrix(p, p.w, p.h, ABOVE), sheetTex);
    }
    for (const ray of st.rays) r.drawQuad(pv, beamMatrix(ray, at), ray.hot ? beams.hot : beams.idle);
    for (const { panel, uv } of st.hits.values()) {
      const off = [(uv.u - 0.5) * panel.w, (uv.v - 0.5) * panel.h, 0.006];
      r.drawQuad(pv, panelMatrix(panel, 0.03, 0.03, off), beams.tip);
    }
  }
  function drawHands(pv, hands, eye) {
    for (const h of hands) {
      if (h.real) r.drawModel(pv, h.m, h.real.mesh, h.real.tex, eye);
      else r.drawSolid(pv, h.m, h.color);
    }
  }

  return (frame, pose, showVideo) => {
    const now = performance.now(),
      { video, mode, screen } = vr;
    drawMenuPicture(now);
    const layer = session.renderState.baseLayer;
    gl.bindFramebuffer(gl.FRAMEBUFFER, layer.framebuffer);
    clear();
    const p = pose.transform.position,
      at = [p.x, p.y, p.z];
    const callouts = vr.hands === 'tips' ? labels(frame, p) : { quads: [], lines: [] },
      hands = handsNow(frame),
      words = wordsNow(now, at);
    st.dark = darkness(now);
    r.begin();
    for (const v of pose.views) {
      const port = layer.getViewport(v),
        eye = v.transform.position;
      gl.viewport(port.x, port.y, port.width, port.height);
      const pv = mul(v.projectionMatrix, v.transform.inverse.matrix);
      // While you pick a format, both eyes see the same: a wrong one can't hurt.
      const side = v.eye === 'right' && st.sheet !== 'formats' ? 1 : 0;
      if (!view.see && showVideo) r.drawVideo(pv, side, mode, video.videoWidth, video.videoHeight, screen, at, view);
      if (words) r.drawQuad(pv, words, vr.captions.tex);
      drawMenuPanels(pv, at);
      drawHands(pv, hands, [eye.x, eye.y, eye.z]);
      for (const line of callouts.lines) r.drawQuad(pv, line.m, null, LABEL_LINE_COLOR);
      for (const label of callouts.quads) r.drawQuad(pv, label.m, label.tex);
      if (st.toast) r.drawQuad(pv, st.toast.at, vr.toastTex);
      if (st.dark) r.drawQuad(pv, panelMatrix(inFront(pose.transform, 0.2, 0, true), 4, 4), null, [0, 0, 0, st.dark]);
    }
    r.end();
    if (st.restart && st.dark >= 1) endFade(vr);
  };
}
