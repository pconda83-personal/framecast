// The app's log (launcher.log in the app folder), for troubleshooting.
// It names sites but not the pages or videos you watched: every web address in a message
// is cut down to its site name. It is kept under ~512 KB.
const fs = require('fs');
const path = require('path');
const { ROOT } = require('./paths');

const LOG = process.env.XRVP_LOG || path.join(ROOT, 'launcher.log');   // XRVP_LOG: tests log elsewhere
const siteOnly = s => String(s).replace(/\b(?:https?|framecast(?:-beta)?|xrplayer(?:-beta)?):\/\/[^\s"'<>]*/gi, u => {
  try { return new URL(u).hostname || 'link'; } catch { return 'link'; }
});
try {
  if (fs.statSync(LOG).size > 512 * 1024) {
    const keep = fs.readFileSync(LOG, 'utf8').slice(-256 * 1024);
    fs.writeFileSync(LOG, keep.slice(keep.indexOf('\n') + 1));
  }
} catch {}
const log = (...a) => fs.appendFileSync(LOG, `[${new Date().toISOString()}] ${siteOnly(a.join(' '))}\n`);

module.exports = { log, siteOnly, LOG };
