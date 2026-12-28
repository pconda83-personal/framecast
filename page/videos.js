// page/videos.js: finding the video on the page, and a site's own VR button.
// One part of the page script: page/index.js joins the parts, in order, into one function.
// ---------- finding the video ----------
// The video the user last started themselves (a play right after a click or key press).
// Ads and preview loops start on their own, so this is the best sign of "the one I'm watching".
let userPlayed = null,
  userPlayedAt = 0;
// Skip short clips (App home → Settings): asked from the app once per page (isPreview below).
if (window.__xrvpApp)
  window
    .__xrvpApp('settings')
    .then(s => {
      if (s && 'minclip' in s) window.__xrvpMinClip = s.minclip;
    })
    .catch(() => {});
const onPlay = e => {
  const ua = navigator.userActivation;
  if (e.target instanceof HTMLMediaElement && (!ua || ua.isActive)) {
    userPlayed = e.target;
    userPlayedAt = Date.now();
  }
};
// Videos a site plays off the page and draws itself (DeoVR draws its picture on a canvas, so its
// <video> is never on the page). Caught as they start playing, so Framecast can take them over.
const offPage = new Set();
const sitePlay = HTMLMediaElement.prototype.play;
HTMLMediaElement.prototype.play = function () {
  if (this instanceof HTMLVideoElement && !this.isConnected) offPage.add(this);
  return sitePlay.apply(this, arguments);
};

