// page/begin.js: the opening of the page script: runs once, in the top frame only.
// One part of the page script: page/index.js joins the parts, in order, into one function.
// XR Video Player overlay.
// Injected into every page the player's browser window opens. Adds a small
// "Play in VR" panel that takes the page's video and shows it in SteamVR
// through WebXR, as a big screen or as a 180/360 sphere. In VR, a menu you
// point at with a controller and click with the trigger controls playback.
(() => {
  if (window.top !== window) return;          // top frame only; it reaches into iframes itself
  if (window.__xrvp) return;
  window.__xrvp = {};

