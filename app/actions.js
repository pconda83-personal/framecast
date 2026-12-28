// The app's buttons (from the page panel, the VR menu and the start page), called by the page as
// window.__xrvpApp(action, arg). makeAppAction() gets what it needs from browser.js.
// Those that only keep or look something up are in app/actions-library.js.
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const { ROOT, DATA } = require('./paths');
const { log, currentRef } = require('./log');
const { CHANNEL } = require('./channel');
const { webUrl, linkFromMessage } = require('./requests');
const { startCopy } = require('./new-copy');
const {
  SKIP_CLASSES,
  pressSkipAd,
  pressCast,
  focusAppWindow,
  focusOwnChrome,
  restartOwnChrome,
  reconnectOwnChromeVR,
  ownChromeStart,
} = require('./windows');
const steamvr = require('./steamvr');
const { openSteamVRDesktop, hideSteamVRMenu, startSteamVR } = steamvr;
const steamvrLog = require('./steamvr-log');
const { makeOneBrowser } = require('./one-browser');
const { makeRoomColour } = require('./room-colour');
const { extensionOrigin } = require('./instance');
const background = require('./background');
const selfUpdate = require('./self-update');
const updates = require('./updates');
const usage = require('./usage');
const thumbs = require('./thumbs');
const { controllerModel } = require('./controller-models');
const { isYouTubeSite, isYouTubeVideo } = require('./youtube');
const buttons = require('./buttons');
const { libraryActions } = require('./actions-library');

// How long a window may take to answer after VR before the app calls it frozen (tests make it short).
const FROZEN_MS = Number(process.env.XRVP_FROZEN_MS) || 10000;
// How long after you pick a video in Framecast it may start VR in your Chrome by itself (time to put the headset on).
const PICK_MS = 3 * 60000;
// The window isn't restarted twice within this time, so a headset that's really off doesn't loop.
const RESTART_AGAIN_MS = 2 * 60000;
// Your Chrome is reconnected to VR at most this often: a site could ask for it too.
const RECONNECT_AGAIN_MS = 60000;

const SKIP_AD = SKIP_CLASSES.map(c => '.' + c).join(', ');

const wait = ms => new Promise(r => setTimeout(r, ms));
const once = make => {
  let made;
  return () => (made ??= make());
};
const siteOf = url => new URL(url).hostname;
const seconds = t => Math.max(0, Number(t) || 0);

// Inter, the app's font (app/fonts, SIL Open Font License), as base64 for the page script.
const interFont = once(() => fs.readFileSync(path.join(ROOT, 'app', 'fonts', 'InterVariable.woff2'), 'base64'));

// Asked by pages on their own, some of them every few seconds: not logged as buttons you pressed.
const QUIET = new Set([
  'fromchrome',
  'robotfile',
  'font',
  'controllermodel',
  'buttons',
  'buttonpresses',
  'roomcolour',
  'thumb',
  'thumbs',
  'skipad',
  'skipadhere',
  'presscast',
  'keeppress',
  'vrfirst',
  'vrstarting',
  'vrstarted',
  'vrheld',
  'vrcheck',
  'vrended',
  'vrstatus',
  'updateprogress',
]);

