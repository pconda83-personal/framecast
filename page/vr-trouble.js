// page/vr-trouble.js: while you watch in VR, says so when there is no picture or VR crawls, and logs what may explain it.
// One part of the page script: page/index.js joins the parts, in order, into one function.
const NO_PICTURE_SECONDS = 3;
// VR once drew 1 to 4 pictures a second for 90 seconds, with a small video and nothing slow of ours; the next video ran at
// 72 (Steam Frame, 2026-12-26). The cause isn't known, and starting again helped.
const CRAWL_FRAMES = 15,
  CRAWL_SECONDS = 6,
  CRAWL_WORN = 2; // of those seconds, with your head moving: SteamVR also draws slowly for a headset nobody wears

function makeTrouble(vr) {
  let blind = 0,
    crawl = 0,
    worn = 0,
    told = false;
  const tell = (what, words, about) => {
    told = true; // once: the same words again and again would only be in the way
    vlog(what + ':', about);
    vreport(what, { name: 'VRTrouble', message: about });
    vr.flash(words, 12000);
  };

  // What else on the page keeps the headset busy. Numbers only, never what or where.
  function pageLoad() {
    const all = selector => [...document.querySelectorAll(selector)];
    const playing = all('video').filter(v => v !== vr.video && !v.paused).length;
    return `${all('canvas').length} canvases, ${all('iframe').length} frames, ${playing} other videos playing, ${navigator.hardwareConcurrency} cores`;
  }

  return {
    second(s) {
      const { video, session } = vr;
      if (told || session.visibilityState !== 'visible') return;
      blind = !video.videoWidth && !video.paused && video.readyState >= video.HAVE_CURRENT_DATA ? blind + 1 : 0;
      if (blind === NO_PICTURE_SECONDS)
        return void pictureFormat(video).then(format =>
          tell('no picture', 'Sound only: this browser can’t show this video’s picture. Hold B to leave', format),
        );
      const slow = s.frames < CRAWL_FRAMES;
      crawl = slow ? crawl + 1 : 0;
      worn = slow ? worn + (s.worn ? 1 : 0) : 0;
      if (crawl >= CRAWL_SECONDS && worn >= CRAWL_WORN)
        tell('VR crawls', 'VR is very slow. Hold B to leave, then start the video again', pageLoad());
    },
  };
}
