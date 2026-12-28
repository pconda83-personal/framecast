// The extension's service worker. It only hands the page you're on to Framecast; the app does the rest
// (finds the video, works out its format, counts down and starts VR: the same as Cast on App home).
//  - The toolbar button: this page in Framecast (with where you were in its video), or App home on a
//    page that isn't a website (new tab, settings).
//  - Right-click: open this page or a link in Framecast, or Framecast home.
//  - A page the app sends back because it needs your own Chrome (a robot check, a sign-in): it opens
//    here and the button shows what to do (back.html).
//  - Cast here: a site whose robot check loops in the Framecast Browser. The button loads Framecast's
//    player into this tab instead (player.js, the app's page script) and VR starts here, where you
//    passed the check. Chrome asks your permission once per site.
// How the parts fit: extension/README.md.

importScripts('channel.js'); // CHANNEL: which app to talk to (the normal app or the Beta)
importScripts('google-chrome.js'); // inGoogleChrome

const isWeb = u => /^https?:\/\//i.test(u || '');

// Logging: every decision, to the service worker's console (chrome://extensions → Framecast →
// "service worker" → Console). Each click gets a short reference (#k3f9) that travels with it to the
// app, whose log (launcher.log) shows the same one, so one click can be followed end to end.
// Sites by name only, never the full address (as the app's log does).
const newRef = () => Math.random().toString(36).slice(2, 6);
const site = url => {
  try {
    return new URL(url).hostname;
  } catch {
    return String(url || '').slice(0, 20);
  }
};
const log = (tab, what, details = {}) => console.info(`[Framecast] #${(tab && tab.ref) || '----'}`, what, details);

// Runs in the page: where you are in its main video (the biggest one playing, else the biggest),
// and pauses it, so the app carries on from there. Also its file address when it plays a plain file
// (not a stream): the app plays that if the page hits a robot check in Framecast's window, which you
// already passed here. found: 'file', 'stream' (pieces, no file to pass on) or 'none'.
function whereYouAre() {
  // Videos inside the page's own components (open shadow roots) count too.
  const videos = [...document.querySelectorAll('video')];
  const walk = root =>
    root.querySelectorAll('*').forEach(el => {
      if (el.shadowRoot) {
        videos.push(...el.shadowRoot.querySelectorAll('video'));
        walk(el.shadowRoot);
      }
    });
  walk(document);
  const all = videos.map(v => ({ v, area: v.clientWidth * v.clientHeight }));
  all.sort((a, b) => !b.v.paused - !a.v.paused || b.area - a.area);
  const main = all[0] && all[0].v;
  if (!main) {
    // No video element: what the player is made of instead, for the app's log (a probe: a player that
    // draws a hidden video onto a 3D canvas needs casting from your Computer Browser).
    const canvases = [...document.querySelectorAll('canvas')]
      .map(c => c.clientWidth * c.clientHeight)
      .sort((a, b) => b - a);
    const frames = [...document.querySelectorAll('iframe')]
      .map(f => {
        try {
          return new URL(f.src).hostname;
        } catch {
          return '';
        }
      })
      .filter(Boolean);
    return {
      t: 0,
      found: 'none',
      probe: {
        canvases: canvases.length,
        canvasArea: canvases[0] || 0,
        page: innerWidth * innerHeight,
        frames,
        top: window === top,
      },
    };
  }
  main.pause();
  const src = main.currentSrc || '';
  const file = /^https?:/.test(src) ? src : '';
  return { t: main.currentTime || 0, file, found: file ? 'file' : 'stream', area: all[0].area };
}
// Every frame the button may read, else just the page itself (a frame from another site can make
// the all-frames read fail). found 'unreadable': Chrome let the extension read neither.
async function videoOn(tab) {
  let framesFailed = false;
  for (const target of [{ tabId: tab.id, allFrames: true }, { tabId: tab.id }]) {
    try {
      const res = await chrome.scripting.executeScript({ target, func: whereYouAre });
      const videos = res.map(r => r.result).filter(r => r && r.area); // the biggest video in any frame
      videos.sort((a, b) => b.area - a.area);
      if (videos[0]) return videos[0];
      return {
        t: 0,
        found: 'none',
        probe: probeLine(res.map(r => r.result && r.result.probe).filter(Boolean), framesFailed),
      };
    } catch (e) {
      framesFailed = true;
      log(tab, 'could not read the page', { frames: !!target.allFrames, why: e.message });
    }
  }
  return { t: 0, found: 'unreadable' };
}
// The probe as one short line: e.g. "canvas 92% of the page | 2 frames read | frames: player.x.com".
function probeLine(probes, framesFailed) {
  const top = probes.find(p => p.top) || probes[0];
  if (!top) return '';
  const biggest = Math.max(0, ...probes.map(p => (p.page ? p.canvasArea / p.page : 0)));
  const hosts = [...new Set(probes.flatMap(p => p.frames))].slice(0, 4);
  return [
    biggest ? 'canvas ' + Math.round(biggest * 100) + '% of the page' : 'no canvas',
    probes.length +
      ' frame' +
      (probes.length === 1 ? '' : 's') +
      ' read' +
      (framesFailed ? ' (other frames not readable)' : ''),
    hosts.length ? 'frames: ' + hosts.join(', ') : 'no frames',
  ].join(' | ');
}

