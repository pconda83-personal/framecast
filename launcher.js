// Framecast: the app's entry point.
// Opens a dedicated Chrome window and adds the "Cast in VR" panel (the page script in page/)
// to every page it shows. The work is in app/:
//   paths.js     where things are          instance.js  single instance, local ports
//   log.js       launcher.log              requests.js  checking links passed in
//   browser.js   Chrome launch, pages      actions.js   the app's buttons
//   steamvr.js   SteamVR helpers           windows.js   clipboard, window focus
//   background.js  without a window: casting from your own Chrome while Framecast is closed
//   autostart.js   starting that with Windows
//   self-update.js  the Update button      reload-extension.js  Chrome's copy of the extension, after it
//   setup.js     first-run setup           native-host.js  how the extension starts the app
//   migrate.js   moving over from the old name (XR Video Player)
//   start.html   the app home page         uninstall.ps1   removes it again
const { log } = require('./app/log');
const { findBrowser } = require('./app/paths');
const { requestFromArgs } = require('./app/requests');
const { handOver, closeOtherChannels, whatIsOpen } = require('./app/instance');
const { launch, run } = require('./app/browser');
const errors = require('./app/errors');
const background = require('./app/background');
const migrate = require('./app/migrate');
const selfUpdate = require('./app/self-update');
const { reloadExtension } = require('./app/reload-extension');

// Anything that goes wrong and isn't handled is kept for an error report (app/errors.js).
process.on('uncaughtException', e => {
  errors.record('launcher', e);
  log('error:', e.stack || e.message);
  process.exit(1);
});
process.on('unhandledRejection', e => {
  errors.record('launcher (async)', e);
  log('error (async):', (e && e.stack) || e);
});

// --after=<pid>: started by the app restarting its window (app/actions.js restartApp); wait (up to
// 10 s) until that copy has ended, so its window and ports are free.
async function waitForOldCopy(args) {
  const pid = Number((args.find(a => a.startsWith('--after=')) || '').slice(8));
  if (!pid) return;
  const alive = () => {
    try {
      process.kill(pid, 0);
      return true;
    } catch {
      return false;
    }
  };
  for (let i = 0; i < 50 && alive(); i++) await new Promise(r => setTimeout(r, 200));
  await new Promise(r => setTimeout(r, 1000)); // Chrome lets go of the profile
}

async function main() {
  const all = process.argv.slice(2);
  await waitForOldCopy(all);
  // --finish-update=<app folder>: this is the new version, started by the old one to take its place.
  const target = (all.find(a => a.startsWith('--finish-update=')) || '').slice('--finish-update='.length);
  if (target) {
    await selfUpdate.finish(target);
    return process.exit(0);
  }
  selfUpdate.cleanUp();
  const args = all.filter(a => !a.startsWith('--after='));
  // --quiet: no window (app/background.js). One is enough, and it never takes the place of an open window.
  const quiet = args.includes('--quiet');
  if (quiet && (await whatIsOpen())) return process.exit(0);
  const wanted = requestFromArgs(args.filter(a => a !== '--trusted'));
  // Only our extension's helper passes --trusted. Anything else (a framecast:// link, which any
  // website can try to open) shows the address and waits for you to click Open.
  if (wanted && wanted.kind !== 'home' && !args.includes('--trusted')) wanted.confirm = true;
  // Already running? Hand the link over and quit.
  if (await handOver(wanted)) {
    log('handed to running app:', wanted ? wanted.url : '(start page)');
    return process.exit(0);
  }
  // The other Framecast (Beta or normal) open? It closes: one at a time. Not in tests: that would close yours.
  if (!process.env.XRVP_TEST) await closeOtherChannels();

  // Renamed from XR Video Player: move the old install's data over before anything uses it.
  const moved = migrate.moveOldData();
  if (moved === 'busy') {
    log('old app still open: asked to close it');
    migrate.askToCloseOldApp();
    return process.exit(0);
  }
  if (moved === 'moved') log('moved the old XR Video Player data over');

  // First run (or the folder moved): register the extension helper, the framecast:// link and shortcuts.
  let welcome = moved === 'moved' ? 'renamed' : false; // the start page says so once (app/browser.js)
  let oldExtension = ''; // the extension this folder had before an update: Chrome still runs that one
  // XRVP_TEST: the end-to-end test runs the real app, but leaves this PC's registry and shortcuts alone.
  if (process.env.XRVP_TEST) log('test run: setup skipped');
  else
    try {
      const s = require('./app/setup.js').setup();
      if (s.changed)
        log(
          s.firstRun ? 'first run: set up the extension helper, link and shortcuts' : 'setup updated for this folder',
        );
      if (s.firstRun) welcome = 'first';
      oldExtension = s.oldExtension;
    } catch (e) {
      log('setup failed:', e.message);
      errors.record('setup', e);
    }

  const exe = findBrowser();
  if (!exe) throw new Error('Google Chrome not found. Framecast needs it: https://www.google.com/chrome');
  const { background: stayReady } = require('./app/library').settings();
  if (!process.env.XRVP_TEST)
    await require('./app/autostart')
      .sync(stayReady)
      .catch(e => log('starting with Windows:', e.message));
  // Started by Windows, left over from when that was on: nobody asked, so it goes.
  if (quiet && !stayReady) return process.exit(0);
  // A cast from your own Chrome needs no window of ours either: it's ready sooner, and nothing covers your video.
  if (quiet || (wanted && wanted.kind === 'casthere')) return background.run(wanted, exe);
  await reloadExtension(exe, oldExtension); // before our window opens, so that one ends up in front
  const browser = await launch(exe, wanted);
  log('started', exe);
  await handOver(null, { onlyQuiet: true }); // one that started meanwhile, as an earlier window closed
  return run(browser, wanted, exe, welcome);
}

main().catch(e => {
  errors.record('launcher', e);
  log('error:', e.stack || e.message);
  process.exit(1);
});
