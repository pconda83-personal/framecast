// page/look.js: the video formats, and working out a video's format from its picture and words.
// The one place formats are defined. The page script includes it (page/index.js): the player, its
// menus, App home. (It was shared with the extension's card until the extension became
// a plain "open in Framecast" button, 2026-12-06.)
// Only var and plain functions, so it can be put into a page more than once.
/* exported FORMATS, lookAtFrame, layoutFrom, modeFrom */

// The formats: id (sent between the extension and the app), names, and shape in VR.
//   kind: a flat 'screen' or a 'sphere' (fov 180°/360°)   stereo: null, or the two eyes 'sbs' / 'tb'
var FORMATS = [
  { id: 'flat', label: 'Flat screen (2D)', short: 'Flat 2D', kind: 'screen', stereo: null },
  { id: 'sbs3d', label: '3D screen, side by side', short: '3D SBS', kind: 'screen', stereo: 'sbs' },
  { id: 'tb3d', label: '3D screen, top/bottom', short: '3D TB', kind: 'screen', stereo: 'tb' },
  { id: '180sbs', label: '180° 3D, side by side', short: '180° 3D', kind: 'sphere', fov: 180, stereo: 'sbs' },
  { id: '180mono', label: '180° 2D', short: '180° 2D', kind: 'sphere', fov: 180, stereo: null },
  { id: '360mono', label: '360° 2D', short: '360° 2D', kind: 'sphere', fov: 360, stereo: null },
  { id: '360tb', label: '360° 3D, top/bottom', short: '360° 3D TB', kind: 'sphere', fov: 360, stereo: 'tb' },
  { id: '360sbs', label: '360° 3D, side by side', short: '360° 3D SBS', kind: 'sphere', fov: 360, stereo: 'sbs' },
];

// The current frame, small and in grey. Throws if the site forbids reading the picture.
function grabFrame(video) {
  const ar = video.videoWidth / video.videoHeight;
  const w = 192,
    h = Math.max(24, Math.min(192, Math.round(w / ar))) & ~1;
  const canvas = Object.assign(document.createElement('canvas'), { width: w, height: h });
  const g = canvas.getContext('2d', { willReadFrequently: true });
  g.drawImage(video, 0, 0, w, h);
  const d = g.getImageData(0, 0, w, h).data;
  const lum = new Float32Array(w * h);
  for (let i = 0; i < lum.length; i++) lum[i] = 0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2];
  return { lum, w, h };
}

// How alike two areas of the frame are (1 = identical pattern); null if an area is too plain to tell.
function alike(f, ax, ay, bx, by, w, h) {
  let sa = 0,
    sb = 0,
    saa = 0,
    sbb = 0,
    sab = 0;
  const n = w * h;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const a = f.lum[(ay + y) * f.w + ax + x],
        b = f.lum[(by + y) * f.w + bx + x];
      sa += a;
      sb += b;
      saa += a * a;
      sbb += b * b;
      sab += a * b;
    }
  const va = saa - (sa * sa) / n,
    vb = sbb - (sb * sb) / n;
  if (va < n * 36 || vb < n * 36) return null;
  return (sab - (sa * sb) / n) / Math.sqrt(va * vb);
}
function bestOf(vals) {
  const v = vals.filter(x => x !== null);
  return v.length ? Math.max(...v) : null;
}

// Do the left and right edges of this area join up (a 360° picture)? 1 / 0, or null if too plain.
function wraps(f, x0, y0, w, h) {
  const edge = alike(f, x0, y0, x0 + w - 2, y0, 2, h);
  const ctrl = alike(f, x0, y0, x0 + Math.round(w / 3), y0, 2, h);
  if (edge === null) return null;
  return edge > 0.8 && edge - (ctrl ?? 0) > 0.15 ? 1 : 0;
}