// Sends the request straight to the open app (a private port on this PC). If the app isn't open
// (or another program holds that port), the helper starts it with the request. If that fails too,
// shows a small page with a button that starts it: Chrome only lets a framecast:// link start a
// program after a real click.
const APP = 'http://127.0.0.1:' + CHANNEL.port;
// The version of the messages between this extension and the app. It must match app/instance.js
// PROTOCOL: raise both when what they send each other changes. (The app logs a mismatch.)
const PROTOCOL = 1;
// Until when the app may still be starting (the button pressed with Framecast closed): ready() waits for it.
// Chrome lets VR start only within about 5 s of your press, so not longer than that leaves room for.
const START_MS = 3500;
let startingUntil = 0;
async function send(tab, params) {
  startingUntil = Date.now() + START_MS;
  const res = await sendOnce(tab, params);
  if (!res) startingUntil = 0; // it couldn't be started: say so now
  return res;
}
async function sendOnce(tab, params) {
  params = { ...params, ref: tab.ref, protocol: PROTOCOL }; // the app logs them too
  try {
    const r = await fetch(APP + '/open', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
    if (r.ok && (await r.text()) === 'ok') {
      log(tab, 'sent to the app', { kind: params.kind, site: site(params.url) });
      return true;
    }
    log(tab, 'the app refused it, or another program answered on its port', { status: r.status });
  } catch {
    /* app not open */
  }
  // App closed: start it through the helper registered on this PC (no click needed), new name first.
  // Chrome says "not found" when no helper is registered: the app was never set up on this PC.
  // Any other error: it was set up, but its folder has since been moved or deleted.
  let why = 'missing';
  for (const host of [CHANNEL.host, CHANNEL.oldHost]) {
    try {
      const res = await chrome.runtime.sendNativeMessage(host, params);
      if (res && res.ok) {
        log(tab, 'app was closed: started it with this request', { kind: params.kind, site: site(params.url) });
        return 'started';
      }
      why = 'closed';
    } catch (e) {
      if (!/not found/i.test(e.message)) why = 'moved';
    }
  }
  const q = new URLSearchParams({ why }); // launch.html says what to do for each
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== '') q.set(k, String(v));
  chrome.tabs.create({ url: chrome.runtime.getURL('launch.html') + '?' + q.toString(), index: tab.index + 1 });
  log(tab, 'app could not be started (' + why + '): showing the launch page');
  return false;
}

// This page (or a link) in Framecast, or App home when it isn't a website.
async function openInFramecast(tab, link) {
  if (link && isWeb(link)) return done(tab, await send(tab, { kind: 'page', url: link }));
  if (!isWeb(tab.url)) return done(tab, await send(tab, { kind: 'home' }), 'home');
  await clearNotice(tab);
  const { t, file, found, probe } = await videoOn(tab);
  log(tab, 'video on the page', { found, at: t, probe });
  return done(
    tab,
    await send(tab, {
      kind: 'page',
      url: tab.url,
      t: t ? t.toFixed(1) : undefined,
      title: tab.title,
      file: file || undefined,
      found,
      probe: probe || undefined,
    }),
  );
}
const home = tab => send(tab, { kind: 'home' }).then(sent => done(tab, sent, 'home'));

