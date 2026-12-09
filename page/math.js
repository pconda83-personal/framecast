// page/math.js: small 3D math helpers and panel hit-testing.
// One part of the page script: page/index.js joins the parts, in order, into one function.
  // ---------- small math helpers (column-major 4x4) ----------
  const mul = (a, b) => {
    const o = new Float32Array(16);
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
      let s = 0;
      for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k];
      o[c * 4 + r] = s;
    }
    return o;
  };
  const trs = (tx, ty, tz, sx = 1, sy = 1, sz = 1) =>
    new Float32Array([sx, 0, 0, 0, 0, sy, 0, 0, 0, 0, sz, 0, tx, ty, tz, 1]);
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const add = (a, b, s = 1) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
  // A flat panel: centre c, unit right r, unit up u, normal n (toward viewer), size w x h metres.
  const panelMatrix = (p, w = p.w, h = p.h, off = [0, 0, 0]) => {
    const c = add(add(add(p.c, p.r, off[0]), p.u, off[1]), p.n, off[2]);
    return new Float32Array([p.r[0] * w, p.r[1] * w, p.r[2] * w, 0, p.u[0] * h, p.u[1] * h, p.u[2] * h, 0,
      p.n[0], p.n[1], p.n[2], 0, c[0], c[1], c[2], 1]);
  };
  // A panel's place in front of your head, dist metres ahead and down metres below your eyes. Upright
  // (level, facing you) unless lying: then square to your head however it's tipped (Lying down).
  function inFront(head, dist, down, lying) {
    const m = head.matrix, p = [m[12], m[13], m[14]];
    if (lying) {
      const f = [-m[8], -m[9], -m[10]], u = [m[4], m[5], m[6]];
      return { c: add(add(p, f, dist), u, -down), r: [m[0], m[1], m[2]], u, n: [-f[0], -f[1], -f[2]] };
    }
    let fx = -m[8], fz = -m[10]; const fl = Math.hypot(fx, fz) || 1; fx /= fl; fz /= fl;
    return { c: [p[0] + fx * dist, p[1] - down, p[2] + fz * dist], r: [-fz, 0, fx], u: [0, 1, 0], n: [-fx, 0, -fz] };
  }
  // Lying down: the picture is placed from your head (view.anchor, its pose when placed) instead of
  // level in front. m: the picture's own turn and tilt; head: [x, y, z] for 180/360 (kept centred on you).
  function anchored(view, m, head) {
    const a = view.anchor;
    if (!a) return head ? mul(trs(head[0], head[1], head[2]), m) : m;
    const turn = new Float32Array(a); turn[12] = turn[13] = turn[14] = 0;   // the head's rotation alone
    return head ? mul(trs(head[0], head[1], head[2]), mul(turn, m)) : mul(a, m);
  }
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  // A thin strip from o along the unit direction d, len metres long and width wide, turned to face the
  // viewer at head (a pointer beam). Its bottom edge is at o, its top edge at the far end.
  const beamMatrix = ({ o, d, len }, head, width = 0.006) => {
    const c = add(o, d, len / 2);
    let x = cross(d, [head[0] - c[0], head[1] - c[1], head[2] - c[2]]);
    const n = Math.hypot(x[0], x[1], x[2]) || 1;
    x = x.map(v => v / n);
    const z = cross(x, d);
    return new Float32Array([x[0] * width, x[1] * width, x[2] * width, 0, d[0] * len, d[1] * len, d[2] * len, 0,
      z[0], z[1], z[2], 0, c[0], c[1], c[2], 1]);
  };
  // Where a ray hits a panel, as (u, v) in 0..1 and its distance t, or null.
  function hitPanel(p, origin, dir) {
    const dn = dot(dir, p.n);
    if (dn > -1e-4) return null;
    const d = add(origin, p.c, -1);
    const t = -dot(d, p.n) / dn;
    if (t <= 0) return null;
    const hit = add(d, dir, t);
    const u = dot(hit, p.r) / p.w + 0.5, v = dot(hit, p.u) / p.h + 0.5;
    return u >= 0 && u <= 1 && v >= 0 && v <= 1 ? { u, v, t } : null;
  }

