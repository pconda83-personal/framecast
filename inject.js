// XR Video Player overlay.
// Injected into every page the player's browser window opens. Adds a small
// "Play in VR" panel that takes the page's video and shows it in SteamVR
// through WebXR, as a big screen or as a 180/360 sphere. In VR, a menu you
// point at with a controller and click with the trigger controls playback.
(() => {
  if (window.top !== window) return;          // top frame only; it reaches into iframes itself
  if (window.__xrvp) return;
  window.__xrvp = {};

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
  // 1) A format you picked for this page before wins.
  // 2) The picture itself: a 3D video has two nearly identical halves (left/right or top/bottom),
  //    and a 360° picture's left and right edges join up.
  // 3) Words in the title/address (360, 180, SBS, TB, VR...) and the picture's shape.
  const pageKey = () => 'xrvpMode:' + location.origin + location.pathname + location.search;
  const rememberMode = id => { try { localStorage.setItem(pageKey(), id); localStorage.setItem('xrvpModeSite', id); } catch {} };
  const rememberedMode = () => { try { return localStorage.getItem(pageKey()); } catch { return null; } };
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

  // ---------- finding the video ----------
  // The video the user last started themselves (a play right after a click or key press).
  // Ads and preview loops start on their own, so this is the best sign of "the one I'm watching".
  let userPlayed = null, userPlayedAt = 0;
  const onPlay = e => {
    const ua = navigator.userActivation;
    if (e.target instanceof HTMLMediaElement && (!ua || ua.isActive)) { userPlayed = e.target; userPlayedAt = Date.now(); }
  };
  function collectVideos(doc, out, depth = 0) {
    if (!doc || depth > 4) return;
    if (!doc.__xrvpHooked) { doc.__xrvpHooked = true; doc.addEventListener('play', onPlay, true); }
    doc.querySelectorAll('video').forEach(v => out.push(v));
    doc.querySelectorAll('iframe, frame').forEach(f => {
      try { collectVideos(f.contentDocument, out, depth + 1); } catch { /* blocked frame */ }
    });
  }
  function listVideos() {
    const vids = [];
    collectVideos(document, vids);
    return vids.filter(v => v.isConnected && (v.readyState > 0 || v.currentSrc));
  }
  function onScreenArea(v) {
    const r = v.getBoundingClientRect();
    const w = Math.max(0, Math.min(r.right, innerWidth) - Math.max(r.left, 0));
    const h = Math.max(0, Math.min(r.bottom, innerHeight) - Math.max(r.top, 0));
    return w * h;
  }
  function score(v) {
    let s = 0;
    if (v === userPlayed) s += 100;                       // you pressed play on it
    if (!v.paused) s += 10;
    if (!v.muted && v.volume > 0) s += 6;                 // ads and previews are usually muted
    if (!v.loop) s += 4;                                  // preview clips loop
    if (isFinite(v.duration) && v.duration > 120) s += 6; // longer than 2 minutes: not an ad
    s += 8 * Math.min(1, onScreenArea(v) / (innerWidth * innerHeight));
    if (v.videoHeight >= 720) s += 2;
    return s;
  }
  // A VR / goggles button in the site's own video player (it starts the site's own VR mode).
  const VR_WORDS = /\b(vr|webxr|cardboard|immersive)\b|enter.?vr|vr.?mode|vrmode|vrbutton|vr.?button/i;
  function findSiteVRButton() {
    const docs = [document];
    document.querySelectorAll('iframe, frame').forEach(f => { try { if (f.contentDocument) docs.push(f.contentDocument); } catch {} });
    for (const doc of docs) {
      const cands = doc.querySelectorAll('button, [role="button"], a, [aria-label], [title], [class*="vr" i], [class*="cardboard" i]');
      for (const el of cands) {
        if (el.closest && el.closest('[data-xrvp]')) continue;
        const cls = typeof el.className === 'string' ? el.className : (el.className && el.className.baseVal) || '';
        const text = [el.getAttribute('aria-label'), el.getAttribute('title'), el.getAttribute('data-title'),
          el.getAttribute('data-tooltip'), cls, el.id].filter(Boolean).join(' ');
        if (!VR_WORDS.test(text)) continue;
        const r = el.getBoundingClientRect();
        if (r.width < 8 || r.height < 8 || r.width > 220 || r.height > 120) continue;   // must be a visible, button-sized thing
        return el;
      }
    }
    return null;
  }

  function pickVideo(list = listVideos()) {
    if (!list.length) return null;
    return list.slice().sort((a, b) => score(b) - score(a))[0];
  }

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
  // Where a ray hits a panel, as (u, v) in 0..1, or null.
  function hitPanel(p, origin, dir) {
    const dn = dot(dir, p.n);
    if (dn > -1e-4) return null;
    const d = add(origin, p.c, -1);
    const t = -dot(d, p.n) / dn;
    if (t <= 0) return null;
    const hit = add(d, dir, t);
    const u = dot(hit, p.r) / p.w + 0.5, v = dot(hit, p.u) / p.h + 0.5;
    return u >= 0 && u <= 1 && v >= 0 && v <= 1 ? { u, v } : null;
  }

  // ---------- renderer (works with WebXR views or a plain canvas for testing) ----------
  function createRenderer(gl) {
    const vs = `#version 300 es
      precision highp float;
      in vec3 aPos; in vec2 aUV;
      uniform mat4 uMVP;
      out highp vec2 vLocal;
      void main() { vLocal = aUV; gl_Position = uMVP * vec4(aPos, 1.0); }`;
    const fs = `#version 300 es
      precision highp float;
      in highp vec2 vLocal; uniform sampler2D uTex; uniform vec4 uColor; uniform float uUseTex;
      uniform vec4 uUV;      // this eye's part of the picture: offset xy, size zw
      uniform vec2 uAdj;     // x: zoom (1 = normal), y: sideways shift for depth
      out vec4 o;
      void main() {
        if (uUseTex < 0.5) { o = uColor; return; }
        vec2 l = (vLocal - 0.5) / uAdj.x + 0.5;
        l.x += uAdj.y;
        if (l.x < 0.0 || l.y < 0.0 || l.x > 1.0 || l.y > 1.0) { o = vec4(0.0, 0.0, 0.0, 1.0); return; }
        o = vec4(texture(uTex, uUV.xy + l * uUV.zw).rgb, 1.0);
      }`;
    const sh = (type, src) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      return s;
    };
    const prog = gl.createProgram();
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, vs));
    gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
    const loc = {
      aPos: gl.getAttribLocation(prog, 'aPos'), aUV: gl.getAttribLocation(prog, 'aUV'),
      uMVP: gl.getUniformLocation(prog, 'uMVP'), uUV: gl.getUniformLocation(prog, 'uUV'), uAdj: gl.getUniformLocation(prog, 'uAdj'),
      uTex: gl.getUniformLocation(prog, 'uTex'), uColor: gl.getUniformLocation(prog, 'uColor'),
      uUseTex: gl.getUniformLocation(prog, 'uUseTex'),
    };

    function mesh(pos, uv, idx) {
      const vao = gl.createVertexArray();
      gl.bindVertexArray(vao);
      const pb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, pb);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(pos), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(loc.aPos); gl.vertexAttribPointer(loc.aPos, 3, gl.FLOAT, false, 0, 0);
      const ub = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, ub);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(uv), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(loc.aUV); gl.vertexAttribPointer(loc.aUV, 2, gl.FLOAT, false, 0, 0);
      const ib = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(idx), gl.STATIC_DRAW);
      gl.bindVertexArray(null);
      return { vao, count: idx.length };
    }
    const quad = mesh([-.5, -.5, 0, .5, -.5, 0, .5, .5, 0, -.5, .5, 0], [0, 0, 1, 0, 1, 1, 0, 1], [0, 1, 2, 0, 2, 3]);
    function sphere(fovDeg, r = 20, seg = 128, rings = 64) {
      const pos = [], uv = [], idx = [];
      const span = fovDeg * Math.PI / 180;
      for (let j = 0; j <= rings; j++) {
        const lat = -Math.PI / 2 + Math.PI * j / rings;
        for (let i = 0; i <= seg; i++) {
          const lon = -span / 2 + span * i / seg;
          pos.push(r * Math.cos(lat) * Math.sin(lon), r * Math.sin(lat), -r * Math.cos(lat) * Math.cos(lon));
          uv.push(i / seg, j / rings);
        }
      }
      for (let j = 0; j < rings; j++) for (let i = 0; i < seg; i++) {
        const a = j * (seg + 1) + i, b = a + seg + 1;
        idx.push(a, b, a + 1, a + 1, b, b + 1);
      }
      return mesh(pos, uv, idx);
    }
    const sph = { 180: sphere(180), 360: sphere(360) };

    const aniso = gl.getExtension('EXT_texture_filter_anisotropic');
    function makeTex(mips) {
      const t = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mips ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      if (mips && aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT,
        Math.min(16, gl.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 255]));
      return { t, mips };
    }
    const videoTex = makeTex(true);

    // Throws a SecurityError if the site does not allow its video to be read.
    function upload(tex, source) {
      gl.bindTexture(gl.TEXTURE_2D, tex.t);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
      if (tex.mips) gl.generateMipmap(gl.TEXTURE_2D);   // sharp, shimmer-free when a big video is shrunk
    }

    // uv window (offset x, offset y, scale x, scale y) for an eye. Image is flipped, so top half = v 0.5..1.
    function eyeUV(stereo, eye) {
      if (stereo === 'sbs') return eye === 1 ? [0.5, 0, 0.5, 1] : [0, 0, 0.5, 1];
      if (stereo === 'tb')  return eye === 1 ? [0, 0, 1, 0.5] : [0, 0.5, 1, 0.5];
      return [0, 0, 1, 1];
    }
    function screenAspect(mode, w, h) {
      if (!w || !h) return 16 / 9;
      if (mode.stereo === 'sbs') { const a = (w / 2) / h; return a < 1.2 ? w / h : a; }  // half-SBS is squeezed
      if (mode.stereo === 'tb')  { const a = w / (h / 2); return a > 2.5 ? w / h : a; }
      return w / h;
    }

    function begin() {
      gl.useProgram(prog);
      gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE);
      gl.activeTexture(gl.TEXTURE0);
      gl.uniform1i(loc.uTex, 0);
    }
    function draw(pv, model, m, uv, tex, color, adj) {
      gl.uniformMatrix4fv(loc.uMVP, false, mul(pv, model));
      gl.uniform4fv(loc.uUV, uv || [0, 0, 1, 1]);
      gl.uniform2fv(loc.uAdj, adj || [1, 0]);
      if (tex) { gl.bindTexture(gl.TEXTURE_2D, tex.t); gl.uniform1f(loc.uUseTex, 1); }
      else { gl.uniform1f(loc.uUseTex, 0); gl.uniform4fv(loc.uColor, color); }
      gl.bindVertexArray(m.vao);
      gl.drawElements(gl.TRIANGLES, m.count, gl.UNSIGNED_SHORT, 0);
    }
    // Roll by quarter turns, clockwise as you look at it (for videos filmed sideways).
    const rollZ = q => { const a = -(q || 0) * Math.PI / 2, c = Math.cos(a), s = Math.sin(a);
      return new Float32Array([c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]); };
    // The video for one eye. headPos keeps 180/360 spheres centred on the viewer.
    // view = { zoom, depth }. Depth moves the two eyes' pictures apart (farther) or together (closer).
    function drawVideo(pv, eye, mode, vw, vh, screen, headPos, view = { zoom: 1, depth: 0 }) {
      const shift = mode.stereo ? (eye === 1 ? -view.depth : view.depth) : 0;
      // Turn (yaw) and tilt (pitch) the picture around you.
      const cy = Math.cos(view.yaw || 0), sy = Math.sin(view.yaw || 0), cp = Math.cos(view.pitch || 0), sp = Math.sin(view.pitch || 0);
      const rotY = new Float32Array([cy, 0, -sy, 0, 0, 1, 0, 0, sy, 0, cy, 0, 0, 0, 0, 1]);
      const rotX = new Float32Array([1, 0, 0, 0, 0, cp, sp, 0, 0, -sp, cp, 0, 0, 0, 0, 1]);
      if (mode.kind === 'sphere') {
        const model = mul(trs(headPos[0], headPos[1], headPos[2]), mul(rotY, mul(rotX, rollZ(view.rot))));
        draw(pv, model, sph[mode.fov], eyeUV(mode.stereo, eye), videoTex, null, [view.zoom, shift]);
      } else {
        const ar = screenAspect(mode, vw, vh);
        // A flat screen swings around you the same way (picture still faces you).
        const model = mul(mul(rotY, rotX), mul(trs(0, screen.y, -screen.dist), mul(rollZ(view.rot), trs(0, 0, 0, screen.width, screen.width / ar, 1))));
        draw(pv, model, quad, eyeUV(mode.stereo, eye), videoTex, null, [1, shift]);
      }
    }
    const drawQuad = (pv, model, tex, color) => draw(pv, model, quad, null, tex, color);
    const end = () => gl.bindVertexArray(null);
    return { makeTex, upload, videoTex, begin, drawVideo, drawQuad, end };
  }

  // ---------- in-VR menu (drawn on a 2D canvas, shown as a panel) ----------
  const MENU_W = 1700, MENU_H = 420;
  // Two rows: playback on top, view settings below.
  const BUTTONS = [
    { id: 'back',   label: '⏪ 10s',      row: 0 },
    { id: 'play',   label: '⏯',          row: 0 },
    { id: 'fwd',    label: '10s ⏩',      row: 0 },
    { id: 'mode',   label: 'Format',     row: 0 },
    { id: 'rotate', label: '⟳ Rotate',   row: 0 },
    { id: 'help',   label: '❔ Help',     row: 1 },
    { id: 'room',   label: '🏠 Room',     row: 0 },
    { id: 'small',  label: '➖ Size',     row: 1 },
    { id: 'big',    label: '➕ Size',     row: 1 },
    { id: 'dless',  label: '◀ Depth −',  row: 1 },
    { id: 'dmore',  label: 'Depth + ▶',  row: 1 },
    { id: 'exit',   label: '✕ Exit VR',  row: 1 },
    { id: 'chrome', label: '↩ Chrome',   row: 1 },
    { id: 'see',    label: '👁 Passthrough', row: 0 },
    { id: 'apphome', label: '🏠 App',     row: 1 },
  ];
  { const order = ['back', 'play', 'fwd', 'mode', 'rotate', 'room', 'see', 'small', 'big', 'dless', 'dmore', 'help', 'apphome', 'exit', 'chrome'];
    BUTTONS.sort((a, b) => a.row - b.row || order.indexOf(a.id) - order.indexOf(b.id)); }
  const BAR = { x: 40, y: 120, w: MENU_W - 80, h: 34 };
  [0, 1].forEach(row => {
    const inRow = BUTTONS.filter(b => b.row === row);
    const gap = 16, w = (MENU_W - 80 - gap * (inRow.length - 1)) / inRow.length;
    inRow.forEach((b, i) => Object.assign(b, { x: 40 + i * (w + gap), y: 180 + row * 116, w, h: 96 }));
  });  const fmt = s => {
    if (!isFinite(s)) return '--:--';
    s = Math.max(0, Math.floor(s));
    const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, ss = String(s % 60).padStart(2, '0');
    return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
  };
  function drawMenu(ctx, s) {
    ctx.fillStyle = '#16181d'; ctx.fillRect(0, 0, MENU_W, MENU_H);
    ctx.strokeStyle = '#3c4043'; ctx.lineWidth = 6; ctx.strokeRect(3, 3, MENU_W - 6, MENU_H - 6);
    ctx.textBaseline = 'middle';
    if (s.notice) {
      ctx.fillStyle = '#ffb74d'; ctx.font = 'bold 44px Segoe UI, sans-serif'; ctx.textAlign = 'center';
      ctx.fillText(s.notice[0], MENU_W / 2, 110);
      ctx.fillStyle = '#e8e8ea'; ctx.font = '36px Segoe UI, sans-serif';
      ctx.fillText(s.notice[1], MENU_W / 2, 190);
      return;
    }
    ctx.fillStyle = '#e8e8ea'; ctx.font = 'bold 40px Segoe UI, sans-serif'; ctx.textAlign = 'left';
    const turned = s.kind === 'sphere' ? Math.round((((s.yaw || 0) * 180 / Math.PI) % 360 + 540) % 360 - 180) : 0;
    const extra = (s.kind === 'sphere' && Math.abs(s.zoom - 1) > 0.01 ? `   ·   Zoom ${Math.round(s.zoom * 100)}%` : '')
      + (turned ? `   ·   Turned ${turned > 0 ? turned + '° right' : -turned + '° left'}` : '')
      + (s.rot ? `   ·   Rotated ${s.rot * 90}°` : '')
      + (s.stereo && Math.abs(s.depth) > 0.0001 ? `   ·   Depth ${s.depth > 0 ? '+' : ''}${Math.round(s.depth / 0.004)}` : '');
    ctx.fillText((s.paused ? '⏸  Paused' : '▶  Playing') + '   ·   ' + s.modeLabel + extra, 40, 62);
    ctx.textAlign = 'right'; ctx.font = '38px Segoe UI, sans-serif';
    ctx.fillText(`${fmt(s.time)} / ${fmt(s.duration)}`, MENU_W - 40, 62);
    ctx.fillStyle = s.hover === 'bar' ? '#4a4f58' : '#33363d'; ctx.fillRect(BAR.x, BAR.y, BAR.w, BAR.h);
    ctx.fillStyle = '#1a73e8'; ctx.fillRect(BAR.x, BAR.y, BAR.w * Math.min(1, s.fraction || 0), BAR.h);
    ctx.textAlign = 'center';
    for (const b of BUTTONS) {
      const off = (!s.stereo && (b.id === 'dless' || b.id === 'dmore'))   // depth needs a 3D video
        || (!s.canSee && (b.id === 'room' || b.id === 'see'));          // passthrough needs SteamVR support
      const red = b.id === 'exit' || b.id === 'chrome';
      ctx.fillStyle = off ? '#1d1f24' : s.hover === b.id ? (red ? '#c5221f' : '#1a73e8') : (red ? '#5c1f1f' : '#2a2d35');
      ctx.fillRect(b.x, b.y, b.w, b.h);
      const on = (b.id === 'room' && s.room) || (b.id === 'see' && s.see);
      if (on && !off && s.hover !== b.id) { ctx.fillStyle = '#137333'; ctx.fillRect(b.x, b.y, b.w, b.h); }
      ctx.fillStyle = off ? '#555a63' : '#fff'; ctx.font = 'bold 30px Segoe UI, sans-serif';
      const label = b.id === 'play' ? (s.paused ? '▶ Play' : '⏸ Pause')
        : b.id === 'room' ? (s.room ? '🏠 Room: on' : '🏠 Room: off')
        : b.id === 'see' ? (s.see ? '▶ Show video' : '👁 Passthrough')
        : s.sphere && b.id === 'small' ? '➖ Zoom' : s.sphere && b.id === 'big' ? '➕ Zoom' : b.label;
      for (let px = 30; px > 20 && ctx.measureText(label).width > b.w - 24; px -= 2) ctx.font = `bold ${px}px Segoe UI, sans-serif`;
      ctx.fillText(label, b.x + b.w / 2, b.y + b.h / 2);
    }
  }
  // ---------- controls help card (VR menu ❔ Help, and the ❔ Controls button on the page) ----------
  const HELP_ROWS = [
    ['Point + trigger', 'Click a menu button'],
    ['Trigger (menu hidden)', 'Show this menu'],
    ['Left stick ↑ / ↓', 'Zoom (180°/360°) or screen size'],
    ['Left stick ← / →', 'Back / forward 10 seconds'],
    ['Right stick ← / →', 'Turn the view 30° (180°/360°)'],
    ['Right stick ↑ / ↓', 'Tilt the view up / down (180°/360°)'],
    ['Hold trigger/grip + move', 'Grab the picture and drag it around'],
    ['Click right stick', 'Face the front of the video again'],
    ['Format', 'Picture looks wrong? Try the next format'],
    ['⟳ Rotate', 'Sideways picture? Turn it 90° per click'],
    ['Depth − / +', '3D closer / farther'],
    ['🏠 Room', 'Show your room around the video (on / off)'],
    ['👁 Passthrough', 'Hide the video and see only your room'],
    ['✕ Exit VR / ↩ Chrome', 'Leave VR / go to Chrome to send another video'],
    ['🏠 App', 'Leave VR and go back to the app home (your sites & favourites)'],
  ];
  const HELP_W = 1400, HELP_H = 120 + HELP_ROWS.length * 62 + 60;
  function drawHelp(ctx) {
    ctx.fillStyle = '#16181d'; ctx.fillRect(0, 0, HELP_W, HELP_H);
    ctx.strokeStyle = '#1a73e8'; ctx.lineWidth = 6; ctx.strokeRect(3, 3, HELP_W - 6, HELP_H - 6);
    ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
    ctx.fillStyle = '#fff'; ctx.font = 'bold 50px Segoe UI, sans-serif';
    ctx.fillText('Controls', 50, 70);
    HELP_ROWS.forEach(([k, v], i) => {
      const y = 150 + i * 62;
      if (i % 2 === 0) { ctx.fillStyle = '#1d2027'; ctx.fillRect(30, y - 31, HELP_W - 60, 62); }
      ctx.fillStyle = '#8ab4f8'; ctx.font = 'bold 34px Segoe UI, sans-serif'; ctx.fillText(k, 50, y);
      ctx.fillStyle = '#e8e8ea'; ctx.font = '34px Segoe UI, sans-serif'; ctx.fillText(v, 520, y);
    });
    ctx.fillStyle = '#9aa0a6'; ctx.font = '28px Segoe UI, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('Click this card to close it', HELP_W / 2, HELP_H - 38);
  }
  // The help card sits just above the menu, facing you the same way.
  const helpPanel = menu => {
    const w = 1.25, h = w * HELP_H / HELP_W;
    return { c: add(menu.c, menu.u, menu.h / 2 + 0.04 + h / 2), r: menu.r, u: menu.u, n: menu.n, w, h };
  };

  function menuTarget(uv) {
    if (!uv) return null;
    const x = uv.u * MENU_W, y = (1 - uv.v) * MENU_H;
    if (x >= BAR.x && x <= BAR.x + BAR.w && y >= BAR.y - 20 && y <= BAR.y + BAR.h + 20)
      return { id: 'bar', frac: (x - BAR.x) / BAR.w };
    const b = BUTTONS.find(b => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h);
    return b ? { id: b.id } : { id: 'panel' };
  }

  // ---------- VR session ----------
  let active = null;
  const vlog = (...a) => { try { window.__xrvpLog && window.__xrvpLog(a.join(' ')); } catch {} };

  async function enterVR(video, modeId) {
    if (active) return;
    sampleLooks(video);
    vlog('Play in VR clicked; mode', modeId, 'video', video.videoWidth + 'x' + video.videoHeight);
    if (!navigator.xr) throw new Error('WebXR is not available in this browser.');
    if (!(await navigator.xr.isSessionSupported('immersive-vr')))
      throw new Error('No VR headset found. Start SteamVR, make sure the headset is connected, then try again.');

    // A session left over from an earlier failed start would block a new one.
    if (window.__xrvp.session) { try { await window.__xrvp.session.end(); } catch {} window.__xrvp.session = null; }
    // Prefer a see-through (AR) session so Room / Passthrough switch instantly. It draws solid
    // black unless one of them is on, so otherwise it looks the same as a normal VR session.
    let session = null;
    const tryAR = localStorage.getItem('xrvpNoAR') !== '1' && await navigator.xr.isSessionSupported('immersive-ar').catch(() => false);
    if (tryAR) { try { session = await navigator.xr.requestSession('immersive-ar'); } catch (e) { vlog('AR session refused:', e.message); } }
    if (!session) session = await navigator.xr.requestSession('immersive-vr');
    window.__xrvp.session = session;
    session.addEventListener('end', () => { if (window.__xrvp.session === session) window.__xrvp.session = null; });
    const canSee = session.environmentBlendMode === 'alpha-blend' || session.environmentBlendMode === 'additive';
    vlog('VR session started; visibility', session.visibilityState, 'blend', session.environmentBlendMode || 'opaque');
    let gl, ref, r;
    try {
      const canvas = document.createElement('canvas');
      gl = canvas.getContext('webgl2', { xrCompatible: true, antialias: false, alpha: false });
      await gl.makeXRCompatible();
      // Render at the headset's full resolution (Chrome's default is lower).
      const native = XRWebGLLayer.getNativeFramebufferScaleFactor ? XRWebGLLayer.getNativeFramebufferScaleFactor(session) : 1;
      const scale = Math.min(2, Math.max(1, native));
      const baseLayer = new XRWebGLLayer(session, gl, { framebufferScaleFactor: scale, antialias: false });
      session.updateRenderState({ baseLayer });
      ref = await session.requestReferenceSpace('local');
      vlog('render scale', scale, 'framebuffer', baseLayer.framebufferWidth + 'x' + baseLayer.framebufferHeight);
      r = createRenderer(gl);
    } catch (e) {
      session.end().catch(() => {});      // never leave a blank VR session running
      throw e;
    }

    const menuCanvas = document.createElement('canvas');
    menuCanvas.width = MENU_W; menuCanvas.height = MENU_H;
    const mctx = menuCanvas.getContext('2d');
    const menuTex = r.makeTex(false);
    const helpCanvas = document.createElement('canvas');
    helpCanvas.width = HELP_W; helpCanvas.height = HELP_H;
    drawHelp(helpCanvas.getContext('2d'));
    const helpTex = r.makeTex(false);
    r.upload(helpTex, helpCanvas);

    let mode = modeById(modeId);
    const screen = { dist: 3.5, width: 6.5, y: 0 };   // ~85° wide: fills most of the view
    const view = { zoom: 1, depth: 0, yaw: 0, pitch: 0, rot: 0, room: canSee && localStorage.getItem('xrvpRoom') === '1', see: false };   // 180/360 zoom and turn/tilt, 3D depth, rotation
    const st = {
      lastTime: -1, uploaded: false, error: null, prev: {}, hits: new Map(),
      menu: null, menuUntil: 0, hover: null, menuDirty: true, lastMenuDraw: 0, cursor: null, startedAt: performance.now(),
    };
    const ui = { notice: null };
    active = { session, video, auto: true, modeId: () => mode.id, setMode: id => { mode = modeById(id); st.menuDirty = true; } };
    if (video.paused) video.play().catch(() => {});

    const doAction = (id, frac) => {
      const d = video.duration;
      if (id === 'play') video.paused ? video.play().catch(() => {}) : video.pause();
      else if (id === 'back' || id === 'fwd') {
        const t = video.currentTime + (id === 'fwd' ? 10 : -10);
        video.currentTime = Math.max(0, isFinite(d) ? Math.min(d - 0.5, t) : t);
      }
      else if (id === 'bar' && isFinite(d)) video.currentTime = frac * d;
      else if (id === 'mode') {
        const order = formatOrder(video, mode.id);
        mode = modeById(order[(order.indexOf(mode.id) + 1) % order.length]);
        rememberMode(mode.id); active.auto = false;
        window.__xrvp.onModeChange && window.__xrvp.onModeChange(mode.id);
      }
      else if (id === 'small') { if (mode.kind === 'sphere') view.zoom = Math.max(0.4, view.zoom / 1.1); else screen.width = Math.max(1, screen.width / 1.15); }
      else if (id === 'big') { if (mode.kind === 'sphere') view.zoom = Math.min(2.5, view.zoom * 1.1); else screen.width = Math.min(40, screen.width * 1.15); }
      else if (id === 'dless' && mode.stereo) view.depth = Math.max(-0.06, view.depth - 0.004);
      else if (id === 'dmore' && mode.stereo) view.depth = Math.min(0.06, view.depth + 0.004);
      else if (id === 'exit') { session.end(); if (window.__xrvpApp) window.__xrvpApp('dashboard'); return; }
      else if (id === 'chrome') { session.end(); if (window.__xrvpApp) window.__xrvpApp('chrome'); return; }
      else if (id === 'apphome') { session.end(); if (window.__xrvpApp) window.__xrvpApp('home', 'fromvr'); return; }
      else if (id === 'help') st.help = !st.help;
      else if (id === 'rotate') view.rot = (view.rot + 1) % 4;
      else if (id === 'helpclose') st.help = false;
      else if (id === 'room' && canSee) { view.room = !view.room; localStorage.setItem('xrvpRoom', view.room ? '1' : '0'); }
      else if (id === 'see' && canSee) view.see = !view.see;
      st.menuDirty = true;
      showMenu(null);
    };

    // Place the menu in front of where the user is looking, below eye level.
    let lastHead = null;
    function showMenu(head) {
      head = head || lastHead;
      if (!head) return;
      if (!st.menu) {
        const m = head.matrix;
        let fx = -m[8], fz = -m[10];
        const len = Math.hypot(fx, fz) || 1; fx /= len; fz /= len;
        const hp = [m[12], m[13], m[14]];
        st.menu = { c: [hp[0] + fx * 1.2, hp[1] - 0.38, hp[2] + fz * 1.2], r: [-fz, 0, fx], u: [0, 1, 0], n: [-fx, 0, -fz], w: 1.3, h: 1.3 * MENU_H / MENU_W };
      }
      st.menuUntil = performance.now() + 6000;
      st.menuDirty = true;
    }

    // Grab and drag (like dragging a 360° video on YouTube): hold the trigger or grip away from
    // the menu and move your hand; the picture follows it. A short tap still clicks as before.
    st.grabs = new Map();
    const startGrab = e => { if (!(st.menu && st.hits.get(e.inputSource))) st.grabs.set(e.inputSource, { last: null, moved: 0 }); };
    const endGrab = e => st.grabs.delete(e.inputSource);
    const wasDrag = e => { const g = st.grabs.get(e.inputSource); return !!g && g.moved > 0.06; };   // more than ~3°
    session.addEventListener('selectstart', startGrab);
    session.addEventListener('squeezestart', startGrab);
    session.addEventListener('selectend', endGrab);
    session.addEventListener('squeezeend', endGrab);

    session.addEventListener('select', e => {
      if (wasDrag(e)) return;                               // that was a drag, not a click
      const h = st.menu && st.hits.get(e.inputSource);
      const hit = h ? h.target : null;
      vlog('click', hit ? hit.id : 'nothing', 'mode', mode.id);
      if (hit && hit.id !== 'panel') doAction(hit.id, hit.frac);
      else if (st.menu && !hit) { st.menu = null; }        // click away: hide menu
      else showMenu(null);                                 // menu hidden: trigger shows it
    });
    session.addEventListener('squeeze', e => { if (wasDrag(e)) return; st.menu ? (st.menu = null) : showMenu(null); });
    session.addEventListener('visibilitychange', () => {
      vlog('VR visibility ->', session.visibilityState);
      // The SteamVR menu covering the video right after starting: close it (only in the first seconds,
      // so opening the menu yourself later still works).
      if (session.visibilityState !== 'visible' && performance.now() - st.startedAt < 8000 && window.__xrvpApp) window.__xrvpApp('hidedash');
      ui.notice = session.visibilityState === 'visible' ? null
        : ['The SteamVR menu is open', 'Press the Steam / system button to close it and watch'];
      st.menuDirty = true;
    });

    function handleDrag(frame) {
      for (const [src, g] of st.grabs) {
        const pose = src.targetRaySpace && frame.getPose(src.targetRaySpace, ref);
        if (!pose) continue;
        const m = pose.transform.matrix;
        const dx = -m[8], dy = -m[9], dz = -m[10];
        const az = Math.atan2(dx, -dz), el = Math.atan2(dy, Math.hypot(dx, dz));   // right / up are positive
        if (g.last) {
          let da = az - g.last.az;
          if (da > Math.PI) da -= 2 * Math.PI; else if (da < -Math.PI) da += 2 * Math.PI;
          const de = el - g.last.el;
          view.yaw -= da * GRAB_GAIN;                                            // picture follows your hand
          view.pitch = Math.max(-1.05, Math.min(1.05, view.pitch + de * GRAB_GAIN));
          g.moved += Math.abs(da) + Math.abs(de);
          if (st.menu) st.menuDirty = true;
        }
        g.last = { az, el };
      }
    }
    const GRAB_GAIN = 1;     // 1:1: the picture stays under your hand, like really grabbing it

    function handleInput(frame) {
      handleDrag(frame);
      st.pointer = null;
      st.hits = new Map();
      for (const src of session.inputSources) {
        // pointing ray -> menu hover
        if (st.menu && src.targetRaySpace) {
          const pose = frame.getPose(src.targetRaySpace, ref);
          if (pose) {
            const m = pose.transform.matrix;
            const o = [m[12], m[13], m[14]], d = [-m[8], -m[9], -m[10]];
            const hp = st.help ? helpPanel(st.menu) : null;
            const onHelp = hp ? hitPanel(hp, o, d) : null;
            const hit = onHelp || hitPanel(st.menu, o, d);
            if (hit) {
              const ph = { src, target: onHelp ? { id: 'helpclose' } : menuTarget(hit), uv: hit, panel: onHelp ? hp : st.menu };
              st.hits.set(src, ph);
              if (!st.pointer || src.handedness === 'right') st.pointer = ph;
            }
          }
        }
        // any other controller button (A/B/X/Y/stick click/menu) shows the menu
        const gp = src.gamepad;
        if (!gp) continue;
        const h = src.handedness || 'x';
        // Joystick roles. Left stick: zoom (up/down) and skip (left/right).
        // Right stick: move the view (turn left/right, tilt up/down); click it to face the front again.
        // With only one controller, that stick turns (left/right) and zooms (up/down).
        const pads = session.inputSources.length;
        const role = h === 'left' ? 'zoom' : (h === 'right' && pads > 1) ? 'move' : 'both';
        const sphere = mode.kind === 'sphere';
        gp.buttons.forEach((b, i) => {
          const key = h + i, was = st.prev[key];
          st.prev[key] = b.pressed;
          if (!b.pressed || was) return;
          if (i === 3 && role !== 'zoom' && (sphere || view.yaw || view.pitch)) { view.yaw = 0; view.pitch = 0; st.menuDirty = true; }   // stick click: face front
          else if (i >= 3) showMenu(null);
        });
        const x = gp.axes.length >= 4 ? gp.axes[2] : (gp.axes[0] || 0);
        const y = gp.axes.length >= 4 ? gp.axes[3] : (gp.axes[1] || 0);
        const edge = (k, v) => { const was = st.prev[k]; st.prev[k] = v; return v && !was; };
        const turns = sphere && role !== 'zoom';
        if (edge(h + 'R', x > 0.7)) { if (turns) { view.yaw += Math.PI / 6; st.menuDirty = true; } else doAction('fwd'); }
        if (edge(h + 'L', x < -0.7)) { if (turns) { view.yaw -= Math.PI / 6; st.menuDirty = true; } else doAction('back'); }
        if (Math.abs(y) > 0.3) {
          if (role === 'move' && sphere) view.pitch = Math.max(-1.05, Math.min(1.05, view.pitch + y * 0.02));   // stick up (y < 0): look up
          else if (role !== 'move' || !sphere) {
            if (mode.kind === 'screen') screen.width = Math.min(40, Math.max(1, screen.width * (1 - y * 0.015)));
            else view.zoom = Math.min(2.5, Math.max(0.4, view.zoom * (1 - y * 0.01)));
          }
          st.menuDirty = true;
        }
      }
      const hover = st.pointer ? st.pointer.target.id : null;
      if (hover !== st.hover) { st.hover = hover; st.menuDirty = true; }
      if (st.pointer) st.menuUntil = performance.now() + 6000;
    }

    function onFrame(t, frame) {
      if (!active) return;
      session.requestAnimationFrame(onFrame);
      const pose = frame.getViewerPose(ref);
      if (!pose) return;
      lastHead = pose.transform;
      if (!st.started) {
        st.started = true; st.startedAt = performance.now(); showMenu(pose.transform);
        vlog('first VR frame drawn; inputs', session.inputSources.length);
        if (window.__xrvpApp) window.__xrvpApp('hidedash');   // close the SteamVR menu you started from
      }

      if (!st.makingReadable && video.readyState >= 2 && (video.currentTime !== st.lastTime || !st.uploaded)) {
        try { r.upload(r.videoTex, video); st.uploaded = true; st.lastTime = video.currentTime; }
        catch (e) {
          // A video from another site: reload it in readable mode (once) while VR keeps running.
          if (e.name === 'SecurityError' && !st.triedReadable) {
            st.triedReadable = st.makingReadable = true;
            makeReadable(video).then(ok => {
              st.makingReadable = false; st.uploaded = false;
              if (!ok && active) { st.error = e; session.end(); }
            });
          } else { st.error = e; vlog('video upload failed:', e.name, e.message); session.end(); return; }
        }
      }
      handleInput(frame);
      if (!active) return;

      const now = performance.now();
      if (ui.notice && !st.menu) showMenu(pose.transform);
      if (st.menu && !ui.notice && !st.hover && !st.help && !video.paused && now > st.menuUntil) st.menu = null;
      if (!st.menu) st.help = false;
      if (st.menu && (st.menuDirty || now - st.lastMenuDraw > 500)) {
        drawMenu(mctx, {
          notice: ui.notice, paused: video.paused, modeLabel: mode.short, hover: st.hover, sphere: mode.kind === 'sphere', stereo: !!mode.stereo, zoom: view.zoom, depth: view.depth, yaw: view.yaw, rot: view.rot, kind: mode.kind, canSee, room: view.room, see: view.see,
          time: video.currentTime, duration: video.duration,
          fraction: isFinite(video.duration) && video.duration > 0 ? video.currentTime / video.duration : 0,
        });
        r.upload(menuTex, menuCanvas);
        st.menuDirty = false; st.lastMenuDraw = now;
      }

      const layer = session.renderState.baseLayer;
      gl.bindFramebuffer(gl.FRAMEBUFFER, layer.framebuffer);
      gl.clearColor(0, 0, 0, canSee && (view.room || view.see) ? 0 : 1);   // alpha 0 = your room shows through
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      const p = pose.transform.position;
      r.begin();
      for (const v of pose.views) {
        const vp = layer.getViewport(v);
        gl.viewport(vp.x, vp.y, vp.width, vp.height);
        const pv = mul(v.projectionMatrix, v.transform.inverse.matrix);
        if (!view.see) r.drawVideo(pv, v.eye === 'right' ? 1 : 0, mode, video.videoWidth, video.videoHeight, screen, [p.x, p.y, p.z], view);
        if (st.menu) {
          r.drawQuad(pv, panelMatrix(st.menu, st.menu.w, st.menu.h, [0, 0, 0.002]), menuTex);
          if (st.help) { const hp = helpPanel(st.menu); r.drawQuad(pv, panelMatrix(hp, hp.w, hp.h, [0, 0, 0.002]), helpTex); }
          if (st.pointer) {
            const pp = st.pointer.panel || st.menu;
            const off = [(st.pointer.uv.u - 0.5) * pp.w, (st.pointer.uv.v - 0.5) * pp.h, 0.006];
            r.drawQuad(pv, panelMatrix(pp, 0.018, 0.018, off), null, [1, 1, 1, 1]);
          }
        }
      }
      r.end();
    }

    return new Promise(resolve => {
      session.addEventListener('end', () => {
        vlog('VR session ended');
        active = null;
        const lose = gl.getExtension('WEBGL_lose_context');
        if (lose) lose.loseContext();
        resolve(st.error);
      });
      session.requestAnimationFrame(onFrame);
    });
  }

  // ---------- page panel ----------
  function buildPanel() {
    const host = document.createElement('div');
    host.style.cssText = 'position:fixed;top:12px;right:12px;z-index:2147483647;';
    host.setAttribute('data-xrvp', '');
    const root = host.attachShadow({ mode: 'open' });
    root.innerHTML = `
      <style>
        .p{font:13px/1.3 system-ui,Segoe UI,sans-serif;color:#eee;background:rgba(20,20,24,.92);border:1px solid #444;
           border-radius:10px;padding:8px;display:flex;gap:6px;align-items:center;box-shadow:0 4px 16px rgba(0,0,0,.5)}
        select,button{font:inherit;border-radius:6px;border:1px solid #555;background:#2a2a30;color:#eee;padding:5px 8px}
        button.go{background:#1a73e8;border-color:#1a73e8;font-weight:600;cursor:pointer}
        button.go:disabled{background:#444;border-color:#444;cursor:default}
        .x{background:none;border:none;padding:2px 4px;cursor:pointer;color:#aaa}
        .msg{max-width:280px;color:#ffb74d;font-size:12px}
        .mini{cursor:pointer}
        .vid{max-width:260px}
        .helpbox{margin-top:6px;display:block;background:#16181d}
        .helpbox td{padding:3px 12px 3px 0;vertical-align:top}
        .helpbox b{color:#8ab4f8;white-space:nowrap}
        .helpbtn.on{background:#1a73e8;border-color:#1a73e8}
      </style>
      <div class="p full">
        <select class="vid" title="Which video on the page to show in VR" style="display:none"></select>
        <select class="mode">${MODES.map(m => `<option value="${m.id}">${m.label}</option>`).join('')}</select>
        <button class="go">🥽 Play in VR</button>
        <button class="paste" title="Open the link you copied on this PC">📋 Paste link</button>
        <button class="copy" title="Copy this page's address">🔗 Copy link</button>
        <button class="inchrome go" style="display:none" title="Open this page in your normal Chrome">🌐 Open in my Chrome</button>
        <button class="apphome" title="Back to the app's home screen: your VR sites and favourites">🏠 Home</button>
        <button class="tochrome" title="Go back to your normal Chrome to pick another video (this app stays open)">↩ Back to Chrome</button>
        <button class="quit" title="Close XR Video Player">⏻ Close app</button>
        <button class="helpbtn" title="Show the VR controls">❔ Controls</button>
        <button class="x" title="Hide">✕</button>
      </div>
      <div class="p mini" style="display:none">🥽 VR</div>
      <div class="p msg" style="display:none"></div>
      <div class="p helpbox" style="display:none"><table>${HELP_ROWS.map(([k, v]) => `<tr><td><b>${k}</b></td><td>${v}</td></tr>`).join('')}</table></div>`;
    const $ = s => root.querySelector(s);
    const full = $('.full'), mini = $('.mini'), msg = $('.msg'), sel = $('.mode'), go = $('.go'), vsel = $('.vid');
    let userPicked = false, lastVideo = null;
    let chosen = null, chosenByUser = false, videos = [], lastVrBtn = null;

    // Outline a video on the page for a moment so you can see which one is selected.
    function flash(v) {
      if (!v) return;
      const old = v.style.outline, oldOff = v.style.outlineOffset;
      v.style.outline = '5px solid #1a73e8'; v.style.outlineOffset = '-5px';
      try { v.scrollIntoView({ block: 'center', behavior: 'smooth' }); } catch {}
      setTimeout(() => { v.style.outline = old; v.style.outlineOffset = oldOff; }, 2000);
    }
    const describe = (v, i) => {
      const bits = [`#${i + 1}`, v.videoWidth ? `${v.videoWidth}×${v.videoHeight}` : 'loading'];
      if (isFinite(v.duration)) bits.push(fmt(v.duration));
      if (!v.paused) bits.push('▶ playing');
      if (v.muted) bits.push('muted');
      if (v === userPlayed) bits.push('(you started it)');
      return bits.join(' · ');
    };
    vsel.addEventListener('change', () => {
      chosen = videos[+vsel.value] || null; chosenByUser = true;
      flash(chosen);
    });
    vsel.addEventListener('focus', () => flash(videos[+vsel.value]));
    sel.addEventListener('change', () => { userPicked = true; rememberMode(sel.value); if (active) { active.auto = false; active.setMode(sel.value); } });
    $('.x').addEventListener('click', () => { full.style.display = 'none'; mini.style.display = ''; });
    mini.addEventListener('click', () => { full.style.display = ''; mini.style.display = 'none'; });
    window.__xrvp.onModeChange = id => { sel.value = id; };

    const say = t => { msg.textContent = t; msg.style.display = t ? '' : 'none'; };
    const note = t => { msg.dataset.err = '1'; say(t); setTimeout(() => { msg.dataset.err = ''; say(''); }, 3000); };

    const clipRead = async () => window.__xrvpClipboard ? window.__xrvpClipboard('read')
      : navigator.clipboard.readText().catch(() => '');
    const clipWrite = async t => window.__xrvpClipboard ? window.__xrvpClipboard('write', t)
      : navigator.clipboard.writeText(t).then(() => 'ok', () => '');
    $('.paste').addEventListener('click', async () => {
      const text = String(await clipRead() || '');
      const link = (text.match(/https?:\/\/\S+/i) || [])[0];
      if (!link) return note('The clipboard has no link. Copy a web address first.');
      location.href = link;
    });
    $('.helpbtn').addEventListener('click', () => {
      const box = $('.helpbox'), open = box.style.display === 'none';
      box.style.display = open ? '' : 'none';
      $('.helpbtn').classList.toggle('on', open);
    });
    $('.inchrome').addEventListener('click', () => window.__xrvpApp ? window.__xrvpApp('openinchrome', location.href) : note('Only works in the XR Video Player app.'));
    $('.apphome').addEventListener('click', () => window.__xrvpApp ? window.__xrvpApp('home') : note('Only works in the XR Video Player app.'));
    $('.tochrome').addEventListener('click', () => window.__xrvpApp ? window.__xrvpApp('chrome') : note('Only works in the XR Video Player app.'));
    $('.quit').addEventListener('click', () => window.__xrvpApp ? window.__xrvpApp('close') : note('Only works in the XR Video Player app.'));
    $('.copy').addEventListener('click', async () => {
      note((await clipWrite(location.href)) ? 'Link copied.' : 'Could not copy the link.');
    });

    // The biggest visible player frame from another site, as an http(s) address, or null.
    let embed = null;
    function findEmbeddedPlayer() {
      let best = null, bestArea = 0;
      for (const f of document.querySelectorAll('iframe[src]')) {
        let u; try { u = new URL(f.src, location.href); } catch { continue; }
        if (!/^https?:$/.test(u.protocol) || u.origin === location.origin) continue;
        if (/challenges\.cloudflare|recaptcha|hcaptcha|doubleclick|googlesyndication|facebook\.com\/plugins|platform\.twitter/i.test(u.href)) continue;
        const r = f.getBoundingClientRect(), area = r.width * r.height;
        if (r.width < 320 || r.height < 180 || getComputedStyle(f).visibility === 'hidden') continue;
        const playerish = /youtube(-nocookie)?\.com\/embed|player\.vimeo\.com|dailymotion\.com\/embed|player\.twitch\.tv|deovr\.com|\/embed\b|player/i.test(u.href) || /autoplay|fullscreen/.test(f.allow || '') || f.allowFullscreen;
        if (playerish && area > bestArea) { best = u.href; bestArea = area; }
      }
      return best;
    }

    function refresh() {
      videos = listVideos();
      if (chosen && !videos.includes(chosen)) { chosen = null; chosenByUser = false; }
      // Your own choice wins; a video you just pressed play on replaces an automatic pick.
      if (!chosenByUser || (userPlayed && userPlayed !== chosen && Date.now() - userPlayedAt < 3000 && videos.includes(userPlayed))) {
        const auto = pickVideo(videos);
        if (auto !== chosen && chosenByUser) chosenByUser = false;
        chosen = auto;
      }
      const v = chosen;
      vsel.style.display = videos.length > 1 ? '' : 'none';
      if (vsel !== root.activeElement) {
        vsel.innerHTML = videos.map((x, i) => `<option value="${i}">${describe(x, i)}</option>`).join('');
        if (v) vsel.value = String(videos.indexOf(v));
      }
      // A player embedded from another site (a YouTube player in a blog, say): with browser security
      // on, the app can't reach inside it, but it can open that player on its own page.
      embed = v || active ? null : findEmbeddedPlayer();
      go.disabled = !(v || embed) || !!active;
      go.textContent = active ? 'In VR…' : v ? '🥽 Play in VR' : embed ? '▶ Open the embedded video' : 'No video on page';
      // Sent from the Chrome extension with a time: jump there once the video can seek.
      const seekEnd = v ? (isFinite(v.duration) ? v.duration : (v.seekable.length ? v.seekable.end(v.seekable.length - 1) : 0)) : 0;
      if (window.__xrvpResumeAt && v && v.readyState >= 1 && seekEnd > window.__xrvpResumeAt) {
        v.currentTime = window.__xrvpResumeAt;
        vlog('resumed at', window.__xrvpResumeAt.toFixed(1));
        window.__xrvpResumeAt = 0;
      }

      // A "checking you're human" page, or a check box from Cloudflare, reCAPTCHA or hCaptcha on the page.
      // You can answer it here; if it keeps coming back, your normal Chrome usually gets through.
      const head = (document.title + ' ' + (document.body ? document.body.innerText.slice(0, 1500) : '')).toLowerCase();
      const checkBox = !!document.querySelector('iframe[src*="challenges.cloudflare.com"], iframe[src*="/recaptcha/"], iframe[src*="hcaptcha.com"], iframe[src*="captcha-delivery.com"], #challenge-form, .cf-turnstile, .g-recaptcha, .h-captcha');
      const robotCheck = !active && (checkBox || /just a moment|security verification|verify you are human|verifying you are human|checking your browser|checking if the site connection is secure|are you a robot|not a robot|human verification|unusual traffic|attention required|captcha|press (and|&) hold/.test(head));
      $('.inchrome').style.display = robotCheck ? '' : 'none';
      if (robotCheck) {
        if (!msg.dataset.err) say('This site is checking whether you are a person. You can answer it here, but if it keeps asking, ' +
          'click 🌐 Open in my Chrome: watch it there and send the video here with the extension button.');
        if (!window.__xrvpRobotLogged) { window.__xrvpRobotLogged = true; vlog('robot check page:', location.hostname); }
        return;
      }

      // The site's own VR button: point it out (once per page) and say to click it before playing.
      const vrBtn = active ? null : findSiteVRButton();
      if (vrBtn && vrBtn !== lastVrBtn) {
        lastVrBtn = vrBtn;
        const old = vrBtn.style.outline;
        vrBtn.style.outline = '3px solid #ffb74d';
        setTimeout(() => { vrBtn.style.outline = old; }, 6000);
        vlog('site VR button found');   // (not its label: that can name the video)
      }
      if (!vrBtn) lastVrBtn = null;

      const low = v && v.videoHeight && v.videoHeight < 720;
      go.title = v && v.videoWidth ? `Video found: ${v.videoWidth}×${v.videoHeight}` : '';
      if (!active && !msg.dataset.err && vrBtn) {
        say('⚠ This player has its own VR button (outlined in orange). Click it before playing: it starts the site\'s own VR mode in SteamVR. ' +
            'If that doesn\'t work, use 🥽 Play in VR instead, but not both at once.');
      } else if (!active && !msg.dataset.err) say(low
        ? (videos.length > 1
          ? `The selected video is only ${v.videoWidth}×${v.videoHeight}. Press play on the main video, or pick it in the first list.`
          : `Only a small ${v.videoWidth}×${v.videoHeight} video is on this page (probably a preview or ad). Start the main video first.`)
        : '');
      if (v && v !== lastVideo) { lastVideo = v; userPicked = false; }
      sampleLooks(v);
      if (v && !userPicked && !active) sel.value = guessMode(v);
      // VR started before the picture could be checked: switch to the right format once, as soon as it's clear.
      if (active && active.auto && active.video === v && !userPicked && pictureLayout(v).sure) {
        active.auto = false;
        const g = guessMode(v);
        if (g !== active.modeId()) { vlog('format corrected to', g); active.setMode(g); sel.value = g; }
      }
    }
    setInterval(refresh, 1000);
    refresh();

    go.addEventListener('click', async () => {
      const v = chosen;
      if (!v && embed) { vlog('opening embedded player from', new URL(embed).hostname); location.href = embed; return; }
      if (!v) return;
      vlog('chosen video', describe(v, videos.indexOf(v)), 'score', score(v).toFixed(1), 'of', videos.length);
      { const P = pictureLayout(v); vlog('format', sel.value, 'picture', P.layout, 'sbs', P.sbs && P.sbs.toFixed(2), 'tb', P.tb && P.tb.toFixed(2), 'wrap', JSON.stringify(P.wrap || {})); }
      const sayErr = t => { msg.dataset.err = t ? '1' : ''; say(t); };
      sayErr('');
      try {
        go.disabled = true; go.textContent = 'Starting VR…';
        const err = await enterVR(v, sel.value);
        if (err) sayErr(err.name === 'SecurityError'
          ? 'This site blocks other code from reading its video (or it is DRM-protected), so it cannot be shown in VR.'
          : 'VR stopped: ' + err.message);
      } catch (e) {
        vlog('enter VR failed:', e.name, e.message);
        sayErr(e.name === 'InvalidStateError' && /already an active/i.test(e.message)
          ? 'The site\'s own VR mode is already running. Leave it first (or keep watching in it).'
          : e.message || String(e));
      }
      refresh();
    });

    // When a video is sent from the extension, the app asks: is the main video ready? then: start VR.
    const autoSince = Date.now();
    window.__xrvp.autoReady = () => {
      const v = chosen;
      if (!v || active || go.disabled || v.readyState < 2 || v.videoHeight < 480) return false;
      if (findSiteVRButton()) return false;                     // site's own VR mode: let the user choose
      if (isFinite(v.duration) && v.duration < 90) return false; // probably an ad or preview
      const P = pictureLayout(v);
      return P.sure || Date.now() - autoSince > 8000;            // give the format check a moment
    };
    window.__xrvp.autoGo = () => { if (window.__xrvp.autoReady()) { vlog('starting VR automatically'); go.click(); return true; } return false; };

    const addHost = () => (document.body || document.documentElement).appendChild(host);
    document.body ? addHost() : document.addEventListener('DOMContentLoaded', addHost);
  }

  Object.assign(window.__xrvp, { MODES, guessMode, createRenderer, mul, trs, hitPanel, panelMatrix, drawMenu, menuTarget, MENU_W, MENU_H, drawHelp, helpPanel, HELP_W, HELP_H, HELP_ROWS, analyzeFrame, guessMode, sampleLooks, pictureLayout, formatOrder, makeReadable });
  if (!window.__xrvpNoPanel) buildPanel();
})();
