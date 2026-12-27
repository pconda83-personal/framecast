// The app's log (launcher.log in the app folder), for troubleshooting.
// It names sites but not the pages or videos you watched: every web address in a message
// is cut down to its site name. It is kept under ~512 KB.
const fs = require('fs');
const path = require('path');
const { ROOT } = require('./paths');

const LOG = process.env.XRVP_LOG || path.join(ROOT, 'launcher.log'); // XRVP_LOG: tests log elsewhere
const siteOnly = s =>
  String(s).replace(/\b(?:https?|framecast(?:-beta)?|xrplayer(?:-beta)?):\/\/[^\s"'<>]*/gi, u => {
    try {
      return new URL(u).hostname || 'link';
    } catch {
      return 'link';
    }
  });
try {
  if (fs.statSync(LOG).size > 512 * 1024) {
    const keep = fs.readFileSync(LOG, 'utf8').slice(-256 * 1024);
    fs.writeFileSync(LOG, keep.slice(keep.indexOf('\n') + 1));
  }
} catch {}
// While the app works on a request from the extension, every line carries that click's reference
// (#k3f9), the same one the extension logs, so one click can be followed from end to end.
let current = '';
const forRequest = ref => {
  current = ref || '';
};
// A website can send words of any length, and taking private details out of a report is slow on very long ones.
const LONGEST = 8000;
const log = (...a) =>
  fs.appendFileSync(
    LOG,
    `[${new Date().toISOString()}] ${current ? '#' + current + ' ' : ''}${siteOnly(a.join(' ')).slice(0, LONGEST)}\n`,
  );

module.exports = { log, forRequest, currentRef: () => current, siteOnly, LOG };
