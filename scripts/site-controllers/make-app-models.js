// scripts/site-controllers/make-app-models.js: makes the controller models both apps carry
// (extension/controllers/left.json and right.json) from Valve's own Steam Frame controller CAD.
// They are used where SteamVR's own model can't be read: always in Framecast Go, and on a PC without it.
// The models are Valve's work under CC BY-NC-SA 4.0, not our MIT licence: see extension/controllers/LICENSE.txt.
//
// Needs valve/controller_{L,R}.json (convert.js), then:
//   npm i --no-save meshoptimizer && node scripts/site-controllers/make-app-models.js
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const OUT = path.join(__dirname, '..', '..', 'extension', 'controllers');
const TRIANGLES = 14000; // of about 85,000: enough to look right at arm's length
const CREASE = Math.cos((35 * Math.PI) / 180); // edges sharper than this stay sharp

// CAD (mm: x across, y along with the head up, z out of the face) and the place SteamVR gives the controller
// (metres) differ by a turn and a shift: cad = turn × steamvr + shift. Found by fitting the CAD to SteamVR's own
// model: half a millimetre apart on average. aim and parts are SteamVR's numbers for where the pointing pose and each
// button sit, so the beam and the labels are in the same place with either model.
const HANDS = {
  left: {
    cad: 'L',
    turn: [
      [0.98096, -0.07705, 0.17828],
      [0.09999, -0.58655, -0.80372],
      [0.16649, 0.80624, -0.56767],
    ],
    shift: [-18.65, 30.191, 21.443],
    aim: { origin: [0.012694, -0.02522, 0.020687], rotate: [-40, 0, 0] },
    parts: {
      thumbstick: [0.024709, 0.009419, 0.046381],
      dpad: [-0.003074, 0.002091, 0.039522],
      button_grip: [0.019701, -0.007341, 0.085983],
      trigger: [0.005987, -0.046922, 0.050916],
      bumper: [0.008433, -0.033635, 0.037223],
    },
    light: [{ at: [-14.8, -3.1], arm: [4.4, 12.5] }],
    stick: [13.1, -10.1],
  },
  right: {
    cad: 'R',
    turn: [
      [0.98175, 0.07327, -0.17547],
      [-0.10006, -0.58564, -0.80437],
      [-0.1617, 0.80725, -0.56762],
    ],
    shift: [18.456, 30.253, 21.545],
    aim: { origin: [-0.012694, -0.02522, 0.020687], rotate: [-40, 0, 0] },
    parts: {
      thumbstick: [-0.024709, 0.009419, 0.046381],
      button_a: [0.003989, 0.008, 0.046128],
      button_b: [0.011838, 0.003156, 0.037679],
      button_x: [-0.005571, 0.002305, 0.040486],
      button_y: [0.002194, -0.002416, 0.031936],
      button_grip: [-0.019701, -0.007341, 0.085983],
      trigger: [-0.005987, -0.046922, 0.050916],
      bumper: [-0.008433, -0.033635, 0.037223],
    },
    light: [
      [15, 5.8],
      [6.1, -3.1],
      [23.9, -3.1],
      [15, -12],
    ].map(at => ({ at, r: 4.6 })),
    stick: [-13.1, -10.1],
  },
};
const COLOURS = [
  [44, 47, 55],
  [150, 158, 176],
  [24, 26, 31],
]; // body, buttons, stick: the CAD has no colours

const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = a => {
  const l = Math.hypot(...a) || 1;
  return a.map(v => v / l);
};

// A PNG with one pixel a colour.
function palette() {
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data]),
      out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE(zlib.crc32(body), body.length + 4);
    return out;
  };
  const head = Buffer.from([0, 0, 0, 4, 0, 0, 0, 1, 8, 2, 0, 0, 0]);
  const row = Buffer.from([0, ...COLOURS.flat(), ...COLOURS[0]]);
  return (
    'data:image/png;base64,' +
    Buffer.concat([
      Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
      chunk('IHDR', head),
      chunk('IDAT', zlib.deflateSync(row)),
      chunk('IEND', Buffer.alloc(0)),
    ]).toString('base64')
  );
}

