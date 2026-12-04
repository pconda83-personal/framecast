// page/formats.js: the video formats (MODES) and working out which one a video is.
// One part of the page script: page/index.js joins the parts, in order, into one function.
  // ---------- modes ----------
  const MODES = [
    { id: 'flat',    label: 'Flat screen (2D)',         short: 'Flat 2D',      kind: 'screen', stereo: null },
    { id: 'sbs3d',   label: '3D screen, side by side',  short: '3D SBS',       kind: 'screen', stereo: 'sbs' },
    { id: 'tb3d',    label: '3D screen, top/bottom',    short: '3D TB',        kind: 'screen', stereo: 'tb' },
    { id: '180sbs',  label: '180° 3D, side by side',    short: '180° 3D',      kind: 'sphere', fov: 180, stereo: 'sbs' },
    { id: '180mono', label: '180° 2D',                  short: '180° 2D',      kind: 'sphere', fov: 180, stereo: null },
    { id: '360mono', label: '360° 2D',                  short: '360° 2D',      kind: 'sphere', fov: 360, stereo: null },
    { id: '360tb',   label: '360° 3D, top/bottom',      short: '360° 3D TB',   kind: 'sphere', fov: 360, stereo: 'tb' },
    { id: '360sbs',  label: '360° 3D, side by side',    short: '360° 3D SBS',  kind: 'sphere', fov: 360, stereo: 'sbs' },
  ];
  const modeById = id => MODES.find(m => m.id === id) || MODES[0];

  // ---------- working out the format ----------
  // 1) A format picked in the extension's card, or one you picked for this page before, wins.
  // 2) The picture itself: a 3D video has two nearly identical halves (left/right or top/bottom),
  //    and a 360° picture's left and right edges join up.
  // 3) Words in the title/address (360, 180, SBS, TB, VR...) and the picture's shape.
  const pageKey = () => 'xrvpMode:' + location.origin + location.pathname + location.search;
  const rememberMode = id => { try { localStorage.setItem(pageKey(), id); localStorage.setItem('xrvpModeSite', id); } catch {} };
  // window.__xrvpWantMode: a format picked in the extension's card for this video (app/browser.js).
  // It is kept for next time, like a format picked in the player.
  const rememberedMode = () => {
    if (window.__xrvpWantMode) { rememberMode(window.__xrvpWantMode); return window.__xrvpWantMode; }
    try { return localStorage.getItem(pageKey()); } catch { return null; }
  };
  const siteMode = () => { try { return localStorage.getItem('xrvpModeSite'); } catch { return null; } };

  const looks = new WeakMap();    // video -> { sbs: [], tb: [], wrapMono: [], wrapSbs: [], wrapTb: [], lastAt, lastT }
  // A video file from another site can't be copied into VR until it's loaded in "readable" (CORS)
  // mode; the app then adds the permission header (launcher.js allowVideoReading). This reloads it
  // that way at the same point. If that fails, it goes back to how it was. Resolves true / false.
  function makeReadable(video) {
    if (video.__xrvpReadable) return video.__xrvpReadable;
    const src = video.currentSrc || video.src;
    if (!/^https?:/i.test(src) || video.crossOrigin) return Promise.resolve(false);
    const t = video.currentTime, playing = !video.paused, hadSrcAttr = !!video.getAttribute('src');
    const reload = () => { if (hadSrcAttr) video.src = src; else video.load(); };
    vlog('reloading the video so VR may read its picture');
    video.__xrvpReadable = new Promise(resolve => {
      const finish = ok => {
        video.removeEventListener('loadeddata', onOk); video.removeEventListener('error', onErr);
        const resume = () => { try { video.currentTime = t; } catch {} if (playing) video.play().catch(() => {}); };
        if (ok) { resume(); looks.delete(video); }   // format detection can look at the picture now
        else {   // put it back as it was
          video.removeAttribute('crossorigin');
          video.addEventListener('loadedmetadata', resume, { once: true });
          reload();
        }
        vlog(ok ? 'video is readable now' : 'this site does not allow its video to be read');
        resolve(ok);
      };
      const onOk = () => finish(true), onErr = () => finish(false);
      video.addEventListener('loadeddata', onOk); video.addEventListener('error', onErr);
      video.crossOrigin = 'use-credentials';
      reload();
    });
    return video.__xrvpReadable;
  }

  let sampleCanvas = null;
  function grabFrame(video) {
    const ar = video.videoWidth / video.videoHeight;
    const w = 192, h = Math.max(24, Math.min(192, Math.round(w / ar))) & ~1;
    sampleCanvas = sampleCanvas || document.createElement('canvas');
    sampleCanvas.width = w; sampleCanvas.height = h;
    const g = sampleCanvas.getContext('2d', { willReadFrequently: true });
    g.drawImage(video, 0, 0, w, h);
    const d = g.getImageData(0, 0, w, h).data;      // throws if the site forbids reading the picture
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
  const best = vals => { const v = vals.filter(x => x !== null); return v.length ? Math.max(...v) : null; };
  // Do the left and right edges of this area join up (a 360° picture)?
  function wraps(f, x0, y0, w, h) {
    const edge = alike(f, x0, y0, x0 + w - 2, y0, 2, h);
    const ctrl = alike(f, x0, y0, x0 + Math.round(w / 3), y0, 2, h);
    if (edge === null) return null;
    return edge > 0.8 && edge - (ctrl ?? 0) > 0.15 ? 1 : 0;
  }
  function analyzeFrame(video) {
    const f = grabFrame(video), { w, h } = f, hw = w >> 1, hh = h >> 1, m = 6;
    const sbs = [], tb = [];
    for (let s = -m; s <= m; s++) sbs.push(alike(f, m, 0, hw + m + s, 0, hw - 2 * m, h));       // 3D eyes are slightly shifted
    for (let s = -m; s <= m; s += 2) for (let u = -2; u <= 2; u++) tb.push(alike(f, m, 2, m + s, hh + 2 + u, w - 2 * m, hh - 4));
    return { sbs: best(sbs), tb: best(tb), wrapMono: wraps(f, 0, 0, w, h), wrapSbs: wraps(f, 0, 0, hw, h), wrapTb: wraps(f, 0, 0, w, hh) };
  }
  // Look at a few different moments of the video (one frame can be a black or plain title card).
  function sampleLooks(video) {
    if (!video || video.readyState < 2 || video.seeking || !video.videoWidth) return;
    let L = looks.get(video);
    if (!L) looks.set(video, L = { sbs: [], tb: [], wrapMono: [], wrapSbs: [], wrapTb: [], lastAt: 0, lastT: -1, tries: 0, blocked: false });
    if (L.blocked || L.tries >= 8 || performance.now() - L.lastAt < 1500 || video.currentTime === L.lastT) return;
    L.lastAt = performance.now(); L.lastT = video.currentTime; L.tries++;
    try {
      const a = analyzeFrame(video);
      for (const k of ['sbs', 'tb', 'wrapMono', 'wrapSbs', 'wrapTb']) if (a[k] !== null) L[k].push(a[k]);
    } catch { L.blocked = true; }
  }
  const avg = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : null;
  function pictureLayout(video) {
    const L = looks.get(video);
    if (!L || (!L.sbs.length && !L.tb.length)) return { layout: null };
    const sbs = avg(L.sbs), tb = avg(L.tb), n = Math.max(L.sbs.length, L.tb.length);
    let layout = null;
    if (sbs !== null && sbs > 0.8 && (tb === null || sbs >= tb)) layout = 'sbs';
    else if (tb !== null && tb > 0.8) layout = 'tb';
    else if ((sbs === null || sbs < 0.6) && (tb === null || tb < 0.6)) layout = 'mono';
    const wr = k => L[k].length ? avg(L[k]) > 0.5 : false;
    return { layout, sure: n >= 2, sbs, tb, wrap: { mono: wr('wrapMono'), sbs: wr('wrapSbs'), tb: wr('wrapTb') } };
  }
  const near = (x, a, tol = 0.1) => Math.abs(x - a) <= tol;

  function guessMode(video) {
    const mem = rememberedMode();
    if (mem && MODES.some(m => m.id === mem)) return mem;
    let src = '';
    try { src = decodeURIComponent(video.currentSrc || video.src || ''); } catch { src = video.currentSrc || ''; }
    const text = ((video.dataset.title || '') + ' ' + src + ' ' + document.title).toLowerCase();
    const tbT  = /(_|-|\b)(tb|ou|3dv)(_|-|\b)|top.?bottom|over.?under/.test(text);
    const sbsT = /(_|-|\b)(sbs|lr|3dh)(_|-|\b)|side.?by.?side/.test(text);
    const t360 = /(^|[^0-9])360([^0-9p]|$)/.test(text);
    const t180 = /(^|[^0-9])180([^0-9p]|$)|vr180/.test(text);
    const vrish = /vr\b|\bvr|oculus|3d|stereo/.test(text);   // also matches site names ending in 'vr'
    const ar = video.videoWidth && video.videoHeight ? video.videoWidth / video.videoHeight : 0;
    const P = pictureLayout(video);
    const layout = P.layout || (tbT ? 'tb' : sbsT ? 'sbs' : null);

    if (layout === 'sbs') {
      if (P.wrap && P.wrap.sbs || (t360 && !t180)) return '360sbs';
      if (near(ar, 2, 0.15) || t180 || vrish) return '180sbs';   // each eye square: a VR180 video
      return 'sbs3d';                                              // a 3D movie
    }
    if (layout === 'tb') {
      if (P.wrap && P.wrap.tb || t360 || near(ar, 1, 0.1)) return '360tb';
      return 'tb3d';
    }
    if (layout === 'mono') {
      if (P.wrap && P.wrap.mono && near(ar, 2, 0.1) || (t360 && near(ar, 2, 0.15))) return '360mono';
      if (t180 && near(ar, 1, 0.15)) return '180mono';
      return 'flat';
    }
    // Picture not readable yet: words and shape only.
    if (t360) return '360mono';
    if (t180) return '180sbs';
    if (vrish && near(ar, 2, 0.2)) return '180sbs';   // e.g. 5400x2700 VR video
    const site = siteMode();
    if (site && MODES.some(m => m.id === site)) return site;
    return 'flat';
  }
  // The order the in-VR Format button goes through: best guess, then the formats most like it.
  function formatOrder(video, current) {
    const g = guessMode(video), P = pictureLayout(video);
    const lay = P.layout === 'sbs' ? 'sbs' : P.layout === 'tb' ? 'tb' : P.layout === 'mono' ? null : undefined;
    const ids = [current, g];
    if (lay !== undefined) MODES.forEach(m => { if (m.stereo === lay) ids.push(m.id); });
    ['180sbs', 'sbs3d', 'flat', '360mono', '360tb', '360sbs', 'tb3d', '180mono'].forEach(id => ids.push(id));
    return [...new Set(ids.filter(Boolean))];
  }

