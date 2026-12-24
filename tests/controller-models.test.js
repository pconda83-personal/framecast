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
  fs.writeFileSync(
    path.join(dir, `frame_controller_${hand}.json`),
    JSON.stringify({
      components: {
        openxr_aim: { component_local: { origin: [1, 2, 3], rotate_xyz: [-40, 0, 0] } },
        button_a: { component_local: { origin: [0.004, 0.008, 0.046] } },
        body: { filename: 'body.obj' }, // no position: left out
      },
    }),
  );
}

test("no model in SteamVR: the one made from Valve's CAD, and SteamVR is asked again next time", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'fc-models-'));
  assert.match(controllerModel('right', root).about, /Valve.*CC BY-NC-SA 4\.0/, 'the model that comes with Framecast');
  writeModel(root, 'right'); // e.g. SteamVR finished updating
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
  assert.deepEqual(
    m.parts,
    { openxr_aim: [1, 2, 3], button_a: [0.004, 0.008, 0.046] },
    'where each button sits, for its label',
  );
  fs.rmSync(root, { recursive: true, force: true });
});

// The models made from Valve's CAD (scripts/site-controllers/make-app-models.js), shared by both apps.
const { CONTROLS } = new Function(
  fs.readFileSync(path.join(__dirname, '..', 'page', 'controls.js'), 'utf8') + '\nreturn { CONTROLS };',
)();
for (const hand of ['left', 'right'])
  test(`the ${hand} controller from Valve's CAD: whole, life-size, and with a place for every label`, () => {
    const m = JSON.parse(
      fs.readFileSync(path.join(__dirname, '..', 'extension', 'controllers', hand + '.json'), 'utf8'),
    );
    const floats = Buffer.from(m.verts, 'base64'),
      v = new Float32Array(new Uint8Array(floats).buffer),
      idx = new Uint16Array(new Uint8Array(Buffer.from(m.idx, 'base64')).buffer);
    assert.equal(idx.length, m.count);
    assert.ok(m.count / 3 > 8000 && m.count / 3 < 20000, 'detailed, but quick to draw');
    assert.ok(Math.max(...idx) < v.length / 8, 'every triangle has its corners');
    const size = [0, 1, 2].map(k => {
      let lo = 9,
        hi = -9;
      for (let i = k; i < v.length; i += 8) {
        lo = Math.min(lo, v[i]);
        hi = Math.max(hi, v[i]);
      }
      return hi - lo;
    });
    [0.0716, 0.0694, 0.139].forEach((want, k) =>
      assert.ok(Math.abs(size[k] - want) < 0.003, "as big as SteamVR's model (metres): " + size),
    );
    for (const { part } of CONTROLS[hand]) {
      const [x, y, z] = m.parts[part];
      let near = 9;
      for (let i = 0; i < v.length; i += 8) near = Math.min(near, Math.hypot(v[i] - x, v[i + 1] - y, v[i + 2] - z));
      assert.ok(near < 0.012, `${part}: its label points at the controller (${Math.round(near * 1000)} mm away)`);
    }
  });

test("Valve's controller files carry Valve's own licence, and the README says so", () => {
  const read = (...p) => fs.readFileSync(path.join(__dirname, '..', ...p), 'utf8');
  for (const words of ['Valve Corporation', 'NonCommercial-ShareAlike 4.0', 'What we changed', 'not affiliated'])
    assert.ok(read('extension', 'controllers', 'LICENSE.txt').includes(words), words);
  assert.match(read('README.md'), /extension\/controllers\/LICENSE\.txt/);
});
