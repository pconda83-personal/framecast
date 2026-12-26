// page/panel-page.js: what the panel finds out about the page itself: a player from another site in it, whether only your
// own Chrome can play it, its picture for App home, and whether it's for adults.
// One part of the page script: page/index.js joins the parts, in order, into one function.

// A page with no video this long after it loaded says "No video found" (sites may add theirs late).
const NO_VIDEO_MS = 10000;
const NEED_LASTS_MS = 5000;

// ---------- a player from another site ----------
const NOT_A_PLAYER =
  /challenges\.cloudflare|recaptcha|hcaptcha|doubleclick|googlesyndication|facebook\.com\/plugins|platform\.twitter/i;
const A_PLAYER =
  /youtube(-nocookie)?\.com\/embed|player\.vimeo\.com|dailymotion\.com\/embed|player\.twitch\.tv|deovr\.com|\/embed\b|player/i;
// The biggest visible player frame from another site, as an http(s) address, or null.
function findEmbeddedPlayer() {
  let best = null,
    bestArea = 0;
  for (const f of document.querySelectorAll('iframe[src]')) {
    const u = URL.canParse(f.src, location.href) && new URL(f.src, location.href);
    if (!u || !/^https?:$/.test(u.protocol) || u.origin === location.origin || NOT_A_PLAYER.test(u.href)) continue;
    const { width, height } = f.getBoundingClientRect();
    if (width < 320 || height < 180 || getComputedStyle(f).visibility === 'hidden') continue;
    const player = A_PLAYER.test(u.href) || /autoplay|fullscreen/.test(f.allow || '') || f.allowFullscreen;
    if (player && width * height > bestArea) {
      best = u.href;
      bestArea = width * height;
    }
  }
  return best;
}

// A site whose player Framecast takes over (page/videos.js): start its player so its video can be
// caught, or open its YouTube player on YouTube. Once per page. True: another page is opening.
let tookOver = '';
function useSitePlayer(embed) {
  const site = takeOver();
  if (!site || tookOver === location.href) return false;
  const play = site.play && document.querySelector(site.play),
    yt = site.embedded && embed && youTubeWatch(embed);
  if (!play && !yt) return false;
  tookOver = location.href;
  vlog('taking over the site’s player:', play ? 'pressing its play' : 'opening its YouTube video');
  if (play) play.click();
  if (yt) location.href = yt;
  return !!yt;
}

// Sent from the Chrome extension with a time: jump there once the video can seek.
function resumeWhereYouWere(v) {
  const to = window.__xrvpResumeAt;
  if (!to || !v || v.readyState < 1) return;
  const { duration, seekable } = v,
    end = isFinite(duration) ? duration : seekable.length ? seekable.end(seekable.length - 1) : 0;
  if (!(end > to)) return;
  v.currentTime = to;
  vlog('resumed at', to.toFixed(1));
  window.__xrvpResumeAt = 0;
}

// The site's own VR button, or null: outlined for a moment the first time it's seen.
let outlinedVR = null;
function pointOutSiteVR() {
  const button = active ? null : findSiteVRButton();
  if (button && button !== outlinedVR) {
    const old = button.style.outline;
    button.style.outline = '3px solid #ffb74d';
    setTimeout(() => {
      button.style.outline = old;
    }, 6000);
    vlog('site VR button found'); // (not its label: that can name the video)
  }
  outlinedVR = button || null;
  return outlinedVR;
}

// ---------- what only your own Chrome can do ----------
// Did this page come from your own Chrome (the extension)? Then a page that needs you goes back there.
let fromChrome = false;
if (window.__xrvpApp)
  window
    .__xrvpApp('fromchrome')
    .then(v => {
      fromChrome = v === true;
    })
    .catch(() => {});

// What the page needs (page/needs.js), once it has lasted 5 seconds: sign-in and age pages
// settle first. A protected video or a robot check never passes in Framecast's window, so those show at once.
function lastingNeed(need) {
  if (!need) {
    window.__xrvpNeedSince = 0;
    return null;
  }
  const atOnce = need === 'drm' || need === 'robot';
  window.__xrvpNeedSince ||= Date.now() - (atOnce ? NEED_LASTS_MS : 0);
  if (!window.__xrvpNeedLogged) {
    window.__xrvpNeedLogged = true;
    vlog(`needs ${window.__xrvpAlone ? 'you' : 'your own Chrome'} (${need}):`, location.hostname);
  }
  return atOnce || Date.now() - window.__xrvpNeedSince > NEED_LASTS_MS ? need : null;
}

