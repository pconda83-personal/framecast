// page/controllers.js: your controllers, drawn in VR so you always see where your hands are.
// One part of the page script: page/index.js joins the parts, in order, into one function.

// ---------- Controllers ----------
// Chrome doesn't draw controllers in VR; the page has to. The real Steam Frame model is further
// down; until it loads, or if this PC doesn't have it, this simple model of shaded boxes stands in:
// a body along the pointing direction, a handle under it, a thumbstick on top and a trigger
// underneath, in the app's colours. It follows each controller's pointing pose (targetRaySpace),
// whose -Z axis points where the beam goes, so the body lies behind the beam's start, in your hand.
// Shown all the time (not in Passthrough, where you see the real ones); the labels
// (Help → Pin on controllers) float just above it.

// Each part: where it sits (metres, in the pointing pose: x right, y up, -z forward), its size, colour.
const CONTROLLER_PARTS = [
  { at: [0, -0.012, 0.055], size: [0.038, 0.03, 0.12], color: [0.17, 0.18, 0.21, 1] }, // body
  { at: [0, -0.06, 0.1], size: [0.034, 0.08, 0.036], color: [0.13, 0.14, 0.16, 1] }, // handle
  { at: [0, 0.006, 0.035], size: [0.017, 0.008, 0.017], color: [0.15, 0.39, 0.92, 1] }, // thumbstick (the app's blue)
  { at: [0, -0.033, 0.018], size: [0.012, 0.018, 0.02], color: [0.35, 0.37, 0.42, 1] }, // trigger
];

// The parts to draw for one controller, from its pointing pose matrix: [{ m, color }].
function controllerModels(pose) {
  return CONTROLLER_PARTS.map(p => ({ m: mul(pose, trs(...p.at, ...p.size)), color: p.color }));
}

// ---------- The real Steam Frame controllers ----------
// The app reads Valve's model of each controller from your SteamVR install (app/controller-models.js).
// The model has its own origin; the pointing pose sits on it at aim (origin, and rotate: degrees
// around X, Y, Z), so the model goes at pointing pose × inverse(aim). The rotation is built as
// Rx·Ry·Rz. SteamVR doesn't document its order; the Steam Frame's aim only turns around X (-40°),
// where the order makes no difference, so check this if a model ever turns around Y or Z too.
function fromAim(aim) {
  const [ax, ay, az] = aim.rotate.map(d => (d * Math.PI) / 180);
  const rx = new Float32Array([
    1,
    0,
    0,
    0,
    0,
    Math.cos(ax),
    Math.sin(ax),
    0,
    0,
    -Math.sin(ax),
    Math.cos(ax),
    0,
    0,
    0,
    0,
    1,
  ]);
  const ry = new Float32Array([
    Math.cos(ay),
    0,
    -Math.sin(ay),
    0,
    0,
    1,
    0,
    0,
    Math.sin(ay),
    0,
    Math.cos(ay),
    0,
    0,
    0,
    0,
    1,
  ]);
  const rz = new Float32Array([
    Math.cos(az),
    Math.sin(az),
    0,
    0,
    -Math.sin(az),
    Math.cos(az),
    0,
    0,
    0,
    0,
    1,
    0,
    0,
    0,
    0,
    1,
  ]);
  const rot = mul(rx, mul(ry, rz));
  const back = new Float32Array(16); // the rotation turned back (its transpose)
  for (let c = 0; c < 3; c++) for (let r = 0; r < 3; r++) back[c * 4 + r] = rot[r * 4 + c];
  back[15] = 1;
  const [ox, oy, oz] = aim.origin;
  return mul(back, trs(-ox, -oy, -oz));
}

// base64 text to bytes (a plain loop: much faster than Uint8Array.from with a function).
function base64Bytes(s) {
  const text = atob(s),
    out = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) out[i] = text.charCodeAt(i);
  return out.buffer;
}

// Each hand's model as fetched and decoded, kept for the page: a VR restart (Room, Passthrough)
// only has to hand it to the new renderer, not fetch and decode ~2 MB again while VR starts.
const controllerData = {};
async function controllerDataFor(app, hand) {
  if (controllerData[hand]) return controllerData[hand];
  const m = await app('controllermodel', hand);
  if (!m) return null;
  // Not an <img> and its decode(): Chrome finishes that when the page next draws, and on the headset the page doesn't
  // draw during VR, so the real controllers never came (headset test, 2026-12-25). WebGL can't turn this kind of picture
  // over by itself (UNPACK_FLIP_Y), so it is turned over here.
  const png = new Blob([base64Bytes(m.tex.split(',')[1])], { type: 'image/png' }),
    img = await createImageBitmap(png, { imageOrientation: 'flipY' });
  return (controllerData[hand] = {
    verts: new Float32Array(base64Bytes(m.verts)),
    idx: new Uint16Array(base64Bytes(m.idx)),
    img,
    fromAim: fromAim(m.aim),
    parts: m.parts || {},
  });
}

// Loads one hand's model into the renderer: { mesh, tex, fromAim, parts }, or null when the app has none
// (then the simple shapes above are drawn).
async function loadController(app, r, hand) {
  const d = await controllerDataFor(app, hand);
  if (!d) return null;
  const tex = r.makeTex(true);
  r.upload(tex, d.img);
  return { mesh: r.modelMesh(d.verts, d.idx), tex, fromAim: d.fromAim, parts: d.parts }; // parts: where each button sits (labels)
}
