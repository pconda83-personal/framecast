// page/formats.js: the video formats (MODES) and working out which one a video is.
// One part of the page script: page/index.js joins the parts, in order, into one function.
// ---------- modes ----------
const MODES = FORMATS; // the formats: page/look.js
const modeById = id => MODES.find(m => m.id === id) || MODES[0];

// ---------- working out the format ----------
// 0) A YouTube ad is a flat video, whatever comes after it.
// 1) A format picked in the extension's card, or one you picked for this page before.
// 2) On YouTube, whether its player says the video is around you (youTubeFormat). Whether it is 3D, the picture tells.
// 3) The picture itself: a 3D video has two nearly identical halves (left/right or top/bottom),
//    and a 360° picture's left and right edges join up.
// 4) Words in the title/address (360, 180, SBS, TB, VR...) and the picture's shape.
const pageAddress = () => location.origin + location.pathname + location.search;
// Until 25 December 2026 formats were kept under xrvpMode. On YouTube those were picks against a wrong picture.
const pageKey = () => 'xrvpPick:' + pageAddress();
const oldPageKey = () => 'xrvpMode:' + pageAddress();
const onYouTube = () => /(^|\.)youtube(-nocookie)?\.com$/.test(location.hostname);
const adShowing = () => !!document.querySelector('#movie_player.ad-showing');
const rememberMode = id => {
  if (adShowing()) return; // picked for the ad, not for the video after it
  try {
    localStorage.setItem(pageKey(), id);
    localStorage.setItem('xrvpModeSite', id);
  } catch {}
};
// "Auto" in the format list: forget what was picked for this page.
const forgetMode = () => {
  window.__xrvpWantMode = null;
  try {
    localStorage.removeItem(pageKey());
    localStorage.removeItem(oldPageKey());
  } catch {}
};
// window.__xrvpWantMode: a format you picked in the extension's card for this video (app/browser.js).
// It is kept for next time, like a format picked in the player. (The card's own guess is
// window.__xrvpGuessMode: used this once, never remembered; see guessMode.)
const rememberedMode = () => {
  if (window.__xrvpWantMode) {
    rememberMode(window.__xrvpWantMode);
    return window.__xrvpWantMode;
  }
  try {
    return localStorage.getItem(pageKey()) || (onYouTube() ? null : localStorage.getItem(oldPageKey()));
  } catch {
    return null;
  }
};
const siteMode = () => {
  try {
    return localStorage.getItem('xrvpModeSite');
  } catch {
    return null;
  }
};

// What is playing in this video element: YouTube plays the ad, the video and the next video all in the same one.
const playingNow = video => [video.currentSrc, pageAddress(), adShowing()].join(' ');
const looks = new WeakMap(); // video -> { of: playingNow, sbs: [], tb: [], wrapMono: [], wrapSbs: [], wrapTb: [], lastAt, lastT }
// A video file from another site can't be copied into VR until it's loaded in "readable" (CORS)
// mode; the app then adds the permission header (launcher.js allowVideoReading). This reloads it
// that way at the same point. If that fails, it goes back to how it was. Resolves true / false.
function makeReadable(video) {
  if (video.__xrvpReadable) return video.__xrvpReadable;
  const src = video.currentSrc || video.src;
  if (!/^https?:/i.test(src) || video.crossOrigin) return Promise.resolve(false);
  const t = video.currentTime,
    playing = !video.paused,
    hadSrcAttr = !!video.getAttribute('src');
  const reload = () => {
    if (hadSrcAttr) video.src = src;
    else video.load();
  };
  vlog('reloading the video so VR may read its picture');
  video.__xrvpReadable = new Promise(resolve => {
    const finish = ok => {
      video.removeEventListener('loadeddata', onOk);
      video.removeEventListener('error', onErr);
      const resume = () => {
        try {
          video.currentTime = t;
        } catch {}
        if (playing) video.play().catch(() => {});
      };
      if (ok) {
        resume();
        looks.delete(video);
      } // format detection can look at the picture now
      else {
        // put it back as it was
        video.removeAttribute('crossorigin');
        video.addEventListener('loadedmetadata', resume, { once: true });
        reload();
      }
      vlog(ok ? 'video is readable now' : 'this site does not allow its video to be read');
      resolve(ok);
    };
    const onOk = () => finish(true),
      onErr = () => finish(false);
    video.addEventListener('loadeddata', onOk);
    video.addEventListener('error', onErr);
    video.crossOrigin = 'use-credentials';
    reload();
  });
  return video.__xrvpReadable;
}

