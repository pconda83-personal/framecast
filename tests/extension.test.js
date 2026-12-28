// The Chrome extension (extension/background.js), run with a pretend `chrome` so no browser is needed.
// The extension only hands the page to Framecast; the app does the rest (tests/e2e.test.js).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

// Loads the extension with a pretend Chrome. `time` and `file` are the page's video (whereYouAre);
// `appOpen` whether the app answers; `reply` what answers on the app's port (another program there
// answers something else); `answers` the app's answers to the player's questions (else 'answer:<action>').
// startsIn: the app is closed, and the helper starts it: it answers after this many ms.
// inFolder: the version in the folder Chrome loaded this one from.
// appExtension: the extension version that came with the app (its /ping); installType: how this one was installed.
function loadExtension({
  time = 0,
  file = '',
  frames = true,
  probe = null,
  appOpen = true,
  startsIn = 0,
  reply = 'ok',
  allow = true,
  playerIn = false,
  relayIn = playerIn,
  videoIn = false,
  origins = [],
  answers = {},
  appExtension = '9.9.9',
  installType = 'development',
  inFolder = appExtension,
  browser = 'Google Chrome',
} = {}) {
  const injected = [],
    sent = [],
    tabs = [],
    helper = [],
    registered = [],
    reloaded = [],
    asked = [],
    actions = [],
    args = [],
    focused = [],
    pinged = [], // what it told the app about itself
    later = []; // what it put off with a timer
  const local = {};
  let click, message, installed, menuClick; // the toolbar button's, the messages', install's and the right-click menu's handlers
  const menus = []; // the right-click menu's items
  let gesture = false; // Chrome asks its permission only straight after a click, before anything is waited for
  const store = {},
    badge = {};
  const chrome = {
    action: {
      onClicked: {
        addListener(f) {
          click = f;
        },
      },
      setBadgeText: async ({ text }) => {
        badge.text = text;
      },
      setBadgeBackgroundColor: async () => {},
      setTitle: async ({ title }) => {
        badge.title = title;
      },
    },
    runtime: {
      onInstalled: {
        addListener(f) {
          installed = f;
        },
      },
      getManifest: () => ({ version: '9.9.9' }),
      onMessage: {
        addListener(f) {
          message = f;
        },
      },
      getURL: p => 'chrome-extension://id/' + p,
      reload: () => reloaded.push('extension'),
      sendNativeMessage: async (host, m) => {
        helper.push(m);
        if (startsIn) {
          setTimeout(() => (appOpen = true), startsIn);
          return { ok: true };
        }
        throw new Error('Specified native messaging host not found.');
      },
    },
    contextMenus: {
      onClicked: {
        addListener(f) {
          menuClick = f;
        },
      },
      removeAll(f) {
        menus.length = 0;
        f();
      },
      create: m => menus.push(m),
    },
    permissions: {
      getAll: async () => ({ origins }),
      request: async p => {
        if (!gesture) throw new Error('This function must be called during a user gesture');
        asked.push(...p.origins);
        return allow;
      },
      contains: async p => allow && p.origins.every(o => asked.includes(o)),
    },
    scripting: {
      getRegisteredContentScripts: async ({ ids }) => registered.filter(r => ids.includes(r.id)),
      registerContentScripts: async list => {
        registered.push(...list);
      },
      executeScript: async ({ func, files, target, world }) => {
        if (files) {
          injected.push(files[0] + ':' + world);
          return [{}];
        }
        if (world === 'MAIN')
          return [{ result: func.name === 'whatIsThere' ? { player: playerIn, video: videoIn } : playerIn }]; // is Framecast's player in the tab yet? a video?
        if (target.allFrames && !frames) throw new Error('Cannot access contents of the frame'); // a frame from another site
        return func.name === 'whereYouAre'
          ? [
              {
                result:
                  time || file
                    ? { t: time, file, found: file ? 'file' : 'stream', area: 100 }
                    : { t: 0, found: 'none', probe },
              },
            ]
          : [];
      },
    },
    management: { getSelf: async () => ({ installType }) },
    windows: {
      update: async (id, w) => {
        if (w.focused) focused.push(id);
      },
    },
    tabs: {
      sendMessage: async () => {
        if (!relayIn) throw new Error('Could not establish connection. Receiving end does not exist.');
        return true;
      },
      create: t => tabs.push(t),
      update: async (id, t) => tabs.push(t),
      reload: async id => reloaded.push(id),
      onRemoved: { addListener() {} },
    },
    storage: {
      local: { get: async k => ({ [k]: local[k] }), set: async o => Object.assign(local, o) },
      session: {
        get: async k => ({ [k]: store[k] }),
        set: async o => Object.assign(store, o),
        remove: async k => {
          delete store[k];
        },
      },
    },
  };
  const fetch = async (url, opts) => {
    if (url.endsWith('/ping')) {
      if (!appOpen) throw new Error('closed');
      pinged.push(JSON.parse(opts.body));
      return { json: async () => ({ app: 'framecast', extension: appExtension }) };
    }
    if (url.endsWith('/manifest.json')) return { json: async () => ({ version: inFolder }) };
    if (url.endsWith('/action')) {
      const b = JSON.parse(opts.body);
      actions.push(b.action);
      args.push(b.arg);
      return { ok: true, json: async () => ({ result: answers[b.action] || 'answer:' + b.action }) };
    }
    sent.push(JSON.parse(opts.body));
    if (!appOpen) throw new Error('closed');
    return { ok: true, text: async () => reply };
  };
  const ext = f => fs.readFileSync(path.join(__dirname, '..', 'extension', f), 'utf8');
  const logs = []; // the extension's log lines ([Framecast] #ref what {details})
  const ctx = vm.createContext({
    navigator: {
      userAgent: 'Chrome/143.0.0.0',
      userAgentData: { brands: [{ brand: 'Chromium' }, { brand: browser }] },
    },
    chrome,
    fetch,
    URL,
    URLSearchParams,
    setTimeout: startsIn ? setTimeout : f => later.push(f),
    console: { ...console, info: (...a) => logs.push(a.join(' ')) },
  });
  ctx.importScripts = f => vm.runInContext(ext(f).replace(/^const /gm, 'var '), ctx); // as a service worker does
  vm.runInContext(ext('background.js') + '\n;this.__t = { openInFramecast };', ctx);
  return {
    ...ctx.__t,
    injected,
    local,
    sent,
    helper,
    logs,
    tabs,
    focused,
    badge,
    registered,
    reloaded,
    later,
    pinged,
    asked,
    actions,
    args,
    click: t => {
      gesture = true;
      queueMicrotask(() => {
        gesture = false;
      });
      return click(t);
    },
    message: (msg, t) => message(msg, { tab: t }, () => {}),
    installed: d => installed(d),
    menus,
    menuClick: (info, t) => menuClick(info, t),
    ask: (msg, t) =>
      new Promise(r => {
        if (!message(msg, { tab: t }, r)) r(undefined);
      }),
  };
}
const tab = url => ({ id: 1, index: 0, url, title: 'A video' });
const plain = o => JSON.parse(JSON.stringify(o)); // the vm's objects, comparable here

