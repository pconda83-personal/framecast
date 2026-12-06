// page/look.js: the video formats, and working out a video's format from its picture and words.
// The one place formats are defined. The page script includes it (page/index.js): the player, its
// menus, the Starting VR cover. (It was shared with the extension's card until the extension became
// a plain "open in Framecast" button, 2026-12-06.)
// Only var and plain functions, so it can be put into a page more than once.
/* exported FORMATS, formatPicture, lookAtFrame, layoutFrom, modeFrom */

// The formats: id (sent between the extension and the app), names, and shape in VR.
//   kind: a flat 'screen' or a 'sphere' (fov 180°/360°)   stereo: null, or the two eyes 'sbs' / 'tb'
var FORMATS = [
  { id: 'flat',    label: 'Flat screen (2D)',         short: 'Flat 2D',      kind: 'screen', stereo: null },
  { id: 'sbs3d',   label: '3D screen, side by side',  short: '3D SBS',       kind: 'screen', stereo: 'sbs' },
  { id: 'tb3d',    label: '3D screen, top/bottom',    short: '3D TB',        kind: 'screen', stereo: 'tb' },
  { id: '180sbs',  label: '180° 3D, side by side',    short: '180° 3D',      kind: 'sphere', fov: 180, stereo: 'sbs' },
  { id: '180mono', label: '180° 2D',                  short: '180° 2D',      kind: 'sphere', fov: 180, stereo: null },
  { id: '360mono', label: '360° 2D',                  short: '360° 2D',      kind: 'sphere', fov: 360, stereo: null },
  { id: '360tb',   label: '360° 3D, top/bottom',      short: '360° 3D TB',   kind: 'sphere', fov: 360, stereo: 'tb' },
  { id: '360sbs',  label: '360° 3D, side by side',    short: '360° 3D SBS',  kind: 'sphere', fov: 360, stereo: 'sbs' },
];

// A small picture of a format, as SVG text: the frame (round for 180°/360°, with the number),
// split for the two eyes. An unknown id (like 'auto') is a plain frame.
function formatPicture(id, width) {
  const f = FORMATS.find(x => x.id === id) || {};
  const deg = f.kind === 'sphere' ? f.fov : '', line = 'stroke="currentColor" stroke-width="1.6" stroke-dasharray="2 2"';
  return `<svg width="${width}" height="${Math.round(width * 0.6)}" viewBox="0 0 44 26" style="flex:none">
    <rect x="1" y="1" width="42" height="24" rx="${deg ? 12 : 3}" fill="rgba(255,255,255,.12)" stroke="currentColor" stroke-width="1.6"/>
    ${f.stereo === 'sbs' ? `<path d="M22 1v24" ${line}/>` : ''}${f.stereo === 'tb' ? `<path d="M1 13h42" ${line}/>` : ''}
    ${deg ? `<text x="22" y="${f.stereo === 'tb' ? 10 : 17}" text-anchor="middle" font-size="8" font-weight="700" fill="currentColor">${deg}</text>` : ''}</svg>`;
}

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

// The format (an id from FORMATS), from:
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
