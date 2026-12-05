// The extension's service worker. Clicking the extension puts its card (card.js) on the page, which
// asks this file to:
//  - find the real video on the page (not an ad, preview or background loop), with its format and
//    whether it's protected, and cast it to Framecast (the highest-quality file the page lists plus
//    where you were; otherwise the page itself), or open it in the app to adjust (Open in app first)
//  - open Framecast's home screen (your VR sites and favourites)
// It also takes pages back from the app when they need your own Chrome (back.html; backFromApp).
// Right-click menus do the same without the card. How the parts fit: extension/README.md.

importScripts('channel.js');   // CHANNEL: which app to talk to (the normal app or the Beta)
importScripts('look.js');      // modeFrom: the video's format, as the app works it out

const isWeb = u => /^https?:\/\//i.test(u || '');

// Logging: every decision, to the service worker's console (chrome://extensions → Framecast →
// "service worker" → Console). Each click gets a short reference (#k3f9) that travels with it to the
// app, whose log (launcher.log) shows the same one, so one click can be followed end to end.
// The reference rides on the tab object (tab.ref) through each step. Sites by name only, never the
// full address (as the app's log does).
const newRef = () => Math.random().toString(36).slice(2, 6);
const site = url => { try { return new URL(url).hostname; } catch { return String(url || '').slice(0, 20); } };
const log = (tab, what, details = {}) => console.info(`[Framecast] #${(tab && tab.ref) || '----'}`, what, details);

// Runs inside the page (every frame): describes each video and the qualities it lists.
function describeVideos() {
  const rank = text => {   // a rough "height" from labels/addresses like 1080p, 4K, 5400x2700
    text = String(text || '').toLowerCase();
    let best = 0, m;
    const re = /(\d{3,4})\s*p\b|(\d{1,2})\s*k\b|(\d{3,5})\s*x\s*(\d{3,5})/g;
    while ((m = re.exec(text))) {
      const v = m[1] ? +m[1] : m[2] ? Math.round(+m[2] * 540) : Math.min(+m[3], +m[4]);
      if (v > best && v < 10000) best = v;
    }
    return best;
  };
  // The picture's layout, if look.js was put in the page first and the site lets us read the picture.
  const look = v => {
    if (typeof lookAtFrame !== 'function' || v.readyState < 2 || !v.videoWidth) return null;
    try {
      const a = lookAtFrame(v);
      return { layout: a.sbs === null && a.tb === null ? null : layoutFrom(a.sbs, a.tb), ar: v.videoWidth / v.videoHeight,
        wrap: { mono: a.wrapMono === 1, sbs: a.wrapSbs === 1, tb: a.wrapTb === 1 } };
    } catch { return null; }
  };
  return [...document.querySelectorAll('video')].map(v => {
    const r = v.getBoundingClientRect();
    const sources = [...v.querySelectorAll('source')].map(s => {
      const label = [s.getAttribute('label'), s.getAttribute('title'), s.getAttribute('size'), s.getAttribute('res'),
        s.dataset.res, s.dataset.quality, s.dataset.label].filter(Boolean).join(' ');
      return { src: s.src, rank: rank(label + ' ' + s.src) };
    });
    return {
      src: v.currentSrc || v.src, rank: v.videoHeight || rank(v.currentSrc), sources,
      time: v.currentTime || 0, duration: isFinite(v.duration) ? v.duration : 0,
      playing: !v.paused, muted: v.muted, loop: v.loop, area: r.width * r.height,
      w: r.width, h: r.height, ready: v.readyState, live: v.duration === Infinity,
      visible: r.width > 0 && r.height > 0 && getComputedStyle(v).visibility !== 'hidden',
      title: document.title, look: look(v), drm: !!v.mediaKeys,   // drm: protected, VR can't show it
    };
  });
}

