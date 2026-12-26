// page/vr-ad.js: the card in VR while a YouTube ad plays: how long is left, and Skip ad once YouTube offers it.
// One part of the page script: page/index.js joins the parts, in order, into one function.

const AD_CARD = { w: 760, h: 140, metres: 0.42 };
const AD_CARD_LOOK_MS = 200;

// What the card says now, or null: no ad. skip: YouTube offers Skip, so the card can be pressed.
function adState(video) {
  if (!adShowing()) return null;
  const left = Math.ceil(video.duration - video.currentTime); // YouTube plays the ad in the video's own element
  return {
    words: skipBusy ? 'Skipping…' : isFinite(left) && left > 0 ? `Ad · ${left} s left` : 'Ad',
    skip: maySkip && !skipBusy && !!skipOffered(),
  };
}

function drawAdCard(ctx, { words, skip }, hover) {
  const { w, h } = AD_CARD;
  panel(ctx, w, h, h / 2);
  text(ctx, words, skip ? 44 : w / 2, h / 2, 42, WHITE, 600, skip ? 'left' : 'center', skip ? 360 : w - 80);
  if (!skip) return;
  const button = { x: 430, y: 16, w: w - 446, h: h - 32 };
  round(ctx, button, button.h / 2);
  ctx.fillStyle = hover ? '#6B9BFF' : ACCENT;
  ctx.fill();
  text(ctx, 'Skip ad', button.x + button.w / 2, h / 2, 46, WHITE, 700, 'center');
}

// Low on the right, as on YouTube, clear of the menu and the messages.
function adPlace(head, square) {
  const front = inFront(head, 1.3, 0.16, square);
  return { ...front, c: add(front.c, front.r, 0.5), w: AD_CARD.metres, h: (AD_CARD.metres * AD_CARD.h) / AD_CARD.w };
}

// tidyAd(head, now): each frame, before drawing. st.ad: what shows now, { words, skip, at }, or null.
function makeAdCard(vr) {
  const { st, r } = vr;
  const canvas = Object.assign(document.createElement('canvas'), { width: AD_CARD.w, height: AD_CARD.h });
  const tex = r.makeTex(ON_HEADSET);
  let lookedAt = -Infinity,
    drawn = '';
  function tidyAd(head, now) {
    if (now - lookedAt < AD_CARD_LOOK_MS) return;
    lookedAt = now;
    const ad = adState(vr.video);
    if (!ad) return void (st.ad = null);
    st.ad = { ...ad, at: st.ad?.at || adPlace(head, vr.screenMode !== 'normal') }; // it keeps its place for the whole ad
    const hover = st.hover === 'skipad',
      picture = JSON.stringify([ad, hover]);
    if (picture === drawn) return;
    drawn = picture;
    drawAdCard(canvas.getContext('2d'), ad, hover);
    r.upload(tex, canvas);
  }
  return { adTex: tex, tidyAd };
}