// Toolbar badge: grey "···" sent or starting the app, blue "⌂" app home opened, red "!" the app
// couldn't be started (the "Framecast isn't open" tab). It clears after a few seconds.
const BADGES = { sending: ['···', '#6B7280'], home: ['⌂', '#2563EB'], problem: ['!', '#B42318'] };
const TITLE = 'Framecast: open this page in Framecast';
const done = (tab, sent, what) =>
  sent === false
    ? flash(tab, 'problem', 'Framecast isn’t open: start it from the new tab')
    : what === 'home'
      ? flash(tab, 'home', 'Opened Framecast home')
      : flash(
          tab,
          'sending',
          sent === 'started' ? 'Starting Framecast with this page…' : 'Opened this page in Framecast',
        );
function flash(tab, kind, title) {
  if (!tab) return;
  const [text, color] = BADGES[kind];
  chrome.action.setBadgeBackgroundColor({ tabId: tab.id, color });
  chrome.action.setBadgeText({ tabId: tab.id, text });
  chrome.action.setTitle({ tabId: tab.id, title });
  setTimeout(
    () => {
      chrome.action.setBadgeText({ tabId: tab.id, text: '' }).catch(() => {});
      chrome.action.setTitle({ tabId: tab.id, title: TITLE }).catch(() => {});
    },
    kind === 'problem' ? 8000 : 3000,
  );
}

// The toolbar button. (Named, so the end-to-end test can press it: tests/e2e.test.js.)
chrome.action.onClicked.addListener(tab => clickButton(tab));
async function clickButton(tab) {
  tab.ref = newRef();
  if (!inGoogleChrome()) return needsChrome(tab);
  log(tab, 'button clicked', { site: site(tab.url) });
  // Every web page casts from this tab (Cast here). Sites stop or block videos in a browser a program
  // runs, as Framecast's own window is (YouTube stops after about a minute; robot checks loop).
  // Right-click → Open this page in Framecast still opens it in the Framecast Browser. So does a site
  // that wouldn't let this browser read its video last time (castHere sends it there).
  if (isWeb(tab.url)) return castHere(tab);
  return openInFramecast(tab);
}

// Another browser: the welcome page says to use Google Chrome.
function needsChrome(tab) {
  log(tab, 'not Google Chrome: opening the welcome page, which says so');
  return chrome.tabs.create({ url: 'welcome.html' });
}

// Which browser casts each site. Every site casts from this one (Cast here), except those that block
// reading their video here (VR can't show it): those go to the Framecast Browser from then on.
// A site the app sends back (it needs your sign-in or a robot check) returns here. Kept on this PC only.
const sitesKey = 'framecastSites';
const framecastSites = async () => (await chrome.storage.local.get(sitesKey))[sitesKey] || [];
async function rememberSite(url, framecast) {
  const mine = await framecastSites();
  const rest = mine.filter(s => s !== site(url));
  await chrome.storage.local.set({ [sitesKey]: framecast ? [...rest, site(url)] : rest });
}