// Is this a video you'd want to watch, rather than an ad, a hover preview or a background loop?
function isMainVideo(v) {
  if (!v.src && !v.sources.length) return false;                 // nothing loaded
  if (!v.visible || v.w < 240 || v.h < 135) return false;          // tiny or hidden
  if (v.loop && v.muted) return false;                             // background / preview loop
  if (v.live) return true;                                         // a live stream
  if (v.duration >= 60) return true;                               // a real video (ads and previews are short)
  if (v.duration === 0 && v.ready < 1) return v.area > 300 * 170;  // still loading: count it only if it's big
  return false;                                                    // short clip: probably an ad or preview
}
// Pages that are themselves a video, even before the player has loaded.
const VIDEO_PAGE = /youtube\.com\/(watch|shorts|live)|youtu\.be\/|vimeo\.com\/\d|deovr\.com\/(?!search|videos|groups)[a-z0-9]{6}(?:[/?#]|$)|dailymotion\.com\/video|twitch\.tv\/videos\//i;

async function findVideo(tab) {
  try {
    await chrome.scripting.executeScript({ target: { tabId: tab.id, allFrames: true }, files: ['look.js'] }).catch(() => {});
    const res = await chrome.scripting.executeScript({ target: { tabId: tab.id, allFrames: true }, func: describeVideos });
    const all = res.flatMap(r => r.result || []).filter(isMainVideo);
    const score = v => (v.playing ? 10 : 0) + (!v.muted ? 6 : 0) + (!v.loop ? 4 : 0) + (v.duration > 120 ? 6 : 0)
      + Math.min(8, v.area / 50000) + (v.time > 0 ? 3 : 0);
    all.sort((a, b) => score(b) - score(a));
    return all[0] || null;
  } catch (e) {
    log(tab, 'could not read the page', { site: site(tab.url), error: e.message });
    return null;   // pages Chrome doesn't let extensions read
  }
}

// Sends the request straight to the open app (a private port on this PC). If the app isn't open
// (or another program holds that port), the helper starts it or hands the request to it. If that
// fails too, shows a small page with a button that starts it with this video: Chrome only lets a
// framecast:// link start a program after a real click.
const APP = 'http://127.0.0.1:' + CHANNEL.port;
// The version of the messages between this extension and the app. It must match app/instance.js
// PROTOCOL: raise both when what they send each other changes. A mismatch shows "update" in the card.
const PROTOCOL = 1;
// Asks the open app about itself (/ping). Returns { problem, update }:
//   problem: 'appold' / 'extold' when the two can't talk until one is updated, else null: also when
//            the app is closed (it's started later, and checks itself then), or another program
//            holds the port (then send() goes through the helper instead)
//   update:  { version, url } when a newer app is out (the app asks GitHub; app/updates.js), else null
async function appStatus(tab) {
  const none = { problem: null, update: null };
  try {
    const text = await (await fetch(APP + '/ping')).text();
    let app = {};
    try { app = JSON.parse(text); } catch { if (text !== 'framecast') return none; }   // 'framecast': an app from before this check
    if (text !== 'framecast' && app.app !== 'framecast') return none;   // not Framecast on that port
    const update = app.update && /^https:\/\/github\.com\//.test(app.update.url) ? { version: String(app.update.version), url: app.update.url } : null;
    if (update) log(tab, 'a newer app is out', { version: update.version, have: app.version });
    const theirs = app.protocol || 0;
    if (theirs === PROTOCOL) return { problem: null, update };
    log(tab, 'app and extension versions differ', { app: app.version || 'old', appProtocol: theirs, protocol: PROTOCOL });
    return { problem: theirs < PROTOCOL ? 'appold' : 'extold', update };
  } catch { return none; }
}
async function send(tab, params) {
  params = { ...params, ref: tab.ref, protocol: PROTOCOL };   // the app logs them too
  try {
    const r = await fetch(APP + '/open', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(params) });
    if (r.ok && await r.text() === 'ok') { log(tab, 'sent to the app', { kind: params.kind, site: site(params.url), mode: params.mode, tune: !!params.tune }); return true; }
    log(tab, 'the app refused it, or another program answered on its port', { status: r.status });
  } catch { /* app not open */ }
  // App closed: start it through the helper registered on this PC (no click needed), new name first.
  // Chrome says "not found" when no helper is registered: the app was never set up on this PC.
  // Any other error: it was set up, but its folder has since been moved or deleted.
  let why = 'missing';
  for (const host of [CHANNEL.host, CHANNEL.oldHost]) {
    try {
      const res = await chrome.runtime.sendNativeMessage(host, params);
      if (res && res.ok) { log(tab, 'app was closed: started it with this request', { kind: params.kind, site: site(params.url) }); return 'started'; }
      why = 'closed';
    } catch (e) { if (!/not found/i.test(e.message)) why = 'moved'; }
  }
  const q = new URLSearchParams({ why });   // launch.html says what to do for each
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== '') q.set(k, String(v));
  chrome.tabs.create({ url: chrome.runtime.getURL('launch.html') + '?' + q.toString(), index: tab.index + 1 });
  log(tab, 'app could not be started (' + why + '): showing the launch page');
  return false;
}