test('right-click → Open this page in Framecast sends the page you are on, with where you were in its video', async () => {
  const ext = loadExtension({ time: 42.37 });
  await ext.openInFramecast({ ...tab('https://vimeo.com/76979871'), ref: 'ab12' }); // the menu gives each click a reference
  const { ref, found, ...rest } = ext.sent[0];
  assert.equal(found, 'stream');
  assert.ok(ref, 'each click has a reference for the logs');
  assert.deepEqual(plain(rest), {
    kind: 'page',
    url: 'https://vimeo.com/76979871',
    t: '42.4',
    title: 'A video',
    protocol: 1,
  });
});

test('CHROME ONLY: in another browser the button and its menu send nothing, and open the page that says so', async () => {
  for (const browser of ['Microsoft Edge', 'Brave', 'Opera']) {
    const ext = loadExtension({ browser });
    await ext.click(tab('https://a.com/watch'));
    await ext.menuClick({ menuItemId: 'page' }, tab('https://a.com/watch'));
    assert.deepEqual(plain(ext.tabs), [{ url: 'welcome.html' }, { url: 'welcome.html' }], browser);
    assert.deepEqual([ext.sent, ext.asked, ext.injected], [[], [], []], browser);
  }
});

test('a plain video file goes along, for the app to play if the page hits a robot check there', async () => {
  const ext = loadExtension({ time: 5, file: 'https://cdn.example.com/v.mp4' });
  await ext.openInFramecast(tab('https://a.com/watch'));
  assert.equal(ext.sent[0].url, 'https://a.com/watch', 'the page is still what opens');
  assert.equal(ext.sent[0].file, 'https://cdn.example.com/v.mp4');
});

