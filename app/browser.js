// Chrome launch and page setup: starts the app's own Chrome window, adds the page script and the
// app's functions to every page, opens requested links, and starts VR when the video is ready.
const puppeteer = require('puppeteer-core');
const { CHANNEL, PROFILE, START } = require('./paths');
const { log, forRequest } = require('./log');
const { handOver, listen, forgetInstance, extensionOrigin } = require('./instance');
const { makeHandOver } = require('./youtube');
const { clipboard, focusAppWindow, closeLeftoverWindow } = require('./windows');
const { makeAppAction } = require('./actions');
const { allowVideoReading } = require('./video-access.js');
const errors = require('./errors');
const background = require('./background');
const pageScript = require('../page');
const { startSteamVR } = require('./steamvr');
const { makeLinkCheck } = require('./steamvr-log');

function launchOptions(exe) {
  return {
    executablePath: exe,
    headless: !!process.env.XRVP_TEST, // the end-to-end test runs the app's window hidden
    defaultViewport: null,
    ignoreDefaultArgs: true,
    args: [
      `--user-data-dir=${PROFILE}`,
      '--no-first-run',
      '--no-default-browser-check',
      '--hide-crash-restore-bubble',
      '--start-maximized',
      '--autoplay-policy=no-user-gesture-required',
      // Keep drawing the window and playing at full speed even when Chrome thinks something covers it
      // (SteamVR's desktop view, the headset taking over). Without these the window could open blank
      // until you moved it, and the video could slow down while you watch in VR.
      '--disable-features=CalculateNativeWinOcclusion',
      '--disable-backgrounding-occluded-windows',
      '--disable-renderer-backgrounding',
      '--disable-background-timer-throttling',
      // Browser security stays on. Reading the picture of a video from another site (needed for VR)
      // is allowed narrowly instead: see allowVideoReading().
      // An app window: no tabs or address bar, just Framecast (dark until the first page loads).
      '--app=data:text/html,<title>Framecast</title><body style="background:#202124">',
    ],
  };
}

// "The profile is in use": what Chrome (older puppeteer) or puppeteer (newer) says when the app's own
// Chrome window is already open.
const profileBusy = e => /existing browser session|browser is already running/i.test(String(e && e.message));

// Starts the app's browser. If its window is already open: a running app that is slow to answer gets
// the request handed over; a window left behind by an app that stopped is closed, and Chrome started again.
async function launch(exe, wanted) {
  try {
    return await puppeteer.launch(launchOptions(exe));
  } catch (e) {
    if (!profileBusy(e)) throw e;
    for (let i = 0; i < 6; i++) {
      await new Promise(r => setTimeout(r, 1000));
      if (await handOver(wanted)) {
        log('handed to running app (retry):', wanted ? wanted.url : '(start page)');
        process.exit(0);
      }
    }
    log('the app window was left open by an app that stopped: closing it and starting again');
    const problem = await closeLeftoverWindow();
    if (problem) log('closing the leftover window failed:', problem);
    await new Promise(r => setTimeout(r, 1500)); // Chrome lets go of the profile
    return puppeteer.launch(launchOptions(exe));
  }
}