// Sites whose own player Framecast takes over, instead of using their VR button:
//   play: their play button, pressed for you so the video starts and can be caught (DeoVR)
//   embedded: their video is a YouTube player in the page, opened on YouTube itself (AirPano, 3D Cinema Online)
//   path: only these pages (AirPano's 360° photos are no video: they keep their own VR button)
const TAKE_OVER = {
  'deovr.com': { play: '[class*="firstPlayBtn"]' },
  'airpano.com': { embedded: true, path: /^\/360video\// },
  '3dstreaming.org': { embedded: true },
};
const takeOver = () => {
  const s = TAKE_OVER[location.hostname.replace(/^www\./, '')];
  return s && (!s.path || s.path.test(location.pathname)) ? s : null;
};
// A YouTube player's address (youtube.com/embed/ID) as its YouTube page, where Framecast knows how to
// keep the best quality and recover a stopped player; '' if it isn't one.
const youTubeWatch = url => {
  const id = (String(url).match(/youtube(?:-nocookie)?\.com\/embed\/([\w-]{11})/) || [])[1];
  return id ? 'https://www.youtube.com/watch?v=' + id : '';
};

function collectVideos(doc, out, depth = 0) {
  if (!doc || depth > 4) return;
  if (!doc.__xrvpHooked) {
    doc.__xrvpHooked = true;
    doc.addEventListener('play', onPlay, true);
  }
  doc.querySelectorAll('video').forEach(v => out.push(v));
  doc.querySelectorAll('iframe, frame').forEach(f => {
    try {
      collectVideos(f.contentDocument, out, depth + 1);
    } catch {
      /* blocked frame */
    }
  });
}
function listVideos() {
  const vids = [];
  collectVideos(document, vids);
  offPage.forEach(v => {
    if (v.isConnected || v.ended || !v.currentSrc) offPage.delete(v);
    else vids.push(v);
  }); // on the page now, or done with
  return vids.filter(v => v.readyState > 0 || v.currentSrc);
}
function onScreenArea(v) {
  const r = v.getBoundingClientRect();
  const w = Math.max(0, Math.min(r.right, innerWidth) - Math.max(r.left, 0));
  const h = Math.max(0, Math.min(r.bottom, innerHeight) - Math.max(r.top, 0));
  return w * h;
}
// Whether the site muted a video tells a preview from the real one, so it is remembered when Framecast turns the sound on.
const unmuted = new WeakSet();
const siteMuted = v => v.muted || unmuted.has(v);
function unmute(v) {
  if (v.muted) unmuted.add(v);
  v.muted = false;
}
function score(v) {
  let s = 0;
  if (v === userPlayed) s += 100; // you pressed play on it
  if (!v.paused) s += 10;
  if (!siteMuted(v) && v.volume > 0) s += 6; // ads and previews are usually muted
  if (!v.loop) s += 4; // preview clips loop
  if (isFinite(v.duration) && v.duration > 120) s += 6; // longer than 2 minutes: not an ad
  s += 8 * Math.min(1, onScreenArea(v) / (innerWidth * innerHeight));
  if (v.videoHeight >= 720) s += 2;
  return s;
}
// A VR / goggles button in the site's own video player (it starts the site's own VR mode).
const VR_WORDS = /\b(vr|webxr|cardboard|immersive)\b|enter.?vr|vr.?mode|vrmode|vrbutton|vr.?button/i;
// Only a control in the video player counts: one on the video itself, never a link to another page.
// (A recommended video titled "… VR180 …" isn't a VR button: taking it for one stopped YouTube
// videos from starting in VR.) "On the video" means on the player around it, since many players put
// their buttons in a bar just below the picture. Players drawn without a <video> (360° photo viewers),
// or whose video has no size yet, skip the check.
function findSiteVRButton() {
  const main = pickVideo();
  if (takeOver() || (main && !main.isConnected)) return null; // Framecast plays this site's video itself
  const player = main && (main.closest('[class*="player" i], [id*="player" i]') || main.parentElement || main);
  const mv = player && player.getBoundingClientRect(),
    sized = mv && mv.width > 0 && mv.height > 0;
  const onVideo = r => !sized || (r.left < mv.right && r.right > mv.left && r.top < mv.bottom && r.bottom > mv.top);
  const docs = [document];
  document.querySelectorAll('iframe, frame').forEach(f => {
    try {
      if (f.contentDocument) docs.push(f.contentDocument);
    } catch {}
  });
  for (const doc of docs) {
    const cands = doc.querySelectorAll(
      'button, [role="button"], a, [aria-label], [title], [class*="vr" i], [class*="cardboard" i]',
    );
    for (const el of cands) {
      if (el.closest && el.closest('[data-xrvp]')) continue;
      const cls = typeof el.className === 'string' ? el.className : (el.className && el.className.baseVal) || '';
      // Its label, title, class and id, and its own words when short ("Play in VR" on DeoVR, whose
      // class names are made up, like _playInVrWrapper_gk64r).
      const words = (el.textContent || '').trim();
      const text = [
        el.getAttribute('aria-label'),
        el.getAttribute('title'),
        el.getAttribute('data-title'),
        el.getAttribute('data-tooltip'),
        cls,
        el.id,
        words.length <= 30 ? words : '',
      ]
        .filter(Boolean)
        .join(' ');
      if (!VR_WORDS.test(text)) continue;
      const r = el.getBoundingClientRect();
      if (r.width < 8 || r.height < 8 || r.width > 220 || r.height > 120) continue; // must be a visible, button-sized thing
      const href = el.tagName === 'A' ? el.getAttribute('href') || '' : '';
      if (href && !/^(#|javascript:)/i.test(href)) continue; // a link to another page
      if (doc === document && !onVideo(r)) continue; // not on the video
      return el;
    }
  }
  return null;
}

// A hover preview or an ad, never the main video, even when you started it: shorter than the
// shortest clip setting (App home → Settings, 0-60 s; 30 s at first), or shown small on the page
// (under 400 px wide). On adult sites these were cast in place of the film (300x250, 1-3 s long:
// launcher.log, 2026-12-06). The shown size, not the video's own: YouTube can start at 144p.
const isPreview = v => {
  const min = window.__xrvpMinClip ?? 30,
    w = v.getBoundingClientRect().width;
  return (isFinite(v.duration) && v.duration > 0 && v.duration < min) || (w > 0 && w < 400 && !drawnElsewhere(v, w));
};
// Some sites draw the picture themselves and keep the real video as a dot on the page (Explore POV: 2 pixels wide, its
// picture 4320 high). Nobody shows a preview that small, or gives one that many pixels.
const drawnElsewhere = (v, w) => w <= 10 && v.videoHeight >= 1080 && !siteMuted(v);
// YouTube's hover previews (they can be shown wider than 400 px).
const hoverPreview = v => !!v.closest('#inline-preview-player, ytd-video-preview, #video-preview');
const shownWide = v => v.getBoundingClientRect().width >= 400;
function pickVideo(list = listVideos()) {
  // YouTube's own player is the video, also while a short ad plays in it (the film follows in the same
  // <video>). A muted video with no size on the page is never it while a real player shows: one was
  // cast in its place and was empty a second later (a dark player: launcher.log, 2026-12-23).
  const main = list.find(v => v.closest('#movie_player') && shownWide(v));
  if (main && (!userPlayed || userPlayed === main || !list.includes(userPlayed) || isPreview(userPlayed))) return main;
  const real = list.some(v => shownWide(v) && !hoverPreview(v));
  list = list.filter(
    v =>
      !isPreview(v) && !hoverPreview(v) && !(real && siteMuted(v) && v.isConnected && !v.getBoundingClientRect().width),
  );
  if (!list.length) return null;
  return list.slice().sort((a, b) => score(b) - score(a))[0];
}