test('a frame the extension may not read: it reads the page itself instead', async () => {
  const ext = loadExtension({ time: 7, file: 'https://cdn.example.com/v.mp4', frames: false });
  await ext.openInFramecast(tab('https://a.com/watch'));
  assert.equal(ext.sent[0].file, 'https://cdn.example.com/v.mp4');
  assert.equal(ext.sent[0].found, 'file');
  assert.ok(
    ext.logs.some(l => l.includes('could not read the page')),
    'the failed read is logged',
  );
});

test('a streamed video (no file): the page is sent with found: stream, for the app log', async () => {
  const ext = loadExtension({ time: 3 });
  await ext.openInFramecast(tab('https://a.com/watch'));
  assert.equal(ext.sent[0].found, 'stream');
  assert.equal(ext.sent[0].file, undefined);
});

test('no video element: the probe says what the player is made of (canvas, frames), for the app log', async () => {
  const ext = loadExtension({
    probe: { canvases: 1, canvasArea: 900, page: 1000, frames: ['player.example.com'], top: true },
  });
  await ext.openInFramecast(tab('https://a.com/watch'));
  assert.equal(ext.sent[0].found, 'none');
  assert.equal(ext.sent[0].probe, 'canvas 90% of the page | 1 frame read | frames: player.example.com');
});

test('no video on the page: the page is still sent, with no time', async () => {
  const ext = loadExtension();
  await ext.openInFramecast(tab('https://a.com/'));
  assert.equal(ext.sent[0].kind, 'page');
  assert.equal(ext.sent[0].t, undefined);
});

test('a page that is not a website (new tab, settings) opens App home', async () => {
  const ext = loadExtension();
  await ext.click(tab('chrome://newtab/'));
  assert.equal(ext.sent[0].kind, 'home');
  assert.equal(ext.badge.text, '⌂');
});

test('a right-clicked link is sent as it is', async () => {
  const ext = loadExtension();
  await ext.openInFramecast(tab('https://a.com/list'), 'https://b.com/watch/1');
  assert.equal(ext.sent[0].kind, 'page');
  assert.equal(ext.sent[0].url, 'https://b.com/watch/1');
});

test('app closed and no helper: a tab opens to start it, with the request', async () => {
  const ext = loadExtension({ appOpen: false });
  await ext.openInFramecast(tab('https://vimeo.com/76979871'));
  assert.equal(ext.tabs.length, 1);
  const q = new URL(ext.tabs[0].url).searchParams;
  assert.equal(q.get('kind'), 'page');
  assert.equal(q.get('url'), 'https://vimeo.com/76979871');
  assert.equal(q.get('why'), 'missing', 'launch.html says the app was never set up');
  assert.equal(ext.badge.text, '!');
});

test('another program on the app port: the request goes through the helper instead', async () => {
  const ext = loadExtension({ reply: 'hello from something else' });
  await ext.openInFramecast(tab('https://vimeo.com/76979871'));
  assert.equal(ext.helper.length, 2, 'tried the helper (both names)');
  assert.equal(ext.helper[0].url, 'https://vimeo.com/76979871');
});

