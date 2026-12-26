// "Save full report": one text file with everything needed to find a problem, for you to read and attach to an email. An
// email link holds only the error; this also has what led up to it: Framecast's own log and SteamVR's. Nothing is sent.
const fs = require('fs');
const os = require('os');
const path = require('path');
const errors = require('./errors');
const { DATA } = require('./paths');
const { LOG } = require('./log');
const { hideDeviceDetails } = require('./device-details');
const { endOf, steamVRLog } = require('./steamvr-log');

const KB = 1024;
const MOST_PROBLEMS = 20;
// The last part of a log, from the start of a line. Private details out.
const lastOf = (file, most) => {
  const text = endOf(file, most);
  const whole = text.length < most ? text : text.slice(text.indexOf('\n') + 1);
  return errors.hidePrivate(hideDeviceDetails(errors.scrub(whole, Infinity))).trim() || '(empty)';
};

function fullReport({ log = LOG, steamvr = steamVRLog() } = {}) {
  const problems = errors.groups().slice(0, MOST_PROBLEMS).map(errors.reportText);
  const part = (title, text) => `\n===== ${title} =====\n${text}`;
  return [
    'Framecast full report',
    'Attach this file to an email to support@framecastvr.com. Read it first if you like: it names the sites you used, but',
    'not pages, video titles, private sites, your Windows name, serial numbers or network addresses.',
    '',
    errors.versions(),
    part('Problems noted', problems.join('\n\n') || 'none'),
    part("Framecast's log", lastOf(log, 250 * KB)),
    part("SteamVR's log", steamvr ? lastOf(steamvr, 150 * KB) : '(not found)'),
  ].join('\n');
}

// Saves it where you'll find it: Downloads, or Framecast's own folder without one. Answers the file.
function saveFullReport({ folder = path.join(os.homedir(), 'Downloads'), now = new Date(), ...logs } = {}) {
  const to = fs.existsSync(folder) ? folder : DATA;
  const time = now.toISOString().slice(0, 19).replace('T', ' ').replace(/:/g, '-');
  const file = path.join(to, `Framecast report ${time}.txt`);
  fs.writeFileSync(file, '\ufeff' + fullReport(logs)); // the mark at the start: Notepad then shows every letter right
  return file;
}

module.exports = { fullReport, saveFullReport };
