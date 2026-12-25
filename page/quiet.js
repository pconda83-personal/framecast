// page/quiet.js: on the headset itself, the web page stops drawing while you watch in VR.
// One part of the page script: page/index.js joins the parts, in order, into one function.
//
// Nobody can see the page then, but the headset has one graphics chip for the page and for VR. With a YouTube 360°
// video playing, VR ran at 20 frames a second at every quality from 1080p to 4K, and at 69 with the video paused
// (headset test, 2026-12-25). YouTube draws its own turned view of the video, and the page around it, for each picture.
// On a PC this does nothing: there the page is on your desk's screen, and the PC draws both easily.

const ON_HEADSET = /Linux/.test(navigator.userAgent); // the Steam Frame's own browser (Framecast Go)

// The page's requestAnimationFrame, which its scripts draw with. While held, its calls wait in order.
const pageFrames = (() => {
  const ask = window.requestAnimationFrame.bind(window),
    cancel = window.cancelAnimationFrame.bind(window);
  let waiting = null, // while held: our number -> the page's function
    lastId = 0;
  const released = new Map(); // our number -> Chrome's, for the ones let go but not run yet
  if (ON_HEADSET) {
    window.requestAnimationFrame = f => {
      if (!waiting) return ask(f);
      waiting.set(--lastId, f); // below zero: never one of Chrome's own numbers
      return lastId;
    };
    window.cancelAnimationFrame = id => {
      if (waiting) waiting.delete(id);
      cancel(released.has(id) ? released.get(id) : id);
      released.delete(id);
    };
  }
  return {
    hold() {
      waiting ||= new Map();
    },
    release() {
      const list = waiting || new Map();
      waiting = null;
      for (const [id, f] of list)
        released.set(
          id,
          ask(t => {
            released.delete(id);
            f(t);
          }),
        );
    },
  };
})();

// Stops the page's drawing, and covers it: Chrome doesn't draw what is behind a solid cover. The video keeps playing,
// and clicks go through (Skip on an ad). Answers a function that puts it all back.
function quietPage() {
  if (!ON_HEADSET) return () => {};
  const cover = Object.assign(document.createElement('div'), { textContent: 'Playing in VR' });
  cover.id = 'framecast-cover';
  cover.popover = 'manual'; // above everything, a full-screen player included
  cover.style.cssText =
    'all:initial;position:fixed;inset:0;width:100vw;height:100vh;z-index:2147483647;pointer-events:none;' +
    'display:grid;place-items:center;background:#000;color:#9aa0a6;font:600 28px system-ui,sans-serif';
  document.documentElement.append(cover);
  cover.showPopover();
  pageFrames.hold();
  return () => {
    pageFrames.release();
    cover.remove();
  };
}