test('first install opens the welcome page; an update does not', () => {
  const ext = loadExtension();
  ext.installed({ reason: 'update' });
  assert.equal(ext.tabs.length, 0);
  ext.installed({ reason: 'install' });
  assert.deepEqual(
    ext.tabs.map(t => t.url),
    ['welcome.html'],
  );
  assert.ok(
    ext.logs.some(l => l.includes('extension update')),
    'the update is logged',
  );
  assert.ok(
    ext.logs.some(l => l.includes('installed: opening the welcome page')),
    'the install is logged',
  );
});

test("the button's right-click menu: Allow on all sites opens the welcome page's step that explains, then asks", () => {
  const ext = loadExtension();
  ext.installed({ reason: 'update' });
  assert.deepEqual(plain(ext.menus.find(m => m.id === 'allsites')), {
    id: 'allsites',
    title: 'Allow on all sites',
    contexts: ['action'],
  });
  ext.menuClick({ menuItemId: 'allsites' }, tab('https://example.com/'));
  assert.deepEqual(
    ext.tabs.map(t => t.url),
    ['welcome.html#allsites'],
  );
  assert.deepEqual(ext.asked, [], 'nothing asked from the menu itself');
});

test('a page sent back from the app loads in that tab, and the button says what to do', async () => {
  const ext = loadExtension();
  const t = tab('https://a.com/watch');
  await ext.message({ type: 'back', url: t.url, why: 'signin' }, t);
  await new Promise(r => setImmediate(r));
  assert.equal(ext.tabs.at(-1).url, t.url, 'the page loads in that tab');
  assert.equal(ext.badge.text, '!');
  assert.match(ext.badge.title, /sign in/);
  await ext.click(t); // signed in: pressing the button again sends it, and the notice goes
  assert.equal(ext.sent.at(-1).url, t.url);
  await ext.message({ type: 'back', url: 'javascript:alert(1)', why: 'robot' }, t);
  assert.equal(ext.tabs.length, 1, 'only web pages');
});

test('YOUTUBE: a video picked in Framecast opens here with the panel already showing, on a site you allowed', async () => {
  const ext = loadExtension({ playerIn: true });
  const t = tab('https://www.youtube.com/@channel');
  await ext.click(t); // you allowed YouTube before
  ext.sent.length = 0;
  const url = 'https://www.youtube.com/watch?v=aaaaaaaaaaa';
  const back = { ...tab('chrome-extension://id/back.html'), id: 2 };
  await ext.message({ type: 'back', url, why: 'youtube' }, back);
  await new Promise(r => setTimeout(r, 50));
  assert.equal(ext.tabs.at(-1).url, url, 'the video loads in that tab');
  assert.deepEqual([ext.sent[0].kind, ext.sent[0].url], ['casthere', url], 'the app gets SteamVR ready');
  assert.match(ext.logs.join(' '), /picked in Framecast: the player is on the page/);
  assert.equal(ext.badge.text, '', 'nothing left to press on the toolbar');
});

test('YOUTUBE: on a site you have not allowed yet, the button says to press it', async () => {
  const ext = loadExtension({ playerIn: true });
  const url = 'https://www.youtube.com/watch?v=aaaaaaaaaaa';
  await ext.message({ type: 'back', url, why: 'youtube' }, tab('chrome-extension://id/back.html'));
  await new Promise(r => setTimeout(r, 50));
  assert.equal(ext.tabs.at(-1).url, url);
  assert.deepEqual(ext.registered, [], 'no player without your OK');
  assert.equal(ext.badge.text, '!');
  assert.match(ext.badge.title, /press this button to cast this video/);
});

test('the extension no longer carries the card or its own video finding', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'extension', 'background.js'), 'utf8');
  assert.doesNotMatch(src, /card\.js|describeVideos|findForCard/);
  assert.ok(!fs.existsSync(path.join(__dirname, '..', 'extension', 'card.js')));
});

