// The Chrome extension (extension/background.js), run with a pretend `chrome` so no browser is needed.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

// Loads the extension with a pretend Chrome. `videos` is what the page reports; `appOpen` whether the app
// answers; `ping` what the app says it is (GET /ping; the extension checks the versions match).
// `reply` is what answers on the app's port (another program there answers something else).
function loadExtension({ videos = [], appOpen = true, ping = { app: 'framecast', protocol: 1 }, reply = 'ok' } = {}) {
  const sent = [], tabs = [], injected = [], helper = [];
  let click, message, installed;   // the toolbar button's, the messages' and install's handlers
  const store = {}, badge = {};
  const chrome = {
    action: { onClicked: { addListener(f) { click = f; } }, setBadgeText: async ({ text }) => { badge.text = text; }, setBadgeBackgroundColor: async () => {}, setTitle: async () => {} },
    runtime: { onInstalled: { addListener(f) { installed = f; } }, getManifest: () => ({ version: '9.9.9' }), onMessage: { addListener(f) { message = f; } }, getURL: p => 'chrome-extension://id/' + p,
      sendNativeMessage: async (host, m) => { helper.push(m); throw new Error('no helper'); } },
    contextMenus: { onClicked: { addListener() {} }, removeAll() {} },
    scripting: { executeScript: async ({ func, files }) => {
      if (files) return injected.push(...files);
      return func.name === 'describeVideos' ? [{ result: videos }] : [];
    } },
    tabs: { create: t => tabs.push(t), update: async (id, t) => tabs.push(t), onRemoved: { addListener() {} } },
    storage: { session: { get: async k => ({ [k]: store[k] }), set: async o => Object.assign(store, o), remove: async k => { delete store[k]; } } },
  };
  const fetch = async (url, opts) => {
    if (url.endsWith('/ping')) { if (!appOpen) throw new Error('closed'); return { ok: true, text: async () => typeof ping === 'string' ? ping : JSON.stringify(ping) }; }
    sent.push(JSON.parse(opts.body));
    if (!appOpen) throw new Error('closed');
    return { ok: true, text: async () => reply };
  };
  const ext = f => fs.readFileSync(path.join(__dirname, '..', 'extension', f), 'utf8');
  const logs = [];   // the extension's log lines ([Framecast] #ref what {details})
  const ctx = vm.createContext({ chrome, fetch, URL, URLSearchParams, setTimeout() {}, console: { ...console, info: (...a) => logs.push(a.join(' ')) } });
  ctx.importScripts = f => vm.runInContext(ext(f).replace('const CHANNEL', 'var CHANNEL'), ctx);   // as a service worker does
  const src = ext('background.js');
  vm.runInContext(src + '\n;this.__t = { isMainVideo, VIDEO_PAGE, openInPlayer, findForCard };', ctx);
  return { ...ctx.__t, sent, helper, logs, tabs, injected, badge, click: t => click(t), message: (msg, t) => message(msg, { tab: t }, () => {}), installed: d => installed(d) };
}

// A video as describeVideos() reports it; override what a case needs.
const video = o => ({ src: 'https://cdn.example.com/v.mp4', rank: 720, sources: [], time: 0, duration: 600,
  playing: true, muted: false, loop: false, area: 640 * 360, w: 640, h: 360, ready: 4, live: false,
  visible: true, title: 'A video', ...o });

test('a normal video counts; ads, previews and background loops do not', () => {
  const { isMainVideo } = loadExtension();
  assert.equal(isMainVideo(video({})), true);
  assert.equal(isMainVideo(video({ duration: 15 })), false, 'short clip (ad)');
  assert.equal(isMainVideo(video({ loop: true, muted: true })), false, 'background loop');
  assert.equal(isMainVideo(video({ w: 200, h: 112, area: 200 * 112 })), false, 'tiny');
  assert.equal(isMainVideo(video({ visible: false })), false, 'hidden');
  assert.equal(isMainVideo(video({ src: '', sources: [] })), false, 'nothing loaded');
  assert.equal(isMainVideo(video({ live: true, duration: 0 })), true, 'live stream');
  assert.equal(isMainVideo(video({ duration: 0, ready: 0 })), true, 'big, still loading');
  assert.equal(isMainVideo(video({ duration: 0, ready: 0, w: 300, h: 150, area: 300 * 150 })), false, 'small, still loading');
});