// An area with its broad light and shade taken away, leaving the detail: two halves of one sky, or one seabed, look
// alike without being the same picture (a VR180 video of one eye was shown as 3D, 2026-12-25).
function detailOf(f, x0, y0, w, h, reach = 6) {
  const sums = new Float64Array((w + 1) * (h + 1)); // of everything above and to the left, so a box is 4 reads
  for (let y = 0; y < h; y++)
    for (let x = 0, row = 0; x < w; x++) {
      row += f.lum[(y0 + y) * f.w + x0 + x];
      sums[(y + 1) * (w + 1) + x + 1] = sums[y * (w + 1) + x + 1] + row;
    }
  const lum = new Float32Array(w * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const l = Math.max(0, x - reach),
        r = Math.min(w, x + reach + 1),
        t = Math.max(0, y - reach) * (w + 1),
        b = Math.min(h, y + reach + 1) * (w + 1);
      const mean = (sums[b + r] - sums[t + r] - sums[b + l] + sums[t + l]) / ((r - l) * ((b - t) / (w + 1)));
      lum[y * w + x] = f.lum[(y0 + y) * f.w + x0 + x] - mean;
    }
  return lum;
}
// How alike the detail of two halves is, moved a little against each other as two eyes' pictures are.
function sameDetail(f, bx, by, w, h) {
  const a = detailOf(f, 0, 0, w, h),
    b = detailOf(f, bx, by, w, h),
    m = 6;
  let best = 0;
  for (let up = -1; up <= 1; up++)
    for (let s = -m; s <= m; s++) {
      let ab = 0,
        aa = 0,
        bb = 0;
      for (let y = 1; y < h - 1; y++)
        for (let x = m; x < w - m; x++) {
          const p = a[y * w + x],
            q = b[(y + up) * w + x + s];
          ab += p * q;
          aa += p * p;
          bb += q * q;
        }
      if (aa && bb) best = Math.max(best, ab / Math.sqrt(aa * bb));
    }
  return best;
}
// Two pictures have a break where they meet; one picture runs on through its middle.
function runsThrough(f, sideBySide) {
  const { w, h } = f;
  const across = sideBySide ? alike(f, (w >> 1) - 1, 0, w >> 1, 0, 1, h) : alike(f, 0, (h >> 1) - 1, 0, h >> 1, w, 1);
  return across !== null && across > 0.97;
}
// Halves that look alike are two eyes' pictures only if their detail is too: 0.5 (not 3D) at most if it isn't.
function twoEyes(f, score, sideBySide) {
  if (score === null || score <= 0.5) return score;
  const { w, h } = f,
    hw = w >> 1,
    hh = h >> 1;
  const detail = sideBySide ? sameDetail(f, hw, 0, hw, h) : sameDetail(f, 0, hh, w, hh);
  return detail < (runsThrough(f, sideBySide) ? 0.8 : 0.35) ? 0.5 : score;
}

// One frame: how alike its halves are (3D: two eyes, slightly shifted) and whether it wraps around.
function lookAtFrame(video) {
  const f = grabFrame(video),
    { w, h } = f,
    hw = w >> 1,
    hh = h >> 1,
    m = 6;
  const sbs = [],
    tb = [];
  for (let s = -m; s <= m; s++) sbs.push(alike(f, m, 0, hw + m + s, 0, hw - 2 * m, h));
  for (let s = -m; s <= m; s += 2)
    for (let u = -2; u <= 2; u++) tb.push(alike(f, m, 2, m + s, hh + 2 + u, w - 2 * m, hh - 4));
  return {
    sbs: twoEyes(f, bestOf(sbs), true),
    tb: twoEyes(f, bestOf(tb), false),
    wrapMono: wraps(f, 0, 0, w, h),
    wrapSbs: wraps(f, 0, 0, hw, h),
    wrapTb: wraps(f, 0, 0, w, hh),
  };
}

// The picture's layout from how alike its halves are (averaged over frames): 'sbs', 'tb', 'mono' or null.
function layoutFrom(sbs, tb) {
  if (sbs !== null && sbs > 0.8 && (tb === null || sbs >= tb)) return 'sbs';
  if (tb !== null && tb > 0.8) return 'tb';
  if ((sbs === null || sbs < 0.6) && (tb === null || tb < 0.6)) return 'mono';
  return null;
}

// The format (an id from FORMATS), from:
//   layout: 'sbs' | 'tb' | 'mono' | null (picture not readable)   wrap: { mono, sbs, tb } edges join up
//   ar: width / height   text: title and address
// null when there is nothing to go on (the app then tries the format last used on this site).
function modeFrom({ layout, wrap = {}, ar = 0, text = '' }) {
  text = text.toLowerCase();
  const near = (x, a, tol = 0.1) => Math.abs(x - a) <= tol;
  const tbT = /(_|-|\b)(tb|ou|3dv)(_|-|\b)|top.?bottom|over.?under/.test(text);
  const sbsT = /(_|-|\b)(sbs|lr|3dh)(_|-|\b)|side.?by.?side/.test(text);
  const t360 = /(^|[^0-9])360([^0-9p]|$)/.test(text);
  const t180 = /(^|[^0-9])180([^0-9p]|$)|vr180/.test(text);
  const vr = /vr\b|\bvr|oculus/.test(text), // also matches site names ending in 'vr'
    vrish = vr || /3d|stereo/.test(text);
  layout = layout || (tbT ? 'tb' : sbsT ? 'sbs' : null);

  if (layout === 'sbs') {
    if (wrap.sbs || (t360 && !t180)) return '360sbs';
    if (near(ar, 2, 0.15) || t180 || vr) return '180sbs'; // each eye square: a VR180 video ("3D" alone: a movie too)
    return 'sbs3d'; // a 3D movie
  }
  if (layout === 'tb') {
    if (wrap.tb || t360 || near(ar, 1, 0.1)) return '360tb';
    return 'tb3d';
  }
  if (layout === 'mono') {
    if ((wrap.mono && near(ar, 2, 0.1)) || (t360 && near(ar, 2, 0.15))) return '360mono';
    if (t180 && near(ar, 1, 0.15)) return '180mono';
    return 'flat';
  }
  // Picture not readable: words and shape only.
  const wide = near(ar, 2, 0.2) || !ar; // the shape of a video around you ("Xbox 360 review" isn't one)
  if (t360 && (wide || vr)) return '360mono';
  if (t180 && (wide || vr)) return '180sbs';
  if (vrish && near(ar, 2, 0.2)) return '180sbs'; // e.g. 5400x2700 VR video
  return null;
}