test('the button casts every site from this tab: the Framecast player loads into it (asked once, then a reload)', async () => {
  const ext = loadExtension();
  const t = tab('https://astalavr.com/videos/1');
  await ext.click(t);
  assert.deepEqual([...ext.asked], ['https://astalavr.com/*'], 'Chrome is asked for this site only');
  assert.equal(ext.registered.length, 2, 'the player, and the relay beside it');
  const r = ext.registered[0];
  assert.deepEqual(plain({ js: ext.registered[1].js, world: ext.registered[1].world }), {
    js: ['relay.js'],
    world: 'ISOLATED',
  });
  assert.deepEqual(
    plain({ js: r.js, runAt: r.runAt, world: r.world, matches: r.matches }),
    { js: ['player.js'], runAt: 'document_start', world: 'MAIN', matches: ['https://astalavr.com/*'] },
    'before the code of the site, in the page',
  );
  assert.equal(ext.sent.at(-1).kind, 'casthere', 'the app is told (it starts SteamVR)');
  assert.deepEqual([...ext.reloaded], [1], 'the tab reloads so the player loads first');
});

test('Cast here, the first press on a page with a video: the player goes in without a reload (a reload would cost you a click)', async () => {
  const ext = loadExtension({ videoIn: true });
  await ext.click(tab('https://www.youtube.com/watch?v=abc'));
  assert.deepEqual(
    [...ext.injected],
    ['relay.js:ISOLATED', 'player.js:MAIN'],
    'the relay first: the player asks through it at once',
  );
  assert.equal(ext.reloaded.length, 0);
  assert.equal(ext.registered.length, 2, 'and it loads by itself on this site from now on');
});

test('Cast here, the extension was updated under an open page: that page reloads (its old player can no longer reach the app)', async () => {
  const ext = loadExtension({ playerIn: true, relayIn: false, videoIn: true });
  await ext.click(tab('https://www.youtube.com/watch?v=abc'));
  assert.equal(ext.reloaded.length, 1);
  assert.equal(ext.injected.length, 0);
});

test('an extension update puts the player back on the sites you allowed, and only those', async () => {
  const ext = loadExtension({
    origins: ['https://www.youtube.com/*', 'https://astalavr.com/*', 'http://127.0.0.1:47810/*', 'https://*/*'],
  });
  ext.local.framecastSites = ['astalavr.com']; // this one casts from the Framecast Browser
  ext.installed({ reason: 'update' });
  await new Promise(r => setTimeout(r, 50));
  assert.deepEqual(plain(ext.registered.map(r => [r.id, r.matches[0]])), [
    ['casthere-www.youtube.com', 'https://www.youtube.com/*'],
    ['castrelay-www.youtube.com', 'https://www.youtube.com/*'],
  ]);
  await ext.click(tab('https://www.youtube.com/watch?v=abc'));
  assert.equal(ext.registered.length, 2, 'not registered twice');
});

test('Cast here: a player already in the tab is not loaded again', async () => {
  const ext = loadExtension({ playerIn: true });
  const t = tab('https://www.youtube.com/watch?v=abc');
  await ext.click(t);
  await ext.click(t);
  assert.equal(ext.registered.length, 2, 'registered once (player and relay)');
  assert.equal(ext.reloaded.length, 0, 'the player is there and answers: no reload');
});

test('Cast here: no permission, nothing loads, and the button says why', async () => {
  const ext = loadExtension({ allow: false });
  const t = tab('https://astalavr.com/videos/1');
  await ext.click(t);
  assert.equal(ext.registered.length, 0);
  assert.equal(ext.badge.text, '!');
  assert.match(ext.badge.title, /needs your OK/);
});

