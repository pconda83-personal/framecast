// The page script: what the app adds to every page its browser window opens
// (the "Cast in VR" panel, format detection, and the whole VR view).
//
// It is one function, split into files by job so each is easy to find and read.
// The parts share one scope (a function in vr-draw.js can call one in formats.js
// directly), so they must be joined in this order: begin.js opens the function and
// end.js closes it. No bundler: this file just reads and joins them.
//
//   const script = require('./page')();        // the whole page script, as text
//   await page.evaluateOnNewDocument(script);  // what launcher.js does

const fs = require('fs');
const path = require('path');

const FILES = [
  'begin.js', // opens the function; top frame only, runs once
  'look.js', // the picture check and the formats
  'formats.js', // MODES and working out a video's format
  'videos.js', // finding the video on the page; a site's own VR button
  'math.js', // 3D math helpers, panel hit-testing
  'quiet.js', // on the headset itself, the page stops drawing during VR
  'picture-file.js', // reads from a video file how its picture is stored
  'picture.js', // how the video's picture is stored, and whether this browser can show it
  'renderer.js', // WebGL: the video as a screen or a 180/360 sphere
  'controllers.js', // your controllers, drawn in VR
  'controls.js', // what each controller button does (one table for all of it)
  'vr-menu.js', // in-VR menu and help card
  'captions.js', // subtitles in VR
  'quality.js', // asks YouTube for the best quality VR shows smoothly
  'recover.js', // when the site's player dies in VR, start again at the same moment
  'steady.js', // start the video only once VR runs smoothly
  'vr-log.js', // the VR player's log (launcher.log)
  'ads.js', // skips a YouTube ad when YouTube offers Skip
  'vr-start.js', // from your press to a VR session: is all ready, asking Chrome, starting again
  'vr-front.js', // in VR: which way is forward, where the menu sits, the short messages
  'vr-ad.js', // in VR during an ad: how long is left, and Skip ad
  'vr-video.js', // the video in VR: starting it, copying its picture, when it dies
  'vr-trouble.js', // in VR: says when there is no picture or VR crawls
  'vr-actions.js', // what each button in VR does; passthrough
  'vr-labels.js', // the labels beside the controller buttons
  'vr-input.js', // your controllers: pointing, dragging, buttons and sticks
  'vr-draw.js', // draws each frame
  'vr-session.js', // one VR session: what those parts share, and the frame loop
  'bar.js', // the browser bar: back, forward, reload, address, how far the page has got
  'steps.js', // what to do when a page can't be cast
  'needs.js', // what a page needs that only your own Chrome can do
  'no-vr.js', // why VR didn't start, in words
  'panel-look.js', // how the page panel looks
  'panel-video.js', // which video on the page it casts, in which format
  'panel-page.js', // what it finds out about the page: a player in a frame, what only your Chrome can do
  'panel-cast.js', // Cast in VR is pressed, and what to do when VR doesn't start
  'panel-wait.js', // waiting for the headset and for your click
  'panel-auto.js', // VR that starts by itself
  'panel.js', // the page panel: puts it there, and keeps it right once a second
  'end.js', // exports for tests; closes the function
];

// Each part starts with two "// page/..." lines saying what it is; they are kept (just comments).
function pageScript() {
  return FILES.map(f => fs.readFileSync(path.join(__dirname, f), 'utf8')).join('');
}

// The same player for the extension's Cast here (a tab of your Computer Browser, for sites whose robot
// check loops in the Framecast Browser): extension/player.js, made by the build (and the tests), not
// kept in Git. The flag tells the panel it has no browser bar and no app behind it.
// Before the page script: __xrvpApp and __xrvpLog, which in the Framecast Browser the app provides,
// here go through the extension (extension/relay.js, then the app's short CAST_HERE_ACTIONS list).
const CAST_HERE_LINK = `window.__xrvpCastHere = true;
(() => {
  let n = 0;
  const waiting = new Map();
  addEventListener('message', e => {
    const d = e.data;
    if (e.source === window && d && d.source === 'framecast-relay' && waiting.has(d.id)) { waiting.get(d.id)(d.result); waiting.delete(d.id); }
  });
  window.__xrvpApp = (action, arg) => new Promise(resolve => {
    const id = ++n;
    waiting.set(id, resolve);
    postMessage({ source: 'framecast-player', id, action, arg }, location.origin);
    setTimeout(() => { if (waiting.delete(id)) resolve(null); }, 15000);   // no answer: as if the app had none
  });
  window.__xrvpLog = m => { window.__xrvpApp('log', String(m)); };
})();
`;
function writeExtensionPlayer(extensionDir) {
  fs.writeFileSync(
    path.join(extensionDir, 'player.js'),
    '// Made from page/*.js by page/index.js writeExtensionPlayer (the build). Do not edit.\n' +
      CAST_HERE_LINK +
      pageScript(),
  );
}

module.exports = pageScript;
module.exports.FILES = FILES;
module.exports.writeExtensionPlayer = writeExtensionPlayer;
