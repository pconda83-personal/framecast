// page/controls.js: what each Steam Frame controller button does in the VR player (docs/CONTROLS.md).
// One part of the page script: page/index.js joins the parts, in order, into one function.
  // One table drives the labels on the controllers, the help card and the page's Controls list.

  // Per hand, top to bottom as the buttons sit. part: the controller model's piece the label points at
  // (app/controller-models.js). Trigger and grip are the same on both hands.
  const POINT = [
    { key: 'Trigger', part: 'trigger', does: 'Point and click' },
    { key: 'Grip', part: 'button_grip', does: 'Hold and move: look around' },
  ];
  const CONTROLS = {
    right: [
      { key: 'Y', part: 'button_y', does: '♡ Favourite' },
      { key: 'B', part: 'button_b', does: 'Menu · hold: leave VR' },
      { key: 'X', part: 'button_x', does: '👍 Like' },
      { key: 'A', part: 'button_a', does: 'Play / pause' },
      { key: 'Stick', part: 'thumbstick', does: '←→ skip 10 s · ↑↓ volume · click: reset' },
      { key: '☰', part: 'button_menu', does: 'Menu · hold: leave VR' },
      ...POINT,
    ],
    left: [
      { key: 'D-pad', part: 'dpad', does: '← start again (twice: previous) · → next · ↑↓ format' },
      { key: 'Stick', part: 'thumbstick', does: '←→ rotate 90° · ↑↓ bigger / smaller · click: reset' },
      { key: '⧉', part: 'button_view', does: 'Controls help' },
      ...POINT,
    ],
  };
  const CONTROL_PARTS = [...new Set(Object.values(CONTROLS).flat().map(c => c.part))];   // asked of the app

  // The buttons Chrome passes to the page (WebXR's standard gamepad), by number, on the right hand
  // and on either hand. Their jobs:
  const PAD = { A: 4, B: 5, STICK: 3 };
  // The extra buttons, from the app's helper (app/buttons.js, app/vr-input/actions.json): its action
  // name -> the player's.
  const HELPER_ACTIONS = { like: 'like', favourite: 'fav', menu: 'menuhold', help: 'help', restart: 'prev', next: 'next', formatnext: 'mode', formatprev: 'modeprev' };

  // Holding B or ☰ this long opens the Leave VR menu; a shorter press shows / hides the menu.
  const HOLD_MS = 800;
  // Stick timing: skipping repeats while held (first after REPEAT_FIRST, then every REPEAT_NEXT);
  // after FASTER_AFTER of holding it skips FAST_STEP seconds at a time. Volume changes VOLUME_STEP every VOLUME_EVERY.
  const REPEAT_FIRST = 500, REPEAT_NEXT = 300, FASTER_AFTER = 2000, SKIP_STEP = 10, FAST_STEP = 30;
  const VOLUME_STEP = 0.05, VOLUME_EVERY = 120;
  const STICK_ON = 0.6;   // how far the stick must be pushed

  // The stick's job this frame. was: what it did last frame { dir, since, last }; returns
  // { fire: bool, step } and the new state. Pure, for tests.
  function stickRepeat(dir, was, now, every = [REPEAT_FIRST, REPEAT_NEXT]) {
    if (!dir) return { fire: false, state: null };
    if (!was || was.dir !== dir) return { fire: true, state: { dir, since: now, last: now, n: 0 } };
    const wait = was.n === 0 ? every[0] : every[1];
    if (now - was.last < wait) return { fire: false, state: was };
    return { fire: true, state: { ...was, last: now, n: was.n + 1 } };
  }
  const skipStep = (state, now) => (now - state.since >= FASTER_AFTER ? FAST_STEP : SKIP_STEP);

  // The help card's and the page's Controls list rows: [key, what it does], per hand.
  const HELP_SECTIONS = [
    { title: 'Right controller', rows: CONTROLS.right.map(c => [c.key, c.does]) },
    { title: 'Left controller', rows: CONTROLS.left.filter(c => !POINT.includes(c)).map(c => [c.key, c.does]) },
  ];
  const HELP_NOTE = 'Change any button in SteamVR → Settings → Controllers → Manage Controller Bindings → Framecast';