test('Cast here: the player asks the app through the extension, only on a site you allowed', async () => {
  const ext = loadExtension();
  const t = tab('https://astalavr.com/videos/1');
  assert.equal(
    await ext.ask({ type: 'ask', action: 'controllermodel', arg: 'left' }, t),
    null,
    'not allowed yet: nothing asked',
  );
  await ext.click(t);
  assert.equal(await ext.ask({ type: 'ask', action: 'controllermodel', arg: 'left' }, t), 'answer:controllermodel');
  assert.deepEqual([...ext.actions], ['controllermodel']);
  // Restarting the browser goes to the app (Chrome won't let an extension do it), with nothing a page could add
  const opened = ext.tabs.length;
  assert.equal(
    await ext.ask({ type: 'ask', action: 'restartbrowser', arg: 'https://evil.com/' }, t),
    'answer:restartbrowser',
  );
  assert.equal(ext.args.at(-1), 'lostlink', 'only why it restarts, for the counts');
  await ext.ask({ type: 'ask', action: 'restartbrowser', arg: 'stalelink' }, t);
  assert.equal(ext.args.at(-1), 'stalelink');
  assert.equal(ext.tabs.length, opened, 'no chrome://restart tab (Chrome refuses it)');
  // Its video can't be read here: to the Framecast Browser, but only this tab's own page
  await ext.ask({ type: 'ask', action: 'framecast', arg: { url: 'https://evil.com/', t: 12.5 } }, t);
  assert.deepEqual(plain(ext.args.at(-1)), { url: t.url, t: 12.5 });
  // Favourite, Like, Private: always this tab's own page and title, whatever the page asked
  await ext.ask({ type: 'ask', action: 'fav', arg: { name: 'x', url: 'https://evil.com/' } }, t);
  assert.deepEqual(plain(ext.args.at(-1)), { name: t.title, url: t.url });
  await ext.ask({ type: 'ask', action: 'markadultvideo', arg: { url: 'https://evil.com/', on: 1 } }, t);
  assert.deepEqual(plain(ext.args.at(-1)), { name: t.title, url: t.url, on: true });
  await ext.ask({ type: 'ask', action: 'saved', arg: 'https://evil.com/' }, t);
  assert.equal(ext.args.at(-1), t.url);
});

test('BACKGROUND: pressed with Framecast closed: the player waits while it starts, but not past the time Chrome gives a press', async () => {
  const t = tab('https://a.com/v');
  const pressed = async opts => {
    const ext = loadExtension({ appOpen: false, ...opts });
    await ext.click(t);
    const at = Date.now();
    return [await ext.ask({ type: 'ask', action: 'ready' }, t), Date.now() - at];
  };
  assert.equal((await pressed({ startsIn: 900 }))[0], 'ok', 'it came up: VR goes on by itself');
  const [late, ms] = await pressed({ startsIn: 6000 });
  assert.equal(late, 'noapp');
  assert.ok(ms < 4500, 'answered while the press still counts: ' + ms);
  const [never, soon] = await pressed({});
  assert.equal(never, 'noapp');
  assert.ok(soon < 500, "it can't be started: said at once");
});

test("Cast here, before VR: ready says whether the app is open and this extension is as new as the app's", async () => {
  const t = tab('https://a.com/v');
  const ready = async opts => {
    const ext = loadExtension(opts);
    await ext.click(t);
    return ext.ask({ type: 'ask', action: 'ready' }, t);
  };
  assert.equal(await ready({}), 'ok');
  assert.equal(await ready({ appOpen: false }), 'noapp');
  assert.equal(
    await ready({ appExtension: '9.10.0.0', inFolder: '9.9.9' }),
    'oldextension',
    'compared as numbers: 9.9.9 is older than 9.10',
  );
  assert.equal(await ready({ appExtension: '9.9.9.0' }), 'ok', 'the same version');
  assert.equal(await ready({ appExtension: '9.8.0' }), 'ok', "newer than the app's is fine");
  assert.equal(
    await ready({ appExtension: '9.10.0', installType: 'normal' }),
    'ok',
    'from the Web Store: Chrome updates it itself',
  );
  assert.equal(await ready({ appExtension: null }), 'ok', "an app that doesn't say");
});

test('UPDATE: the app was updated in its folder: the extension reads the folder again by itself, once the page has its answer', async () => {
  const t = tab('https://a.com/v');
  const ext = loadExtension({ appExtension: '9.10.0' });
  await ext.click(t);
  assert.equal(await ext.ask({ type: 'ask', action: 'ready' }, t), 'reloading');
  assert.deepEqual(plain(ext.pinged.at(-1)), { version: '9.9.9' }, 'the app hears which one Chrome runs');
  assert.ok(!ext.reloaded.includes('extension'), 'not before the page knows');
  for (const f of ext.later) f();
  assert.ok(ext.reloaded.includes('extension'));

  const other = loadExtension({ appExtension: '9.10.0', inFolder: '9.9.9' });
  await other.click(t);
  await other.ask({ type: 'ask', action: 'ready' }, t);
  for (const f of other.later) f();
  assert.ok(!other.reloaded.includes('extension'), 'an old folder: reading it again would change nothing');
});

