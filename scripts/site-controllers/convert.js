// scripts/site-controllers/convert.js: turns Valve's Steam Frame controller CAD (STEP files) into the
// meshes render.js draws. Reads valve/Valve_Steam_Frame_Controller_{L,R}_*.stp, writes valve/controller_{L,R}.json
// ({ lo, hi, meshes: [{ name, pos, idx }] }, in mm). Needs: npm i --no-save occt-import-js
const fs = require('fs');
const path = require('path');
const occt = require('occt-import-js');

const VALVE = path.join(__dirname, 'valve');

(async () => {
  const lib = await occt();
  for (const hand of ['L', 'R']) {
    const file = fs
      .readdirSync(VALVE)
      .find(f => new RegExp(`^Valve_Steam_Frame_Controller_${hand}_.*\\.stp$`, 'i').test(f));
    if (!file) throw new Error(`no Valve_Steam_Frame_Controller_${hand}_*.stp in ${VALVE}`);
    // A fine mesh: about 85,000 triangles a controller.
    const r = lib.ReadStepFile(new Uint8Array(fs.readFileSync(path.join(VALVE, file))), {
      linearUnit: 'millimeter',
      linearDeflectionType: 'bounding_box_ratio',
      linearDeflection: 0.0006,
      angularDeflection: 0.25,
    });
    if (!r.success) throw new Error('could not read ' + file);
    const meshes = r.meshes.map(m => ({
      name: m.name,
      pos: Array.from(m.attributes.position.array, v => +v.toFixed(3)),
      idx: Array.from(m.index.array),
    }));
    const lo = [1e9, 1e9, 1e9],
      hi = [-1e9, -1e9, -1e9];
    for (const m of meshes)
      for (let i = 0; i < m.pos.length; i += 3)
        for (let k = 0; k < 3; k++) {
          lo[k] = Math.min(lo[k], m.pos[i + k]);
          hi[k] = Math.max(hi[k], m.pos[i + k]);
        }
    fs.writeFileSync(path.join(VALVE, `controller_${hand}.json`), JSON.stringify({ lo, hi, meshes }));
    console.log(
      file,
      '->',
      `controller_${hand}.json`,
      meshes.reduce((s, m) => s + m.idx.length / 3, 0),
      'triangles',
    );
  }
})().catch(e => {
  console.error(e);
  process.exit(1);
});
