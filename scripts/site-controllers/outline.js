// Traces each Steam Frame controller's outline seen from above (x across, z along), in mm, from the
// shape SteamVR installs. Only the outline is kept; the drawing itself is ours. Writes outline.json.
const X = require('path').join(__dirname, '..', '..');
const { load } = require(X + '/app/controller-models');
const fs = require('fs');
const G = 0.4;   // grid, mm

function outline(hand) {
  const m = load(hand);
  const v = new Float32Array(Buffer.from(m.verts, 'base64').buffer.slice(0));
  const idx = new Uint16Array(Buffer.from(m.idx, 'base64').buffer.slice(0));
  const px = i => v[i * 8] * 1000, pz = i => v[i * 8 + 2] * 1000;
  let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
  for (let i = 0; i < v.length / 8; i++) { x0 = Math.min(x0, px(i)); x1 = Math.max(x1, px(i)); z0 = Math.min(z0, pz(i)); z1 = Math.max(z1, pz(i)); }
  x0 -= 2; z0 -= 2;
  const W = Math.ceil((x1 - x0) / G) + 4, H = Math.ceil((z1 - z0) / G) + 4;
  const grid = new Uint8Array(W * H);
  // Fill every triangle.
  for (let t = 0; t < idx.length; t += 3) {
    const p = [0, 1, 2].map(k => [(px(idx[t + k]) - x0) / G, (pz(idx[t + k]) - z0) / G]);
    const minx = Math.floor(Math.min(...p.map(q => q[0]))), maxx = Math.ceil(Math.max(...p.map(q => q[0])));
    const miny = Math.floor(Math.min(...p.map(q => q[1]))), maxy = Math.ceil(Math.max(...p.map(q => q[1])));
    const e = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    const area = e(p[0], p[1], p[2]);
    if (Math.abs(area) < 1e-9) continue;
    for (let y = miny; y <= maxy; y++) for (let x = minx; x <= maxx; x++) {
      const c = [x + 0.5, y + 0.5];
      const w0 = e(p[1], p[2], c) / area, w1 = e(p[2], p[0], c) / area, w2 = e(p[0], p[1], c) / area;
      if (w0 >= -0.02 && w1 >= -0.02 && w2 >= -0.02) grid[y * W + x] = 1;
    }
  }
  // Walk the outer edge (Moore neighbour tracing) from the first filled cell.
  let start = grid.indexOf(1);
  const pts = [];
  const dirs = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];
  const at = (x, y) => x >= 0 && y >= 0 && x < W && y < H && grid[y * W + x];
  let cx = start % W, cy = Math.floor(start / W), d = 6;
  do {
    pts.push([cx, cy]);
    let found = false;
    for (let k = 0; k < 8; k++) {
      const nd = (d + 6 + k) % 8, nx = cx + dirs[nd][0], ny = cy + dirs[nd][1];
      if (at(nx, ny)) { cx = nx; cy = ny; d = nd; found = true; break; }
    }
    if (!found || pts.length > 200000) break;
  } while (!(cx === start % W && cy === Math.floor(start / W)));
  // Simplify (Douglas-Peucker, 0.3 mm) and return mm.
  const mm = pts.map(([x, y]) => [x * G + x0 + G / 2, y * G + z0 + G / 2]);
  const dp = (a, eps) => {
    if (a.length < 3) return a;
    const [s, f] = [a[0], a[a.length - 1]];
    let best = 0, bi = 0;
    for (let i = 1; i < a.length - 1; i++) {
      const dd = Math.abs((f[0] - s[0]) * (s[1] - a[i][1]) - (s[0] - a[i][0]) * (f[1] - s[1])) / (Math.hypot(f[0] - s[0], f[1] - s[1]) || 1);
      if (dd > best) { best = dd; bi = i; }
    }
    return best > eps ? [...dp(a.slice(0, bi + 1), eps).slice(0, -1), ...dp(a.slice(bi), eps)] : [s, f];
  };
  const half = Math.floor(mm.length / 2);
  return [...dp(mm.slice(0, half + 1), 0.3).slice(0, -1), ...dp(mm.slice(half), 0.3)].map(([x, z]) => [+x.toFixed(1), +z.toFixed(1)]);
}
const out = { left: outline('left'), right: outline('right') };
fs.writeFileSync(__dirname + '/outline.json', JSON.stringify(out));
console.log(out.left.length, out.right.length, JSON.stringify(out.right.slice(0, 6)));