test('Cast here: Leave VR → Computer Browser brings this tab to the front, then asks the app for the desktop view', async () => {
  const ext = loadExtension();
  const t = { ...tab('https://a.com/v'), windowId: 7 };
  await ext.click(t);
  await ext.ask({ type: 'ask', action: 'backtotab', arg: { url: 'https://evil.com/' } }, t);
  assert.deepEqual([...ext.focused], [7], 'its window in front');
  assert.deepEqual(plain(ext.tabs.at(-1)), { active: true }, 'its tab chosen');
  assert.equal(ext.actions.at(-1), 'backtotab');
  assert.equal(ext.args.at(-1), null, 'nothing the page sent goes on');
});

test('a site that blocks reading its video here goes straight to the Framecast Browser next time, until it needs this browser', async () => {
  const ext = loadExtension({ answers: { framecast: 'ok' } });
  const t = tab('https://blocks.com/v/1');
  await ext.click(t);
  assert.equal(ext.sent.at(-1).kind, 'casthere');
  await ext.ask({ type: 'ask', action: 'framecast', arg: { t: 3 } }, t); // VR couldn't read it here: moved
  await ext.click(t);
  assert.equal(ext.sent.at(-1).kind, 'page', 'next time: straight to the Framecast Browser');
  assert.equal(ext.sent.at(-1).url, t.url);
  assert.ok(ext.logs.some(l => /remembered: this site casts from the Framecast Browser/.test(l)));
  await ext.click(tab('https://other.com/v'));
  assert.equal(ext.sent.at(-1).kind, 'casthere', 'other sites still cast here');
  // The app sent it back (it wants your sign-in): this browser from then on
  await ext.message({ type: 'back', url: t.url, why: 'signin' }, t);
  await new Promise(r => setImmediate(r));
  await ext.click(t);
  assert.equal(ext.sent.at(-1).kind, 'casthere');
});

test('a move to the Framecast Browser that failed (app closed) is not remembered', async () => {
  const ext = loadExtension({ answers: { framecast: 'no' } });
  const t = tab('https://blocks.com/v/1');
  await ext.click(t);
  await ext.ask({ type: 'ask', action: 'framecast', arg: { t: 3 } }, t);
  await ext.click(t);
  assert.equal(ext.sent.at(-1).kind, 'casthere');
});

test("STORE: Report this problem opens an email to support, with nothing about the page, and a site can't flood you with them", async () => {
  const ext = loadExtension({ appOpen: false, origins: ['https://secret.example/*'] });
  const t = { ...tab('https://secret.example/v?x=1'), title: 'Private title', active: true };
  await ext.click(t);
  const reports = () => ext.tabs.filter(x => x.url.startsWith('report.html#'));
  assert.equal(
    await ext.ask({ type: 'ask', action: 'report', arg: 'drm' }, { ...t, active: false }),
    null,
    'only from the tab in front',
  );
  assert.equal(
    await ext.ask({ type: 'ask', action: 'report', arg: 'https://evil.com/<script>' }, t),
    'ok',
    "the app needn't be open",
  );
  assert.equal(await ext.ask({ type: 'ask', action: 'report', arg: 'drm' }, t), null, 'not twice in a row');
  assert.equal(reports().length, 1);
  const p = new URLSearchParams(reports()[0].url.split('#')[1]),
    all = p.get('subject') + p.get('body');
  assert.match(
    p.get('body'),
    /^What happened:[^]*Error: panel in your own browser: unknown\nApp: .* button 9\.9\.9, Chrome 143\.0\.0\.0$/,
  );
  for (const secret of ['secret.example', 'Private title', 'evil.com']) assert.ok(!all.includes(secret), secret);
  assert.ok(!ext.actions.includes('report'), 'the app is not asked');
});
