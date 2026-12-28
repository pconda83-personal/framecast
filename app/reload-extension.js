// After an update, Chrome still runs the extension it read from the app's folder before. The extension can read its
// folder again by itself, so the app opens its page updated.html in your own Chrome: it does that, and the tab closes.
// Only when that is sure to work: your Chrome is open (closed, it reads the folder when it starts), and the extension
// it runs is the one that was in this folder until now. Otherwise the extension finds out at your next cast
// (extension/background.js ready).
const { spawn } = require('child_process');
const { log } = require('./log');
const { runningExtension } = require('./instance');
const { extensionId } = require('./setup');
const { ownChromeStart } = require('./windows');

// was: the version that was in the folder before the update ('' if it didn't change).
async function reloadExtension(
  exe,
  was,
  { chromeOpen = ownChromeStart, open = url => spawn(exe, [url], { detached: true, stdio: 'ignore' }).unref() } = {},
) {
  const { origin, version } = runningExtension();
  const ours = 'chrome-extension://' + extensionId(); // not the Web Store's: Chrome updates that one
  if (!was || version !== was || origin !== ours || !(await chromeOpen())) return false;
  log('update: your Chrome reads the extension again');
  open(ours + '/updated.html');
  return true;
}

module.exports = { reloadExtension };
