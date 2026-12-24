// page/captions.js: subtitles in VR. The site's subtitles, drawn under the picture in the headset.
// One part of the page script: page/index.js joins the parts, in order, into one function.

// ---------- Subtitles ----------
// YouTube draws its subtitles on the web page, not in the video picture, so the headset never
// showed them. This reads them from the page (YouTube's caption text, or a video's own subtitle
// track on other sites) and draws them on a strip at the bottom of the VR picture.
//
// On and off is the site's own switch: YouTube's CC button, or the video's subtitle track. So
// turning them on in VR (More → Subtitles) also turns them on in the page, and the other way round.
const CAPTION_W = 1600,
  CAPTION_H = 220; // the strip's picture, in pixels (about 7 : 1)

// The words on screen right now, one string per line ('' when there are none).
function captionText(video) {
  const yt = document.querySelectorAll('.ytp-caption-window-container .caption-visual-line');
  if (yt.length)
    return [...yt]
      .map(l => l.textContent.trim())
      .filter(Boolean)
      .join('\n');
  for (const track of video.textTracks || []) {
    if (track.mode !== 'showing' || !track.activeCues) continue;
    return [...track.activeCues]
      .map(c => (c.text || '').replace(/<[^<>]+>/g, ''))
      .join('\n')
      .trim();
  }
  return '';
}

// YouTube's CC button, when this video has subtitles (YouTube hides or disables it otherwise).
const ytCaptionButton = () => {
  const b = document.querySelector('.ytp-subtitles-button');
  return b && b.offsetParent && b.getAttribute('aria-disabled') !== 'true' ? b : null;
};
const subtitleTracks = video =>
  [...(video.textTracks || [])].filter(t => t.kind === 'subtitles' || t.kind === 'captions');

// Subtitles for one VR session: available() (does this video have any), on(), toggle(), and
// update(): call it every frame; it redraws the strip only when the words change.
function makeCaptions(video, r) {
  const canvas = document.createElement('canvas');
  canvas.width = CAPTION_W;
  canvas.height = CAPTION_H;
  const tex = r.makeTex(false);
  let shown = null,
    checkedAt = 0;

  // The words, centred, white on a dark rounded box sized to the text (at most two lines).
  function draw(text) {
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, CAPTION_W, CAPTION_H);
    const lines = text.split('\n').slice(-2);
    if (!text) {
      r.upload(tex, canvas);
      return;
    }
    let px = 64;
    do ctx.font = `600 ${px}px ${FONT}`;
    while (Math.max(...lines.map(l => ctx.measureText(l).width)) > CAPTION_W - 80 && (px -= 4) > 28);
    const lineH = px * 1.25,
      w = Math.max(...lines.map(l => ctx.measureText(l).width)) + 56,
      h = lines.length * lineH + 28;
    ctx.fillStyle = 'rgba(0,0,0,.72)';
    ctx.beginPath();
    ctx.roundRect((CAPTION_W - w) / 2, CAPTION_H - h, w, h, 18);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    lines.forEach((l, i) => ctx.fillText(l, CAPTION_W / 2, CAPTION_H - h + 14 + lineH * (i + 0.5)));
    r.upload(tex, canvas);
  }

  return {
    tex,
    available: () => !!ytCaptionButton() || subtitleTracks(video).length > 0,
    on: () => {
      const b = ytCaptionButton();
      return b ? b.getAttribute('aria-pressed') === 'true' : subtitleTracks(video).some(t => t.mode === 'showing');
    },
    toggle() {
      const b = ytCaptionButton();
      if (b) {
        b.click();
        return;
      }
      const tracks = subtitleTracks(video),
        turnOn = !tracks.some(t => t.mode === 'showing');
      tracks.forEach((t, i) => {
        t.mode = turnOn && i === 0 ? 'showing' : 'disabled';
      });
    },
    // Reads the page four times a second (cheap), redraws only on a change. True if there are words.
    update(now) {
      if (now - checkedAt < 250) return !!shown;
      checkedAt = now;
      const text = captionText(video);
      if (text !== shown) {
        shown = text;
        draw(text);
      }
      return !!text;
    },
  };
}

// Where the strip goes: on a flat screen, across the bottom of the picture (like a TV); around you
// (180° / 360°), 2.5 m ahead and a little below eye level, turning with the picture.
function captionMatrix(mode, screen, view, head, aspect) {
  const turn = mul(rotYaw(view.yaw || 0), rotPitch(view.pitch || 0));
  if (mode.kind === 'sphere') {
    return anchored(view, mul(turn, trs(0, -0.55, -2.5, 1.6, (1.6 * CAPTION_H) / CAPTION_W, 1)), head);
  }
  const w = screen.width * 0.8,
    h = (w * CAPTION_H) / CAPTION_W,
    bottom = screen.y - screen.width / aspect / 2;
  return anchored(view, mul(turn, trs(0, bottom + h * 0.6, -screen.dist + 0.01, w, h, 1)));
}
const rotYaw = a => {
  const c = Math.cos(a),
    s = Math.sin(a);
  return new Float32Array([c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1]);
};
const rotPitch = a => {
  const c = Math.cos(a),
    s = Math.sin(a);
  return new Float32Array([1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1]);
};
