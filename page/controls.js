// page/controls.js: what each Steam Frame controller button does in the VR player (docs/CONTROLS.md).
// One part of the page script: page/index.js joins the parts, in order, into one function.
// One table drives the labels on the controllers, and the page's Controls list.

// Per hand, top to bottom as the buttons sit. part: the controller model's piece the label points at
// (app/controller-models.js). icon: the VR menu's icon for the same job (page/vr-menu.js), shown on
// the label. Trigger and grip are the same on both hands.
// helper: Chrome keeps this button to itself, so it works only with the app's helper (HELPER_ACTIONS below).
// alone: what it does in Framecast Go, which has its own helper (headset/buttons.py there); null: nothing.
const POINT = [
  { key: 'Trigger', part: 'trigger', does: 'Point and click' },
  { key: 'Grip', part: 'button_grip', does: 'Hold to look around' },
];
const CONTROLS = {
  right: [
    { key: 'Y', part: 'button_y', does: 'Favourite', icon: 'fav', helper: true },
    { key: 'B', part: 'button_b', does: 'Show / hide menu · hold: leave VR' },
    { key: 'X', part: 'button_x', does: 'Like', icon: 'like', helper: true, alone: null },
    { key: 'A', part: 'button_a', does: 'Play / pause', icon: 'play' },
    { key: 'Stick', part: 'thumbstick', does: '↑↓ volume · ←→ 10 s · click: reset view' },
    { key: 'Bumper', part: 'bumper', does: 'Show / hide menu · hold: leave VR', helper: true },
    ...POINT,
  ],
  left: [
    { key: 'D-pad', part: 'dpad', does: '←→ turn 90° · ↑↓ format', helper: true },
    {
      key: 'Stick',
      part: 'thumbstick',
      does: '↑↓ larger / smaller screen · click: reset',
      alone: '↑↓ size · ←→ format · click: passthrough',
    },
    {
      key: 'Bumper',
      part: 'bumper',
      does: 'Passthrough: none, partial, full',
      helper: true,
      alone: 'Passthrough: on / off',
    },
    ...POINT,
  ],
};
// Framecast Go (window.__xrvpAlone) shows labels only for the buttons that work there: the helper's once it answers
// (window.__xrvpButtons, page/vr-input.js).
const controlsOf = hand =>
  globalThis.__xrvpAlone
    ? CONTROLS[hand]
        .filter(c => c.alone !== null && (!c.helper || globalThis.__xrvpButtons))
        .map(c => ({ ...c, does: c.alone || c.does }))
    : CONTROLS[hand];
const CONTROL_PARTS = [
  ...new Set(
    Object.values(CONTROLS)
      .flat()
      .map(c => c.part),
  ),
]; // asked of the app

// The buttons Chrome passes to the page (WebXR's standard gamepad), by number, on the right hand
// and on either hand. Their jobs:
const PAD = { A: 4, B: 5, STICK: 3 };
// The extra buttons, from the app's helper (app/buttons.js, app/vr-input/actions.json): its action
// name -> the player's.
const HELPER_ACTIONS = {
  like: 'like',
  favourite: 'fav',
  menu: 'menuhold',
  fullpassthrough: 'passnext', // its name in SteamVR's bindings, from when it was full only
  rotateleft: 'rotl',
  rotateright: 'rotr',
  formatnext: 'mode',
  formatprev: 'modeprev',
};

// Holding B or the right bumper this long opens the Leave VR menu; a shorter press shows / hides the menu.
const HOLD_MS = 800;
// Chrome's click that comes with a bumper press arrives up to about 0.4 s after it: clicks this soon are ignored.
const BUMPER_CLICK_MS = 1000;
// In your own Chrome the bumper press comes by way of the app, so that click can also arrive first, by up to this.
const EARLY_CLICK_MS = 400;
// A held bumper keeps clicks ignored this long at most, in case its "let go" never arrives.
const BUMPER_HOLD_MS = 5000;
// Stick timing: skipping repeats while held (first after REPEAT_FIRST, then every REPEAT_NEXT);
// after FASTER_AFTER of holding it skips FAST_STEP seconds at a time. Volume changes VOLUME_STEP every VOLUME_EVERY.
const REPEAT_FIRST = 500,
  REPEAT_NEXT = 300,
  FASTER_AFTER = 2000,
  SKIP_STEP = 10,
  FAST_STEP = 30;
const VOLUME_STEP = 0.05,
  VOLUME_EVERY = 120;
const STICK_ON = 0.6; // how far the stick must be pushed
const SIDEWAYS_ON = 0.8; // and the left one, to change the format: hard, and clearly sideways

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

// The page's Controls list rows: [key, what it does], per hand.
const HELP_SECTIONS = [
  { title: 'Right controller', rows: controlsOf('right').map(c => [c.key, c.does]) },
  {
    title: 'Left controller',
    rows: controlsOf('left')
      .filter(c => !POINT.some(p => p.key === c.key))
      .map(c => [c.key, c.does]),
  },
];
