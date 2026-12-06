// Chrome launch and page setup: starts the app's own Chrome window, adds the page script and the
// app's functions to every page, opens requested links, and starts VR when the video is ready.
const puppeteer = require('puppeteer-core');
const { CHANNEL, PROFILE, START } = require('./paths');
const { log, forRequest } = require('./log');
const { handOver, listen, forgetInstance } = require('./instance');
const { clipboard, focusAppWindow, closeLeftoverWindow } = require('./windows');
const { makeAppAction } = require('./actions');
const { allowVideoReading } = require('./video-access.js');
const errors = require('./errors');
const pageScript = require('../page');
const { VR_SITES } = require('./vr-videos');
const { startSteamVR } = require('./steamvr');

// Sites known to have their own VR mode (the home screen's "use the site's own VR button" group).
// Framecast doesn't start VR by itself there, so the Starting VR cover offers Chrome straight away.
const OWN_VR = new Set(VR_SITES.filter(g => /own VR/i.test(g.group)).flatMap(g => g.items.map(i => new URL(i[1]).hostname)));
const ownVR = url => { try { return OWN_VR.has(new URL(url).hostname); } catch { return false; } };

function launchOptions(exe) {
  return ({
    executablePath: exe,
    headless: !!process.env.XRVP_TEST,   // the end-to-end test runs the app's window hidden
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
  });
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
      if (await handOver(wanted)) { log('handed to running app (retry):', wanted ? wanted.url : '(start page)'); process.exit(0); }
    }
    log('the app window was left open by an app that stopped: closing it and starting again');
    const problem = await closeLeftoverWindow();
    if (problem) log('closing the leftover window failed:', problem);
    await new Promise(r => setTimeout(r, 1500));   // Chrome lets go of the profile
    return puppeteer.launch(launchOptions(exe));
  }
}

