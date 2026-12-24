// page/begin.js: the opening of the page script: runs once, in the top frame only.
// One part of the page script: page/index.js joins the parts, in order, into one function.
// Framecast overlay.
// Injected into every page the player's browser window opens. Adds a small
// "Cast in VR" panel that takes the page's video and shows it in SteamVR
// through WebXR, as a big screen or as a 180/360 sphere. In VR, a menu you
// point at with a controller and click with the trigger controls playback.
(() => {
  if (window.top !== window) return;          // top frame only; it reaches into iframes itself
  if (window.__xrvp) return;
  window.__xrvp = {};
  // Some sites (YouTube) only let scripts write HTML through a named policy (Trusted Types). The
  // Framecast Browser turns that off; your own Chrome (Cast here) keeps it on, so Framecast's own
  // panels go through this one. The site's protection stays on for everything else.
  const TT = window.trustedTypes && trustedTypes.createPolicy ? trustedTypes.createPolicy('framecast', { createHTML: s => s }) : null;
  const html = s => (TT ? TT.createHTML(s) : s);