// browser: the app's puppeteer browser; exe: Chrome's path; goHome(): opens the app home in the app's tab;
// openPage(url, extra): opens a web page in the app's tab and starts VR there.
// open, focusChrome and press stand in for Windows in tests.
function makeAppAction({
  browser,
  exe,
  goHome,
  openPage,
  fromChrome = () => false,
  playSentFile = async () => false,
  open = args => spawn(exe, args, { detached: true, stdio: 'ignore' }).unref(),
  focusChrome = focusOwnChrome,
  press = pressCast,
}) {
  let picked = null; // the YouTube video you just picked here, until VR was started for it: { at, inFront }
  let reconnectedAt = 0; // when your Chrome was last reconnected to VR
  const vrWatch = once(steamvrLog.makeWatcher); // SteamVR's own log, read around each VR start (app/steamvr-log.js)
  const oneBrowser = once(makeOneBrowser);
  const roomColour = once(makeRoomColour);

  // Which browser asked: only the Framecast Browser's own pages come with a page; your Chrome's ask through the extension.
  const whose = page => (page ? 'framecast' : 'own');

  const home = () => goHome().catch(e => log('home failed:', e.message));

  // In your own Chrome, in a new tab: through the extension's back.html, which marks the Framecast button so its
  // card says what to do (why). Without the extension, the page just opens. ref: the same click in the extension's log.
  const sendToChrome = (url, why) => {
    const ext = extensionOrigin();
    open([ext ? `${ext}/back.html?why=${why}&ref=${currentRef()}#${encodeURIComponent(url)}` : url]);
  };

  // The tab showing this address.
  const tabAt = async url => url && (await browser.pages()).find(p => p.url() === url);

  // After you leave VR, Chrome sometimes hangs: in the headset test (2026-12-06) the window froze for a
  // minute, then SteamVR crashed. 3 s after leaving, the app asks the window for a tiny picture; no picture
  // within 10 s means it's frozen, so the app restarts it on the page you were on (to: {url, t}; null: App home).
  function watchAfterVR(to) {
    const answers = async () => {
      const [p] = await browser.pages();
      await p.screenshot({ type: 'jpeg', quality: 1, clip: { x: 0, y: 0, width: 8, height: 8 } });
    };
    setTimeout(async () => {
      const alive = answers().then(
        () => true,
        () => true, // an error is an answer: only silence means frozen
      );
      if (await Promise.race([alive, wait(FROZEN_MS)])) return;
      if (restartedLately()) return log('window froze after VR, soon after a restart: not restarting');
      log('window froze after VR: restarting it');
      restartApp(to ? { kind: 'page', ...to } : { kind: 'home' });
    }, 3000).unref();
  }

  const actions = {
    // ---------- what pages ask as they load ----------
    fromchrome: () => fromChrome(),
    robotfile: url => playSentFile(webUrl(url)), // a robot check: remember the site; its video file instead
    font: () => interFont(),
    controllermodel: hand => controllerModel(hand), // 'left' / 'right': the Steam Frame model, for VR
    // Tile pictures (app/thumbs.js): a page asks for its picture to be taken; the home screen reads them.
    async thumb(arg) {
      const tab = await tabAt(webUrl(arg?.url));
      if (!tab) return 'no page';
      const r = arg.rect;
      const rect = r && [r.x, r.y, r.width, r.height].every(Number.isFinite) ? r : null;
      await thumbs.capture(tab, tab.url(), rect).catch(e => log('tile picture failed:', e.message));
      return 'ok';
    },
    thumbs: arg => thumbs.forUrls(arg),

    // ---------- ads and starting VR for you ----------
    // YouTube shows its Skip button (page/ads.js): press it with a real mouse click, which YouTube accepts (a click
    // from page code it ignores), then check it really went away. The app finds the button itself on that page,
    // so a page can't use this to click anything else.
    async skipad(arg) {
      const url = webUrl(arg);
      const tab = await tabAt(url);
      const button = tab && (await tab.$(SKIP_AD));
      if (!button || !(await button.evaluate(b => !!b.offsetParent))) return 'no button'; // none, or not shown yet
      try {
        await button.click();
        await wait(500);
        const gone = await tab.evaluate(sel => !document.querySelector(sel)?.offsetParent, SKIP_AD);
        log(gone ? 'ad skipped on' : 'ad Skip pressed but the ad is still there on', siteOf(url));
        return gone ? 'skipped' : 'not skipped';
      } catch (e) {
        log('ad skip failed:', e.message);
        return 'failed';
      }
    },
    // The same while you cast from your own Chrome: the app can't reach into it, so Windows presses the button.
    async skipadhere(className) {
      const r = await pressSkipAd(className);
      log('ad: Skip in your Chrome:', r);
      return r;
    },
    // You pressed Cast in VR during an ad, and VR starts when it is over (page/ads.js adOver). Chrome forgets a press
    // after about 5 s; anything the app runs in the page counts as one again. Only on YouTube.
    async keeppress(_, page) {
      if (!page || !isYouTubeSite(page.url())) return null;
      return page.evaluate(() => 'kept');
    },
    // You picked a YouTube video in Framecast and it's now ready in your Chrome: your click was here, but Chrome
    // starts VR only from one on its own page. So Windows presses Framecast's Cast in VR there, once per pick.
    // arg: { button, url }; the extension fills in the tab's own address.
    async presscast(arg) {
      const pick = picked;
      if (!pick || Date.now() - pick.at > PICK_MS || !isYouTubeVideo(arg?.url)) return 'not picked';
      picked = null;
      await pick.inFront; // Chrome starts VR only from the window in front
      const r = await press(arg.button);
      log('picked in Framecast: Cast in VR in your Chrome:', r);
      return r;
    },

    // ---------- while VR starts, runs and ends ----------
    // Around a VR start the app copies SteamVR's side of the story into the log, so a VR that shows nothing can be
    // explained afterwards (app/steamvr-log.js).
    // Just before VR: the browser that casts goes first in SteamVR, else it loses the picture (app/one-browser.js).
    vrfirst: (_, page) => oneBrowser()(whose(page)),
    vrstarting(_, page) {
      picked = null; // you started VR yourself: nothing left to press
      vrWatch().mark();
      roomColour()('off', whose(page)); // left on when the last VR's tab was closed
      return 'ok';
    },
    vrstarted(format) {
      usage.counted(format);
      setTimeout(() => vrWatch().report('4 s after VR started'), 4000);
      return 'ok';
    },
    // A moment into VR: does SteamVR still show this browser's picture? The page can't tell.
    vrheld: () => ({ dropped: !!vrWatch().read().problem }),
    // The page's VR is still covered a few seconds in: is it the SteamVR menu, or did SteamVR take the
    // view away from Chrome? Answers what went wrong ('' if SteamVR's log shows nothing wrong).
    vrcheck: () => vrWatch().report('VR still covered').problem,
    vrended(_, page) {
      roomColour()('off', whose(page));
      vrWatch().report('VR ended');
      return 'ok';
    },
    // VR ended without the user leaving (SteamVR took it, page/vr-start.js recoverVR): start it again
    // on that page, as the app does for a new video (a real user gesture, which Chrome needs).
    vrrestart(_, page) {
      if (!page) return 'ok';
      setTimeout(async () => {
        const started = await page.evaluate(() => !window.__xrvp.session && window.__xrvp.autoGo()).catch(() => false);
        log(
          started
            ? 'VR started again after SteamVR ended it'
            : 'VR not started again (already on, or the video is not ready)',
        );
      }, 1000); // let SteamVR finish switching first
      return 'ok';
    },
    // The Frame buttons Chrome doesn't pass on (X, Y, Menu, View, D-pad), while VR is on: app/buttons.js.
    // Your Chrome's player has no page here (null): it collects the presses with 'buttonpresses'.
    buttons(arg, page) {
      if (arg === 'on') buttons.start(page || null);
      else buttons.stop();
      return 'ok';
    },
    buttonpresses: () => buttons.take(),
    // Passthrough without restarting VR (app/room-colour.js): arg is { want, chrome: Chrome's version }.
    roomcolour: (arg, page) => roomColour()(arg?.want, whose(page), arg?.chrome),

    // ---------- SteamVR ----------
    // The panel's SteamVR line: { steamvr: 'on' | 'off' | 'missing', headset: 'on' | 'off' | '' (unknown), steam: 'on' | 'signin' | 'off' }.
    async vrstatus() {
      const [up, steam] = await Promise.all([steamvr.steamVRRunning(), steamvr.steamState()]);
      if (!up) return { steamvr: steamvr.findVrcmd() ? 'off' : 'missing', headset: '', steam };
      return { steamvr: 'on', headset: steamvrLog.headsetState(), steam };
    },
    // Cast in VR found no headset; or 'early': you pressed the Framecast button, so it's ready by your click.
    async startsteamvr(arg) {
      const r = await startSteamVR();
      if (arg === 'early') return r;
      if (r === 'started') usage.problem('steamvroff');
      if (r === 'missing') usage.problem('steamvrmissing');
      // SteamVR runs but the page sees no headset: its log says whether the headset is off (else
      // Chrome lost its link to SteamVR, which only a browser restart mends).
      if (r === 'running' && steamvrLog.headsetState() === 'off') {
        usage.problem('noheadset');
        return 'noheadset';
      }
      return r;
    },
    async dashboard() {
      await openSteamVRDesktop();
      return 'ok';
    },
    async hidedash() {
      await hideSteamVRMenu();
      return 'ok';
    },
    // A protected video, full screen in your Computer Browser: seen in the headset on SteamVR's desktop
    // view. SteamVR first, if it's off: its menu can't open until it's up (tried for up to 40 s).
    async bigscreen() {
      if ((await startSteamVR()) === 'missing') return 'missing';
      for (let i = 0; i < 10 && !(await openSteamVRDesktop()); i++) await wait(4000);
      return 'ok';
    },

    // ---------- pages in the Framecast Browser ----------
    // App home (from VR: also show the desktop view, so you see the app's window in the headset).
    async home(from) {
      await home();
      focusAppWindow();
      if (from === 'fromvr') {
        await openSteamVRDesktop();
        watchAfterVR(null);
      }
      return 'ok';
    },
    // Go straight to VR (a tile on App home): open the page in view, then cast it after a short
    // countdown on the page, so you see it load and can stop it.
    async play(arg) {
      const url = webUrl(arg);
      if (url) await openPage(url, { visible: true });
      return url ? 'ok' : 'bad url';
    },
    // Your Chrome couldn't show the video (the site won't let it be read; page/panel-cast.js): the Framecast Browser
    // can, so the page opens there at that moment, in front, and casts from there. stay: don't send it back.
    async framecast(arg) {
      const url = webUrl(arg?.url);
      if (!url) return 'bad url';
      log('cast here could not read the video: opening it in the Framecast Browser:', siteOf(url));
      await openPage(url, { t: seconds(arg.t), visible: true, stay: true });
      focusAppWindow();
      return 'ok';
    },
    // The site's player died in VR (page/recover.js): open the page again at that moment, in the same
    // format, and start VR there. Not awaited: the page asking is the one being replaced.
    reopen(arg) {
      const url = webUrl(arg?.url);
      if (!url) return 'bad url';
      const t = seconds(arg.t);
      const mode = String(arg.mode || '');
      log('player stopped: opening it again at', t + 's');
      openPage(url, { t, mode, picked: !!mode, stay: true }).catch(e => log('reopen failed:', e.message));
      return 'ok';
    },
    // Leave VR to the Framecast Browser (the VR menu's tile): the app's window stays on the page you
    // were watching, in front, and the headset shows the desktop so you see it.
    async browser(arg) {
      focusAppWindow();
      await openSteamVRDesktop();
      const url = webUrl(arg?.url);
      watchAfterVR(url && { url, t: seconds(arg.t) });
      return 'ok';
    },
    // Framecast's window lost its link to SteamVR (page/panel-cast.js): only restarting this Chrome mends it.
    // The app starts again with the page (at arg.t) and this copy closes. If it was restarted just now, the
    // page says to close and reopen Framecast instead.
    restartwindow(arg) {
      const url = webUrl(arg?.url);
      if (!url) return 'bad url';
      if (restartedLately()) {
        log('lost SteamVR again soon after a restart: not restarting');
        return 'recent';
      }
      restartApp({ kind: 'page', url, t: seconds(arg.t) });
      return 'restarting';
    },
    close() {
      setTimeout(() => browser.close().catch(() => process.exit(0)), 300);
      return 'ok';
    },

    // ---------- your own Chrome (the Computer Browser) ----------
    // Back to your Chrome: bring its window to the front; only if none is open, start Chrome.
    async chrome() {
      const code = await focusOwnChrome();
      const did = { 0: 'brought Chrome to the front', 2: 'no Chrome window, starting it' };
      log('back to Chrome:', did[code] || `focus failed (${code})`);
      if (code === 2) open([]);
      await openSteamVRDesktop();
      return 'ok';
    },
    // Leave VR to your own Chrome: the extension brought its tab to the front; the headset shows the
    // desktop so you see it.
    async backtotab() {
      await openSteamVRDesktop();
      return 'ok';
    },
    // Open this page in your own Chrome (its normal profile): a new tab in your open window.
    openinchrome(arg) {
      const url = webUrl(arg);
      if (!url) return 'bad url';
      open([url]);
      log('opened in normal Chrome:', siteOf(url));
      return 'ok';
    },
    // The page needs your own Chrome (arg.why: robot check, sign-in, age check, protected video; page/panel-page.js):
    // it goes back there, and the app goes home.
    async backtochrome(arg) {
      const url = webUrl(arg?.url);
      if (!url) return 'bad url';
      const why = ['robot', 'signin', 'age', 'drm'].includes(arg.why) ? arg.why : 'robot';
      sendToChrome(url, why);
      log(`back to normal Chrome (${why}):`, siteOf(url));
      await home();
      return 'ok';
    },
    // Open in Computer Browser: Framecast goes home, then the page opens in your own Chrome, in front, so you don't
    // have to find it. The extension casts that site from there from then on. arg is { url, why }, or the address
    // alone (the step's button at a robot check, which loops here: page/steps.js).
    async backtomine(arg) {
      const reasons = {
        robot: 'robot check',
        stops: 'the site kept stopping its video', // page/panel-page.js
        youtube: 'YouTube plays there', // a YouTube video you picked here, app/youtube.js
      };
      const { url: address, why: reason } = typeof arg === 'object' && arg ? arg : { url: arg };
      const url = webUrl(address);
      const why = Object.hasOwn(reasons, reason) ? reason : 'robot';
      if (!url) return 'bad url';
      await home();
      sendToChrome(url, why);
      const inFront = wait(1500) // in front of the app's window once it has opened
        .then(focusChrome)
        .catch(() => {});
      picked = why === 'youtube' ? { at: Date.now(), inFront } : null;
      log(`opened in your Computer Browser (${reasons[why]}):`, siteOf(url));
      return 'ok';
    },
    // The Framecast button, before SteamVR starts: was your Chrome open across a SteamVR restart, after
    // using VR? Then its link is broken, and the panel restarts it first (app/steamvr-log.js staleChrome).
    async stalechrome() {
      if (process.env.XRVP_TEST) return false; // the end-to-end test: your own Chrome is never looked at, nor restarted
      const start = await ownChromeStart();
      const stale = !!start && steamvrLog.staleChrome(start, await steamvr.steamVRRunning());
      if (stale) log('your Chrome was open across a SteamVR restart: its link to SteamVR is broken');
      return stale;
    },
    // The headset is connected but your Chrome, open since before SteamVR, doesn't see it: reconnect it to VR
    // (app/windows.js).
    async reconnectvr() {
      if (process.env.XRVP_TEST) return 'test'; // the end-to-end test never touches your own Chrome
      if (Date.now() - reconnectedAt < RECONNECT_AGAIN_MS) return 'recent';
      reconnectedAt = Date.now();
      const r = await reconnectOwnChromeVR();
      log('your Chrome does not see the connected headset: reconnecting it to VR:', r);
      return r;
    },
    // Your Chrome lost SteamVR: restart it (you said yes in the page; app/windows.js says how).
    async restartbrowser(arg) {
      if (process.env.XRVP_TEST) return 'test';
      const stale = arg === 'stalelink';
      const r = await restartOwnChrome();
      if (r === 'ok') usage.problem(stale ? 'stalelink' : 'lostlink', 'restart'); // here: the page asking closes with Chrome
      log(
        'restart your Chrome' + (stale ? ' (open across a SteamVR restart):' : ':'),
        r === 'ok' ? 'closed and started again with your tabs' : r,
      );
      return r;
    },
    // Adding the extension: Chrome's extensions page in your own Chrome, and the folder to load,
    // shown selected in File Explorer (it can be dragged onto that page).
    extsetup() {
      const folder = path.join(ROOT, 'extension');
      open(['chrome://extensions/']);
      spawn('explorer.exe', ['/select,', folder], { detached: true, stdio: 'ignore' }).unref();
      log('extension setup: opened the extensions page and the folder');
      return folder;
    },

    installupdate: installUpdate,
    updateprogress: () => selfUpdate.progress(),

    ...libraryActions(url => open([url])),
  };

  // page: the tab that asked (puppeteer Page), or null when your own Chrome asked.
  const appAction = async (action, arg, page) => {
    if (!Object.hasOwn(actions, action)) {
      log('unknown app button:', String(action).slice(0, 30));
      return null; // the page takes this as "the app can't do that"
    }
    if (!QUIET.has(action)) log('app button:', action);
    return actions[action](arg, page);
  };
  appAction.watchAfterVR = watchAfterVR; // for tests
  appAction.known = Object.keys(actions); // for tests
  return appAction;
}