// From the card: { card: true } (it already found a video, so this always sends the page, never
// App home), tune: true for the wrench (open it in the app to adjust, without starting VR), and
// picked: true when you chose the format (else mode is the card's guess).
async function openInPlayer(tab, explicitUrl, mode, { card = false, tune, picked } = {}) {
  const pageUrl = tab && tab.url;
  if (explicitUrl && isWeb(explicitUrl) && explicitUrl !== pageUrl) {   // a link or video you right-clicked
    return done(tab, await send(tab, { url: explicitUrl, page: pageUrl }));
  }
  if (!isWeb(pageUrl)) return done(tab, await send(tab, { kind: 'home' }), 'home');

  const v = await findVideo(tab);
  if (v) {
    // Highest-quality real file the page offers (blob: streams can't be passed on).
    const files = [{ src: v.src, rank: v.rank }, ...v.sources].filter(s => isWeb(s.src));
    files.sort((a, b) => b.rank - a.rank);
    if (v.playing) chrome.scripting.executeScript({ target: { tabId: tab.id, allFrames: true },
      func: () => document.querySelectorAll('video').forEach(x => x.pause()) }).catch(() => {});
    if (files.length) {
      return done(tab, await send(tab, { kind: 'video', url: files[0].src, t: v.time.toFixed(1), title: v.title, page: pageUrl, mode, picked, tune }));
    }
    return done(tab, await send(tab, { kind: 'page', url: pageUrl, t: v.time.toFixed(1), title: v.title, mode, picked, tune }));
  }
  if (card || VIDEO_PAGE.test(pageUrl)) return done(tab, await send(tab, { kind: 'page', url: pageUrl, mode, picked, tune }));   // the player finds it there
  done(tab, await send(tab, { kind: 'home' }), 'home');   // no video here: just open the app
}

// Toolbar badge (design/prototype): grey "···" sending or starting the app, blue "⌂" app home opened,
// red "!" the app isn't open (the "Framecast isn't open" tab). It clears after a few seconds.
const BADGES = { sending: ['···', '#6B7280'], home: ['⌂', '#2563EB'], problem: ['!', '#B42318'] };
const done = (tab, sent, what) => sent === false ? flash(tab, 'problem', 'Framecast isn’t open: start it from the new tab')
  : what === 'home' ? flash(tab, 'home', 'Opened Framecast home')
  : flash(tab, 'sending', sent === 'started' ? 'Starting Framecast with this video…' : 'Sent this video to Framecast');
function flash(tab, kind, title) {
  if (!tab) return;
  const [text, color] = BADGES[kind];
  chrome.action.setBadgeBackgroundColor({ tabId: tab.id, color });
  chrome.action.setBadgeText({ tabId: tab.id, text });
  chrome.action.setTitle({ tabId: tab.id, title });
  setTimeout(() => {
    chrome.action.setBadgeText({ tabId: tab.id, text: '' }).catch(() => {});
    chrome.action.setTitle({ tabId: tab.id, title: 'Framecast: send this video, or open the app' }).catch(() => {});
  }, kind === 'problem' ? 8000 : 3000);
}

// Clicking the extension: the card goes on the page. Pages Chrome keeps extensions off
// (new tab, settings, the Web Store) can't hold it, so those open the app home instead.
chrome.action.onClicked.addListener(tab => clickButton(tab));
// The toolbar button: the card on a web page, App home anywhere else. (Named, so the end-to-end test
// can press it: tests/e2e.test.js.)
function clickButton(tab) {
  tab.ref = newRef();
  const home = () => send(tab, { kind: 'home' }).then(sent => done(tab, sent, 'home'));
  if (!isWeb(tab.url)) { log(tab, 'button clicked on a non-web page: App home'); return home(); }
  log(tab, 'button clicked: showing the card', { site: site(tab.url) });
  // The card's messages carry this click's reference (card.js reads it), then the card itself.
  chrome.scripting.executeScript({ target: { tabId: tab.id }, func: ref => { window.framecastRef = ref; }, args: [tab.ref] })
    .then(() => chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['look.js', 'card.js'] }))
    .catch(e => { log(tab, 'Chrome kept the card off this page: App home', { error: e.message }); home(); });
}