// The picture check itself (lookAtFrame, layoutFrom, modeFrom) is page/look.js.
// Look at a few different moments of the video (one frame can be a black or plain title card).
function sampleLooks(video) {
  if (!video || video.readyState < 2 || video.seeking || !video.videoWidth) return;
  let L = looks.get(video);
  if (!L || L.of !== playingNow(video))
    looks.set(
      video,
      (L = {
        of: playingNow(video),
        sbs: [],
        tb: [],
        wrapMono: [],
        wrapSbs: [],
        wrapTb: [],
        lastAt: 0,
        lastT: -1,
        tries: 0,
        blocked: false,
      }),
    );
  if (L.blocked || L.tries >= 8 || performance.now() - L.lastAt < 1500 || video.currentTime === L.lastT) return;
  L.lastAt = performance.now();
  L.lastT = video.currentTime;
  L.tries++;
  try {
    const a = lookAtFrame(video);
    for (const k of ['sbs', 'tb', 'wrapMono', 'wrapSbs', 'wrapTb']) if (a[k] !== null) L[k].push(a[k]);
  } catch {
    L.blocked = true;
  }
}
const avg = a => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
function pictureLayout(video) {
  const L = looks.get(video);
  if (!L || L.of !== playingNow(video) || (!L.sbs.length && !L.tb.length)) return { layout: null };
  const sbs = avg(L.sbs),
    tb = avg(L.tb),
    n = Math.max(L.sbs.length, L.tb.length);
  const layout = layoutFrom(sbs, tb);
  const wr = k => (L[k].length ? avg(L[k]) > 0.5 : false);
  return { layout, sure: n >= 2, sbs, tb, wrap: { mono: wr('wrapMono'), sbs: wr('wrapSbs'), tb: wr('wrapTb') } };
}
// What YouTube's own player knows about the video on this page; null elsewhere.
function youTubeResponse() {
  try {
    return document.getElementById('movie_player')?.getPlayerResponse?.() || null;
  } catch {
    return null;
  }
}
// What it says about the format, so nothing has to be guessed:
//   { mode: a format id or null, cube: true for YouTube's cube map (page/renderer.js) }
// Each stream has a projectionType: RECTANGULAR (a normal video), EQUIRECTANGULAR (a 360°
// panorama; _THREED_TOP_BOTTOM for 3D) or MESH (YouTube's cube map for 360°; also used for VR180,
// which YouTube marks as only part of a sphere: playerConfig.vrConfig.partialSpherical).
// MESH doesn't say whether there are two eyes' pictures in it, and YouTube often sends one eye of a 3D video (seen
// 2026-12-25), so layout, from the picture, decides. Not known yet: 2D, as one picture split over two eyes hurts.
// Not YouTube, or nothing known: { mode: null, cube: false }.
function youTubeFormat(layout = null) {
  const r = youTubeResponse();
  const kinds = ((r && r.streamingData && r.streamingData.adaptiveFormats) || []).map(f => f.projectionType);
  const partial = !!(r && r.playerConfig && r.playerConfig.vrConfig && r.playerConfig.vrConfig.partialSpherical);
  if (kinds.includes('MESH'))
    return { mode: (partial ? '180' : '360') + (layout === 'sbs' ? 'sbs' : 'mono'), cube: !partial };
  if (kinds.includes('EQUIRECTANGULAR_THREED_TOP_BOTTOM')) return { mode: '360tb', cube: false };
  if (kinds.includes('EQUIRECTANGULAR_THREED_LEFT_RIGHT')) return { mode: '360sbs', cube: false };
  if (kinds.includes('EQUIRECTANGULAR')) return { mode: '360mono', cube: false };
  return { mode: null, cube: false };
}

function guessMode(video) {
  if (adShowing()) return 'flat';
  const P = pictureLayout(video),
    yt = youTubeFormat(P.layout).mode;
  let src = '';
  try {
    src = decodeURIComponent(video.currentSrc || video.src || '');
  } catch {
    src = video.currentSrc || '';
  }
  const id =
    yt ||
    modeFrom({
      layout: P.layout,
      wrap: P.wrap,
      text: (video.dataset.title || '') + ' ' + src + ' ' + document.title,
      ar: video.videoWidth && video.videoHeight ? video.videoWidth / video.videoHeight : 0,
    });
  // A format picked before wins, except Flat on a video that clearly says 360° or 180°: that pick only
  // ever came from a format box left on Flat (a DeoVR 360° video, 2026-12-06).
  const mem = rememberedMode();
  if (mem && MODES.some(m => m.id === mem) && !(mem === 'flat' && /^(360|180)/.test(id || ''))) return mem;
  if (MODES.some(m => m.id === window.__xrvpGuessMode)) return window.__xrvpGuessMode; // what the card showed
  if (id) return id;
  const site = siteMode(); // nothing to go on: the format last used on this site
  const ar = video.videoWidth / video.videoHeight || 2,
    around = Math.abs(ar - 2) < 0.2 || Math.abs(ar - 1) < 0.1; // the shapes of videos around you
  return MODES.some(m => m.id === site && (m.kind === 'screen' || around)) ? site : 'flat';
}
// The order the in-VR Format button goes through: best guess, then the formats most like it.
function formatOrder(video, current) {
  const g = guessMode(video),
    P = pictureLayout(video);
  const lay = P.layout === 'sbs' ? 'sbs' : P.layout === 'tb' ? 'tb' : P.layout === 'mono' ? null : undefined;
  const ids = [current, g];
  if (lay !== undefined)
    MODES.forEach(m => {
      if (m.stereo === lay) ids.push(m.id);
    });
  ['180sbs', 'sbs3d', 'flat', '360mono', '360tb', '360sbs', 'tb3d', '180mono'].forEach(id => ids.push(id));
  return [...new Set(ids.filter(Boolean))];
}
