// page/vr-front.js: what is in front of you in VR: which way is forward, where the screen and the menu sit, and the
// short messages. One part of the page script: page/index.js joins the parts, in order, into one function.

// Where the screen sits (More → Screen), remembered. normal: level in front, as always. lying
// (Lying down): where you look, square to your head; it glides to where you look once you've settled
// somewhere else (followHead, page/math.js). locked: fixed in front of your eyes, moving with your head.
const SCREEN_MODES = ['normal', 'lying', 'locked'];
const savedScreenMode = () => {
  const saved = localStorage.getItem('xrvpScreen');
  return SCREEN_MODES.includes(saved) ? saved : 'normal';
};
const MENU_SHOWN_MS = 6000; // without a hand on it, while the video plays

function makeFront(vr) {
  const { st, view, r } = vr;
  let follow = null; // Lying down: where the screen is, and whether you've looked away (followHead)
  const toastCanvas = document.createElement('canvas');
  toastCanvas.width = TOAST_W;
  toastCanvas.height = TOAST_H;
  const toastTex = r.makeTex(ON_HEADSET);

  const headOf = h => ({
    p: [h.position.x, h.position.y, h.position.z],
    q: [h.orientation.x, h.orientation.y, h.orientation.z, h.orientation.w],
  });
  // The screen where you look now (Lying down, Locked), or level in front (Normal).
  const place = head => {
    follow = vr.screenMode === 'lying' && head ? { ...headOf(head), away: null, glide: null } : null;
    view.anchor = vr.screenMode !== 'normal' && head ? new Float32Array(head.matrix) : null;
  };
  // Each frame: Locked follows your head; Lying down once you've settled somewhere new.
  const keepUp = head => {
    if (vr.screenMode === 'locked') view.anchor = new Float32Array(head.matrix);
    else if (follow) view.anchor = poseMatrix(followHead(follow, headOf(head), performance.now()));
  };

  // The video starts where you look. SteamVR's forward is wherever you faced when you last centred it, so the video
  // could start behind you (founder, headset, 2026-12-26). Everything is placed from vr.ref, so turn and move that.
  // moment: 'start' or 'video'. You may look elsewhere while VR settles, so it's done once more as the video shows.
  // Answers your head as seen from there, or null when the headset doesn't say.
  const faceYou = (frame, pose, moment) => {
    if (st.faced === moment) return pose;
    st.faced = moment;
    const turn = facing(pose.transform.matrix),
      hadMenu = !!st.menu;
    vr.ref = vr.ref.getOffsetReferenceSpace(new XRRigidTransform(turn.position, turn.orientation));
    vlog('facing you: turned', Math.round(turn.degrees), 'degrees');
    if (st.toast) st.toast.at = null;
    st.ad = null; // drawn again in front of you
    st.menu = null;
    const now = frame.getViewerPose(vr.ref);
    if (!now) return null;
    place(now.transform);
    if (hadMenu) showMenu(now.transform);
    return now;
  };
  // You centred the view in SteamVR: its forward is right again, and yours is asked for at the next frame.
  vr.ref.addEventListener('reset', e => {
    vr.ref = e.target;
    st.faced = '';
  });

  // The menu, in front of where you look, below eye level.
  function showMenu(head = vr.lastHead) {
    if (!head) return;
    if (!st.menu)
      st.menu = { ...inFront(head, 1.2, 0.38, vr.screenMode !== 'normal'), w: 1.3, h: (1.3 * MENU_H) / MENU_W };
    st.menuUntil = performance.now() + MENU_SHOWN_MS;
    st.menuDirty = true;
  }

  // A short message in the menu's top line for two seconds ("Not rotated").
  // open: also open the menu to show it (for news you didn't ask for, like a quality step down).
  const flash = (text, ms = 2000, open = false) => {
    st.flash = text;
    st.flashUntil = performance.now() + ms;
    st.flashOpen = open;
    st.menuDirty = true;
  };
  // The message in front of you, on its own.
  const message = (words, ms) => {
    const until = performance.now() + ms;
    if (st.toast?.words === words) {
      st.toast.until = until;
      return;
    }
    drawToast(toastCanvas.getContext('2d'), words);
    r.upload(toastTex, toastCanvas);
    st.toast = { words, until, at: st.toast?.at }; // keeps its place while presses follow
  };
  // What a controller press did ("⏸ Paused", "+10 s"): in the menu's top line, and on its own
  // message in front of you while the menu is hidden. Logged, so a headset test shows each press.
  const say = (words, ms = 1500) => {
    flash(words, ms);
    vlog('control:', words);
    message(words, ms);
  };

  // Each frame: what has been up long enough goes, what waits to be shown comes.
  function tidyFront(head, now) {
    if (st.flash && now > st.flashUntil) {
      st.flash = null;
      st.menuDirty = true;
    }
    if (st.toast && (now > st.toast.until || st.menu)) st.toast = null; // with the menu open, its top line says it
    if (st.toast && !st.toast.at) {
      // placed once, in front of you, a little below eye level
      const w = 0.5;
      st.toast.at = panelMatrix(inFront(head, 1.4, 0.22, vr.screenMode !== 'normal'), w, (w * TOAST_H) / TOAST_W);
    }
    if (vr.notice && !st.menu) showMenu(head);
    if (st.flashOpen) {
      st.flashOpen = false;
      if (!st.menu) showMenu(head);
    }
    const busy = vr.notice || st.hover || st.sheet || vr.video.paused;
    if (st.menu && !busy && now > st.menuUntil) st.menu = null;
    if (!st.menu) st.sheet = null;
  }

  return { place, keepUp, faceYou, showMenu, flash, message, say, tidyFront, toastTex };
}