// Back from the app: the page needed your own Chrome (why: 'robot' check, 'signin', 'age' check,
// or a 'drm'-protected video; page/panel.js), so the app sent it here through back.html. It loads in
// this tab, the button shows an amber !, and the card says what to do (findForCard) until it's sorted.
// Kept per tab, for that site only (stored in session storage, so it survives the worker sleeping).
const noticeKey = tab => 'notice' + tab.id;
chrome.tabs.onRemoved.addListener(id => chrome.storage.session.remove(noticeKey({ id })));   // a closed tab's notice goes too
async function backFromApp(tab, url, why) {
  if (!isWeb(url)) return;
  log(tab, 'page came back from the app', { why, site: site(url) });
  await chrome.storage.session.set({ [noticeKey(tab)]: { why, host: new URL(url).host } });
  await chrome.tabs.update(tab.id, { url });
  chrome.action.setBadgeBackgroundColor({ tabId: tab.id, color: '#D97706' });
  chrome.action.setBadgeText({ tabId: tab.id, text: '!' });
  chrome.action.setTitle({ tabId: tab.id, title: 'Framecast needs you to do something on this page: click to see what' });
}
// The notice for this tab, if it's still on that site.
async function noticeFor(tab) {
  const n = (await chrome.storage.session.get(noticeKey(tab)))[noticeKey(tab)];
  return n && isWeb(tab.url) && new URL(tab.url).host === n.host ? n.why : null;
}
async function clearNotice(tab) {
  await chrome.storage.session.remove(noticeKey(tab));
  chrome.action.setBadgeText({ tabId: tab.id, text: '' }).catch(() => {});
}

// The card's questions (card.js, in the page): { type: 'find' | 'send' | 'home', mode, tune },
// and back.html's { type: 'back', url, why }.
chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  const { type, mode } = msg || {};
  const tab = sender.tab;
  if (!tab) return false;
  tab.ref = msg.ref || newRef();   // the card's (or the app's, via back.html) reference for this click
  if (type === 'back') return void backFromApp(tab, msg.url, msg.why);
  const answer = type === 'find' ? findForCard(tab)
    : type === 'send' ? openInPlayer(tab, undefined, mode, { card: true, tune: msg.tune || undefined, picked: msg.picked || undefined })
    : type === 'home' ? send(tab, { kind: 'home' }).then(sent => done(tab, sent, 'home')) : null;
  if (!answer) return false;
  answer.then(reply, () => reply(null));
  return true;   // the reply comes later
});
// What the card shows: { notice } when there's something to do on the page first (see backFromApp;
// a protected video is spotted here too), else the video's title and format, or { video: null }.
// Plus { update: { version, url } } when a newer app is out (the card mentions it).
async function findForCard(tab) {
  const app = appStatus(tab);   // asked while the page is searched
  const answer = await whatIsHere(tab, app);
  const { update } = await app;
  if (update) answer.update = update;
  log(tab, 'card shows', { site: site(tab.url), ...(answer.notice ? { notice: answer.notice } : answer.video ? { mode: answer.video.mode || 'auto', by: answer.video.by } : { video: 'none' }) });
  return answer;
}
async function whatIsHere(tab, appAnswer) {
  if (!isWeb(tab.url)) return { video: null };
  const [v, app] = await Promise.all([findVideo(tab), appAnswer]);
  if (app.problem) return { notice: app.problem };
  const notice = v && v.drm ? 'drm' : await noticeFor(tab);
  if (notice === 'drm' || (notice && !v)) return { notice };
  if (notice) await clearNotice(tab);   // a playable video now: the check was passed
  if (v) {
    const look = v.look || {};
    const mode = modeFrom({ ...look, text: v.title + ' ' + tab.url });   // null: the app decides in the headset
    return { video: { title: v.title, mode, by: look.layout ? 'picture' : 'title' } };
  }
  if (!VIDEO_PAGE.test(tab.url)) return { video: null };
  return { video: { title: tab.title || '', mode: modeFrom({ text: (tab.title || '') + ' ' + tab.url }), by: 'title' } };   // a video page still loading
}

chrome.runtime.onInstalled.addListener(({ reason }) => {
  log(null, reason === 'install' ? 'installed: opening the welcome page' : 'extension ' + reason, { version: chrome.runtime.getManifest().version });
  if (reason === 'install') chrome.tabs.create({ url: 'welcome.html' });   // first install only, not updates
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({ id: 'page',  title: 'Open this video in Framecast', contexts: ['page', 'video'] });
    chrome.contextMenus.create({ id: 'link',  title: 'Open link in Framecast',      contexts: ['link'] });
    chrome.contextMenus.create({ id: 'home',  title: 'Open Framecast home',         contexts: ['page', 'link', 'video', 'action'] });
  });
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  tab.ref = newRef();
  log(tab, 'right-click menu', { item: info.menuItemId, site: site(tab.url) });
  if (info.menuItemId === 'link') return openInPlayer(tab, info.linkUrl);
  if (info.menuItemId === 'home') return send(tab, { kind: 'home' }).then(sent => done(tab, sent, 'home'));
  openInPlayer(tab);
});