// Framecast's player in this tab: Chrome's permission for the site (asked once; it needs your click,
// so it's asked first), the player registered to load before the site's own code (it catches a video
// the site keeps off the page, as astalavr does), the tab reloaded if the player isn't in it yet. The
// app starts SteamVR. Then you press play on the site, and Cast in VR on Framecast's panel.
async function castHere(tab) {
  // Your press counts as a click on the page (for about 5 s) only if something is put in the page straight from it,
  // before any wait. That click is what lets the player start VR at once (page/panel-wait.js show).
  chrome.scripting.executeScript({ target: { tabId: tab.id }, func: () => {} }).catch(() => {});
  const origin = new URL(tab.url).origin;
  let allowed = false;
  try {
    allowed = await chrome.permissions.request({ origins: [origin + '/*'] });
  } catch (e) {
    log(tab, 'cast here: could not ask for permission', { why: e.message });
  }
  if (!allowed)
    return flash(tab, 'problem', 'Framecast needs your OK for this site to cast from here: press the button again');
  // Checked after Chrome's question, which must come straight after your click. Such a site was
  // allowed already (it cast from here once), so nothing is asked.
  if ((await framecastSites()).includes(site(tab.url))) {
    log(tab, 'site casts from the Framecast Browser: sending it there', { site: site(tab.url) });
    return openInFramecast(tab);
  }
  await clearNotice(tab); // after Chrome's question: it's asked only straight after your click, before any wait
  // The player in the page, and beside it relay.js, which carries its questions to the app (askApp below).
  const added = await addPlayer(origin);
  if (added.length) log(tab, 'cast here: player added for this site', { site: site(tab.url), parts: added });
  send(tab, { kind: 'casthere', url: tab.url }); // the app starts SteamVR and logs it
  // The panel shows only now that you pressed the button. A reload would cost you a click (Chrome starts VR
  // only just after one), so the tab reloads only when it must (a note in its sessionStorage then shows the panel):
  //  - the player is there and its relay answers: shown at once;
  //  - no player, but the page has its video: the player goes in now;
  //  - no video to be found (some sites keep it off the page: the player must load before the site's code), or
  //    the extension was updated under this page (its old player can't reach the app any more): reload.
  const target = { tabId: tab.id };
  const [r] = await chrome.scripting.executeScript({ target, world: 'MAIN', func: whatIsThere }).catch(() => []);
  const { player = false, video = false } = (r && r.result) || {};
  if (player && (await chrome.tabs.sendMessage(tab.id, { type: 'there' }, { frameId: 0 }).catch(() => false))) {
    await chrome.scripting
      .executeScript({
        target,
        world: 'MAIN',
        func: () => {
          window.__xrvp.show();
        },
      })
      .catch(() => {});
    return flash(tab, 'sending', 'Framecast is on this page');
  }
  if (!player && video) {
    try {
      await chrome.scripting.executeScript({ target, world: 'ISOLATED', files: ['relay.js'] }); // first: the player asks through it at once
      await chrome.scripting.executeScript({
        target,
        world: 'MAIN',
        func: () => {
          window.__xrvpShown = true;
        },
      });
      await chrome.scripting.executeScript({ target, world: 'MAIN', files: ['player.js'] });
      log(tab, 'cast here: player put in the open page');
      return flash(tab, 'sending', 'Framecast is on this page');
    } catch (e) {
      log(tab, 'cast here: could not put the player in the open page', { why: e.message });
    }
  }
  await chrome.scripting
    .executeScript({
      target,
      world: 'MAIN',
      func: () => {
        sessionStorage.setItem('xrvpShowFor', location.href);
      },
    })
    .catch(() => {});
  await chrome.tabs.reload(tab.id);
  log(tab, 'cast here: reloading the tab with the player');
  flash(tab, 'sending', 'Loading Framecast’s player here: press play, then Cast in VR on the panel');
}

// Runs in the page: is Framecast's player in it, and a video that has begun to load?
function whatIsThere() {
  return {
    player: !!(window.__xrvp && window.__xrvp.show),
    video: [...document.querySelectorAll('video')].some(v => v.readyState > 0),
  };
}

