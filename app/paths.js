// Where things are: the app's own files, its data folder, and the browser it drives.
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');
const { CHANNEL, CHANNEL_LABEL } = require('./channel');

const ROOT = path.join(__dirname, '..');                                    // the app's folder
const DATA = path.join(process.env.LOCALAPPDATA || ROOT, CHANNEL.data);   // per-user data (the Beta has its own)
const INSTANCE = path.join(DATA, 'instance.json');   // port + secret of the running app (single instance)
const PROFILE = path.join(DATA, 'profile');          // the app's own Chrome profile (not your normal one)
const START = pathToFileURL(path.join(__dirname, 'start.html')).href;   // the app home page

// Chrome first, Edge if there's no Chrome. XRVP_CHROME: a particular browser (the daily check on the
// newest Chrome uses it: .github/workflows/chrome-check.yml).
const BROWSERS = [
  ...(process.env.XRVP_CHROME ? [process.env.XRVP_CHROME] : []),
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  path.join(process.env.LOCALAPPDATA || '', 'Google\\Chrome\\Application\\chrome.exe'),
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
];
const findBrowser = () => BROWSERS.find(p => fs.existsSync(p));

module.exports = { CHANNEL, CHANNEL_LABEL, ROOT, DATA, INSTANCE, PROFILE, START, BROWSERS, findBrowser };
