// The page script: what the app adds to every page its browser window opens
// (the "Cast in VR" panel, format detection, and the whole VR view).
//
// It is one function, split into files by job so each is easy to find and read.
// The parts share one scope (a function in vr-session.js can call one in formats.js
// directly), so they must be joined in this order: begin.js opens the function and
// end.js closes it. No bundler: this file just reads and joins them.
//
//   const script = require('./page')();        // the whole page script, as text
//   await page.evaluateOnNewDocument(script);  // what launcher.js does

const fs = require('fs');
const path = require('path');

const FILES = [
  'begin.js',      // opens the function; top frame only, runs once
  '../extension/look.js',  // the picture check, shared with the extension's card
  'formats.js',    // MODES and working out a video's format
  'videos.js',     // finding the video on the page; a site's own VR button
  'math.js',       // 3D math helpers, panel hit-testing
  'renderer.js',   // WebGL: the video as a screen or a 180/360 sphere
  'controllers.js', // your controllers, drawn in VR
  'controls.js',   // what each controller button does (one table for all of it)
  'vr-menu.js',    // in-VR menu and help card
  'captions.js',   // subtitles in VR
  'quality.js',    // asks YouTube for the best quality VR shows smoothly
  'recover.js',    // when the site's player dies in VR, start again at the same moment
  'steady.js',     // start the video only once VR runs smoothly
  'vr-log.js',     // the VR player's log (launcher.log)
  'ads.js',        // skips a YouTube ad when YouTube offers Skip
  'vr-session.js', // VR session, controllers, frame loop
  'bar.js',        // the browser bar: back, forward, reload, address, how far the page has got
  'steps.js',      // what to do when a page can't be cast
  'panel.js',      // the page panel and site helpers
  'starting.js',   // the Starting VR cover while the app starts VR for you
  'end.js',        // exports for tests; closes the function
];

// Each part starts with two "// page/..." lines saying what it is; they are kept (just comments).
function pageScript() {
  return FILES.map(f => fs.readFileSync(path.join(__dirname, f), 'utf8')).join('');
}

module.exports = pageScript;
module.exports.FILES = FILES;
