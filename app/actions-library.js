// The actions that keep or look something up, without touching a browser or VR: favourites, likes, history,
// settings, private videos, error reports and updates. Part of app/actions.js.
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const { log } = require('./log');
const autostart = require('./autostart');
const errors = require('./errors');
const { saveFullReport } = require('./full-report');
const library = require('./library');
const likes = require('./likes');
const updates = require('./updates');
const usage = require('./usage');
const { clipboard } = require('./windows');

const ok = work => {
  work();
  return 'ok';
};

// What to delete when one of these settings is turned off: the day's counts, likes waiting to be sent, the error log.
const KEPT_FOR = { usage: usage.FILE, sharelikes: likes.PENDING, errorlog: errors.FILE };

// Made private: a like you shared before is taken back from the counter (app/likes.js).
const madePrivate = answer => {
  likes.takeBackPrivate().catch(() => {});
  return answer;
};
// The file, selected in File Explorer (or its folder, if there is no such file).
const showInFolder = file => {
  const show = fs.existsSync(file) ? ['/select,', file] : [path.dirname(file)];
  spawn('explorer.exe', show, { detached: true, stdio: 'ignore' }).unref();
};
const errorGroup = fp => errors.groups().find(g => g.fp === fp);

// openInChrome(address): opens it in your own Chrome.
const libraryActions = openInChrome => ({
  // Favourites and likes (app/library.js), shared by the home page and the player.
  favs: () => library.list('favs'),
  likes: () => library.list('likes'),
  history: () => library.list('history'),
  mysites: () => library.list('mysites'),
  // Your own sites (App home → Sites → Add a site): add one, or take it off (on: false).
  mysite(arg) {
    const on = arg?.on !== false;
    return library.has('mysites', arg?.url) === on ? on : library.toggle('mysites', arg);
  },
  fav: arg => library.toggle('favs', arg),
  like: arg => likes.press(arg),
  saved: arg => ({ fav: library.has('favs', arg), like: library.has('likes', arg) }),
  mostliked: () => likes.mostLiked(),
  mostlikedsites: () => likes.mostLikedSites(),
  recentliked: () => likes.recentlyLiked(),
  reportvideo: arg => likes.reportVideo(arg), // Report on a tile in the shared lists
  watched: arg => ok(() => library.watched(arg)),
  clearhistory: () => ok(() => library.clearHistory()),

  settings: () => library.settings(),
  async setsetting(arg) {
    const kept = KEPT_FOR[arg?.name];
    if (kept && !arg.value) fs.rmSync(kept, { force: true });
    const now = library.setSetting(arg);
    if (arg?.name === 'background' && !process.env.XRVP_TEST) await autostart.sync(now.background);
    return now;
  },

  // Private and adult (18+) sites: settings, PIN and marks (app/library.js).
  adult: () => library.adult(),
  setadult: arg => library.setAdult(arg),
  setpin: arg => library.setPin(arg),
  unlock: arg => library.unlock(arg),
  markadult: arg => madePrivate(library.markAdult(arg, 'marked')),
  unmarkadult: arg => library.unmarkAdult(arg),
  markadultvideo: arg => madePrivate(library.markAdultVideo(arg, arg?.on !== false)), // one video: { name, url, on }
  isadult: arg => likes.isAdult(arg),
  // The page carries an adult label, or YouTube says this video has an age limit (video: true) (page/panel-page.js).
  // A labelled site is also hidden, as private; one video isn't. Neither can be liked, and an earlier like goes.
  detected(arg) {
    log('adult label found on', arg?.url);
    library.labelAdult(arg);
    if (arg?.video) return madePrivate(library.adult());
    return madePrivate(library.markAdult(arg, 'detected'));
  },

  // Error reports (app/errors.js): the home page's notice lists what went wrong. Report opens a filled-in email
  // to support in your own Chrome (you see it all and choose to send it); the app itself sends nothing.
  errors: () => errors.pending().map(({ fp, where, message, count, last }) => ({ fp, where, message, count, last })),
  report(fp) {
    const g = fp ? errorGroup(fp) : errors.groups()[0]; // no fingerprint: "Report a problem", with the newest error if any
    openInChrome(errors.supportUrl(g || null));
    if (g) errors.markHandled(g.fp);
    log('opened an error report email');
    return 'ok';
  },
  contact() {
    openInChrome(errors.supportUrl(null, 'question')); // Ask or suggest
    log('opened a question email');
    return 'ok';
  },
  // Save full report: the same email, with a file to attach that also has the logs (app/full-report.js), selected in its folder.
  savereport() {
    const file = saveFullReport();
    openInChrome(errors.supportUrl(errors.groups()[0] || null, 'problem', path.basename(file)));
    showInFolder(file);
    log('saved a full report');
    return path.basename(file);
  },
  copyreport(fp) {
    const g = errorGroup(fp);
    return g ? clipboard('write', errors.reportText(g)) : 'none';
  },
  dismiss: fp => ok(() => errors.markHandled(fp)),
  // Settings → Error log → Open folder: the log, selected in File Explorer (or its folder, if it's empty).
  openlogs() {
    return ok(() => showInFolder(errors.FILE));
  },
  problem: arg => ok(() => usage.problem(arg?.kind, arg?.fix)), // counted for Help improve Framecast

  // Updates (app/updates.js): is there a newer version? Download opens its GitHub release page in your
  // own Chrome; nothing is downloaded or installed by the app.
  update: () => updates.status(),
  async openupdate() {
    const { latest } = await updates.status();
    if (latest && /^https:\/\/github\.com\//.test(latest.url)) {
      openInChrome(latest.url);
      log('opened the update page for', latest.version);
    }
    return 'ok';
  },
  skipupdate: version => ok(() => updates.skip(version)),
  updates(arg) {
    updates.setEnabled(arg === 'on');
    return updates.status();
  },
});

module.exports = { libraryActions };