// Runs the app in the launched browser. welcome: 'first' (the start page shows how to add the extension),
// 'renamed' (it says XR Video Player is now Framecast) or false.
async function run(browser, wanted, exe, welcome) {
  const INJECT = pageScript(); // the page script, joined from page/*.js
  errors.setContext({ chrome: await browser.version().catch(() => '') }); // for error reports

  // Allow VR on every site in this app's own browser profile, so Chrome doesn't ask
  // "wants to use virtual reality devices" for each website. Your normal Chrome is not changed.
  try {
    const cdp = await browser.target().createCDPSession();
    await cdp.send('Browser.grantPermissions', { permissions: ['vr', 'ar'] });
    log('VR allowed for all sites in the app');
  } catch (e) {
    log('could not pre-allow VR:', e.message);
  }
  await allowVideoReading(browser)
    .then(() => log('video reading allowed for opened pages (security on)'))
    .catch(e => log('could not set up video reading:', e.message));
  // A newer version? Asked now (at most twice a day), so the extension's card can say so even when
  // the app opens straight into VR and App home never shows (app/updates.js logs the answer).
  require('./updates')
    .status()
    .catch(() => {});
  // Help improve Framecast: the anonymous daily note (app/usage.js). Not from tests, which run the real app.
  if (!process.env.XRVP_TEST) require('./usage').start();
  // SteamVR and your Chrome made ready as soon as the headset connects, so one press is enough.
  if (!process.env.XRVP_TEST) require('./get-ready').watch();

  const goHome = async () => {
    const [page] = await browser.pages();
    if (page) {
      await openRequest(page, { kind: 'home' });
      await page.bringToFront();
    }
  };
  // extra: { t, mode, picked } to start at a moment in a given format (the page's 'reopen');
  // { visible: true } to bring the app's window to the front and count down before VR (a tile on App home).
  const openPage = async (url, extra = {}) => {
    const [page] = await browser.pages();
    if (page) await openRequest(page, { kind: 'page', url, t: 0, ...extra });
  };
  // The page now open came from your own Chrome (the extension): if it needs you (a robot check,
  // sign-in) it goes back there (page/panel.js asks 'fromchrome' as it loads).
  let fromChrome = false;
  // The request you sent from your Chrome, while it has the video's file address (the extension found
  // it there). If the page hits a robot check here, which you already passed in your Chrome, the app
  // plays that file instead (page/panel.js asks 'robotfile'). Once per request.
  let sentWithFile = null;
  let lastFound = '',
    lastProbe = ''; // what the extension saw on the page you sent: file, stream, none or unreadable (+ what the player is made of)
  // Sites that showed a robot check here (this run): a page from one, sent from your Chrome with its
  // video file, plays that file straight away instead of looping on the check again.
  const robotSites = new Set();
  const hostOf = u => {
    try {
      return new URL(u).hostname;
    } catch {
      return '';
    }
  };
  const playSentFile = async url => {
    if (url && hostOf(url)) robotSites.add(hostOf(url));
    const r = sentWithFile;
    // Each robot check, for working out which sites a file can rescue (docs/TROUBLESHOOTING.md).
    if (url)
      log(
        'robot check on',
        hostOf(url) + ': from the Computer Browser',
        fromChrome ? 'yes' : 'no',
        '| video in the Computer Browser:',
        (lastFound || 'not asked') + (lastProbe ? ' | ' + lastProbe : ''),
      );
    if (url) autoRun++; // VR can't start on a robot check page: stop waiting for a video (no 'couldn't start' message)
    sentWithFile = null;
    const [page] = await browser.pages();
    if (!r || !page) return false;
    log('robot check here: playing the video file your Chrome loaded');
    await openRequest(page, {
      kind: 'video',
      url: r.file,
      page: r.url,
      t: r.t,
      title: r.title,
      ref: r.ref,
      visible: true,
    });
    return true;
  };
  const appAction = makeAppAction({ browser, exe, goHome, openPage, fromChrome: () => fromChrome, playSentFile });

  // A YouTube video you pick here plays in your Computer Browser (app/youtube.js says why).
  const youTube = makeHandOver({
    hasExtension: () => !!extensionOrigin(),
    send: url => {
      autoRun++; // this window no longer waits for its video
      appAction('backtomine', { url, why: 'youtube' }).catch(e => log('open in your Chrome failed:', e.message));
    },
  });

  // Every page gets the page script and the app's functions it calls.
  const setup = async page => {
    youTube.watch(page);
    try {
      await page.setBypassCSP(true);
      await page.exposeFunction('__xrvpLog', msg => log('[page]', msg)).catch(() => {});
      await page.exposeFunction('__xrvpClipboard', clipboard).catch(() => {});
      await page.exposeFunction('__xrvpApp', (action, arg) => appAction(action, arg, page)).catch(() => {}); // page: for replies sent later (buttons)
      // The page script's failures (VR start, video upload…), kept for an error report.
      await page
        .exposeFunction('__xrvpError', (where, e) => {
          errors.record('page: ' + where, e || {});
          log('[page] error in', where);
        })
        .catch(() => {});
      // Which app this is, so the home page can show the Beta's BETA mark.
      await page.evaluateOnNewDocument(
        c => {
          window.__xrvpChannel = c;
        },
        { id: CHANNEL.id, name: CHANNEL.name },
      );
      await page.evaluateOnNewDocument(INJECT);
      await page.evaluate(INJECT).catch(() => {});
    } catch (e) {
      // A tab closed while it was being set up (you closed it at once, or a site's pop-up went away):
      // nothing to set up, and not a fault (GitHub error report #4).
      if (page.isClosed() || /Target closed|Session closed/i.test(e.message)) {
        log('setup skipped: the tab closed');
        return;
      }
      log('setup failed:', e.message);
      errors.record('page setup', e);
    }
  };
  browser.on('targetcreated', async t => {
    if (t.type() !== 'page') return;
    const p = await t.page().catch(() => null);
    if (p) await setup(p);
  });

  // A video file plays on the start page (resuming at t); a web page opens as it is,
  // and the panel jumps its video to t once it loads.
  // A request from the extension goes the same way as Cast on App home (the owner's call, 2026-12-06):
  // the page itself, in view with the browser bar and the countdown.
  // Today's extension only ever sends the page; an older one (with the card) may still send the video
  // file (the page goes instead: the file loses the site's player, its quality and the DeoVR takeover)
  // or a format (kept only if you picked it). The wrench (tune), a confirm and App home stay as they are.
  function likeAppHome(req) {
    if (!req || req.kind === 'home' || req.confirm || req.tune) return req;
    const page = req.kind === 'video' && /^https?:\/\//.test(req.page || '') ? { kind: 'page', url: req.page } : {};
    return { ...req, ...page, visible: true, fromChrome: true, mode: req.picked ? req.mode : '' };
  }

  async function openRequest(page, req) {
    fromChrome = !!(req && req.fromChrome);
    youTube.stay(fromChrome || !!(req && req.stay));
    lastFound = fromChrome ? req.found : '';
    lastProbe = fromChrome ? req.probe : '';
    sentWithFile = fromChrome && req.file ? req : null;
    if (sentWithFile && robotSites.has(hostOf(req.url))) {
      log('robot check last time on', hostOf(req.url) + ': playing the video file straight away');
      return playSentFile();
    }
    forRequest(req && req.ref); // the app's log lines from here on carry this click's reference
    if (!req || req.kind === 'home') {
      autoRun++;
      await page.goto(START + (welcome ? '?welcome=' + welcome : '')); // 'first': how to add the extension; 'renamed': the new name
      welcome = false;
      log('opened start page');
      return;
    }
    if (req.confirm) {
      autoRun++;
      const q = new URLSearchParams({
        confirm: req.url,
        kind: req.kind,
        t: String(req.t),
        title: req.title,
        page: req.page || '',
      });
      await page.goto(START + '?' + q.toString());
      log('asked before opening a link to', new URL(req.url).hostname);
      return;
    }
    if (req.kind === 'page' && youTube.check(req.url)) return;
    if (req.kind === 'video') {
      const q = new URLSearchParams({
        video: req.url,
        t: String(req.t),
        title: req.title,
        page: req.page || '',
        mode: req.mode || '',
        picked: req.picked ? '1' : '',
      });
      await page.goto(START + '?' + q.toString());
    } else {
      await page.goto(req.url, { waitUntil: 'domcontentloaded' }).catch(e => log('page load:', e.message));
      if (req.t > 0)
        await page
          .evaluate(t => {
            window.__xrvpResumeAt = t;
          }, req.t)
          .catch(() => {});
      // read by page/formats.js: a format you chose is remembered; the extension's guess is used this once
      if (req.mode)
        await page
          .evaluate(
            (m, picked) => {
              window[picked ? '__xrvpWantMode' : '__xrvpGuessMode'] = m;
            },
            req.mode,
            req.picked,
          )
          .catch(() => {});
    }
    log('opened', req.kind, req.url, req.t ? 'at ' + req.t + 's' : '', req.tune ? '(to adjust)' : '');
    if (req.tune) {
      autoRun++;
      await page.bringToFront();
      return;
    } // the wrench: you adjust it, then press Cast in VR
    if (req.visible) {
      await page.bringToFront().catch(() => {});
      focusAppWindow();
    } // in view: the app's window in front of your Chrome
    autoStartVR(page, req.visible);
  }

  // Waits (up to 30 s) for the page's main video, then presses Cast in VR for you. The press comes
  // from the app as a real user gesture, which Chrome requires before it starts VR.
  // countdown: the page counts down first and you can cancel (a page opened in view from App home).
  let autoRun = 0;
  async function autoStartVR(page, countdown) {
    const run = ++autoRun;
    // SteamVR off: start it, and wait up to 90 s for it to see the headset before pressing Cast in VR.
    const steam = await startSteamVR();
    const until = Date.now() + (steam === 'started' || steam === 'starting' ? 90000 : 30000);
    const linkBroken = makeLinkCheck();
    let linkCheckedAt = 0;
    let noHeadset = 0; // when the video was ready but SteamVR didn't see the headset yet (0: not so)
    while (run === autoRun && Date.now() < until) {
      await new Promise(r => setTimeout(r, 250)); // check often: VR starts the moment the video is ready
      if (run !== autoRun) return;
      const ready = await page
        .evaluate(
          () =>
            window.__xrvp &&
            (window.__xrvp.session ? 'in vr' : !!(window.__xrvp.autoReady && window.__xrvp.autoReady())),
        )
        .catch(() => false);
      if (ready === 'in vr') {
        log('auto VR: VR is already on');
        return;
      } // started another way (Go straight to VR, you)
      if (
        ready &&
        steam !== 'running' &&
        !(await page.evaluate(() => navigator.xr.isSessionSupported('immersive-vr')).catch(() => false))
      ) {
        // SteamVR still starting, or the headset is off or asleep: after 5 s say so, so the wait isn't a mystery
        if (!noHeadset) noHeadset = Date.now();
        else if (noHeadset > 0 && Date.now() - noHeadset > 5000) {
          noHeadset = -1;
          log('auto VR: the video is ready; waiting for SteamVR to see the headset');
          await page
            .evaluate(
              () =>
                window.__xrvp.needsYou &&
                window.__xrvp.needsYou(
                  'The video is ready. Waiting for SteamVR to see your headset: turn it on and put it on (it may be asleep). VR starts as soon as SteamVR shows it ready.',
                ),
            )
            .catch(() => {});
        }
        // The headset is connected but this window can't see it: only a new window can. Checked every 2 s.
        if (Date.now() - linkCheckedAt > 2000) {
          linkCheckedAt = Date.now();
          if (await linkBroken()) {
            const t = await page
              .evaluate(() => {
                const v = document.querySelector('video');
                return v ? v.currentTime : 0;
              })
              .catch(() => 0);
            if (run !== autoRun) return;
            if ((await appAction('restartwindow', { url: page.url(), t })) === 'restarting') {
              log('auto VR: this window cannot see the connected headset: restarting it');
              return;
            }
          }
        }
        continue;
      }
      if (ready && countdown) {
        const go = await page.evaluate(() => window.__xrvp.castSoon()).catch(() => false);
        if (run !== autoRun) return;
        if (!go) {
          log('auto VR: you stopped the countdown');
          return;
        }
      }
      if (ready) {
        const ok = await page
          .evaluate(() => window.__xrvp.autoGo())
          .catch(e => {
            log('auto VR failed:', e.message);
            return false;
          });
        log(ok ? 'started VR automatically' : 'auto VR: not ready after all');
        if (ok) return;
      }
    }
    if (run !== autoRun) return;
    // The video was ready but the headset never showed up: say that, not "no video"
    log(
      noHeadset
        ? 'auto VR: the video is ready but SteamVR never saw the headset'
        : 'auto VR: no main video found in time; showing the panel to sort it out',
    );
    await page
      .evaluate(headset => {
        if (window.__xrvp.needsYou)
          window.__xrvp.needsYou(
            headset
              ? 'The video is ready, but SteamVR doesn’t see your headset. Turn it on and put it on (it may be asleep), wait until SteamVR shows it ready, then press Cast in VR.'
              : 'We couldn’t start this video in VR by ourselves. Play it here or pick it in the list, check the format, then press Cast in VR.',
          );
      }, !!noHeadset)
      .catch(() => {});
    await page.bringToFront().catch(() => {});
    focusAppWindow(); // the app's window, in front of your Chrome
  }

  // Cast here (extension/background.js): the video plays in your Computer Browser, so nothing opens
  // here; the app starts SteamVR for it and logs it.
  const castHere = req => {
    forRequest(req.ref);
    log('cast here: playing in the Computer Browser on', new URL(req.url).hostname, '- starting SteamVR');
    startSteamVR()
      .then(s => log('SteamVR:', s))
      .catch(e => log('SteamVR start failed:', e.message));
  };

  const [first] = await browser.pages();
  await setup(first);
  if (wanted && wanted.kind === 'casthere') {
    castHere(wanted);
    wanted = null;
  }
  await openRequest(first, likeAppHome(wanted));

  // A new video replaces whatever is open: one tab, any VR session there ends.
  listen(
    async req => {
      if (req && req.kind === 'casthere') return castHere(req);
      try {
        const pages = await browser.pages();
        let page = pages[0];
        for (const p of pages.slice(1)) await p.close().catch(() => {});
        if (!page) {
          page = await browser.newPage();
          await setup(page);
        }
        await openRequest(page, likeAppHome(req));
        await page.bringToFront();
        focusAppWindow();
      } catch (e) {
        log('open failed:', e.message);
        errors.record('open link', e);
      }
    },
    () => {
      background.willBeReplaced();
      browser.close().catch(() => process.exit(0));
    }, // another copy started: it takes over
    (action, arg) => appAction(action, arg, null),
  ); // Cast here's player asks (only app/instance.js CAST_HERE_ACTIONS)

  browser.on('disconnected', () => {
    log('browser closed');
    forgetInstance();
    background.afterClose(); // still ready for your own Chrome
    process.exit(0);
  });
}

module.exports = { launch, run, profileBusy };