// The player and its relay load by themselves on this site from now on. Answers the parts that were missing.
async function addPlayer(origin) {
  const id = 'casthere-' + site(origin),
    relay = 'castrelay-' + site(origin);
  const have = (await chrome.scripting.getRegisteredContentScripts({ ids: [id, relay] })).map(s => s.id);
  const add = [
    {
      id,
      matches: [origin + '/*'],
      js: ['player.js'],
      runAt: 'document_start',
      world: 'MAIN',
      persistAcrossSessions: true,
    },
    {
      id: relay,
      matches: [origin + '/*'],
      js: ['relay.js'],
      runAt: 'document_start',
      world: 'ISOLATED',
      persistAcrossSessions: true,
    },
  ].filter(s => !have.includes(s.id));
  if (add.length) await chrome.scripting.registerContentScripts(add);
  return add.map(s => s.js[0]);
}
// Chrome drops the player from your sites whenever the extension updates (or you press its ↻). Put it back on
// each site you allowed by name, so your next press there needn't. Not on "all sites", nor the app's own address.
async function restorePlayers() {
  const framecast = await framecastSites();
  for (const pattern of (await chrome.permissions.getAll()).origins || []) {
    const origin = pattern.replace(/\/\*$/, '');
    if (origin.includes('*') || !isWeb(origin) || origin === APP || framecast.includes(site(origin))) continue;
    await addPlayer(origin).catch(e =>
      log(null, 'could not put the player back', { site: site(origin), why: e.message }),
    );
  }
}

// Back from the app: the page needed your own Chrome (why: 'robot' check, 'signin', 'age' check, or a
// 'drm'-protected video; page/panel-page.js), so the app sent it here through back.html. It loads in this
// tab, and the button shows an amber ! saying what to do; pressing the button then sends it again.
const SAY = {
  robot: 'Framecast: this site’s robot check loops in Framecast. Press this button to cast from this browser',
  stops: 'Framecast: this site kept stopping its video in Framecast. Press this button to cast from this browser',
  youtube: 'Framecast: press this button to cast this video from this browser',
  signin: 'Framecast: sign in on this page, then press this button to cast',
  age: 'Framecast: confirm your age on this page, then press this button to cast',
  drm: 'Framecast: this video is protected. Press this button to watch it full screen in your headset (SteamVR’s desktop view)',
};
const noticeKey = tab => 'notice' + tab.id;
async function backFromApp(tab, url, why) {
  if (!isWeb(url)) return;
  log(tab, 'page came back from the app', { why, site: site(url) });
  await rememberSite(url, false); // it needs this browser: the button casts it here from now on
  await chrome.storage.session.set({ [noticeKey(tab)]: why });
  // A YouTube video you picked in Framecast, on a site you allowed before: no need to press the button too.
  const origin = new URL(url).origin;
  const showPlayer = why === 'youtube' && (await chrome.permissions.contains({ origins: [origin + '/*'] }));
  if (showPlayer) {
    await addPlayer(origin); // before the page loads, so the player is in it from the start
    send({ ...tab, url }, { kind: 'casthere', url }); // the app starts SteamVR
  }
  await chrome.tabs.update(tab.id, { url });
  chrome.action.setBadgeBackgroundColor({ tabId: tab.id, color: '#D97706' });
  chrome.action.setBadgeText({ tabId: tab.id, text: '!' });
  chrome.action.setTitle({ tabId: tab.id, title: SAY[why] || SAY.robot });
  if (showPlayer && (await showWhenLoaded(tab, origin))) await clearNotice(tab);
}
// The page is loading: shows Framecast's panel as soon as its player is there (up to 20 s). Then one click on
// the video casts it. false: it never came (YouTube asked something first, say); the button still works.
async function showWhenLoaded(tab, origin) {
  const show = on => {
    if (location.origin !== on || !window.__xrvp || !window.__xrvp.show) return false;
    window.__xrvp.show();
    return true;
  };
  for (const end = Date.now() + 20000; Date.now() < end; await new Promise(r => setTimeout(r, 250))) {
    const [r] = await chrome.scripting
      .executeScript({ target: { tabId: tab.id }, world: 'MAIN', func: show, args: [origin] })
      .catch(() => []);
    if (r && r.result) {
      log(tab, 'picked in Framecast: the player is on the page');
      return true;
    }
  }
  log(tab, 'picked in Framecast: the player did not load; press the button');
  return false;
}
async function clearNotice(tab) {
  if (!(await chrome.storage.session.get(noticeKey(tab)))[noticeKey(tab)]) return;
  await chrome.storage.session.remove(noticeKey(tab));
  chrome.action.setBadgeText({ tabId: tab.id, text: '' }).catch(() => {});
  chrome.action.setTitle({ tabId: tab.id, title: TITLE }).catch(() => {});
}
chrome.tabs.onRemoved.addListener(id => chrome.storage.session.remove(noticeKey({ id }))); // a closed tab's notice goes too

