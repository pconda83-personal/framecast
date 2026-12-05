// The Steam Frame controller models (app/controller-models.js): reading Valve's OBJ files.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { parseObj, load, controllerModel } = require('../app/controller-models');

const OBJ = `# a square, as two triangles sharing corners
v 0 0 0
v 1 0 0
v 1 1 0
v 0 1 0
vt 0 0
vt 1 0
vt 1 1
vt 0 1
vn 0 0 1
f 1/1/1 2/2/1 3/3/1 4/4/1
`;

test('an OBJ becomes one vertex per corner and a triangle list', () => {
  const { verts, idx } = parseObj(OBJ);
  assert.equal(verts.length, 4 * 8, 'four corners of 8 numbers');
  assert.deepEqual(idx, [0, 1, 2, 0, 2, 3], 'the 4-corner face split into two triangles');
  assert.deepEqual(verts.slice(16, 24), [1, 1, 0, 0, 0, 1, 1, 1], 'position, normal, texture point');
});

// Writes one hand's model files into a pretend SteamVR folder.
function writeModel(root, hand) {
  const dir = path.join(root, 'drivers', 'frame_controller', 'resources', 'rendermodels', 'frame_controller_' + hand);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, `frame_controller_${hand}.obj`), OBJ);
  fs.writeFileSync(path.join(dir, `frame_controller_${hand}_color.png`), 'png');
  fs.writeFileSync(path.join(dir, `frame_controller_${hand}.json`), JSON.stringify({ components: {
    openxr_aim: { component_local: { origin: [1, 2, 3], rotate_xyz: [-40, 0, 0] } },
    button_a: { component_local: { origin: [0.004, 0.008, 0.046] } },
    body: { filename: 'body.obj' },   // no position: left out
  } }));
}

test('no model on this PC: null (simple shapes), and tried again later instead of remembering the failure', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'fc-models-'));
  assert.equal(controllerModel('right', root), null, 'SteamVR has no Steam Frame model here');
  writeModel(root, 'right');                                  // e.g. SteamVR finished updating
  assert.equal(controllerModel('right', root).count, 6, 'found on the next VR start');
  assert.equal(controllerModel('up', root), null, 'only left and right');
  fs.rmSync(root, { recursive: true, force: true });
});

test('load reads a hand from a SteamVR folder, and the aim point and button positions from its json', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'fc-models-'));
  writeModel(root, 'left');
  const m = load('left', root);
  assert.equal(m.count, 6);
  assert.equal(Buffer.from(m.verts, 'base64').length, 4 * 8 * 4, 'float32s');
  assert.deepEqual([...new Uint16Array(new Uint8Array(Buffer.from(m.idx, 'base64')).buffer)], [0, 1, 2, 0, 2, 3]);
  assert.ok(m.tex.startsWith('data:image/png;base64,'));
  assert.deepEqual(m.aim, { origin: [1, 2, 3], rotate: [-40, 0, 0] });
  assert.deepEqual(m.parts, { openxr_aim: [1, 2, 3], button_a: [0.004, 0.008, 0.046] }, 'where each button sits, for its label');
  fs.rmSync(root, { recursive: true, force: true });
});
