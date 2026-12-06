// Framecast: the app's entry point.
// Opens a dedicated Chrome/Edge window and adds the "Play in VR" panel (the page script in page/)
// to every page it shows. The work is in app/:
//   paths.js     where things are          instance.js  single instance, local ports
//   log.js       launcher.log              requests.js  checking links passed in
//   browser.js   Chrome launch, pages      actions.js   the app's buttons
//   steamvr.js   SteamVR helpers           windows.js   clipboard, window focus
//   setup.js     first-run setup           native-host.js  how the extension starts the app
//   migrate.js   moving over from the old name (XR Video Player)
//   start.html   the app home page         uninstall.ps1   removes it again
const { log } = require('./app/log');
const { findBrowser } = require('./app/paths');
const { requestFromArgs } = require('./app/requests');
const { handOver, closeOtherChannels } = require('./app/instance');
const { launch, run } = require('./app/browser');
const errors = require('./app/errors');
const migrate = require('./app/migrate');

// Anything that goes wrong and isn't handled is kept for an error report (app/errors.js).
process.on('uncaughtException', e => { errors.record('launcher', e); log('error:', e.stack || e.message); process.exit(1); });
process.on('unhandledRejection', e => { errors.record('launcher (async)', e); log('error (async):', (e && e.stack) || e); });

async function main() {
  const args = process.argv.slice(2);
  const wanted = requestFromArgs(args.filter(a => a !== '--trusted'));
  // Only our extension's helper passes --trusted. Anything else (a framecast:// link, which any
  // website can try to open) shows the address and waits for you to click Open.
  if (wanted && wanted.kind !== 'home' && !args.includes('--trusted')) wanted.confirm = true;
  // Already running? Hand the link over and quit.
  if (await handOver(wanted)) { log('handed to running app:', wanted ? wanted.url : '(start page)'); return process.exit(0); }
  // The other Framecast (Beta or normal) open? It closes: one at a time. Not in tests: that would close yours.
  if (!process.env.XRVP_TEST) await closeOtherChannels();

  // Renamed from XR Video Player: move the old install's data over before anything uses it.
  const moved = migrate.moveOldData();
  if (moved === 'busy') { log('old app still open: asked to close it'); migrate.askToCloseOldApp(); return process.exit(0); }
  if (moved === 'moved') log('moved the old XR Video Player data over');

  // First run (or the folder moved): register the extension helper, the framecast:// link and shortcuts.
  let welcome = moved === 'moved' ? 'renamed' : false;   // the start page says so once (app/browser.js)
  // XRVP_TEST: the end-to-end test runs the real app, but leaves this PC's registry and shortcuts alone.
  if (process.env.XRVP_TEST) log('test run: setup skipped');
  else try {
    const s = require('./app/setup.js').setup();
    if (s.changed) log(s.firstRun ? 'first run: set up the extension helper, link and shortcuts' : 'setup updated for this folder');
    if (s.firstRun) welcome = 'first';
  } catch (e) { log('setup failed:', e.message); errors.record('setup', e); }

  const exe = findBrowser();
  if (!exe) throw new Error('Chrome or Edge not found.');
  const browser = await launch(exe, wanted);
  log('started', exe);
  return run(browser, wanted, exe, welcome);
}

main().catch(e => { errors.record('launcher', e); log('error:', e.stack || e.message); process.exit(1); });