// Before VR (page/vr-start.js): is the app open, and is this extension as new as the one that came
// with it? 'ok', 'noapp', 'reloading' or 'oldextension'. Only for an extension loaded from a folder (the Beta test
// copy): Chrome doesn't read those again after an app update, so this does; the Web Store updates its own.
// 'oldextension': its folder has the old one too, so the new app is in another folder.
async function ready() {
  let app = null;
  const mine = chrome.runtime.getManifest().version;
  // POST: Chrome sends no Origin with an extension's GET, and the app answers only our extension's Origin.
  while (!app) {
    try {
      app = await (await fetch(APP + '/ping', { method: 'POST', body: JSON.stringify({ version: mine }) })).json();
    } catch {
      if (Date.now() >= startingUntil) return 'noapp';
      await new Promise(r => setTimeout(r, 150));
    }
  }
  if (!app || app.app !== 'framecast') return 'noapp';
  const parts = v =>
    String(v || '')
      .split('.')
      .map(Number);
  const older = (a, b) => {
    for (let i = 0; i < 4; i++) if ((a[i] || 0) !== (b[i] || 0)) return (a[i] || 0) < (b[i] || 0);
    return false;
  };
  if (
    app.extension &&
    older(parts(mine), parts(app.extension)) &&
    (await chrome.management.getSelf()).installType === 'development'
  ) {
    const { version: inFolder } = await (await fetch(chrome.runtime.getURL('manifest.json'))).json();
    log(null, "cast here: the extension is older than the app's", { extension: mine, app: app.extension, inFolder });
    if (older(parts(inFolder), parts(app.extension))) return 'oldextension';
    setTimeout(() => chrome.runtime.reload(), 500); // once this answer has reached the page
    return 'reloading';
  }
  return 'ok';
}

// Cast here's player asks the app (relay.js): only from a site you allowed Framecast on; the app answers only its
// short list (app/instance.js CAST_HERE_ACTIONS). Restarting the browser (relay.js asked you first) is
// the app's: Chrome won't let an extension restart it.
async function askApp(tab, action, arg) {
  if (!tab || !isWeb(tab.url) || !(await chrome.permissions.contains({ origins: [new URL(tab.url).origin + '/*'] })))
    return null;
  if (action === 'ready') return ready();
  if (action === 'report') return report(tab, arg);
  // Leave VR → Computer Browser: this tab, in front (the app then shows the desktop in the headset).
  if (action === 'backtotab') {
    await chrome.windows.update(tab.windowId, { focused: true }).catch(() => {});
    await chrome.tabs.update(tab.id, { active: true }).catch(() => {});
    arg = null;
  }
  // The page goes to the Framecast Browser (its video can't be read here): this tab's own address only.
  if (action === 'framecast') arg = { url: tab.url, t: Math.max(0, Number(arg && arg.t) || 0) };
  // Favourite, Like, Private: this tab's video only, so a site's script can't add other pages.
  if (action === 'saved' || action === 'isadult') arg = tab.url;
  if (action === 'fav' || action === 'like') arg = { name: tab.title, url: tab.url };
  if (action === 'detected') arg = { name: site(tab.url), url: tab.url, video: !!(arg && arg.video) };
  if (action === 'markadultvideo') arg = { name: tab.title, url: tab.url, on: !!(arg && arg.on) };
  if (action === 'presscast') arg = { button: String(arg), url: tab.url };
  if (action === 'restartbrowser') {
    arg = arg === 'stalelink' ? 'stalelink' : 'lostlink';
    log(tab, 'cast here: restarting the browser', { why: arg });
  } // only why, for the counts
  try {
    const r = await fetch(APP + '/action', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action, arg }),
    });
    const result = r.ok ? (await r.json()).result : null;
    // The site wouldn't let this browser read its video, so it moved to the Framecast Browser: next time too.
    if (action === 'framecast' && result === 'ok') {
      await rememberSite(tab.url, true);
      log(tab, 'remembered: this site casts from the Framecast Browser', { site: site(tab.url) });
    }
    return result;
  } catch {
    return null;
  } // the app isn't open
}

