// page/vr-input.js: your controllers in VR: pointing and clicking, dragging the picture, the buttons and the sticks.
// What each button then does is in page/vr-actions.js.
// One part of the page script: page/index.js joins the parts, in order, into one function.
const DRAG_FROM = 0.06; // radians, about 3°: a trigger press that moved more is a drag, not a click
const FORMAT_HOLD_MS = 500; // the trigger held on Format opens the list
const TILT_MOST = 1.05; // radians, up or down
const BEAM_M = 2.5; // a beam that points at nothing

function makeInput(vr) {
  const { session, st, view } = vr;
  const press = (id, frac, quiet) => doAction(vr, id, frac, quiet);
  const onController = id => press(id, undefined, true);
  const closeMenu = () => {
    st.menu = st.sheet = null;
  };

  // ---------- the trigger and the grip ----------
  // Grab and drag (like dragging a 360° video on YouTube): hold the trigger or grip away from
  // the menu and move your hand; the picture follows it, 1:1. A short tap is a click.
  const grabs = new Map(); // controller -> { last: { az, el }, moved }
  let formatHold = null; // the trigger is held on Format: { src, at, opened }
  const pointedAt = src => st.hits.get(src);

  const startGrab = e => {
    if (!pointedAt(e.inputSource)) grabs.set(e.inputSource, { last: null, moved: 0 });
  };
  const endGrab = e => grabs.delete(e.inputSource);
  session.addEventListener('selectstart', e => {
    const onFormat = pointedAt(e.inputSource)?.target.id === 'mode';
    formatHold = onFormat ? { src: e.inputSource, at: performance.now(), opened: false } : null;
    startGrab(e);
  });
  session.addEventListener('squeezestart', startGrab);
  session.addEventListener('selectend', endGrab);
  session.addEventListener('squeezeend', endGrab);

  session.addEventListener('select', e => {
    if (grabs.get(e.inputSource)?.moved > DRAG_FROM) return;
    // Chrome also counts a bumper press as a click (seen on the Steam Frame): the helper's bumper
    // press came just before, so this one isn't the trigger. Without this, each bumper press
    // also showed or hid the menu.
    if (performance.now() - bumper.at < (bumper.down ? BUMPER_HOLD_MS : BUMPER_CLICK_MS))
      return vlog('click ignored: bumper');
    const listOpened = !!formatHold && formatHold.src === e.inputSource && formatHold.opened;
    formatHold = null;
    if (!listOpened) click(pointedAt(e.inputSource)?.target);
  });
  function click(target) {
    vlog('click', target ? target.id : 'nothing', 'mode', vr.mode.id);
    bumper.emptyClick = target ? null : { at: performance.now(), menu: st.menu, sheet: st.sheet };
    if (target && target.id !== 'panel') press(target.id, target.frac);
    else if (target || !st.menu) vr.showMenu();
    else if (!st.sheet) st.menu = null;
    else {
      // away from an open sheet: close that first
      st.sheet = null;
      st.menuDirty = true;
    }
  }

  function drag(frame) {
    for (const [src, grab] of grabs) {
      const pose = src.targetRaySpace && frame.getPose(src.targetRaySpace, vr.ref);
      if (!pose) continue;
      const m = pose.transform.matrix,
        [x, y, z] = [-m[8], -m[9], -m[10]]; // where the controller points
      const az = Math.atan2(x, -z),
        el = Math.atan2(y, Math.hypot(x, z)); // right / up are positive
      if (grab.last) {
        const turned = az - grab.last.az;
        const da = turned - 2 * Math.PI * Math.round(turned / (2 * Math.PI)); // the short way round
        const de = el - grab.last.el;
        view.yaw -= da;
        view.pitch = between(-TILT_MOST, view.pitch + de, TILT_MOST);
        grab.moved += Math.abs(da) + Math.abs(de);
        if (st.menu) st.menuDirty = true;
      }
      grab.last = { az, el };
    }
  }

  // ---------- pointing at the menu, or at Skip ad ----------
  function point(frame, src) {
    const pose = src.targetRaySpace && frame.getPose(src.targetRaySpace, vr.ref);
    if (!pose) return;
    const m = pose.transform.matrix,
      from = [m[12], m[13], m[14]],
      along = [-m[8], -m[9], -m[10]];
    // The open sheet first (it floats above the bar), then the bar, then Skip ad.
    const panels = [];
    if (st.menu) panels.push({ panel: st.menu, target: menuTarget });
    if (st.ad?.skip) panels.push({ panel: st.ad.at, target: () => ({ id: 'skipad' }) });
    if (st.sheet) panels.unshift({ panel: sheetPanel(st.menu, st.sheet), target: uv => sheetTarget(st.sheet, uv) });
    let hit = null;
    for (const { panel, target } of panels) {
      const uv = hit ? null : hitPanel(panel, from, along);
      if (uv) hit = { target: target(uv), uv, panel };
    }
    if (hit) {
      st.hits.set(src, hit);
      if (!st.pointer || src.handedness === 'right') st.pointer = hit;
    }
    // From just in front of the controller to the panel it's on.
    st.rays.push({
      o: add(from, along, 0.03),
      d: along,
      len: hit ? Math.max(0.05, hit.uv.t - 0.03) : BEAM_M,
      hot: !!hit && hit.target.id !== 'panel',
    });
  }

  // ---------- buttons you can hold ----------
  // B and the bumpers: a short press shows / hides the menu; held, a message warns, then the Leave VR menu opens.
  const holds = {}; // name -> { at, warned, fired }
  function holdButton(name, down, now) {
    const h = holds[name];
    if (down && !h) holds[name] = { at: now, warned: false, fired: false };
    if (down || !h) return;
    delete holds[name];
    if (h.fired) return;
    vlog('control:', name, 'menu');
    if (st.menu) closeMenu();
    else vr.showMenu();
  }
  function checkHolds(now) {
    for (const [name, h] of Object.entries(holds)) {
      if (!h.warned && now - h.at > 300) {
        h.warned = true;
        vr.say('Keep holding to leave VR…');
      }
      if (!h.fired && now - h.at >= HOLD_MS) {
        h.fired = true;
        vlog('control:', name, 'held: leave');
        onController('leavehold');
      }
    }
    if (formatHold && !formatHold.opened && now - formatHold.at > FORMAT_HOLD_MS) {
      formatHold.opened = true;
      st.sheet = 'formats';
      vr.showMenu();
    }
  }

  // ---------- the buttons Chrome doesn't pass on ----------
  // X, Y, bumpers and D-pad come from the app's helper (app/buttons.js) while VR is on: action name, pressed or let go.
  // at: when a bumper was last pressed or let go. emptyClick: the last click on nothing, and the menu before it, in case it
  // was a bumper's.
  const bumper = { at: -Infinity, down: false, emptyClick: null };
  window.__xrvp.onButton = (action, down) => {
    if (!active) return;
    if (action === 'menu' || action === 'fullpassthrough') bumperMoved(down);
    const id = HELPER_ACTIONS[action];
    if (!id) return vlog('control: unknown button action', action);
    if (id === 'menuhold') return holdButton('Bumper', down, performance.now());
    if (down) {
      vlog('control:', action);
      onController(id);
    }
  };
  function bumperMoved(down) {
    const now = performance.now(),
      early = bumper.emptyClick;
    Object.assign(bumper, { at: now, down, emptyClick: null });
    // Its click came first and already showed or hid the menu: put that back, then do the bumper's own job.
    if (!down || !early || now - early.at >= EARLY_CLICK_MS) return;
    Object.assign(st, { menu: early.menu, sheet: early.sheet, menuDirty: true });
    vlog('click undone: bumper');
  }
  // Cast here: the app can't reach this page, so it keeps the presses until we collect them (it
  // answers once there are some, or after 10 s with none). No answer (app closed): try again in 2 s.
  async function collectPresses() {
    const mine = active; // this session only: a next one starts its own
    while (active === mine) {
      const presses = await vr.app('buttonpresses').catch(() => null);
      window.__xrvpButtons = Array.isArray(presses);
      if (!window.__xrvpButtons) await wait(2000);
      else if (active === mine) for (const [action, down] of presses) window.__xrvp.onButton(String(action), !!down);
    }
  }
  if (vr.app) {
    vr.app('buttons', 'on').catch(() => {});
    session.addEventListener('end', () => vr.app('buttons', 'off').catch(() => {}));
    if (window.__xrvpCastHere) collectPresses();
  }

  // ---------- the buttons and sticks Chrome passes on (page/controls.js) ----------
  const was = {}; // which buttons were down last frame
  const sticks = {}; // each stick direction's repeat state (stickRepeat)
  let sizeSaidAt = 0;
  const justPressed = (name, down) => {
    const before = was[name];
    was[name] = down;
    return down && !before;
  };
  const repeats = (name, direction, now, every) => {
    const s = stickRepeat(direction, sticks[name], now, every);
    sticks[name] = s.state;
    return s.fire;
  };
  const tilted = x => (x > STICK_ON ? 1 : x < -STICK_ON ? -1 : 0);

  function handleGamepad(src, now) {
    const pad = src.gamepad,
      hand = src.handedness === 'left' ? 'left' : 'right';
    const down = i => !!pad.buttons[i]?.pressed;
    const [x, y] = pad.axes.length >= 4 ? [pad.axes[2], pad.axes[3]] : [pad.axes[0] || 0, pad.axes[1] || 0];
    if (justPressed(hand + ' click', down(PAD.STICK)))
      onController(hand === 'left' && window.__xrvpAlone ? 'openmore' : 'reset');
    if (hand === 'left') return window.__xrvpAlone && formatStick(x, y) ? undefined : sizeStick(y, now);
    if (justPressed('A', down(PAD.A))) {
      onController('play');
      vr.say(vr.video.paused ? '⏸ Paused' : '▶ Playing');
    }
    holdButton('B', down(PAD.B), now);
    skipStick(tilted(x), now);
    volumeStick(tilted(-y), now); // up is negative
  }
  // Back / forward, faster the longer you hold.
  function skipStick(direction, now) {
    if (!repeats('skip', direction, now)) return;
    const step = skipStep(sticks.skip, now) * direction;
    if (seekBy(vr, step)) vr.say(`${step > 0 ? '+' : '−'}${Math.abs(step)} s`);
  }
  function volumeStick(direction, now) {
    if (!repeats('volume', direction, now, [VOLUME_EVERY, VOLUME_EVERY])) return;
    const { video } = vr;
    video.muted = false;
    video.volume = between(0, Math.round((video.volume + direction * VOLUME_STEP) * 100) / 100, 1);
    vr.say(`🔊 ${Math.round(video.volume * 100)}%`);
  }
  // Framecast Go, whose D-pad needs a helper that may not run: left stick right / left is the next / previous format, once a push. A push
  // that began by changing the size never does it, so a slip of the thumb can't. Answers whether this push is for the format.
  let push = null; // what the stick is doing until it is let go: 'size' or 'format'
  function formatStick(x, y) {
    if (Math.abs(x) <= 0.3 && Math.abs(y) <= 0.3) push = null;
    else if (!push && Math.abs(y) > 0.3 && Math.abs(y) > Math.abs(x)) push = 'size';
    else if (!push && Math.abs(x) > SIDEWAYS_ON && Math.abs(y) < 0.4) {
      push = 'format';
      vlog('control: left stick, format');
      onController(x > 0 ? 'mode' : 'modeprev');
    }
    return push !== 'size';
  }
  // Left stick up / down: larger / smaller, smoothly. In Framecast left / right does nothing (the D-pad does more).
  function sizeStick(y, now) {
    if (Math.abs(y) <= 0.3) return;
    const onScreen = vr.mode.kind === 'screen';
    if (onScreen) sizeScreen(vr, 1 - y * 0.015);
    else zoomAround(vr, 1 - y * 0.01);
    if (now - sizeSaidAt > 150) {
      sizeSaidAt = now;
      vr.say(`Size ${Math.round((onScreen ? vr.screen.width / SCREEN_WIDTH : view.zoom) * 100)}%`);
    }
    st.menuDirty = true;
  }

  // Each frame.
  return frame => {
    const now = performance.now();
    drag(frame);
    st.pointer = null;
    st.hits = new Map(); // controller -> what it points at
    st.rays = []; // a beam from each controller, while there is something to press
    for (const src of session.inputSources) {
      if (st.menu || st.ad?.skip) point(frame, src);
      if (src.gamepad) handleGamepad(src, now);
    }
    checkHolds(now);
    const hover = st.pointer ? st.pointer.target.id : null;
    if (hover !== st.hover) {
      st.hover = hover;
      st.menuDirty = true;
    }
    if (st.pointer) st.menuUntil = now + MENU_SHOWN_MS;
  };
}