// When the app last restarted its window, kept in a file so the new copy knows it too.
const RESTARTED = path.join(DATA, 'restarted.json');
function restartedLately() {
  try {
    return Date.now() - JSON.parse(fs.readFileSync(RESTARTED, 'utf8')).at < RESTART_AGAIN_MS;
  } catch {
    return false;
  }
}
// The Update button: the new version takes over once this copy has closed (app/self-update.js).
async function installUpdate() {
  const { latest } = await updates.status();
  if (!latest?.file) return 'there is no newer version to install';
  const answer = await selfUpdate.install(latest);
  if (answer === 'restarting') {
    background.willBeReplaced();
    setTimeout(() => process.exit(0), 1500); // time for the home page to say so
  }
  return answer;
}

// Starts a new copy of the app with this request (it waits for this one to end), then closes this one.
function restartApp(req) {
  background.willBeReplaced(); // by this new copy, not by the one without a window
  fs.writeFileSync(RESTARTED, JSON.stringify({ at: Date.now() }));
  log('restarting the window with', req.url ? `${siteOf(req.url)} at ${Math.round(req.t)}s` : 'App home');
  startCopy([linkFromMessage(req, CHANNEL.scheme), '--trusted', '--after=' + process.pid]);
  setTimeout(() => process.exit(0), 300); // the window closes with this process; the new copy opens its own
}

module.exports = { makeAppAction, SKIP_AD };