// True the first time it's asked on this page.
const firstTime = flag => !window[flag] && (window[flag] = true);

// Tells the app about it, once per page.
function tellAppOfNeed(need) {
  if (!need || !window.__xrvpApp) return;
  if (need === 'robot') {
    // The app remembers the site (next time you send it from your Chrome, it plays the video file straight
    // away), and plays the file now if this page came with one. Else the step shows, and waits for you to
    // press Open in Computer Browser (page/steps.js).
    if (firstTime('__xrvpFileAsked')) window.__xrvpApp('robotfile', location.href).catch(() => {});
  } else if (fromChrome && firstTime('__xrvpNeedSent')) {
    // Sent from your own Chrome (the extension): the page goes back there for you to do it.
    window.__xrvpApp('backtochrome', { url: location.href, why: need }).catch(() => {});
  }
}

// Still broken after a reload: some sites stop playing in a browser a program runs (YouTube did).
// The app goes to App home and opens the page in your Computer Browser, and the extension remembers
// the site, so from then on its button casts it from there (Cast here).
function moveToYourChrome() {
  if (!window.__xrvpApp || window.__xrvpCastHere || !firstTime('__xrvpStopsSent')) return;
  vlog('the site keeps stopping its video here: opening it in the Computer Browser');
  window.__xrvpApp('backtomine', { url: location.href, why: 'stops' }).catch(() => {});
}

// ---------- watching the page ----------
// Answers whether there is no video at all a while after the page loaded, and nothing else to use (a player in a frame,
// the site's own VR button).
function makeNoVideoCheck() {
  let url = location.href,
    since = Date.now();
  return ({ chosen, embed }) => {
    if (location.href !== url) {
      url = location.href;
      since = Date.now();
    }
    if (active || chosen || embed || document.readyState !== 'complete') return false;
    return Date.now() - since > NO_VIDEO_MS && !findSiteVRButton();
  };
}

// A picture of this page for its tile on the home screen (app/thumbs.js): once its video has played
// a couple of seconds, or 4 seconds after a page with no video opens. The panel (host) hides for that
// moment so it isn't in the picture. Once per address.
function makeThumbs(host) {
  let url = '',
    since = 0,
    done = '';
  const tooEarly = v => (v ? v.paused || v.currentTime < 2 || !v.videoWidth : Date.now() - since < 4000);
  return v => {
    if (location.href !== url) {
      url = location.href;
      since = Date.now();
    }
    if (!window.__xrvpApp || done === url || document.hidden || tooEarly(v)) return;
    done = url;
    const r = v && v.isConnected && v.getBoundingClientRect(); // a video drawn off the page (DeoVR): the whole page
    host.style.visibility = 'hidden';
    window
      .__xrvpApp('thumb', { url, rect: r ? { x: r.x, y: r.y, width: r.width, height: r.height } : null })
      .catch(() => {})
      .finally(() => {
        host.style.visibility = '';
      });
  };
}

// A site that labels itself adult (the RTA label, or a rating of adult/mature) is reported to the
// app, which marks it 18+ so it stays hidden unless adult sites are on (app/library.js).
const RATED_ADULT = /RTA-5042-1996-1400-1577-RTA|^(adult|mature)$/i;
function reportAdult() {
  const rating = document.querySelector('meta[name="rating" i]');
  if (rating && RATED_ADULT.test((rating.content || '').trim()) && window.__xrvpApp)
    window.__xrvpApp('detected', { name: location.hostname.replace(/^www\./, ''), url: location.href });
}
// YouTube's player says which videos have an age limit: those can't be liked. Once for each video.
function watchAgeLimits() {
  let checked = '';
  setInterval(() => {
    const { microformat, videoDetails } = youTubeResponse() || {},
      id = videoDetails?.videoId;
    if (!id || id === checked || !window.__xrvpApp) return;
    checked = id;
    if (microformat?.playerMicroformatRenderer?.isFamilySafe === false)
      window.__xrvpApp('detected', { name: 'YouTube', url: 'https://www.youtube.com/watch?v=' + id, video: true });
  }, 1000);
}