// Runs the app in the launched browser. welcome: 'first' (the start page shows how to add the extension),
// 'renamed' (it says XR Video Player is now Framecast) or false.
async function run(browser, wanted, exe, welcome) {
  const INJECT = pageScript();   // the page script, joined from page/*.js
  errors.setContext({ chrome: await browser.version().catch(() => '') });   // for error reports

  // Allow VR on every site in this app's own browser profile, so Chrome doesn't ask
  // "wants to use virtual reality devices" for each website. Your normal Chrome is not changed.
  try {
    const cdp = await browser.target().createCDPSession();
    await cdp.send('Browser.grantPermissions', { permissions: ['vr', 'ar'] });
    log('VR allowed for all sites in the app');
  } catch (e) { log('could not pre-allow VR:', e.message); }
  await allowVideoReading(browser).then(() => log('video reading allowed for opened pages (security on)'))
    .catch(e => log('could not set up video reading:', e.message));
  // A newer version? Asked now (at most twice a day), so the extension's card can say so even when
  // the app opens straight into VR and App home never shows (app/updates.js logs the answer).
  require('./updates').status().catch(() => {});
  // Help improve Framecast: the anonymous daily note (app/usage.js). Not from tests, which run the real app.
  if (!process.env.XRVP_TEST) require('./usage').start();

  const goHome = async () => {
    const [page] = await browser.pages();
    if (page) { await openRequest(page, { kind: 'home' }); await page.bringToFront(); }
  };
  // extra: { t, mode, picked } to start at a moment in a given format (the page's 'reopen');
  // { visible: true } to show the page while it loads, with no Starting VR cover (a tile on App home).
  const openPage = async (url, extra = {}) => {
    const [page] = await browser.pages();
    if (page) await openRequest(page, { kind: 'page', url, t: 0, ...extra });
  };
  // While the app waits to start VR for a video you sent: its format, for the page's Starting VR cover.
  let starting = null;
  // stopStarting: you chose to open the page in your own Chrome from the Starting VR cover.
  const stopStarting = () => { autoRun++; starting = null; log('Starting VR: opened in Chrome instead'); };
  const appAction = makeAppAction({ browser, exe, goHome, openPage, starting: () => starting, stopStarting });

  // Every page gets the page script and the app's functions it calls.
  const setup = async page => {
    try {
      await page.setBypassCSP(true);
      await page.exposeFunction('__xrvpLog', msg => log('[page]', msg)).catch(() => {});
      await page.exposeFunction('__xrvpClipboard', clipboard).catch(() => {});
      await page.exposeFunction('__xrvpApp', (action, arg) => appAction(action, arg, page)).catch(() => {});   // page: for replies sent later (buttons)
      // The page script's failures (VR start, video upload…), kept for an error report.
      await page.exposeFunction('__xrvpError', (where, e) => { errors.record('page: ' + where, e || {}); log('[page] error in', where); }).catch(() => {});
      // Which app this is, so the home page can show the Beta's BETA mark.
      await page.evaluateOnNewDocument(c => { window.__xrvpChannel = c; }, { id: CHANNEL.id, name: CHANNEL.name });
      await page.evaluateOnNewDocument(INJECT);
      await page.evaluate(INJECT).catch(() => {});
    } catch (e) {
      // A tab closed while it was being set up (you closed it at once, or a site's pop-up went away):
      // nothing to set up, and not a fault (GitHub error report #4).
      if (page.isClosed() || /Target closed|Session closed/i.test(e.message)) { log('setup skipped: the tab closed'); return; }
      log('setup failed:', e.message); errors.record('page setup', e);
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
  // the page itself, in view with the browser bar and the countdown, not behind the Starting VR cover.
  // Today's extension only ever sends the page; an older one (with the card) may still send the video
  // file (the page goes instead: the file loses the site's player, its quality and the DeoVR takeover)
  // or a format (kept only if you picked it). The wrench (tune), a confirm and App home stay as they are.
  function likeAppHome(req) {
    if (!req || req.kind === 'home' || req.confirm || req.tune) return req;
    const page = req.kind === 'video' && /^https?:\/\//.test(req.page || '') ? { kind: 'page', url: req.page } : {};
    return { ...req, ...page, visible: true, mode: req.picked ? req.mode : '' };
  }

  async function openRequest(page, req) {
    starting = null;
    forRequest(req && req.ref);   // the app's log lines from here on carry this click's reference
    if (!req || req.kind === 'home') {
      autoRun++;
      await page.goto(START + (welcome ? '?welcome=' + welcome : ''));   // 'first': how to add the extension; 'renamed': the new name
      welcome = false;
      log('opened start page'); return;
    }
    if (req.confirm) {
      autoRun++;
      const q = new URLSearchParams({ confirm: req.url, kind: req.kind, t: String(req.t), title: req.title, page: req.page || '' });
      await page.goto(START + '?' + q.toString());
      log('asked before opening a link to', new URL(req.url).hostname);
      return;
    }
    // The page shows Starting VR… until VR starts (page/starting.js). Not for a page opened from App
    // home: that one loads in view, with the browser bar saying how far it has got (page/bar.js).
    if (!req.tune && !req.visible) starting = { mode: req.mode || '', ownVR: ownVR(req.url) && new URL(req.url).hostname };
    if (req.kind === 'video') {
      const q = new URLSearchParams({ video: req.url, t: String(req.t), title: req.title, page: req.page || '', mode: req.mode || '', picked: req.picked ? '1' : '' });
      await page.goto(START + '?' + q.toString());
    } else {
      await page.goto(req.url, { waitUntil: 'domcontentloaded' }).catch(e => log('page load:', e.message));
      if (req.t > 0) await page.evaluate(t => { window.__xrvpResumeAt = t; }, req.t).catch(() => {});
      // read by page/formats.js: a format you chose is remembered; the extension's guess is used this once
      if (req.mode) await page.evaluate((m, picked) => { window[picked ? '__xrvpWantMode' : '__xrvpGuessMode'] = m; }, req.mode, req.picked).catch(() => {});
    }
    log('opened', req.kind, req.url, req.t ? 'at ' + req.t + 's' : '', req.tune ? '(to adjust)' : '');
    if (req.tune) { autoRun++; await page.bringToFront(); return; }   // the wrench: you adjust it, then press Cast in VR
    if (req.visible) { await page.bringToFront().catch(() => {}); focusAppWindow(); }   // in view: the app's window in front of your Chrome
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
    let noHeadset = 0;   // when the video was ready but SteamVR didn't see the headset yet (0: not so)
    while (run === autoRun && Date.now() < until) {
      await new Promise(r => setTimeout(r, 250));   // check often: VR starts the moment the video is ready
      if (run !== autoRun) return;
      const ready = await page.evaluate(() => window.__xrvp && (window.__xrvp.session ? 'in vr' : !!(window.__xrvp.autoReady && window.__xrvp.autoReady()))).catch(() => false);
      if (ready === 'in vr') { starting = null; log('auto VR: VR is already on'); return; }   // started another way (Go straight to VR, you)
      if (ready && steam !== 'running' && !(await page.evaluate(() => navigator.xr.isSessionSupported('immersive-vr')).catch(() => false))) {
        // SteamVR still starting, or the headset is off or asleep: after 5 s say so, so the wait isn't a mystery
        if (!noHeadset) noHeadset = Date.now();
        else if (noHeadset > 0 && Date.now() - noHeadset > 5000) {
          noHeadset = -1; log('auto VR: the video is ready; waiting for SteamVR to see the headset');
          await page.evaluate(() => window.__xrvp.needsYou && window.__xrvp.needsYou('The video is ready. Waiting for SteamVR to see your headset: turn it on and put it on (it may be asleep). VR starts as soon as SteamVR shows it ready.')).catch(() => {});
        }
        continue;
      }
      if (ready && countdown) {
        const go = await page.evaluate(() => window.__xrvp.castSoon()).catch(() => false);
        if (run !== autoRun) return;
        if (!go) { log('auto VR: you stopped the countdown'); return; }
      }
      if (ready) {
        const ok = await page.evaluate(() => window.__xrvp.autoGo()).catch(e => { log('auto VR failed:', e.message); return false; });
        log(ok ? 'started VR automatically' : 'auto VR: not ready after all');
        if (ok) { starting = null; return; }   // the cover goes when VR starts (or with the error)
      }
    }
    if (run !== autoRun) return;
    starting = null;
    // The video was ready but the headset never showed up: say that, not "no video"
    log(noHeadset ? 'auto VR: the video is ready but SteamVR never saw the headset' : 'auto VR: no main video found in time; showing the panel to sort it out');
    await page.evaluate(headset => {
      if (window.__xrvp.hideStarting) window.__xrvp.hideStarting();
      if (window.__xrvp.needsYou) window.__xrvp.needsYou(headset
        ? 'The video is ready, but SteamVR doesn’t see your headset. Turn it on and put it on (it may be asleep), wait until SteamVR shows it ready, then press Cast in VR.'
        : 'We couldn’t start this video in VR by ourselves. Play it here or pick it in the list, check the format, then press Cast in VR.');
    }, !!noHeadset).catch(() => {});
    await page.bringToFront().catch(() => {});
    focusAppWindow();   // the app's window, in front of your Chrome
  }

  const [first] = await browser.pages();  await setup(first);
  await openRequest(first, likeAppHome(wanted));

  // A new video replaces whatever is open: one tab, any VR session there ends.
  listen(async req => {
    try {
      const pages = await browser.pages();
      let page = pages[0];
      for (const p of pages.slice(1)) await p.close().catch(() => {});
      if (!page) { page = await browser.newPage(); await setup(page); }
      await openRequest(page, likeAppHome(req));
      await page.bringToFront();
      focusAppWindow();
    } catch (e) { log('open failed:', e.message); errors.record('open link', e); }
  }, () => browser.close().catch(() => process.exit(0)));   // another copy started: it takes over

  browser.on('disconnected', () => {
    log('browser closed');
    forgetInstance();
    process.exit(0);
  });
}

module.exports = { launch, run, launchOptions, profileBusy };
