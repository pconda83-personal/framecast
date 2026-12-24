// app/controller-models.js: the Steam Frame controller 3D models, read from your own SteamVR install,
// so the controllers drawn in VR (page/controllers.js) look like the ones in your hands.
// They are Valve's files: we read them where SteamVR keeps them and never copy them into the app.
// Where SteamVR has none, the models made from Valve's published CAD are used instead (extension/controllers/, under
// Valve's own licence: LICENSE.txt there). Framecast Go, which can't read SteamVR's files, always uses those.
const fs = require('fs');
const path = require('path');
const { findVrcmd } = require('./steamvr');
const { log } = require('./log');

const DEFAULT_ROOT = 'C:\\Program Files (x86)\\Steam\\steamapps\\common\\SteamVR';

// SteamVR's folder: vrcmd.exe sits in <root>\bin\win64.
function steamVRRoot() {
  const vrcmd = findVrcmd();
  return vrcmd ? path.resolve(path.dirname(vrcmd), '..', '..') : DEFAULT_ROOT;
}

// Turn OBJ text into one vertex list the page can draw: each vertex is
// x y z (position), nx ny nz (normal), u v (texture), 8 floats. OBJ indexes positions, normals
// and texture points separately, so each distinct v/vt/vn corner becomes one vertex.
function parseObj(text) {
  const v = [],
    vt = [],
    vn = [],
    verts = [],
    idx = [],
    seen = new Map();
  for (const line of text.split('\n')) {
    const p = line.trim().split(/\s+/);
    if (p[0] === 'v') v.push(p.slice(1, 4).map(Number));
    else if (p[0] === 'vt') vt.push(p.slice(1, 3).map(Number));
    else if (p[0] === 'vn') vn.push(p.slice(1, 4).map(Number));
    else if (p[0] === 'f') {
      const corners = p.slice(1).map(c => {
        if (!seen.has(c)) {
          const [a, b, n] = c.split('/').map(s => parseInt(s, 10) - 1);
          seen.set(c, verts.length / 8);
          verts.push(...v[a], ...(vn[n] || [0, 1, 0]), ...(vt[b] || [0, 0]));
        }
        return seen.get(c);
      });
      for (let i = 1; i + 1 < corners.length; i++) idx.push(corners[0], corners[i], corners[i + 1]); // a fan, for faces with 4+ corners
    }
  }
  return { verts, idx };
}

// One hand's model, ready to send to the page, or null if this PC doesn't have it.
// { verts, idx: base64 of Float32 / Uint16 arrays, count, tex: data URL, aim: { origin, rotate }, parts }
// aim is where the pointing pose (what the browser gives the page) sits on the model, so the page
// can place the model from it. parts: where each button sits on the model ({ button_a: [x, y, z], ... }),
// for the labels beside the buttons.
function load(hand, root = steamVRRoot()) {
  const name = `frame_controller_${hand}`;
  const dir = path.join(root, 'drivers', 'frame_controller', 'resources', 'rendermodels', name);
  const { verts, idx } = parseObj(fs.readFileSync(path.join(dir, name + '.obj'), 'utf8'));
  if (verts.length / 8 > 65536) throw new Error('model too big'); // vertices; the page draws with 16-bit indexes (0-65535)
  const components = JSON.parse(fs.readFileSync(path.join(dir, name + '.json'), 'utf8')).components;
  const aim = components.openxr_aim.component_local;
  const parts = {};
  for (const [k, c] of Object.entries(components))
    if (c.component_local && c.component_local.origin) parts[k] = c.component_local.origin;
  return {
    verts: Buffer.from(new Float32Array(verts).buffer).toString('base64'),
    idx: Buffer.from(new Uint16Array(idx).buffer).toString('base64'),
    count: idx.length,
    tex: 'data:image/png;base64,' + fs.readFileSync(path.join(dir, name + '_color.png')).toString('base64'),
    aim: { origin: aim.origin, rotate: aim.rotate_xyz },
    parts,
  };
}

// Read once per hand and kept: the page asks again each time VR starts. A failed read isn't kept,
// so it's tried again next time (SteamVR may have been updating, or installed since the app started).
const cache = {};
const carried = hand => {
  try {
    return JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'extension', 'controllers', hand + '.json'), 'utf8'));
  } catch (e) {
    log(`no ${hand} controller model at all (simple shapes instead):`, e.message);
    return null;
  }
};
function controllerModel(hand, root) {
  if (hand !== 'left' && hand !== 'right') return null;
  if (!cache[hand]) {
    try {
      cache[hand] = load(hand, root);
    } catch (e) {
      log(`no ${hand} controller model in SteamVR (the one that comes with Framecast instead):`, e.message);
      return carried(hand);
    }
  }
  return cache[hand];
}

module.exports = { controllerModel, parseObj, load, steamVRRoot };
