// YouTube videos play in your Computer Browser. YouTube stops a video after about a minute in a browser that a
// program runs, as Framecast's own window is (headset tests, 2026-12-05 and 2026-12-24). Framecast doesn't hide
// from that check: a video you pick here opens in your own Chrome, where the Framecast button casts it.

const VIDEO = /^\/(watch$|shorts\/[\w-]|live\/[\w-])/;

// Any page on youtube.com.
function isYouTubeSite(url) {
  try {
    return /(^|\.)youtube\.com$/.test(new URL(url).hostname);
  } catch {
    return false;
  }
}

// Is this the page of one YouTube video (not a channel, a search or the front page)?
function isYouTubeVideo(url) {
  let u;
  try {
    u = new URL(url);
  } catch {
    return false;
  }
  if (!/^https?:$/.test(u.protocol)) return false;
  if (u.hostname === 'youtu.be') return u.pathname.length > 1;
  if (!/^((www|m)\.)?youtube\.com$/.test(u.hostname)) return false;
  return VIDEO.test(u.pathname) && (u.pathname !== '/watch' || u.searchParams.has('v'));
}

// hasExtension(): can your Chrome cast? Without the extension the video stays here, which beats not casting.
// send(url): opens it in your Chrome.
function makeHandOver({ hasExtension, send }) {
  let staying = false,
    last = { url: '', at: 0 };
  // true if this address was sent to your Chrome. The same one twice within 5 s (a redirect) opens once.
  const check = url => {
    if (staying || !isYouTubeVideo(url) || !hasExtension()) return false;
    if (url === last.url && Date.now() - last.at < 5000) return true;
    last = { url, at: Date.now() };
    send(url);
    return true;
  };
  return {
    check,
    // Videos that must stay in this window: one you sent here from your Chrome, or one already playing here.
    stay: on => {
      staying = !!on;
    },
    // Every way to reach a video in the window: a tile, a typed address, or a click while browsing YouTube
    // (which changes the address without loading a page).
    watch: page =>
      page.on('framenavigated', frame => {
        if (frame === page.mainFrame()) check(frame.url());
      }),
  };
}

module.exports = { isYouTubeSite, isYouTubeVideo, makeHandOver };