test('video pages are recognised before their player loads', () => {
  const { VIDEO_PAGE } = loadExtension();
  for (const u of ['https://www.youtube.com/watch?v=abc', 'https://youtube.com/shorts/x', 'https://youtu.be/abc',
    'https://vimeo.com/123456', 'https://deovr.com/abc123', 'https://www.dailymotion.com/video/x8',
    'https://www.twitch.tv/videos/99']) assert.match(u, VIDEO_PAGE);
  for (const u of ['https://www.youtube.com/', 'https://vimeo.com/channels', 'https://deovr.com/search?q=a',
    'https://deovr.com/videos', 'https://example.com/watch']) assert.doesNotMatch(u, VIDEO_PAGE);
});

const tab = url => ({ id: 1, index: 0, url });

test('the best-quality real file is sent, with where you were', async () => {
  const ext = loadExtension({ videos: [video({ src: 'blob:https://a.com/x', rank: 1080, time: 42.34,
    sources: [{ src: 'https://a.com/480.mp4', rank: 480 }, { src: 'https://a.com/2160.mp4', rank: 2160 }] })] });
  await ext.openInPlayer(tab('https://a.com/watch'));
  assert.equal(ext.sent.length, 1);
  assert.equal(ext.sent[0].kind, 'video');
  assert.equal(ext.sent[0].url, 'https://a.com/2160.mp4');
  assert.equal(ext.sent[0].t, '42.3');
  assert.equal(ext.sent[0].page, 'https://a.com/watch');
});

test('a stream with no file to pass on sends the page instead', async () => {
  const ext = loadExtension({ videos: [video({ src: 'blob:https://a.com/x', time: 5 })] });
  await ext.openInPlayer(tab('https://a.com/watch'));
  assert.equal(ext.sent[0].kind, 'page');
  assert.equal(ext.sent[0].url, 'https://a.com/watch');
});

test('no video: a video site still sends the page, anything else opens app home', async () => {
  let ext = loadExtension();
  await ext.openInPlayer(tab('https://www.youtube.com/watch?v=abc'));
  assert.deepEqual({ ...ext.sent[0] }, { kind: 'page', url: 'https://www.youtube.com/watch?v=abc', protocol: 1 });
  ext = loadExtension({ videos: [video({ duration: 10 })] });   // only an ad
  await ext.openInPlayer(tab('https://news.example.com/'));
  assert.deepEqual({ ...ext.sent[0] }, { kind: 'home', protocol: 1 });
  ext = loadExtension();
  await ext.openInPlayer(tab('chrome://extensions'));
  assert.deepEqual({ ...ext.sent[0] }, { kind: 'home', protocol: 1 });
});

test('a right-clicked link is sent as it is', async () => {
  const ext = loadExtension();
  await ext.openInPlayer(tab('https://a.com/list'), 'https://b.com/v.mp4');
  assert.deepEqual({ ...ext.sent[0] }, { url: 'https://b.com/v.mp4', page: 'https://a.com/list', protocol: 1 });
});

test('app closed and no helper: a tab opens to start it, with the request', async () => {
  const ext = loadExtension({ appOpen: false });
  await ext.openInPlayer(tab('https://www.youtube.com/watch?v=abc'));
  assert.equal(ext.tabs.length, 1);
  const q = new URL(ext.tabs[0].url).searchParams;
  assert.equal(q.get('kind'), 'page');
  assert.equal(q.get('url'), 'https://www.youtube.com/watch?v=abc');
});

test('the card: finds the video, and sends the format picked on it', async () => {
  const ext = loadExtension({ videos: [video({ title: 'Alps VR180' })] });
  assert.equal((await ext.findForCard(tab('https://a.com/watch'))).video.title, 'Alps VR180');
  await ext.openInPlayer(tab('https://a.com/watch'), undefined, '180sbs');
  assert.equal(ext.sent[0].mode, '180sbs');
  const none = loadExtension();
  assert.equal((await none.findForCard(tab('https://example.com/'))).video, null);
  assert.equal((await none.findForCard(tab('chrome://newtab'))).video, null);
});

test('app and extension versions: the card says which one to update', async () => {
  const at = tab('https://a.com/watch'), videos = [video({})];
  const notice = async ping => (await loadExtension({ videos, ping }).findForCard(at)).notice;
  assert.equal(await notice({ app: 'framecast', protocol: 1 }), undefined, 'same version');
  assert.equal(await notice('framecast'), 'appold', 'an app from before this check');
  assert.equal(await notice({ app: 'framecast', protocol: 2 }), 'extold', 'a newer app');
  const ext = loadExtension({ videos, ping: 'framecast' });
  await ext.findForCard(at);
  assert.ok(ext.logs.some(l => l.includes('app and extension versions differ')), 'the mismatch is logged');
  assert.equal(await notice('<html>something else</html>'), undefined, 'another program on the port');
  assert.equal(await loadExtension({ videos, appOpen: false }).findForCard(at).then(r => r.notice), undefined, 'app closed');
  const app = fs.readFileSync(path.join(__dirname, '..', 'app', 'instance.js'), 'utf8').match(/const PROTOCOL = (\d+)/)[1];
  assert.equal(fs.readFileSync(path.join(__dirname, '..', 'extension', 'background.js'), 'utf8').match(/const PROTOCOL = (\d+)/)[1], app, 'both sides speak the same version');
});

