// The app's buttons (from the page panel, the VR menu and the start page), called by the page as
// window.__xrvpApp(action, arg). makeAppAction() gets what it needs from browser.js.
const path = require('path');
const { spawn } = require('child_process');
const { ROOT } = require('./paths');
const { log, currentRef } = require('./log');
const { webUrl } = require('./requests');
const {
  pressSkipAd,
  pressCast,
  clipboard,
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
const errors = require('./errors');
const updates = require('./updates');
const library = require('./library');
const likes = require('./likes');
const usage = require('./usage');
const thumbs = require('./thumbs');
const { controllerModel } = require('./controller-models');
const { isYouTubeVideo } = require('./youtube');
const buttons = require('./buttons');

// How long a window may take to answer after VR before the app calls it frozen (tests make it short).
const FROZEN_MS = Number(process.env.XRVP_FROZEN_MS) || 10000;

// YouTube's Skip ad button (the same names as SKIP_AD in page/ads.js).
const SKIP_AD = '.ytp-skip-ad-button, .ytp-ad-skip-button, .ytp-ad-skip-button-modern';

// browser: the app's puppeteer browser; exe: Chrome's path; goHome(): opens the app home in the app's tab;
// openPage(url): opens a web page in the app's tab and starts VR there.
// Inter, the app's font (app/fonts, SIL Open Font License), as base64 for the page script. Read once.
let interB64 = null;
const interFont = () =>
  interB64 ||
  (interB64 = require('fs')
    .readFileSync(path.join(ROOT, 'app', 'fonts', 'InterVariable.woff2'))
    .toString('base64'));

// How long after you pick a video in Framecast it may start VR in your Chrome by itself (time to put the headset on).
const PICK_MS = 3 * 60000;

// open, focusChrome and press stand in for Windows in tests.
function makeAppAction({
  browser,
  exe,
  goHome,
  openPage,
  fromChrome = () => false,
  playSentFile = async () => false,
  open = null,
  focusChrome = focusOwnChrome,
  press = pressCast,
}) {
  let picked = null; // the YouTube video you just picked here, until VR was started for it: { at, inFront }
  let reconnectedAt = 0; // when your Chrome was last reconnected to VR
  const startChrome = open || (args => spawn(exe, args, { detached: true, stdio: 'ignore' }).unref());
  // SteamVR's own log, read around each VR start (app/steamvr-log.js). Made on first use.
  let vrWatch = null;
  let colour = null;
  const roomColour = (...args) => (colour || (colour = makeRoomColour()))(...args);
  const watcher = () => vrWatch || (vrWatch = steamvrLog.makeWatcher());
  let oneBrowser = null;
  const putFirst = () => oneBrowser || (oneBrowser = makeOneBrowser());

  // After you leave VR, Chrome sometimes hangs: in the headset test (2026-12-06) the window froze for a
  // minute, then SteamVR crashed. 3 s after leaving, the app asks the window for a tiny picture; no picture
  // within 10 s means it's frozen, so the app restarts it on the page you were on (to: {url, t}; null: App
  // home). Not twice in 2 minutes, like restartwindow below.
  function watchAfterVR(to) {
    setTimeout(async () => {
      const drawn = (async () => {
        const [p] = await browser.pages();
        await p.screenshot({ type: 'jpeg', quality: 1, clip: { x: 0, y: 0, width: 8, height: 8 } });
      })().then(
        () => true,
        () => true,
      ); // an error is an answer: only silence means frozen
      if (await Promise.race([drawn, new Promise(r => setTimeout(() => r(false), FROZEN_MS))])) return;
      if (Date.now() - restartedAt() < 120000) {
        log('window froze after VR, soon after a restart: not restarting');
        return;
      }
      log('window froze after VR: restarting it');
      restartApp(to ? { kind: 'page', ...to } : { kind: 'home' });
    }, 3000).unref();
  }

  // page: the tab that asked (puppeteer Page), for actions that answer later.
  const appAction = async (action, arg, page) => {
    if (action === 'fromchrome') return fromChrome(); // asked by every page as it loads: not logged
    if (action === 'robotfile') return playSentFile(webUrl(arg)); // a robot check: remember the site; its video file instead
    if (action === 'font') return interFont(); // Inter, for the page script's cover and VR panels
    if (action === 'controllermodel') return controllerModel(arg); // 'left' / 'right': the Steam Frame model, for VR
    // The Frame buttons Chrome doesn't pass on (X, Y, Menu, View, D-pad), while VR is on: app/buttons.js.
    // Cast here has no page here (null): its player collects the presses with 'buttonpresses'.
    if (action === 'buttons') {
      if (arg === 'on') buttons.start(page || null);
      else buttons.stop();
      return 'ok';
    }
    if (action === 'buttonpresses') return buttons.take();
    // Passthrough without restarting VR (app/room-colour.js): arg is { want, chrome: Chrome's version }.
    if (action === 'roomcolour') return roomColour(arg && arg.want, page ? 'framecast' : 'own', arg && arg.chrome);
    // Tile pictures (app/thumbs.js): a page asks for its picture to be taken; the home screen reads them.
    if (action === 'thumb') {
      const url = webUrl(arg && arg.url);
      const page = url && (await browser.pages()).find(p => p.url() === url);
      if (!page) return 'no page';
      const r = arg.rect,
        rect = r && [r.x, r.y, r.width, r.height].every(Number.isFinite) ? r : null;
      await thumbs.capture(page, url, rect).catch(e => log('tile picture failed:', e.message));
      return 'ok';
    }
    if (action === 'thumbs') return thumbs.forUrls(arg);
    // Skip ad (page/ads.js saw YouTube's Skip button): press it with a real mouse click, which YouTube
    // accepts (a click from page code it ignores). The app finds the button itself on that page, so a
    // page can't use this to click anything else.
    // Then it checks the button really went away.
    if (action === 'skipad') {
      const url = webUrl(arg);
      const page = url && (await browser.pages()).find(p => p.url() === url);
      const button = page && (await page.$(SKIP_AD));
      if (!button || !(await button.evaluate(b => !!b.offsetParent))) return 'no button'; // none, or not shown yet
      try {
        await button.click();
        await new Promise(r => setTimeout(r, 500));
        const gone = await page.evaluate(sel => {
          const b = document.querySelector(sel);
          return !b || !b.offsetParent;
        }, SKIP_AD);
        log(gone ? 'ad skipped on' : 'ad Skip pressed but the ad is still there on', new URL(url).hostname);
        return gone ? 'skipped' : 'not skipped';
      } catch (e) {
        log('ad skip failed:', e.message);
        return 'failed';
      }
    }
    // The same while you cast from your own Chrome: the app can't reach into it, so Windows presses the button.
    if (action === 'skipadhere') {
      const r = await pressSkipAd(arg);
      log('ad: Skip in your Chrome:', r);
      return r;
    }
    // You picked a YouTube video in Framecast and it's now ready in your Chrome: your click was here, but Chrome
    // starts VR only from one on its own page. So Windows presses Framecast's Cast in VR there, once per pick.
    // arg: { button, url }; the extension fills in the tab's own address.
    if (action === 'presscast') {
      const pick = picked;
      if (!pick || Date.now() - pick.at > PICK_MS || !isYouTubeVideo(arg && arg.url)) return 'not picked';
      picked = null;
      await pick.inFront; // Chrome starts VR only from the window in front
      const r = await press(arg.button);
      log('picked in Framecast: Cast in VR in your Chrome:', r);
      return r;
    }
    // A VR start, as the page goes through it. Around it the app copies SteamVR's side of the story
    // into the log, so a VR that shows nothing can be explained afterwards (app/steamvr-log.js).
    if (action === 'vrstarting') {
      picked = null; // you started VR yourself: nothing left to press
      watcher().mark();
      roomColour('off', page ? 'framecast' : 'own'); // left on when the last VR's tab was closed
      return 'ok';
    } // just before asking for VR
    if (action === 'vrstarted') {
      // VR is on, in this format
      usage.counted(arg);
      setTimeout(() => watcher().report('4 s after VR started'), 4000);
      return 'ok';
    }
    // Just before VR: the browser that casts goes first in SteamVR, else it loses the picture (app/one-browser.js).
    // Only the Framecast Browser's own pages come with a page; Cast here comes from the extension.
    if (action === 'vrfirst') return putFirst()(page ? 'framecast' : 'own');
    // A moment into VR: does SteamVR still show this browser's picture? The page can't tell.
    if (action === 'vrheld') return { dropped: !!watcher().read().problem };
    // The page's VR is still covered a few seconds in: is it the SteamVR menu, or did SteamVR take the
    // view away from Chrome? Answers what went wrong ('' if SteamVR's log shows nothing wrong).
    if (action === 'vrcheck') return watcher().report('VR still covered').problem;
    if (action === 'vrended') {
      roomColour('off', page ? 'framecast' : 'own');
      watcher().report('VR ended');
      return 'ok';
    }
    // The panel's SteamVR line, asked every 5 s (so not logged): { steamvr: 'on' | 'off' | 'missing', headset: 'on' | 'off' | '' (unknown), steam: 'on' | 'signin' | 'off' }.
    if (action === 'vrstatus') {
      const [up, steam] = await Promise.all([steamvr.steamVRRunning(), steamvr.steamState()]);
      if (!up) return { steamvr: steamvr.findVrcmd() ? 'off' : 'missing', headset: '', steam };
      return { steamvr: 'on', headset: steamvrLog.headsetState(), steam };
    }
    log('app button:', action);

    // App home (from VR: also show the desktop view, so you see the app's window in the headset).
    if (action === 'home') {
      try {
        await goHome();
      } catch (e) {
        log('home failed:', e.message);
      }
      focusAppWindow();
      if (arg === 'fromvr') {
        await openSteamVRDesktop();
        watchAfterVR(null);
      }
      return 'ok';
    }

    // Cast here couldn't show the video (the site won't let your browser read it; page/panel.js): the
    // Framecast Browser can, so the page opens there at that moment, in front, and casts from there.
    if (action === 'framecast') {
      const url = webUrl(arg && arg.url);
      if (!url) return 'bad url';
      log('cast here could not read the video: opening it in the Framecast Browser:', new URL(url).hostname);
      await openPage(url, { t: Math.max(0, Number(arg.t) || 0), visible: true, stay: true }); // your Chrome just failed: don't send it back
      focusAppWindow();
      return 'ok';
    }

    // Leave VR to the Framecast Browser (the VR menu's tile): the app's window stays on the page you
    // were watching, in front, and the headset shows the desktop so you see it.
    if (action === 'browser') {
      focusAppWindow();
      await openSteamVRDesktop();
      const url = webUrl(arg && arg.url);
      watchAfterVR(url && { url, t: Math.max(0, Number(arg.t) || 0) });
      return 'ok';
    }

    // Leave VR to your own Chrome (Cast here): the extension brought its tab to the front; the headset
    // shows the desktop so you see it.
    if (action === 'backtotab') {
      await openSteamVRDesktop();
      return 'ok';
    }

    // Favourites and likes (app/library.js), shared by the home page and the player.
    if (action === 'favs' || action === 'likes' || action === 'history' || action === 'mysites')
      return library.list(action);
    // Your own sites (App home → Sites → Add a site): add one, or take it off (on: false)
    if (action === 'mysite') {
      const on = !arg || arg.on !== false;
      return library.has('mysites', arg && arg.url) === on ? on : library.toggle('mysites', arg);
    }
    if (action === 'fav') return library.toggle('favs', arg);
    if (action === 'like') {
      const on = library.toggle('likes', arg);
      likes.send(arg, on);
      return on;
    } // also counted anonymously (app/likes.js)
    if (action === 'mostliked') return likes.mostLiked();
    if (action === 'mostlikedsites') return likes.mostLikedSites();
    if (action === 'recentliked') return likes.recentlyLiked();
    if (action === 'reportvideo') return likes.reportVideo(arg); // Report on a tile in the shared lists
    if (action === 'saved') return { fav: library.has('favs', arg), like: library.has('likes', arg) };
    if (action === 'watched') {
      library.watched(arg);
      return 'ok';
    }
    if (action === 'clearhistory') {
      library.clearHistory();
      return 'ok';
    }
    if (action === 'settings') return library.settings();
    if (action === 'setsetting') {
      // Turned off: forget what was kept for it (the day's counts, likes waiting to be sent, the error log).
      const forget = { usage: usage.FILE, sharelikes: likes.PENDING, errorlog: errors.FILE }[arg && arg.name];
      if (forget && !arg.value) require('fs').rmSync(forget, { force: true });
      const now = library.setSetting(arg);
      if (arg && arg.name === 'background' && !process.env.XRVP_TEST) await require('./autostart').sync(now.background);
      return now;
    }
    // Go straight to VR (a tile on App home): open the page in view, then cast it after a short
    // countdown on the page, so you see it load and can stop it.
    if (action === 'play') {
      const url = webUrl(arg);
      if (url) await openPage(url, { visible: true });
      return url ? 'ok' : 'bad url';
    }
    // The site's player died in VR (page/recover.js): open the page again at that moment, in the same
    // format, and start VR there. Not awaited: the page asking is the one being replaced.
    if (action === 'reopen') {
      const url = webUrl(arg && arg.url),
        t = Math.max(0, Number(arg && arg.t) || 0),
        mode = String((arg && arg.mode) || '');
      if (!url) return 'bad url';
      log('player stopped: opening it again at', t + 's');
      openPage(url, { t, mode, picked: !!mode, stay: true }).catch(e => log('reopen failed:', e.message));
      return 'ok';
    }

    // VR ended without the user leaving (SteamVR took it, page/vr-session.js recoverVR): start it again
    // on that page, as the app does for a new video (a real user gesture, which Chrome needs).
    if (action === 'vrrestart' && page) {
      setTimeout(async () => {
        const ok = await page.evaluate(() => !window.__xrvp.session && window.__xrvp.autoGo()).catch(() => false);
        log(
          ok
            ? 'VR started again after SteamVR ended it'
            : 'VR not started again (already on, or the video is not ready)',
        );
      }, 1000); // let SteamVR finish switching first
      return 'ok';
    }

    // Adult (18+) sites: settings, PIN and marks (app/library.js). 'detected' comes from the page
    // script when a site carries an adult label (page/panel.js).
    if (action === 'adult') return library.adult();
    if (action === 'setadult') return library.setAdult(arg);
    if (action === 'setpin') return library.setPin(arg);
    if (action === 'unlock') return library.unlock(arg);
    // Made private: a like you shared before is taken back from the counter (app/likes.js).
    const madePrivate = answer => {
      likes.takeBackPrivate().catch(() => {});
      return answer;
    };
    if (action === 'markadult') return madePrivate(library.markAdult(arg, 'marked'));
    if (action === 'unmarkadult') return library.unmarkAdult(arg);
    // One video (App home, the page's panel, More in VR): arg { name, url, on }. 'isadult' answers for a link.
    if (action === 'markadultvideo') return madePrivate(library.markAdultVideo(arg, !arg || arg.on !== false));
    if (action === 'isadult') return likes.isAdult(arg);
    if (action === 'detected') {
      log('adult label found on', arg && arg.url);
      return madePrivate(library.markAdult(arg, 'detected'));
    }

    // Open this page in your own Chrome (its normal profile): a new tab in your open window.
    if (action === 'openinchrome') {
      const url = webUrl(arg);
      if (!url) return 'bad url';
      startChrome([url]);
      log('opened in normal Chrome:', new URL(url).hostname);
      return 'ok';
    }

    // The page needs your own Chrome (arg.why: robot check, sign-in, age check, protected video;
    // page/panel.js). It goes back there through the extension's back.html, which marks the Framecast
    // button so its card says what to do; the app goes home. Without the extension, the page just opens.
    if (action === 'backtochrome') {
      const url = webUrl(arg && arg.url);
      if (!url) return 'bad url';
      const why = ['robot', 'signin', 'age', 'drm'].includes(arg.why) ? arg.why : 'robot';
      const ext = require('./instance').extensionOrigin();
      startChrome([ext ? `${ext}/back.html?why=${why}&ref=${currentRef()}#${encodeURIComponent(url)}` : url]); // ref: same click in the extension's log
      log('back to normal Chrome (' + why + '):', new URL(url).hostname);
      try {
        await goHome();
      } catch (e) {
        log('home failed:', e.message);
      }
      return 'ok';
    }

    // The Framecast button, before SteamVR starts: was your Chrome open across a SteamVR restart, after
    // using VR? Then its link is broken, and the panel restarts it first (app/steamvr-log.js staleChrome).
    if (action === 'stalechrome') {
      if (process.env.XRVP_TEST) return false; // the end-to-end test: your own Chrome is never looked at, nor restarted
      const start = await ownChromeStart();
      const stale = !!start && steamvrLog.staleChrome(start, await steamvr.steamVRRunning());
      if (stale) log('your Chrome was open across a SteamVR restart: its link to SteamVR is broken');
      return stale;
    }
    // The headset is connected but your Chrome, open since before SteamVR, doesn't see it: reconnect it to VR
    // (app/windows.js). Once a minute at most: a site could ask for it too.
    if (action === 'reconnectvr') {
      if (process.env.XRVP_TEST) return 'test'; // the end-to-end test never touches your own Chrome
      if (Date.now() - reconnectedAt < 60000) return 'recent';
      reconnectedAt = Date.now();
      const r = await reconnectOwnChromeVR();
      log('your Chrome does not see the connected headset: reconnecting it to VR:', r);
      return r;
    }
    // Cast here lost SteamVR: restart your Chrome (you said yes in the page; app/windows.js says how).
    if (action === 'restartbrowser') {
      if (process.env.XRVP_TEST) return 'test';
      // Counted here, not in the page: the page asking closes with Chrome.
      const why = arg === 'stalelink' ? 'stalelink' : 'lostlink';
      const r = await restartOwnChrome();
      if (r === 'ok') usage.problem(why, 'restart');
      log(
        'restart your Chrome' + (why === 'stalelink' ? ' (open across a SteamVR restart):' : ':'),
        r === 'ok' ? 'closed and started again with your tabs' : r,
      );
      return r;
    }
    // Framecast's window lost its link to SteamVR (page/panel.js): only restarting this Chrome mends it.
    // The app starts again with the page (at arg.t) and this copy closes. Not twice in 2 minutes: then
    // the page says to close and reopen Framecast, so a headset that's really off doesn't loop.
    if (action === 'restartwindow') {
      const url = webUrl(arg && arg.url);
      if (!url) return 'bad url';
      if (Date.now() - restartedAt() < 120000) {
        log('lost SteamVR again soon after a restart: not restarting');
        return 'recent';
      }
      restartApp({ kind: 'page', url, t: Math.max(0, Number(arg.t) || 0) });
      return 'restarting';
    }

    // Open in Computer Browser (a robot check, which loops here, page/steps.js): Framecast goes to App home,
    // then the page opens in your own Chrome, in front, so you don't have to find it. Press the
    // Framecast button there and the app plays the video your Chrome loaded.
    // why: 'robot' (the step's button; arg is the address), 'stops' (the site kept stopping its video
    // here, page/panel.js; arg is { url, why }) or 'youtube' (a YouTube video you picked here, app/youtube.js). Each way the extension casts that site from then on.
    if (action === 'backtomine') {
      const url = webUrl(arg && typeof arg === 'object' ? arg.url : arg);
      const why = arg && ['stops', 'youtube'].includes(arg.why) ? arg.why : 'robot';
      if (!url) return 'bad url';
      try {
        await goHome();
      } catch (e) {
        log('home failed:', e.message);
      }
      // Through the extension's back.html when it's known: it marks the site for Cast here (the button
      // then casts it from your Computer Browser). Without the extension, the page just opens.
      const ext = require('./instance').extensionOrigin();
      startChrome([ext ? `${ext}/back.html?why=${why}&ref=${currentRef()}#${encodeURIComponent(url)}` : url]);
      const inFront = new Promise(r => setTimeout(r, 1500)).then(focusChrome).catch(() => {}); // in front of the app's window once it has opened
      picked = why === 'youtube' ? { at: Date.now(), inFront } : null;
      log(
        'opened in your Computer Browser (' +
          { robot: 'robot check', stops: 'the site kept stopping its video', youtube: 'YouTube plays there' }[why] +
          '):',
        new URL(url).hostname,
      );
      return 'ok';
    }

    // Settings → Error log → Open folder: the log, selected in File Explorer (or its folder, if it's empty).
    if (action === 'openlogs') {
      const fs = require('fs');
      spawn('explorer.exe', fs.existsSync(errors.FILE) ? ['/select,', errors.FILE] : [path.dirname(errors.FILE)], {
        detached: true,
        stdio: 'ignore',
      }).unref();
      return 'ok';
    }

    // Adding the extension: Chrome's extensions page in your own Chrome, and the folder to load,
    // shown selected in File Explorer (it can be dragged onto that page).
    if (action === 'extsetup') {
      const folder = path.join(ROOT, 'extension');
      startChrome(['chrome://extensions/']);
      spawn('explorer.exe', ['/select,', folder], { detached: true, stdio: 'ignore' }).unref();
      log('extension setup: opened the extensions page and the folder');
      return folder;
    }

    // Error reports (app/errors.js): the home page's notice lists what went wrong; Report opens a
    // filled-in email to support in your own Chrome (you see it all and choose to send it); nothing is sent by the app.
    if (action === 'errors')
      return errors
        .pending()
        .map(g => ({ fp: g.fp, where: g.where, message: g.message, count: g.count, last: g.last }));
    const group = () => errors.groups().find(g => g.fp === arg);
    if (action === 'report') {
      const g = arg ? group() : errors.groups()[0]; // no fingerprint: "Report a problem", with the newest error if any
      startChrome([errors.supportUrl(g || null)]);
      if (g) errors.markHandled(g.fp);
      log('opened an error report email');
      return 'ok';
    }
    if (action === 'contact') {
      startChrome([errors.supportUrl(null, 'question')]);
      log('opened a question email');
      return 'ok';
    } // Ask or suggest
    if (action === 'copyreport') {
      const g = group();
      return g ? clipboard('write', errors.reportText(g)) : 'none';
    }
    if (action === 'dismiss') {
      errors.markHandled(arg);
      return 'ok';
    }

    // Updates (app/updates.js): is there a newer version? Download opens its GitHub release page in your
    // own Chrome; nothing is downloaded or installed by the app.
    if (action === 'update') return updates.status();
    if (action === 'openupdate') {
      const s = await updates.status();
      if (s.latest && /^https:\/\/github\.com\//.test(s.latest.url)) {
        startChrome([s.latest.url]);
        log('opened the update page for', s.latest.version);
      }
      return 'ok';
    }
    if (action === 'skipupdate') {
      updates.skip(arg);
      return 'ok';
    }
    if (action === 'updates') {
      updates.setEnabled(arg === 'on');
      return updates.status();
    }

    // Back to your Chrome: bring its window to the front; only if none is open, start Chrome.
    if (action === 'chrome') {
      const code = await focusOwnChrome();
      log(
        'back to Chrome:',
        code === 0
          ? 'brought Chrome to the front'
          : code === 2
            ? 'no Chrome window, starting it'
            : 'focus failed (' + code + ')',
      );
      if (code === 2) startChrome([]);
    }
    if (action === 'chrome' || action === 'dashboard') await openSteamVRDesktop();
    if (action === 'hidedash') {
      await hideSteamVRMenu();
      return 'ok';
    }
    if (action === 'problem') {
      usage.problem(arg && arg.kind, arg && arg.fix);
      return 'ok';
    } // counted for Help improve Framecast
    // Cast in VR found no headset; or 'early': you pressed the Framecast button, so it's ready by your click
    if (action === 'startsteamvr') {
      const r = await startSteamVR();
      if (arg === 'early') return r;
      if (r === 'started' || r === 'missing') usage.problem(r === 'started' ? 'steamvroff' : 'steamvrmissing');
      // SteamVR runs but the page sees no headset: its log says whether the headset is off (else
      // Chrome lost its link to SteamVR, which only a browser restart mends).
      if (r === 'running' && steamvrLog.headsetState() === 'off') {
        usage.problem('noheadset');
        return 'noheadset';
      }
      return r;
    }
    // A protected video, full screen in your Computer Browser: seen in the headset on SteamVR's desktop
    // view. SteamVR first, if it's off: its menu can't open until it's up (tried for up to 40 s).
    if (action === 'bigscreen') {
      const steam = await startSteamVR();
      if (steam === 'missing') return 'missing';
      for (let i = 0; i < 10 && !(await openSteamVRDesktop()); i++) await new Promise(r => setTimeout(r, 4000));
      return 'ok';
    }
    if (action === 'close') setTimeout(() => browser.close().catch(() => process.exit(0)), 300);
    return 'ok';
  };
  appAction.watchAfterVR = watchAfterVR; // for tests
  return appAction;
}

// When the app last restarted its window (restartwindow), kept in a file so the new copy knows it too.
const RESTARTED = () => path.join(require('./paths').DATA, 'restarted.json');
function restartedAt() {
  try {
    return JSON.parse(require('fs').readFileSync(RESTARTED(), 'utf8')).at || 0;
  } catch {
    return 0;
  }
}
// Starts a new copy of the app with this request (it waits for this one to end), then closes this one.
function restartApp(req) {
  require('./background').willBeReplaced(); // by this new copy, not by the one without a window
  const { linkFromMessage } = require('./requests');
  const { CHANNEL } = require('./channel');
  require('fs').writeFileSync(RESTARTED(), JSON.stringify({ at: Date.now() }));
  log(
    'restarting the window with',
    req.url ? new URL(req.url).hostname + ' at ' + Math.round(req.t) + 's' : 'App home',
  );
  spawn(process.execPath, restartArgs(linkFromMessage(req, CHANNEL.scheme)), {
    detached: true,
    stdio: 'ignore',
    windowsHide: true,
    cwd: path.join(__dirname, '..'),
  }).unref();
  setTimeout(() => process.exit(0), 300); // the window closes with this process; the new copy opens its own
}

// What the new copy is started with: like the extension's helper (app/native-host.js), "Framecast.exe"
// runs the app when given no flag; from source, Node runs launcher.js.
function restartArgs(link) {
  const args = [link, '--trusted', '--after=' + process.pid];
  return require('node:sea').isSea() ? args : [path.join(__dirname, '..', 'launcher.js'), ...args];
}

module.exports = { makeAppAction, SKIP_AD, restartArgs };
