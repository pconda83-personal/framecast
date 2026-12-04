// extension/look.js: working out a video's format from its picture and words. Shared:
//  - the app's page script includes it (page/index.js), with page/formats.js around it
//  - the extension puts it in the page (background.js), so its card shows the same format the app will use
// Only plain functions, so it can be put into a page more than once.
/* exported lookAtFrame, layoutFrom, modeFrom */

// The current frame, small and in grey. Throws if the site forbids reading the picture.
function grabFrame(video) {
  const ar = video.videoWidth / video.videoHeight;
  const w = 192, h = Math.max(24, Math.min(192, Math.round(w / ar))) & ~1;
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
  let sa = 0, sb = 0, saa = 0, sbb = 0, sab = 0;
  const n = w * h;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const a = f.lum[(ay + y) * f.w + ax + x], b = f.lum[(by + y) * f.w + bx + x];
    sa += a; sb += b; saa += a * a; sbb += b * b; sab += a * b;
  }
  const va = saa - sa * sa / n, vb = sbb - sb * sb / n;
  if (va < n * 36 || vb < n * 36) return null;
  return (sab - sa * sb / n) / Math.sqrt(va * vb);
}
function bestOf(vals) { const v = vals.filter(x => x !== null); return v.length ? Math.max(...v) : null; }

// Do the left and right edges of this area join up (a 360° picture)? 1 / 0, or null if too plain.
function wraps(f, x0, y0, w, h) {
  const edge = alike(f, x0, y0, x0 + w - 2, y0, 2, h);
  const ctrl = alike(f, x0, y0, x0 + Math.round(w / 3), y0, 2, h);
  if (edge === null) return null;
  return edge > 0.8 && edge - (ctrl ?? 0) > 0.15 ? 1 : 0;
}

// One frame: how alike its halves are (3D: two eyes, slightly shifted) and whether it wraps around.
function lookAtFrame(video) {
  const f = grabFrame(video), { w, h } = f, hw = w >> 1, hh = h >> 1, m = 6;
  const sbs = [], tb = [];
  for (let s = -m; s <= m; s++) sbs.push(alike(f, m, 0, hw + m + s, 0, hw - 2 * m, h));
  for (let s = -m; s <= m; s += 2) for (let u = -2; u <= 2; u++) tb.push(alike(f, m, 2, m + s, hh + 2 + u, w - 2 * m, hh - 4));
  return { sbs: bestOf(sbs), tb: bestOf(tb), wrapMono: wraps(f, 0, 0, w, h), wrapSbs: wraps(f, 0, 0, hw, h), wrapTb: wraps(f, 0, 0, w, hh) };
}

// The picture's layout from how alike its halves are (averaged over frames): 'sbs', 'tb', 'mono' or null.
function layoutFrom(sbs, tb) {
  if (sbs !== null && sbs > 0.8 && (tb === null || sbs >= tb)) return 'sbs';
  if (tb !== null && tb > 0.8) return 'tb';
  if ((sbs === null || sbs < 0.6) && (tb === null || tb < 0.6)) return 'mono';
  return null;
}

// The format (an id from page/formats.js MODES), from:
//   layout: 'sbs' | 'tb' | 'mono' | null (picture not readable)   wrap: { mono, sbs, tb } edges join up
//   ar: width / height   text: title and address
// null when there is nothing to go on (the app then tries the format last used on this site).
function modeFrom({ layout, wrap = {}, ar = 0, text = '' }) {
  text = text.toLowerCase();
  const near = (x, a, tol = 0.1) => Math.abs(x - a) <= tol;
  const tbT  = /(_|-|\b)(tb|ou|3dv)(_|-|\b)|top.?bottom|over.?under/.test(text);
  const sbsT = /(_|-|\b)(sbs|lr|3dh)(_|-|\b)|side.?by.?side/.test(text);
  const t360 = /(^|[^0-9])360([^0-9p]|$)/.test(text);
  const t180 = /(^|[^0-9])180([^0-9p]|$)|vr180/.test(text);
  const vrish = /vr\b|\bvr|oculus|3d|stereo/.test(text);   // also matches site names ending in 'vr'
  layout = layout || (tbT ? 'tb' : sbsT ? 'sbs' : null);

  if (layout === 'sbs') {
    if (wrap.sbs || (t360 && !t180)) return '360sbs';
    if (near(ar, 2, 0.15) || t180 || vrish) return '180sbs';   // each eye square: a VR180 video
    return 'sbs3d';                                              // a 3D movie
  }
  if (layout === 'tb') {
    if (wrap.tb || t360 || near(ar, 1, 0.1)) return '360tb';
    return 'tb3d';
  }
  if (layout === 'mono') {
    if (wrap.mono && near(ar, 2, 0.1) || (t360 && near(ar, 2, 0.15))) return '360mono';
    if (t180 && near(ar, 1, 0.15)) return '180mono';
    return 'flat';
  }
  // Picture not readable: words and shape only.
  if (t360) return '360mono';
  if (t180) return '180sbs';
  if (vrish && near(ar, 2, 0.2)) return '180sbs';   // e.g. 5400x2700 VR video
  return null;
}