test('a newer app is out: the card is told (only for a GitHub link), and it is logged', async () => {
  const at = tab('https://a.com/watch'), videos = [video({})];
  const update = { version: '1.2.0', url: 'https://github.com/o/r/releases/tag/v1.2.0' };
  const ext = loadExtension({ videos, ping: { app: 'framecast', protocol: 1, version: '1.1.0', update } });
  assert.deepEqual({ ...(await ext.findForCard(at)).update }, update);
  assert.ok(ext.logs.some(l => l.includes('a newer app is out')), 'logged');
  const odd = loadExtension({ videos, ping: { app: 'framecast', protocol: 1, update: { version: '9', url: 'https://evil.example/x' } } });
  assert.equal((await odd.findForCard(at)).update, undefined, 'not a GitHub link: ignored');
});

test('another program on the app port: the request goes through the helper instead', async () => {
  const ext = loadExtension({ reply: 'hello from something else' });
  await ext.openInPlayer(tab('https://www.youtube.com/watch?v=abc'));
  assert.equal(ext.helper.length, 2, 'tried the helper (both names)');
  assert.equal(ext.helper[0].url, 'https://www.youtube.com/watch?v=abc');
});

test('first install opens the welcome page; an update does not', () => {
  const ext = loadExtension();
  ext.installed({ reason: 'update' });
  assert.equal(ext.tabs.length, 0);
  ext.installed({ reason: 'install' });
  assert.deepEqual(ext.tabs.map(t => t.url), ['welcome.html']);
  assert.ok(ext.logs.some(l => l.includes('extension update')), 'the update is logged');
  assert.ok(ext.logs.some(l => l.includes('installed: opening the welcome page')), 'the install is logged');
});

test('the toolbar button puts the card on web pages, and opens App home elsewhere', async () => {
  const ext = loadExtension();
  await ext.click(tab('https://a.com/watch'));
  assert.deepEqual(ext.injected, ['look.js', 'card.js']);
  await ext.click(tab('chrome://newtab/'));
  assert.equal(ext.sent.at(-1).kind, 'home');
});

test('a page sent back from the app is marked, and the card says what to do there', async () => {
  const ext = loadExtension();
  const t = tab('https://a.com/watch');
  await ext.message({ type: 'back', url: t.url, why: 'signin' }, t);
  await new Promise(r => setImmediate(r));
  assert.equal(ext.tabs.at(-1).url, t.url, 'the page loads in that tab');
  assert.equal(ext.badge.text, '!');
  assert.deepEqual({ ...(await ext.findForCard(t)) }, { notice: 'signin' });
  assert.equal(await ext.findForCard(tab('https://other.com/')).then(r => r.notice), undefined, 'only on that site');
  await ext.message({ type: 'back', url: 'javascript:alert(1)', why: 'robot' }, t);
  assert.equal(ext.tabs.length, 1, 'only web pages');
});

test('a protected video gets the notice instead of Cast', async () => {
  const ext = loadExtension({ videos: [video({ drm: true })] });
  assert.deepEqual({ ...(await ext.findForCard(tab('https://a.com/watch'))) }, { notice: 'drm' });
});

test('the card shows the format worked out from the picture, else from the title', async () => {
  const sbs = loadExtension({ videos: [video({ look: { layout: 'sbs', ar: 2, wrap: {} } })] });
  assert.deepEqual({ ...(await sbs.findForCard(tab('https://a.com/watch'))).video }, { title: 'A video', mode: '180sbs', by: 'picture' });
  const words = loadExtension({ videos: [video({ title: 'Beach 360', look: null })] });
  assert.equal((await words.findForCard(tab('https://a.com/watch'))).video.mode, '360mono');
  const none = loadExtension({ videos: [video({ look: null })] });
  assert.equal((await none.findForCard(tab('https://a.com/watch'))).video.mode, null, 'nothing to go on: Auto');
});

test('Cast from the card always sends the page, never App home; the wrench says tune', async () => {
  const ext = loadExtension();
  await ext.openInPlayer(tab('https://news.example.com/'), undefined, undefined, { card: true, tune: true });
  assert.equal(ext.sent.at(-1).kind, 'page');
  assert.equal(ext.sent.at(-1).tune, true);
});