function colourOf(hand, [x, y, z], up) {
  if (z < -4) return 0; // the front and the handle
  if (Math.hypot(x - hand.stick[0], y - hand.stick[1]) < 9.5 && z > 1) return 2;
  if (up < 0.3) return 0;
  return hand.light.some(b => {
    const dx = Math.abs(x - b.at[0]),
      dy = Math.abs(y - b.at[1]);
    return b.r ? Math.hypot(dx, dy) < b.r : (dx < b.arm[0] && dy < b.arm[1]) || (dy < b.arm[0] && dx < b.arm[1]);
  })
    ? 1
    : 0;
}

async function main() {
  const { MeshoptSimplifier } = await import('meshoptimizer');
  await MeshoptSimplifier.ready;
  for (const [name, hand] of Object.entries(HANDS)) {
    const { meshes } = JSON.parse(
      fs.readFileSync(path.join(__dirname, 'valve', `controller_${hand.cad}.json`), 'utf8'),
    );
    // Join corners in the same place, so the shape can be simplified without holes.
    const points = [],
      seen = new Map(),
      index = [];
    for (const m of meshes)
      for (const i of m.idx) {
        const p = m.pos.slice(i * 3, i * 3 + 3),
          k = p.map(v => Math.round(v * 100)).join();
        if (!seen.has(k)) {
          seen.set(k, points.length);
          points.push(p);
        }
        index.push(seen.get(k));
      }
    const [small] = MeshoptSimplifier.simplify(
      new Uint32Array(index),
      new Float32Array(points.flat()),
      3,
      TRIANGLES * 3,
      0.02,
    );
    const faces = [];
    for (let i = 0; i < small.length; i += 3) {
      const c = [small[i], small[i + 1], small[i + 2]],
        [a, b, d] = c.map(j => points[j]),
        n = cross(sub(b, a), sub(d, a));
      if (Math.hypot(...n) < 1e-9) continue;
      faces.push({
        c,
        n,
        u: unit(n),
        colour: colourOf(
          hand,
          [0, 1, 2].map(k => (a[k] + b[k] + d[k]) / 3),
          unit(n)[2],
        ),
      });
    }
    const around = points.map(() => []);
    for (const f of faces) for (const j of f.c) around[j].push(f);
    // steamvr = turnᵀ × (cad − shift), in metres
    const back = (v, s = [0, 0, 0], unitOf = 1) => {
      const p = sub(v, s);
      return [0, 1, 2].map(k => (hand.turn[0][k] * p[0] + hand.turn[1][k] * p[1] + hand.turn[2][k] * p[2]) / unitOf);
    };
    const verts = [],
      idx = [],
      made = new Map();
    for (const f of faces)
      for (const j of f.c) {
        const n = unit(
          around[j].filter(g => dot(g.u, f.u) > CREASE).reduce((s, g) => s.map((v, k) => v + g.n[k]), [0, 0, 0]),
        );
        const k = [j, f.colour, ...n.map(v => Math.round(v * 50))].join();
        if (!made.has(k)) {
          made.set(k, verts.length / 8);
          verts.push(...back(points[j], hand.shift, 1000), ...unit(back(n)), (f.colour + 0.5) / 4, 0.5);
        }
        idx.push(made.get(k));
      }
    if (verts.length / 8 > 65536) throw new Error('too many corners for 16-bit indexes');
    const file = path.join(OUT, name + '.json');
    fs.writeFileSync(
      file,
      JSON.stringify({
        about: 'Steam Frame controller by Valve Corporation, CC BY-NC-SA 4.0, simplified: see LICENSE.txt',
        verts: Buffer.from(new Float32Array(verts).buffer).toString('base64'),
        idx: Buffer.from(new Uint16Array(idx).buffer).toString('base64'),
        count: idx.length,
        tex: palette(),
        aim: hand.aim,
        parts: hand.parts,
      }) + '\n',
    );
    console.log(
      name,
      idx.length / 3,
      'triangles',
      verts.length / 8,
      'corners',
      Math.round(fs.statSync(file).size / 1024) + ' KB',
    );
  }
}
main().catch(e => {
  console.error(e);
  process.exit(1);
});