// You pressed Cast in VR during an ad, and VR starts when it is over (page/ads.js adOver). Chrome forgets a press after
// about 5 s, but running something in the page for a message sent within those 5 s counts as one again. Only on YouTube.
const keepPress = async tab =>
  /(^|\.)youtube\.com$/.test(site(tab.url))
    ? chrome.scripting.executeScript({ target: { tabId: tab.id }, world: 'MAIN', func: () => 'kept' }).then(
        ([r]) => r.result,
        () => null,
      )
    : null;

// Report this problem: a filled-in email to support in a new tab beside this one (report.html). No app needed. A site's script
// could ask for it too, so: only from the tab you're looking at, not twice within 5 s, and nothing about the page is in it.
let reportedAt = 0;
async function report(tab, kind) {
  if (!tab.active || Date.now() - reportedAt < 5000) return null;
  reportedAt = Date.now();
  const what = /^[a-z]{1,12}$/.test(kind) ? kind : 'unknown',
    chromeVersion = (navigator.userAgent.match(/Chrome\/([\d.]+)/) || [])[1] || 'unknown';
  const body =
    'What happened:\n\n\nWebsite you were on (only if you want to share it):\n\n\nHeadset:\n\n\n' +
    `Details from Framecast:\nError: panel in your own browser: ${what}\nApp: ${CHANNEL.name} button ${chrome.runtime.getManifest().version}, Chrome ${chromeVersion}`;
  await chrome.tabs.create({
    url: 'report.html#' + new URLSearchParams({ kind: 'problem', subject: 'Framecast problem: ' + what, body }),
    index: tab.index + 1,
    openerTabId: tab.id,
  });
  log(tab, 'opened an error report email', { why: what });
  return 'ok';
}

// back.html's message: { type: 'back', url, why, ref }. relay.js's: { type: 'ask', action, arg }.
chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  const tab = sender.tab;
  if (tab && msg && msg.type === 'ask' && msg.action === 'keeppress') {
    keepPress(tab).then(reply); // at once: Chrome passes your press on only during this call
    return true;
  }
  if (tab && msg && msg.type === 'ask') {
    askApp(tab, msg.action, msg.arg).then(reply);
    return true;
  } // true: it answers later
  if (!tab || !msg || msg.type !== 'back') return false;
  tab.ref = msg.ref || newRef(); // the app's reference for this click
  backFromApp(tab, msg.url, msg.why);
  return false;
});

chrome.runtime.onInstalled.addListener(({ reason }) => {
  log(null, reason === 'install' ? 'installed: opening the welcome page' : 'extension ' + reason, {
    version: chrome.runtime.getManifest().version,
  });
  if (reason === 'update') restorePlayers().catch(e => log(null, 'could not put the player back', { why: e.message }));
  if (reason === 'install') chrome.tabs.create({ url: 'welcome.html' }); // first install only, not updates
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({ id: 'page', title: 'Open this page in Framecast', contexts: ['page', 'video'] });
    chrome.contextMenus.create({ id: 'link', title: 'Open link in Framecast', contexts: ['link'] });
    chrome.contextMenus.create({
      id: 'home',
      title: 'Open Framecast home',
      contexts: ['page', 'link', 'video', 'action'],
    });
    chrome.contextMenus.create({ id: 'allsites', title: 'Allow on all sites', contexts: ['action'] }); // the welcome page explains, then asks
  });
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  tab.ref = newRef();
  log(tab, 'right-click menu', { item: info.menuItemId, site: site(tab.url) });
  if (!inGoogleChrome()) return needsChrome(tab);
  if (info.menuItemId === 'link') return openInFramecast(tab, info.linkUrl);
  if (info.menuItemId === 'home') return home(tab);
  if (info.menuItemId === 'allsites') return chrome.tabs.create({ url: 'welcome.html#allsites' });
  openInFramecast(tab);
});
