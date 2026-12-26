// The VR player with a pretend headset, in a real (hidden) Chrome: every button in the VR menu and
// its sheets is pressed on a real playing video, and what it changed is checked. Also the steady
// start (the video waits until VR runs smoothly) and the recovery when the site's player dies.
//
// The pretend headset (fakeXR below) gives the player what a headset would: a session that draws a
// frame every 11 ms (90 Hz), a head position, and passthrough. The player code runs unchanged.
// Skipped if Chrome isn't installed.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const http = require('http');
const { findBrowser } = require('../app/paths');
const pageScript = require('../page')();

const exe = findBrowser();
let puppeteer = null;
try {
  puppeteer = require('puppeteer-core');
} catch {}
const skip = !exe || !puppeteer ? 'needs Chrome (or Edge) and npm install' : false;
if (skip && process.env.CI) throw new Error('VR button tests: ' + skip);

const VIDEO = fs.readFileSync(path.join(__dirname, 'fixtures', 'flat-62s.webm'));
let browser, server, base;
test.before(async () => {
  if (skip) return;
  server = http.createServer((req, res) => {
    // The video, with byte ranges like a real video host, so Chrome can jump to any moment.
    if (req.url.startsWith('/v.webm')) {
      const m = /bytes=(\d+)-(\d*)/.exec(req.headers.range || '');
      if (!m) {
        res.writeHead(200, { 'Content-Type': 'video/webm', 'Content-Length': VIDEO.length, 'Accept-Ranges': 'bytes' });
        return res.end(VIDEO);
      }
      const from = Number(m[1]),
        to = m[2] ? Number(m[2]) : VIDEO.length - 1;
      res.writeHead(206, {
        'Content-Type': 'video/webm',
        'Content-Range': `bytes ${from}-${to}/${VIDEO.length}`,
        'Content-Length': to - from + 1,
        'Accept-Ranges': 'bytes',
      });
      return res.end(VIDEO.subarray(from, to + 1));
    }
    res.writeHead(200, { 'Content-Type': 'text/html' });
    res.end(
      '<title>Test video</title><body><video src="/v.webm" muted loop playsinline style="width:640px;height:360px"></video></body>',
    );
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  base = 'http://127.0.0.1:' + server.address().port;
  browser = await puppeteer.launch({
    executablePath: exe,
    headless: true,
    args: [
      '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader',
      '--no-first-run',
      '--autoplay-policy=no-user-gesture-required',
    ],
  });
});
test.after(async () => {
  if (browser) await browser.close();
  if (server) server.close();
});

// The pretend headset, and a pretend app that records what the player asks it (window.__calls).
function fakeXR() {
  const I = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
  const head = {
    position: { x: 0, y: 1.6, z: 0 },
    orientation: { x: 0, y: 0, z: 0, w: 1 },
    matrix: I,
    inverse: { matrix: I },
  };
  // A controller, when a test adds one to session.inputSources, is held just in front of the head.
  const hand = {
    position: { x: 0.2, y: 1.3, z: -0.4 },
    orientation: { x: 0, y: 0, z: 0, w: 1 },
    matrix: new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0.2, 1.3, -0.4, 1]),
  };
  const frame = {
    getViewerPose: space => ({
      transform: space.turned || !window.__looking ? head : { ...head, matrix: window.__looking },
      views: ['left', ...(window.__bothEyes ? ['right'] : [])].map(eye => ({
        eye,
        projectionMatrix: I,
        transform: head,
      })),
    }),
    getPose: space => (space && space.hand ? { transform: hand } : null),
  };
  class Session extends EventTarget {
    // A see-through (AR) session blends with your room; a plain VR one is opaque, like the real headset.
    constructor(mode) {
      super();
      Object.assign(this, {
        visibilityState: 'visible',
        environmentBlendMode: mode === 'immersive-ar' ? 'alpha-blend' : 'opaque',
        inputSources: [],
        renderState: {},
        ended: false,
      });
    }
    updateRenderState(s) {
      Object.assign(this.renderState, s);
    }
    async requestReferenceSpace() {
      // SteamVR's forward. Turned to face you, the head looks straight ahead in it.
      const front = new EventTarget();
      front.getOffsetReferenceSpace = turn => {
        (window.__turns ||= []).push(turn);
        return { ...front, turned: true, getOffsetReferenceSpace: front.getOffsetReferenceSpace };
      };
      return (window.__front = front);
    }
    requestAnimationFrame(cb) {
      if (!this.ended) setTimeout(() => cb(performance.now(), frame), 11);
      return 1;
    }
    async end() {
      if (!this.ended) {
        this.ended = true;
        this.dispatchEvent(new Event('end'));
      }
    }
  }
  window.XRRigidTransform = class {
    constructor(position, orientation) {
      Object.assign(this, { position, orientation });
    }
  };
  window.XRWebGLLayer = class {
    constructor(session, gl, options) {
      window.__layerOptions = options;
      Object.assign(this, { framebuffer: null, framebufferWidth: 64, framebufferHeight: 64 });
    }
    getViewport() {
      return { x: 0, y: 0, width: 64, height: 64 };
    }
    static getNativeFramebufferScaleFactor() {
      return 1;
    }
  };
  WebGL2RenderingContext.prototype.makeXRCompatible = async () => {};
  window.__sessions = []; // the kind of each session asked for, in order
  Object.defineProperty(navigator, 'xr', {
    value: {
      isSessionSupported: async () => true,
      requestSession: async mode => {
        window.__sessions.push(mode);
        if (mode === 'immersive-ar' && window.__refuseAR) throw new Error('passthrough blocked'); // Block chosen for passthrough
        return (window.__session = new Session(mode));
      },
    },
  });
  window.__xrvpNoPanel = true;
  window.__calls = [];
  window.__logs = [];
  window.__presses = [];
  window.__xrvpLog = m => window.__logs.push(m);
  window.__xrvpApp = async (a, arg) => {
    window.__calls.push([a, arg]);
    if (a === 'controllermodel') return (window.__models || {})[arg] || null; // none: the simple shapes
    if (a === 'buttonpresses') {
      await new Promise(r => setTimeout(r, 50));
      return window.__presses.splice(0);
    } // Cast here collects the helper's presses
    const answers = {
      saved: { like: false, fav: false },
      like: true,
      fav: true,
      vrcheck: '',
      isadult: false,
      ...window.__answers,
    };
    return a in answers ? answers[a] : 'ok';
  };
}

// A page with the pretend headset and the page script, its video playing, and VR started.
// room: Room was left on last time, so VR starts see-through (the button checks need that);
// otherwise VR starts plain.
// castHere: the player in your own Chrome (it collects the helper's presses from the app).
// roomSaved: Room behind video was left on.
// arAllowed (Cast here): Allow chosen on Chrome's question at the first cast; otherwise Block.
// Waits by checking on a timer: puppeteer's own way uses the page's drawing, which stops during VR (page/quiet.js).
const waitOnTimer = page => {
  const wait = page.waitForFunction.bind(page);
  page.waitForFunction = (check, options = {}, ...args) => wait(check, { polling: 50, ...options }, ...args);
  return page;
};
async function startVR({
  room = true,
  models = null,
  mode = 'flat',
  cubeMap = false,
  play = true,
  castHere = false,
  arAllowed = false,
  loading = false,
  roomSaved = false,
  linux = false,
  watch = false,
  lookBehind = false,
} = {}) {
  const page = waitOnTimer(await browser.newPage());
  if (linux)
    await page.setUserAgent(
      'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/157.0.0.0 Safari/537.36',
    );
  page.on('pageerror', e => {
    throw e;
  });
  await page.evaluateOnNewDocument(fakeXR);
  if (lookBehind)
    await page.evaluateOnNewDocument(() => {
      window.__looking = new Float32Array([-1, 0, 0, 0, 0, 1, 0, 0, 0, 0, -1, 0, 2, 1.6, 1, 1]); // turned round, 2 m along
    });
  if (castHere)
    await page.evaluateOnNewDocument(ok => {
      window.__xrvpCastHere = true;
      localStorage.removeItem('xrvpARAllowed'); // the first cast on this site
      window.__refuseAR = !ok;
    }, arAllowed);
  if (models)
    await page.evaluateOnNewDocument(m => {
      window.__models = m;
    }, models);
  if (cubeMap)
    await page.evaluateOnNewDocument(() =>
      addEventListener('DOMContentLoaded', () => {
        // YouTube's player, with a cube-map video
        const p = Object.assign(document.createElement('div'), { id: 'movie_player' });
        p.getPlayerResponse = () => ({ streamingData: { adaptiveFormats: [{ projectionType: 'MESH' }] } });
        document.body.append(p);
      }),
    );
  await page.evaluateOnNewDocument(
    (r, saved) => {
      saved ? localStorage.setItem('xrvpRoom', '1') : localStorage.removeItem('xrvpRoom');
      if (r) sessionStorage.setItem('xrvpRoomNow', '1'); // Room just pressed in plain VR
      Object.keys(localStorage)
        .filter(k => k.startsWith('xrvpRot:'))
        .forEach(k => localStorage.removeItem(k)); // each test starts unrotated
    },
    room,
    roomSaved,
  );
  if (watch)
    await page.evaluateOnNewDocument(() => {
      window.__seen = []; // what was in front of you, from the first moment in VR
      setInterval(() => {
        const vr = window.__xrvp && window.__xrvp.vrActive();
        if (vr && vr.peek) window.__seen.push(vr.peek());
      }, 5);
    });
  await page.evaluateOnNewDocument(pageScript);
  await page.goto(base + '/watch');
  await page.waitForFunction(() => document.querySelector('video').readyState >= 2);
  await page.evaluate(
    (m, loading) => {
      const v = document.querySelector('video');
      if (loading) Object.defineProperty(v, 'readyState', { value: 2, configurable: true }); // only this moment has loaded
      v.addTextTrack('subtitles', 'English', 'en').mode = 'disabled'; // so Subtitles has something to switch
      window.__vrDone = window.__xrvp.enterVR(v, m);
    },
    mode,
    loading,
  );
  // The build machine's software graphics can take a while for the first VR start: wait for it, up to 30 s.
  await page.waitForFunction(() => window.__xrvp.vrActive() && window.__logs.some(l => /VR steady after/.test(l)), {
    timeout: 30000,
  });
  // play: don't wait for it to start by itself, as most checks need a playing video.
  if (play) await page.evaluate(() => document.querySelector('video').play());
  return page;
}
const press = (page, id, frac) =>
  page.evaluate(
    (i, f) => {
      window.__xrvp.vrActive().press(i, f);
    },
    id,
    frac,
  );
const peek = page =>
  page.evaluate(() => {
    const v = document.querySelector('video');
    return {
      ...window.__xrvp.vrActive().peek(),
      paused: v.paused,
      t: v.currentTime,
      d: v.duration,
      rate: v.playbackRate,
    };
  });
// Jump the video to t and wait until it's there. Paused, so a slow test machine can't move it on meanwhile.
const seekTo = (page, t) =>
  page.evaluate(
    t =>
      new Promise(r => {
        const v = document.querySelector('video');
        v.pause();
        v.addEventListener('seeked', r, { once: true });
        v.currentTime = t;
      }),
    t,
  );
const calls = (page, name) => page.evaluate(n => window.__calls.filter(c => c[0] === n), name);
const settle = ms => new Promise(r => setTimeout(r, ms));

// What each button must do. Each check gets the page; every button in the menu must have one here.
const CHECKS = {
  async adult18(page) {
    // More → Private video: tells the app, and shows On
    await press(page, 'adult18');
    assert.equal((await peek(page)).adult18, true);
    assert.deepEqual((await calls(page, 'markadultvideo')).at(-1)[1].on, true);
    await press(page, 'adult18');
    assert.equal((await peek(page)).adult18, false);
    assert.deepEqual((await calls(page, 'markadultvideo')).at(-1)[1].on, false);
  },
  async play(page) {
    const before = (await peek(page)).paused;
    await press(page, 'play');
    await settle(200);
    assert.equal((await peek(page)).paused, !before, 'Play flips playing and paused');
    await press(page, 'play');
    await settle(200);
    assert.equal((await peek(page)).paused, before);
  },
  async back(page) {
    await seekTo(page, 30);
    await press(page, 'back');
    await settle(200);
    {
      const s = await peek(page);
      assert.ok(Math.abs(s.t - 20) < 1.5, 'back 10 s: ' + JSON.stringify(s));
    }
  },
  async fwd(page) {
    await seekTo(page, 20);
    await press(page, 'fwd');
    await settle(200);
    {
      const s = await peek(page);
      assert.ok(Math.abs(s.t - 30) < 1.5, 'forward 10 s: ' + JSON.stringify(s));
    }
  },
  async bar(page) {
    await press(page, 'bar', 0.5);
    await settle(200);
    const s = await peek(page);
    assert.ok(Math.abs(s.t - s.d / 2) < 1.5, 'the middle of the bar: ' + JSON.stringify(s));
  },
  async like(page) {
    await press(page, 'like');
    await settle(100);
    assert.equal((await calls(page, 'like')).at(-1)[1].name, 'Test video');
  },
  async hide(page) {
    await press(page, 'more'); // the menu is open (with a sheet)
    await page.evaluate(() => document.querySelector('video').pause());
    await press(page, 'hide');
    const p = await peek(page);
    assert.equal(p.menu, false, 'the menu is gone, even paused');
    assert.equal(p.sheet, null);
    await settle(300);
    assert.equal((await peek(page)).menu, false, 'and stays gone');
    await page.evaluate(() => document.querySelector('video').play());
  },
  async fav(page) {
    await press(page, 'fav');
    await settle(100);
    assert.equal((await calls(page, 'fav')).length, 1);
  },
  async mode(page) {
    // Tapping again and again goes through every format, then back to the first (not just two).
    const seen = [(await peek(page)).mode];
    const count = await page.evaluate(() => window.__xrvp.MODES.length);
    for (let i = 0; i < count; i++) {
      await press(page, 'mode');
      seen.push((await peek(page)).mode);
    }
    assert.equal(new Set(seen).size, count, 'every format once: ' + seen.join(' '));
    assert.equal(seen.at(-1), seen[0], 'and round to the start');
    await press(page, 'fmt:flat');
  },
  async more(page) {
    await press(page, 'more');
    assert.equal((await peek(page)).sheet, 'more');
    await press(page, 'more');
    assert.equal((await peek(page)).sheet, null);
  },
  async leave(page) {
    await press(page, 'leave');
    assert.equal((await peek(page)).sheet, 'leave');
  },
  async stay(page) {
    await press(page, 'leave');
    await press(page, 'stay');
    assert.equal((await peek(page)).sheet, null);
  },
  async formats(page) {
    await press(page, 'formats');
    assert.equal((await peek(page)).sheet, 'formats');
    await press(page, 'formats');
  },
  async fmtauto(page) {
    await press(page, 'fmt:360tb');
    const kept = () => page.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('xrvpPick:')).length);
    assert.equal(await kept(), 1);
    await press(page, 'fmtauto');
    assert.equal(await kept(), 0, 'the pick is forgotten');
    assert.notEqual((await peek(page)).mode, '360tb', 'and the format worked out again');
    await press(page, 'fmt:flat');
  },
  async small(page) {
    const w = (await peek(page)).width;
    await press(page, 'small');
    assert.ok((await peek(page)).width < w);
  },
  async big(page) {
    const w = (await peek(page)).width;
    await press(page, 'big');
    assert.ok((await peek(page)).width > w);
  },
  async dless(page) {
    await press(page, 'fmt:sbs3d');
    await press(page, 'dless');
    assert.ok((await peek(page)).depth < 0);
    await press(page, 'dmore');
    await press(page, 'fmt:flat');
  },
  async dmore(page) {
    await press(page, 'fmt:sbs3d');
    await press(page, 'dmore');
    assert.ok((await peek(page)).depth > 0);
    await press(page, 'dless');
    await press(page, 'fmt:flat');
  },
  async rotate(page) {
    const r = (await peek(page)).rot;
    await press(page, 'rotate');
    assert.equal((await peek(page)).rot, (r + 1) % 4);
  },
  async 'pass:none'(page) {
    await press(page, 'pass:full');
    await press(page, 'pass:none');
    assert.equal((await peek(page)).pass, 'none');
  },
  async 'pass:partial'(page) {
    await press(page, 'pass:partial');
    const s = await peek(page);
    assert.deepEqual([s.pass, s.room, s.see], ['partial', true, false]);
    await press(page, 'pass:partial');
    assert.equal((await peek(page)).pass, 'partial', 'pressed again: stays');
  },
  async 'pass:full'(page) {
    await press(page, 'pass:full');
    const s = await peek(page);
    assert.deepEqual([s.pass, s.room, s.see], ['full', false, true]);
    await press(page, 'pass:none');
  },
  async slower(page) {
    await press(page, 'slower');
    assert.equal((await peek(page)).rate, 0.75);
    await press(page, 'faster');
  },
  async faster(page) {
    await press(page, 'faster');
    assert.equal((await peek(page)).rate, 1.25);
    await press(page, 'slower');
  },
  async subs(page) {
    await press(page, 'subs');
    assert.equal((await peek(page)).subs, true);
    await press(page, 'subs');
    assert.equal((await peek(page)).subs, false);
  },
  async labels(page) {
    // the tag on the player and More → Labels: On / Off, remembered
    const was = (await peek(page)).labels;
    await press(page, 'labels');
    assert.equal((await peek(page)).labels, !was);
    assert.equal(await page.evaluate(() => localStorage.getItem('xrvpLabels')), was ? '0' : '1');
    await press(page, 'labels');
  },
  async screenmode(page) {
    // More → Screen: Normal → Lying down → Locked → Normal, remembered
    const step = async (want, placed) => {
      await press(page, 'screenmode');
      const s = await peek(page);
      assert.deepEqual([s.screen, s.placed], [want, placed]);
      assert.equal(await page.evaluate(() => localStorage.getItem('xrvpScreen')), want);
    };
    await step('lying', true);
    await press(page, 'reset');
    assert.equal((await peek(page)).placed, true, 'reset view: placed again where you look');
    await step('locked', true);
    await step('normal', false);
  },
  // Every format in the list: picking it sets it and closes the list.
  async formatList(page, ids) {
    for (const id of ids) {
      await press(page, 'formats');
      await press(page, id);
      const s = await peek(page);
      assert.equal(s.mode, id.slice(4));
      assert.equal(s.sheet, null);
    }
    await press(page, 'fmt:flat');
  },
};
// These two end VR, so they are checked last, each in its own session.
const LEAVING = {
  apphome: ['home', 'fromvr'],
  chrome: ['browser', a => /\/watch$/.test(a.url) && a.t >= 0], // the Framecast Browser, on this page
};
// Every id you can press in VR: the bar and each sheet.
// Every id you can press in VR: the bar, each sheet, and the help card.
async function allButtons(page) {
  return page.evaluate(() => {
    const X = window.__xrvp;
    const ids = [
      ...X.BUTTONS.map(b => b.id),
      ...Object.keys(X.SHEETS).flatMap(k => X.sheetItems(k).map(b => b.id)),
      'labels',
      'bar',
    ];
    return [...new Set(ids)];
  });
}

test('every VR button does its job on a playing video', { skip }, async t => {
  const page = await startVR();
  const ids = await allButtons(page);
  const formats = ids.filter(id => id.startsWith('fmt:'));
  const missing = ids.filter(id => !id.startsWith('fmt:') && !CHECKS[id] && !LEAVING[id]);
  assert.deepEqual(missing, [], 'every button needs a check in this test');
  for (const id of ids.filter(id => CHECKS[id])) await t.test(id, () => CHECKS[id](page)); // one line each in the report
  await t.test('every format in the list', () => CHECKS.formatList(page, formats));
  await page.close();
});

for (const [id, [call, arg]] of Object.entries(LEAVING)) {
  test(`VR button ${id}: VR ends and the app is asked to go there`, { skip }, async () => {
    const page = await startVR();
    await press(page, id);
    await page.waitForFunction(() => window.__session.ended);
    const c = await calls(page, call);
    assert.equal(c.length, 1);
    if (typeof arg === 'function') assert.ok(arg(c[0][1]), JSON.stringify(c[0][1]));
    else assert.equal(c[0][1] ?? undefined, arg); // "no value" comes back from the page as null
    await page.close();
  });
}

test('steady start: once VR is steady the video plays by itself, with no menu over it', { skip }, async () => {
  const page = await startVR({ play: false });
  await page.waitForFunction(
    () => {
      const v = document.querySelector('video');
      return !v.paused && v.currentTime > 0;
    },
    { timeout: 20000 },
  );
  assert.match(
    await page.evaluate(() => window.__logs.find(l => /VR steady after/.test(l))),
    /VR steady after \d+ ms: playing/,
  );
  assert.equal((await peek(page)).menu, false, 'nothing in front of the video');
  await page.close();
});

test(
  'steady start, video still loading: it waits until enough has loaded, then plays by itself (starting early stuttered)',
  { skip },
  async () => {
    const page = await startVR({ play: false, loading: true });
    await settle(400);
    assert.equal((await peek(page)).paused, true, 'still loading: not started');
    await page.evaluate(() => {
      const v = document.querySelector('video');
      delete v.readyState;
      v.dispatchEvent(new Event('canplaythrough'));
    });
    await page.waitForFunction(() => !document.querySelector('video').paused, { timeout: 20000 });
    await page.close();
  },
);

test('calm start: a quiet line instead of the menu, and the video comes up from black', { skip }, async () => {
  await (await startVR()).close(); // the first video ever shows the menu, with what the buttons do
  const page = await startVR({ room: false, play: false, loading: true, watch: true });
  await page.waitForFunction(() => window.__seen.some(s => s.toast === 'Loading your video…'), { timeout: 10000 });
  await page.evaluate(() => {
    const v = document.querySelector('video');
    delete v.readyState;
    v.dispatchEvent(new Event('canplaythrough'));
  });
  await page.waitForFunction(() => !document.querySelector('video').paused, { timeout: 20000 });
  const seen = await page.evaluate(() => window.__seen);
  assert.ok(!seen.some(s => s.menu), 'the menu never came up');
  assert.ok(
    seen.some(s => s.toast === 'Starting your video…'),
    'it says what is happening',
  );
  // The picture fades in, which starts just after the video does.
  await page.waitForFunction(() => window.__seen.some(s => s.dark > 0 && s.dark < 1), { timeout: 10000 });
  // Nothing is left over the video.
  await page.waitForFunction(() => window.__seen.at(-1).toast === null && window.__seen.at(-1).dark === 0, {
    timeout: 10000,
  });
  await page.close();
});

test(
  'facing you: the video starts where you look, also after you centre the view in SteamVR or press Reset',
  { skip },
  async () => {
    const page = await startVR({ room: false, lookBehind: true });
    await page.waitForFunction(() => !document.querySelector('video').paused, { timeout: 20000 });
    const turns = await page.evaluate(() => window.__turns);
    assert.equal(turns.length, 2, 'as VR starts, and again as the video shows');
    for (const { position, orientation } of turns.slice(0, 1)) {
      assert.ok(Math.abs(orientation.y) > 0.99, 'half a turn: you look the other way than SteamVR');
      assert.deepEqual([position.x, position.y, position.z], [2, 0, 1], 'and where you stand');
    }
    const again = what => page.waitForFunction(n => window.__turns.length === n, { timeout: 5000 }, what);
    await page.evaluate(() => window.__front.dispatchEvent(new Event('reset')));
    await again(3);
    await press(page, 'reset');
    await again(4);
    await page.close();
  },
);

test('VR started again on its own (SteamVR took it, Room / Passthrough): the video plays on', { skip }, async () => {
  const page = await startVR();
  await page.evaluate(() => window.__session.dispatchEvent(new Event('end'))); // SteamVR ends it
  await settle(100);
  await page.evaluate(() => {
    window.__logs.length = 0;
    window.__vrDone = window.__xrvp.enterVR(document.querySelector('video'), 'flat');
  }); // as the app does (vrrestart)
  await page.waitForFunction(() => window.__logs.some(l => /VR steady after/.test(l)), { timeout: 30000 });
  assert.ok(await page.evaluate(() => window.__logs.some(l => /VR steady after \d+ ms: playing on/.test(l))));
  assert.equal((await peek(page)).paused, false);
  await page.close();
});

test(
  "recovery: the site's player dying opens the page again at the same moment (saying so first); at most once every 5 minutes",
  { skip },
  async () => {
    const page = await startVR();
    await seekTo(page, 12); // waits until it's there (a slow machine took a while)
    await settle(1500);
    await page.evaluate(() => {
      const v = document.querySelector('video');
      v.removeAttribute('src');
      v.load();
    }); // the player empties
    await page.waitForFunction(() => window.__calls.some(c => c[0] === 'reopen'), { timeout: 20000 });
    const [[, arg]] = await calls(page, 'reopen');
    assert.equal(arg.url, base + '/watch');
    assert.ok(arg.t >= 11 && arg.t <= 14, 'the moment it stopped, t = ' + arg.t);
    assert.equal(arg.mode, 'flat');
    // Restarts each a minute apart (YouTube in the app's Chrome) go on; failing within 20 s of the last
    // restart, twice in a row, stops. Another video counts on its own.
    const answers = await page.evaluate(() => {
      const may = (t, v = '/a') => window.__xrvp.mayRecover(t, v);
      return [
        may(1000),
        may(61000),
        may(121000),
        may(181000), // every minute: always
        may(190000),
        may(199000), // two quick failures: the second is refused
        may(200000, '/b'),
      ]; // a different video
    });
    assert.deepEqual(answers, [true, true, true, true, true, false, true]);
    assert.ok(await page.evaluate(() => window.__logs.some(l => /opening it again/.test(l))));
    // Opening it again restarts VR, so: once, then not again for 5 minutes.
    const reopens = await page.evaluate(() => {
      const may = t => window.__xrvp.mayRecover(t, '/c', 'reopen');
      return [may(1000), may(61000), may(299000), may(302000)];
    });
    assert.deepEqual(reopens, [true, false, false, true]);
    await page.close();
  },
);

test(
  'the video being cast goes away and the page has another: VR switches to that one by itself and plays it',
  { skip },
  async () => {
    const page = await startVR();
    await page.evaluate(() => {
      const ghost = document.querySelector('video'),
        main = document.createElement('video');
      Object.assign(main, { id: 'main', src: '/v.webm', muted: true, loop: true });
      main.style.cssText = 'width:800px;height:450px';
      ghost.after(main);
      window.__ghost = ghost;
    });
    await page.waitForFunction(() => document.getElementById('main').readyState >= 2);
    await page.evaluate(() => {
      const g = window.__ghost;
      g.style.cssText = 'width:0;height:0';
      g.removeAttribute('src');
      g.load();
    });
    await page.waitForFunction(
      () => {
        const a = window.__xrvp.vrActive();
        return a && a.video.id === 'main' && !a.video.paused && a.video.currentTime > 0.3;
      },
      { timeout: 20000 },
    );
    assert.equal((await calls(page, 'reopen')).length, 0, 'no restart of VR');
    await page.evaluate(() => {
      window.__xrvp.vrActive().press('play');
    });
    assert.equal(
      await page.evaluate(() => document.getElementById('main').paused),
      true,
      'the buttons work on the new video',
    );
    await page.close();
  },
);

test(
  'Cast here, the video dies and nothing else can play: a message says so in the headset and stays, never a silent dark player',
  { skip },
  async () => {
    const page = await startVR({ castHere: true });
    await page.evaluate(() => {
      const v = document.querySelector('video');
      v.removeAttribute('src');
      v.load();
    });
    await page.waitForFunction(() => /press Framecast again/.test(window.__xrvp.vrActive().peek().notice || ''), {
      timeout: 20000,
    });
    await settle(7000); // longer than the menu stays by itself
    const p = await peek(page);
    assert.equal(p.menu, true, 'still showing');
    assert.equal((await calls(page, 'reopen')).length, 0, "your own Chrome can't be reopened by the app: not asked");
    await page.close();
  },
);

test(
  'ads: VR says an ad is skipped for you; when Skip cannot be pressed, that your video comes after it',
  { skip },
  async () => {
    const page = await startVR({ castHere: true });
    await page.evaluate(() => {
      document.body.insertAdjacentHTML('beforeend', '<div class="ad-showing"></div>');
    });
    const said = words =>
      page.waitForFunction(w => window.__xrvp.vrActive().peek().flash === w, { timeout: 20000 }, words);
    await said('Ad: skipped for you when it can be');
    // Nothing presses it: every try is answered with null.
    await page.evaluate(() => {
      document.body.insertAdjacentHTML('beforeend', '<button class="ytp-skip-ad-button">Skip</button>');
    });
    await said('Ad: your video starts after it');
    assert.equal((await calls(page, 'skipadhere')).length, 3, 'three tries, then it leaves the ad alone');
    await page.close();
  },
);

test(
  'Cast here: the ad plays in VR, and Skip is pressed through the app once YouTube offers it; never outside VR',
  { skip },
  async () => {
    const page = await startVR({ castHere: true });
    await page.waitForFunction(() => !document.querySelector('video').paused, { timeout: 20000 }); // the ad itself plays
    assert.equal((await calls(page, 'skipadhere')).length, 0, 'no Skip button yet: nothing pressed');
    const offer = () =>
      page.evaluate(() => {
        const b = document.createElement('button');
        b.className = 'ytp-skip-ad-button extra';
        b.textContent = 'Skip';
        document.body.append(b);
      });
    await page.evaluate(() => {
      const app = window.__xrvpApp;
      window.__xrvpApp = async (a, arg) => {
        const r = await app(a, arg);
        if (a !== 'skipadhere') return r;
        document.querySelector('.ytp-skip-ad-button').remove();
        return 'pressed';
      };
    });
    await offer();
    await page.waitForFunction(() => window.__calls.some(c => c[0] === 'skipadhere'), { timeout: 20000 });
    await settle(2500);
    assert.deepEqual(
      await calls(page, 'skipadhere'),
      [['skipadhere', 'ytp-skip-ad-button extra']],
      'once, naming only that button',
    );
    assert.ok(await page.evaluate(() => !!window.__xrvp.vrActive()), 'VR goes on');
    await page.evaluate(() => window.__session.end());
    await offer();
    await settle(2500);
    assert.equal((await calls(page, 'skipadhere')).length, 1, 'not in VR: your Chrome is left alone');
    await page.close();
  },
);

test(
  'recovery on YouTube: the player is loaded again inside VR (no restart), and the video plays on',
  { skip },
  async () => {
    const page = await startVR();
    // YouTube's player: loadVideoById loads the video again into the same <video>.
    await page.evaluate(() => {
      history.replaceState(null, '', '/watch?v=abcdefghijk');
      const p = Object.assign(document.createElement('div'), { id: 'movie_player' });
      p.loadVideoById = ({ startSeconds }) => {
        window.__loaded = startSeconds;
        const v = document.querySelector('video');
        v.src = '/v.webm';
        v.currentTime = startSeconds;
        v.play();
      };
      document.body.append(p);
    });
    await seekTo(page, 12);
    await page.evaluate(() => document.querySelector('video').play());
    await settle(1500);
    await page.evaluate(() => {
      const v = document.querySelector('video');
      v.removeAttribute('src');
      v.load();
    }); // the player empties
    await page.waitForFunction(() => window.__logs.some(l => /reloaded it in VR/.test(l)), { timeout: 20000 });
    const t = await page.evaluate(() => window.__loaded);
    assert.ok(t >= 11 && t <= 14, 'loaded again at the moment it stopped, t = ' + t);
    assert.equal((await calls(page, 'reopen')).length, 0, 'VR was not restarted');
    assert.equal(await page.evaluate(() => window.__session.ended), false);
    assert.equal((await peek(page)).paused, false, 'it plays on');
    await page.close();
  },
);

test('your controllers are drawn in VR all the time, and not in Passthrough', { skip }, async () => {
  const page = await startVR();
  const drawn = () =>
    page.evaluate(
      () =>
        new Promise(r => {
          // Count the controller boxes drawn over a few frames (drawSolid's six faces per box).
          const gl2 = WebGL2RenderingContext.prototype,
            orig = gl2.drawElements;
          let faces = 0;
          gl2.drawElements = function (mode, count, type, offset) {
            if (count === 6 && offset % 12 === 0 && this.isEnabled(this.DEPTH_TEST)) faces++;
            return orig.apply(this, arguments);
          };
          setTimeout(() => {
            gl2.drawElements = orig;
            r(faces);
          }, 300);
        }),
    );
  assert.equal(await drawn(), 0, 'no controller, nothing drawn');
  await page.evaluate(() => {
    window.__session.inputSources.push({
      handedness: 'right',
      targetRaySpace: { hand: true },
      gripSpace: { hand: true },
    });
  });
  const parts = await page.evaluate(() => window.__xrvp.CONTROLLER_PARTS.length); // body, handle, thumbstick, trigger
  assert.ok((await drawn()) >= 6 * parts, 'the controller is drawn');
  await press(page, 'pass:full');
  assert.equal(await drawn(), 0, 'in full passthrough you see the real ones');
  await press(page, 'pass:none');
  await page.close();
});

test(
  'with the Steam Frame model from the app, the real controller is drawn instead of the shapes',
  { skip },
  async () => {
    // A one-triangle model, the way app/controller-models.js sends it, with a 1x1 grey picture.
    const verts = new Float32Array([0, 0, 0, 0, 1, 0, 0, 0, 0.05, 0, 0, 0, 1, 0, 1, 0, 0, 0, 0.05, 0, 1, 0, 0, 1]);
    const model = {
      verts: Buffer.from(verts.buffer).toString('base64'),
      idx: Buffer.from(new Uint16Array([0, 1, 2]).buffer).toString('base64'),
      count: 3,
      tex: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAAAAAA6fptVAAAACklEQVR4nGNgAAAAAgABSK+kcQAAAABJRU5ErkJggg==',
      aim: { origin: [0, 0, 0.02], rotate: [-40, 0, 0] },
    };
    const page = await startVR({ models: { right: model } });
    await page.evaluate(() => {
      window.__session.inputSources.push({
        handedness: 'right',
        targetRaySpace: { hand: true },
        gripSpace: { hand: true },
      });
    });
    const drawn = await page.evaluate(
      () =>
        new Promise(r => {
          const gl2 = WebGL2RenderingContext.prototype,
            orig = gl2.drawElements;
          let model = 0,
            boxes = 0;
          gl2.drawElements = function (mode, count, type, offset) {
            if (this.isEnabled(this.DEPTH_TEST)) {
              if (count === 3) model++;
              else if (count === 6) boxes++;
            }
            return orig.apply(this, arguments);
          };
          setTimeout(() => {
            gl2.drawElements = orig;
            r({ model, boxes });
          }, 300);
        }),
    );
    assert.ok(drawn.model > 0, 'the model is drawn');
    assert.equal(drawn.boxes, 0, 'no simple shapes');
    assert.deepEqual(await calls(page, 'controllermodel'), [
      ['controllermodel', 'left'],
      ['controllermodel', 'right'],
    ]);
    await page.close();
  },
);

test("the controllers that come with Framecast (Valve's CAD) are drawn in VR, both hands", { skip }, async () => {
  const carried = hand =>
    JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'extension', 'controllers', hand + '.json'), 'utf8'));
  const models = { left: carried('left'), right: carried('right') };
  const page = await startVR({ models });
  await page.evaluate(() => {
    for (const handedness of ['left', 'right'])
      window.__session.inputSources.push({ handedness, targetRaySpace: { hand: true }, gripSpace: { hand: true } });
  });
  const drawn = await page.evaluate(
    () =>
      new Promise(r => {
        const gl2 = WebGL2RenderingContext.prototype,
          orig = gl2.drawElements,
          counts = new Set();
        gl2.drawElements = function (mode, count) {
          if (this.isEnabled(this.DEPTH_TEST)) counts.add(count);
          return orig.apply(this, arguments);
        };
        setTimeout(() => {
          gl2.drawElements = orig;
          r([...counts]);
        }, 1000);
      }),
  );
  assert.ok(drawn.includes(models.left.count) && drawn.includes(models.right.count), 'both models: ' + drawn);
  assert.ok(!drawn.includes(6), 'no simple shapes');
  assert.ok(!(await page.evaluate(() => window.__logs.some(l => /controller model failed/.test(l)))));
  await page.close();
});

// During VR the headset doesn't draw the page, so nothing here may wait for that, as an <img>'s decode() can.
test('SHARED: the real controllers come even when the page is not drawn, the right way up', { skip }, async () => {
  const page = waitOnTimer(await browser.newPage());
  await page.evaluateOnNewDocument(pageScript);
  await page.goto(base + '/watch');
  const model = JSON.parse(
    fs.readFileSync(path.join(__dirname, '..', 'extension', 'controllers', 'left.json'), 'utf8'),
  );
  const { wrong, size } = await page.evaluate(async m => {
    HTMLImageElement.prototype.decode = () => new Promise(() => {});
    const pixels = (img, turn) => {
      const c = new OffscreenCanvas(img.width, img.height),
        x = c.getContext('2d');
      if (turn) x.setTransform(1, 0, 0, -1, 0, img.height);
      x.drawImage(img, 0, 0);
      return x.getImageData(0, 0, img.width, img.height).data;
    };
    const uploaded = [],
      renderer = { makeTex: () => ({}), upload: (tex, img) => uploaded.push(img), modelMesh: () => ({}) },
      late = new Promise((_, no) => setTimeout(() => no(new Error('the model never came')), 3000));
    await Promise.race([window.__xrvp.loadController(async () => m, renderer, 'left'), late]);
    const original = new Image();
    await new Promise(done => Object.assign(original, { onload: done, src: m.tex }));
    const got = pixels(uploaded[0]),
      want = pixels(original, true);
    return { wrong: got.filter((v, i) => Math.abs(v - want[i]) > 2).length, size: got.length };
  }, model);
  assert.ok(size > 0);
  assert.equal(wrong, 0, 'WebGL reads pictures from the bottom up');
  await page.close();
});

// The fixes found on the headset with Framecast Go, which uses this same player.
for (const linux of [true, false])
  test(
    `SHARED: ${linux ? 'on the headset itself (Linux) every video frame is copied on the graphics chip' : 'on Windows a video frame still reuses its texture'}`,
    { skip },
    async () => {
      const page = await startVR({ linux });
      const copies = await page.evaluate(
        () =>
          new Promise(r => {
            const n = { texImage2D: 0, texSubImage2D: 0 },
              gl2 = WebGL2RenderingContext.prototype;
            for (const how of Object.keys(n)) {
              const real = gl2[how];
              gl2[how] = function (...a) {
                if (a.at(-1) instanceof HTMLVideoElement) n[how]++;
                return real.apply(this, a);
              };
            }
            setTimeout(() => r(n), 1500);
          }),
      );
      assert.ok(copies[linux ? 'texImage2D' : 'texSubImage2D'] > 3, JSON.stringify(copies));
      assert.equal(copies[linux ? 'texSubImage2D' : 'texImage2D'], 0, JSON.stringify(copies));
      await page.close();
    },
  );

for (const linux of [true, false])
  test(
    `SHARED: ${linux ? 'on the headset itself the page stops drawing during VR, the video goes on, and the page comes back' : 'on Windows the page keeps drawing during VR'}`,
    { skip },
    async () => {
      const page = await startVR({ linux });
      // A page that draws all the time, as YouTube's 360° player does.
      const look = () =>
        page.evaluate(async () => {
          if (window.__drawn === undefined) {
            window.__drawn = 0;
            (function draw() {
              window.__drawn++;
              requestAnimationFrame(draw);
            })();
          }
          const video = document.querySelector('video'),
            from = { drawn: window.__drawn, time: video.currentTime };
          await new Promise(r => setTimeout(r, 800));
          const middle = document.elementFromPoint(innerWidth / 2, innerHeight / 2);
          return {
            drawn: window.__drawn - from.drawn,
            plays: video.currentTime !== from.time,
            covered: !!document.querySelector('#framecast-cover:popover-open'),
            clicksPass: !middle || middle.id !== 'framecast-cover',
          };
        });
      const during = await look();
      assert.equal(during.plays, true, 'the video goes on');
      assert.equal(during.covered, linux);
      assert.equal(during.clicksPass, true, 'a click still reaches the page (Skip on an ad)');
      assert.ok(linux ? during.drawn === 0 : during.drawn > 3, 'drawn during VR: ' + during.drawn);
      await page.evaluate(async () => {
        window.__xrvp.vrActive().session.end();
        await window.__vrDone;
      });
      const after = await look();
      assert.ok(after.drawn > 3, 'drawn after VR: ' + after.drawn);
      assert.equal(after.covered, false);
      await page.close();
    },
  );

test('SHARED: on the headset itself edges are smoothed; a PC draws bigger and shrinks instead', { skip }, async () => {
  for (const linux of [true, false]) {
    const page = await startVR({ linux });
    assert.equal(await page.evaluate(() => window.__layerOptions.antialias), linux);
    await page.close();
  }
});

test('SHARED: two quick presses ask for VR once', { skip }, async () => {
  const page = await startVR({ room: false });
  await page.evaluate(() => window.__session.end());
  await page.waitForFunction(() => !window.__xrvp.vrActive());
  const asked = await page.evaluate(async () => {
    window.__sessions = [];
    const v = document.querySelector('video'),
      real = navigator.xr.requestSession;
    navigator.xr.requestSession = async (...a) => {
      await new Promise(r => setTimeout(r, 500));
      return real(...a);
    }; // the headset takes seconds
    window.__xrvp.enterVR(v, 'flat').catch(() => {});
    window.__xrvp.enterVR(v, 'flat').catch(() => {}); // not awaited: they finish when VR ends
    await new Promise(r => setTimeout(r, 1500));
    return window.__sessions.length;
  });
  assert.equal(asked, 1);
  await page.close();
});

// A decoding error, as on DeoVR in the headset: the video keeps readyState 1 and never plays on. again: loading it again helps.
const breakVideo = (page, again) =>
  page.evaluate(again => {
    const v = document.querySelector('video'),
      load = v.load.bind(v);
    v.pause();
    Object.defineProperty(v, 'error', { value: { code: 3, message: 'PIPELINE_ERROR_DECODE' }, configurable: true });
    Object.defineProperty(v, 'readyState', { value: 1, configurable: true });
    window.__loads = 0;
    v.load = () => {
      window.__loads++;
      if (again) {
        delete v.error;
        delete v.readyState;
      }
      load();
    };
  }, again);
test('SHARED: a video the browser fails to decode is loaded again in VR, at the same moment', { skip }, async () => {
  const page = await startVR({ castHere: true });
  await seekTo(page, 12);
  await page.evaluate(() => document.querySelector('video').play());
  await settle(1500);
  await breakVideo(page, true);
  await page.waitForFunction(() => window.__logs.some(l => /reloaded it in VR/.test(l)), { timeout: 20000 });
  assert.equal(await page.evaluate(() => window.__loads), 1);
  const t = (await peek(page)).t;
  assert.ok(t >= 10 && t < 20, 'back where it was, t = ' + t);
  await page.close();
});
test(
  "SHARED: a video that can't be decoded at all says so in the headset, never an endless wait",
  { skip },
  async () => {
    const page = await startVR({ castHere: true });
    await breakVideo(page, false);
    await page.waitForFunction(() => /The video stopped/.test(window.__xrvp.vrActive().peek().notice || ''), {
      timeout: 30000,
    });
    await page.close();
  },
);

test('SHARED: a video that breaks in VR is reported, with its kind and not its address', { skip }, async () => {
  const page = await startVR();
  const told = await page.evaluate(() => {
    const got = [];
    window.__xrvpError = (where, e) => got.push(where + ': ' + e.message);
    document.querySelector('video').dispatchEvent(new Event('error'));
    return got;
  });
  assert.equal(told.length, 1, JSON.stringify(told));
  assert.match(told[0], /^the video broke: .*one file$/);
  assert.doesNotMatch(told[0], /http|127\.0/);
  await page.close();
});

test('a model that fails to load leaves the simple shapes (VR keeps working)', { skip }, async () => {
  const page = await startVR({
    models: {
      right: {
        verts: '',
        idx: '',
        count: 0,
        tex: 'data:image/png;base64,bad',
        aim: { origin: [0, 0, 0], rotate: [0, 0, 0] },
      },
    },
  });
  await page.evaluate(() => {
    window.__session.inputSources.push({
      handedness: 'right',
      targetRaySpace: { hand: true },
      gripSpace: { hand: true },
    });
  });
  const boxes = await page.evaluate(
    () =>
      new Promise(r => {
        const gl2 = WebGL2RenderingContext.prototype,
          orig = gl2.drawElements;
        let n = 0;
        gl2.drawElements = function (mode, count) {
          if (count === 6 && this.isEnabled(this.DEPTH_TEST)) n++;
          return orig.apply(this, arguments);
        };
        setTimeout(() => {
          gl2.drawElements = orig;
          r(n);
        }, 300);
      }),
  );
  assert.ok(boxes > 0, 'the shapes are drawn');
  assert.ok(
    await page.evaluate(() => window.__logs.some(l => /controller model failed right/.test(l))),
    'and the log says why',
  );
  await page.close();
});

test(
  'while you pick a format both eyes see the same picture, so a wrong one is easy to look at',
  { skip },
  async () => {
    const page = await startVR({ room: false });
    await page.evaluate(() => (window.__bothEyes = true));
    await press(page, 'fmt:180sbs');
    const rightEye = () =>
      page.evaluate(
        () =>
          new Promise(done => {
            const gl2 = WebGL2RenderingContext.prototype,
              original = gl2.uniform4fv;
            let seen = false;
            gl2.uniform4fv = function (where, value) {
              if (value[0] === 0.5 && value[2] === 0.5) seen = true; // the right half of the picture
              return original.apply(this, arguments);
            };
            setTimeout(() => {
              gl2.uniform4fv = original;
              done(seen);
            }, 300);
          }),
      );
    assert.equal(await rightEye(), true, 'watching: each eye its own half');
    await press(page, 'formats');
    assert.equal(await rightEye(), false, 'picking: the same for both');
    await page.close();
  },
);

test('a YouTube cube-map 360° video is drawn on a cube (and says so in the log)', { skip }, async () => {
  const page = await startVR({ mode: '360mono', cubeMap: true });
  const drawn = await page.evaluate(
    () =>
      new Promise(r => {
        // The cube: 6 sides of 24×24 squares, 2 triangles each, 3 corners: 20736. The panorama sphere is 128×64×6 = 49152.
        const gl2 = WebGL2RenderingContext.prototype,
          orig = gl2.drawElements,
          counts = new Set();
        gl2.drawElements = function (mode, count) {
          counts.add(count);
          return orig.apply(this, arguments);
        };
        setTimeout(() => {
          gl2.drawElements = orig;
          r([...counts]);
        }, 300);
      }),
  );
  assert.ok(drawn.includes(6 * 24 * 24 * 6), 'the cube: ' + drawn);
  assert.ok(!drawn.includes(128 * 64 * 6), 'not the panorama sphere');
  assert.ok(await page.evaluate(() => window.__logs.some(l => /YouTube cube map/.test(l))));
  await page.close();
});

test('the controller model sits so the pointing pose lands on its aim point', { skip }, async () => {
  const page = await startVR();
  const at = await page.evaluate(() => {
    const m = window.__xrvp.fromAim({ origin: [0.01, -0.02, 0.03], rotate: [-40, 0, 0] });
    const p = [0.01, -0.02, 0.03]; // the aim point, in the model: should come out at the pose itself
    return [0, 1, 2].map(r => m[r] * p[0] + m[4 + r] * p[1] + m[8 + r] * p[2] + m[12 + r]);
  });
  for (const c of at) assert.ok(Math.abs(c) < 1e-6, 'at the pose: ' + at);
  await page.close();
});

test(
  'VR starts plain (no room showing through at the start); Passthrough restarts it see-through, with Passthrough on',
  { skip },
  async () => {
    const page = await startVR({ room: false });
    assert.deepEqual(await page.evaluate(() => window.__sessions), ['immersive-vr'], 'plain VR at the start');
    const t = (await peek(page)).t;
    await press(page, 'pass:full');
    await press(page, 'pass:full'); // pressed twice: one restart
    await page.waitForFunction(() => window.__sessions.length === 2 && window.__xrvp.vrActive(), { timeout: 20000 });
    assert.deepEqual(await page.evaluate(() => window.__sessions), ['immersive-vr', 'immersive-ar']);
    await page.waitForFunction(() => window.__xrvp.vrActive().peek().see === true, { timeout: 20000 });
    assert.ok((await peek(page)).t >= t - 0.5, 'the video carries on from where it was');
    await page.close();
  },
);

// ---------- the Steam Frame controls (docs/CONTROLS.md, page/controls.js) ----------
// A pretend controller in one hand: WebXR's standard gamepad (6 buttons; axes 2-3 are the stick).
const addHand = (page, hand) =>
  page.evaluate(h => {
    window.__pads = window.__pads || {};
    const gamepad = { buttons: [0, 1, 2, 3, 4, 5].map(() => ({ pressed: false })), axes: [0, 0, 0, 0] };
    window.__pads[h] = gamepad;
    window.__session.inputSources.push({
      handedness: h,
      gamepad,
      targetRaySpace: { hand: true },
      gripSpace: { hand: true },
    });
  }, hand);
// Hold buttons (by number: A 4, B 5, stick click 3) and the stick (x, y: -1..1; y -1 is up) for ms, then let go.
async function hold(page, hand, { buttons = [], x = 0, y = 0 }, ms = 120) {
  await page.evaluate(
    (h, b, x, y) => {
      const g = window.__pads[h];
      for (const i of b) g.buttons[i].pressed = true;
      g.axes[2] = x;
      g.axes[3] = y;
    },
    hand,
    buttons,
    x,
    y,
  );
  await settle(ms);
  await page.evaluate(h => {
    const g = window.__pads[h];
    g.buttons.forEach(b => {
      b.pressed = false;
    });
    g.axes[2] = g.axes[3] = 0;
  }, hand);
  await settle(200); // a few frames to see the let-go, even on a busy test machine
}
const hideMenu = page => press(page, 'hide');

test('controls: A plays and pauses, and says so; the menu stays hidden', { skip }, async () => {
  const page = await startVR();
  await addHand(page, 'right');
  await hideMenu(page);
  const before = (await peek(page)).paused;
  await hold(page, 'right', { buttons: [4] });
  const p = await peek(page);
  assert.equal(p.paused, !before);
  assert.equal(p.menu, false, 'a controller press does not open the menu');
  assert.equal(p.toast, p.paused ? '⏸ Paused' : '▶ Playing', 'the press message');
  assert.ok(await page.evaluate(() => window.__logs.some(l => /control: (⏸ Paused|▶ Playing)/.test(l))), 'logged');
  await page.close();
});

test('controls: B shows and hides the menu; held, it warns, then opens Leave VR', { skip }, async () => {
  const page = await startVR();
  await addHand(page, 'right');
  await hideMenu(page);
  await hold(page, 'right', { buttons: [5] });
  assert.equal((await peek(page)).menu, true, 'short press: menu');
  await hold(page, 'right', { buttons: [5] });
  assert.equal((await peek(page)).menu, false, 'again: hidden');
  await hold(page, 'right', { buttons: [5] }, 1100);
  const p = await peek(page);
  assert.equal(p.sheet, 'leave', 'held: the Leave VR menu');
  assert.equal(p.menu, true);
  assert.ok(
    await page.evaluate(
      () =>
        window.__logs.some(l => /Keep holding to leave VR/.test(l)) &&
        window.__logs.some(l => /control: B held: leave/.test(l)),
    ),
  );
  await page.close();
});

test('controls: right stick skips 10 s (30 s after holding 2 s) and changes the volume', { skip }, async () => {
  const page = await startVR();
  await addHand(page, 'right');
  await seekTo(page, 20);
  await hold(page, 'right', { x: 1 });
  assert.ok(Math.abs((await peek(page)).t - 30) < 1, 'forward 10 s');
  await hold(page, 'right', { x: -1 });
  assert.ok(Math.abs((await peek(page)).t - 20) < 1, 'back 10 s');
  await hold(page, 'right', { x: 1 }, 2500);
  assert.ok(await page.evaluate(() => window.__logs.some(l => /control: \+30 s/.test(l))), 'faster after 2 s');
  await page.evaluate(() => {
    document.querySelector('video').volume = 0.5;
  });
  await hold(page, 'right', { y: -1 }, 100);
  // Volume steps 5% every 120 ms while held: a slow machine may hold it for two steps.
  const v = await page.evaluate(() => document.querySelector('video').volume);
  assert.ok(v >= 0.55 && v <= 0.65, `up: louder (${v})`);
  assert.equal((await peek(page)).flash, `🔊 ${Math.round(v * 100)}%`);
  await page.close();
});

test(
  'controls: left stick sizes, and ←→ does nothing (the D-pad turns the video); a stick click resets the view',
  { skip },
  async () => {
    const page = await startVR();
    await addHand(page, 'left');
    await hold(page, 'left', { x: 1 }, 600);
    await hold(page, 'left', { x: -1 }, 600);
    await hold(page, 'left', { x: -1 }, 600);
    assert.equal((await peek(page)).rot, 0, 'not turned by the stick');
    const w = (await peek(page)).width;
    await hold(page, 'left', { y: -1 }, 300);
    assert.ok((await peek(page)).width > w, 'up: bigger');
    await hold(page, 'left', { buttons: [3] });
    assert.equal((await peek(page)).width, 6.5, 'stick click: normal size again');
    await page.close();
  },
);

test(
  'controls: the helper buttons (X, Y, bumpers, D-pad) do their jobs; the helper runs only during VR',
  { skip },
  async () => {
    const page = await startVR();
    assert.deepEqual(
      (await calls(page, 'buttons')).map(c => c[1]),
      ['on'],
      'helper started with VR',
    );
    const btn = (a, down = true) => page.evaluate((a, d) => window.__xrvp.onButton(a, d), a, down);
    const before = (await peek(page)).mode;
    await btn('formatnext');
    await settle(50);
    assert.notEqual((await peek(page)).mode, before, 'D-pad up: next format');
    await btn('formatprev');
    await settle(50);
    assert.equal((await peek(page)).mode, before, 'D-pad down: back');
    await btn('like');
    await btn('favourite');
    await settle(100);
    assert.equal((await calls(page, 'like')).length, 1);
    assert.equal((await calls(page, 'fav')).length, 1);
    await btn('rotateright');
    await settle(50);
    assert.equal((await peek(page)).rot, 1, 'D-pad right: a quarter turn');
    assert.equal(
      await page.evaluate(() => localStorage.getItem('xrvpRot:' + location.href)),
      '1',
      'remembered for this video',
    );
    await btn('rotateleft');
    await settle(50);
    assert.equal((await peek(page)).rot, 0, 'D-pad left: back');
    {
      const seen = [(await peek(page)).pass];
      for (let i = 0; i < 3; i++) {
        await btn('fullpassthrough');
        await settle(50);
        const s = await peek(page);
        seen.push(s.pass);
        assert.match(s.flash, { none: /^No pass/, partial: /^Partial pass/, full: /^Full pass/ }[s.pass], 'says so');
      }
      const order = ['none', 'partial', 'full'];
      const at = order.indexOf(seen[0]);
      assert.deepEqual(
        seen,
        [0, 1, 2, 3].map(i => order[(at + i) % 3]),
        'left bumper: none, partial, full, and round',
      );
    }
    await hideMenu(page);
    // Chrome adds a click to a bumper press, a moment before or after it. Sent in one go, so a slow machine can't pull them apart.
    const together = (...steps) =>
      page.evaluate(list => {
        for (const s of list) {
          if (s === 'click')
            window.__session.dispatchEvent(
              Object.assign(new Event('select'), { inputSource: window.__session.inputSources[0] }),
            );
          else window.__xrvp.onButton('menu', s === 'down');
        }
      }, steps);
    const chromeClick = () => together('click');
    const room = (await peek(page)).room;
    await together('down', 'up', 'click');
    await settle(50);
    assert.equal((await peek(page)).menu, true, 'right bumper: shows the menu, and its click does not hide it again');
    await together('down', 'up', 'click');
    await settle(50);
    assert.equal((await peek(page)).menu, false, 'right bumper again: hides it');
    assert.equal((await peek(page)).room, room, 'the room behind the video is left alone');
    await settle(1100);
    await together('click', 'down', 'up');
    await settle(50);
    assert.equal((await peek(page)).menu, true, 'its click arriving first (your own Chrome): the menu still shows');
    await btn('menu');
    await settle(1500);
    await together('click', 'up', 'click');
    await settle(50);
    assert.equal((await peek(page)).sheet, 'leave', 'right bumper held: Leave VR stays open when you let go');
    await btn('fullpassthrough');
    await btn('fullpassthrough', false);
    await btn('fullpassthrough'); // its "let go" never arrives
    await settle(5200);
    await chromeClick();
    await settle(50);
    assert.equal((await peek(page)).sheet, null, 'a lost "let go": the trigger works again within 5 s');
    await page.evaluate(() => window.__session.end());
    await settle(100);
    assert.deepEqual(
      (await calls(page, 'buttons')).map(c => c[1]),
      ['on', 'off'],
      'helper stopped with VR',
    );
    await page.close();
  },
);

test(
  'controls, Cast here: the helper presses reach the player through the app; collecting stops with VR',
  { skip },
  async () => {
    const page = await startVR({ castHere: true });
    const press = list => page.evaluate(l => window.__presses.push(...l), list);
    await press([
      ['rotateright', true],
      ['rotateright', false],
    ]);
    await settle(300);
    assert.equal((await peek(page)).rot, 1, 'D-pad right: a quarter turn');
    await press([['like', true]]);
    await settle(300);
    assert.equal((await calls(page, 'like')).length, 1, 'X: like');
    await page.evaluate(() => window.__session.end());
    await settle(300);
    const asked = (await calls(page, 'buttonpresses')).length;
    await settle(500);
    assert.equal((await calls(page, 'buttonpresses')).length, asked, 'no more collecting after VR');
    await page.close();
  },
);

test('Cast here: Leave → Computer Browser goes back to your tab', { skip }, async () => {
  const page = await startVR({ castHere: true, room: false });
  await page.evaluate(() => window.__xrvp.vrActive().press('chrome'));
  await settle(100);
  assert.equal((await calls(page, 'backtotab')).length, 1, 'back to this tab in your own Chrome');
  assert.equal((await calls(page, 'browser')).length, 0, 'not the Framecast Browser');
  await page.close();
});

test(
  'Cast here: NO PASSTHROUGH until you press it: VR starts plain, even with the room left on in an older version; then VR starts again see-through',
  { skip },
  async () => {
    const page = await startVR({ castHere: true, room: false, roomSaved: true, arAllowed: true });
    const sessions = () => page.evaluate(() => window.__sessions.join());
    await settle(500);
    assert.equal(await sessions(), 'immersive-vr', 'plain at the start');
    // The bumper: Chrome never saw a click, so VR stays on and says how.
    await page.evaluate(() => {
      Object.defineProperty(navigator, 'userActivation', { configurable: true, value: { isActive: false } });
      window.__xrvp.onButton('fullpassthrough', true);
    });
    await settle(300);
    assert.equal(await sessions(), 'immersive-vr', 'VR is not ended for the bumper');
    assert.match((await peek(page)).flash, /pull the trigger, then choose it in More/);
    // The menu's button, pressed with the trigger: a click.
    await page.evaluate(() => {
      Object.defineProperty(navigator, 'userActivation', { configurable: true, value: { isActive: true } });
      window.__xrvp.vrActive().press('pass:full');
    });
    await page.waitForFunction(() => window.__sessions.length === 2 && window.__xrvp.vrActive(), { timeout: 20000 });
    assert.equal(await sessions(), 'immersive-vr,immersive-ar');
    await page.waitForFunction(() => window.__xrvp.vrActive().peek().see === true, { timeout: 20000 });
    // On now, so the bumper switches at once.
    await page.evaluate(() => window.__xrvp.onButton('fullpassthrough', true));
    await settle(300);
    assert.equal((await peek(page)).see, false, 'the video is back at once');
    assert.equal(await sessions(), 'immersive-vr,immersive-ar', 'no other restart');
    await page.close();
  },
);

test(
  'Cast here: NO MENU SWITCH after VR starts, except once, for the desktop shown while Chrome asks about passthrough',
  { skip },
  async () => {
    const page = await startVR({ castHere: true, room: false, arAllowed: true });
    // Chrome's question stays open for a while before you choose Allow.
    const slowAnswer = () =>
      page.evaluate(() => {
        const real = navigator.xr.requestSession;
        navigator.xr.requestSession = async mode => {
          if (mode === 'immersive-ar') await new Promise(r => setTimeout(r, 1200));
          return real(mode);
        };
        Object.defineProperty(navigator, 'userActivation', { configurable: true, value: { isActive: true } });
      });
    const count = async name => (await calls(page, name)).length;
    await settle(500);
    assert.equal(await count('hidedash'), 1, 'a normal start: closed once, before VR');
    assert.equal(await count('backtotab'), 0, 'a normal start never opens the desktop');
    await slowAnswer();
    await page.evaluate(() => window.__xrvp.vrActive().press('pass:full'));
    await page.waitForFunction(() => window.__sessions.length === 2 && window.__xrvp.vrActive(), { timeout: 20000 });
    await settle(300);
    assert.equal(await count('backtotab'), 1, 'the question is on the computer screen: the headset shows it');
    assert.equal(await count('hidedash'), 3, 'once before this start, once to put the desktop away');
    // Allowed now: the next time there is no question, so no desktop, however slow the start.
    await page.evaluate(() => window.__session.end());
    await page.waitForFunction(() => !window.__xrvp.vrActive(), { timeout: 20000 });
    await page.evaluate(() => {
      sessionStorage.setItem('xrvpSeeNow', '1');
      window.__xrvp.enterVR(document.querySelector('video'), 'flat'); // resolves only when VR ends
    });
    await page.waitForFunction(() => window.__sessions.length === 3 && window.__xrvp.vrActive(), { timeout: 20000 });
    await settle(300);
    assert.equal(await count('backtotab'), 1, 'allowed: no desktop');
    assert.equal(await count('hidedash'), 4, 'only the one before VR');
    await page.close();
  },
);

test('Cast here, passthrough blocked in Chrome: plain VR comes back, and says how to allow it', { skip }, async () => {
  const page = await startVR({ castHere: true, room: false });
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'userActivation', { configurable: true, value: { isActive: true } });
    window.__xrvp.vrActive().press('pass:partial');
  });
  await page.waitForFunction(() => window.__sessions.length === 3 && window.__xrvp.vrActive(), { timeout: 20000 });
  assert.equal(await page.evaluate(() => window.__sessions.join()), 'immersive-vr,immersive-ar,immersive-vr');
  await page.evaluate(() => window.__xrvp.onButton('fullpassthrough', true));
  await settle(300);
  assert.equal(
    (await peek(page)).flash,
    'Passthrough is blocked here. After VR, click the icon left of the address: Augmented reality, Allow',
  );
  await page.close();
});

test(
  'PASSTHROUGH: partial is not for 360° video (it fills the view): the menu says so, and the left bumper goes from none to full',
  { skip },
  async () => {
    const page = await startVR({ mode: '360mono', room: false });
    await page.evaluate(() => window.__xrvp.vrActive().press('pass:partial'));
    await settle(400);
    let s = await peek(page);
    assert.equal(s.pass, 'none');
    assert.equal(await page.evaluate(() => window.__sessions.join()), 'immersive-vr', 'VR not restarted for it');
    assert.equal(s.flash, 'Partial passthrough: not with 360° video, it fills the view');
    await page.evaluate(() => window.__xrvp.onButton('fullpassthrough', true));
    await page.waitForFunction(() => window.__sessions.length === 2 && window.__xrvp.vrActive(), { timeout: 20000 });
    await settle(100);
    assert.equal((await peek(page)).pass, 'full');
    await page.evaluate(() => window.__xrvp.onButton('fullpassthrough', true));
    await settle(100);
    assert.equal((await peek(page)).pass, 'none');
    await page.close();
  },
);

test(
  'PASSTHROUGH: partial shows your room around a 2D and a 180° video, full hides the video; changing to 360° ends partial',
  { skip },
  async () => {
    for (const mode of ['flat', '180sbs']) {
      const page = await startVR({ mode }); // see-through already
      await press(page, 'pass:partial');
      await settle(100);
      assert.equal((await peek(page)).pass, 'partial', mode);
      if (mode === '180sbs') {
        await press(page, 'fmt:360mono');
        await settle(200);
        assert.equal((await peek(page)).pass, 'none', '360° fills the view');
      }
      await page.close();
    }
  },
);

test(
  'PASSTHROUGH: every video starts with none: the next one on the page too, but not the same one after an ad',
  { skip },
  async () => {
    const page = await startVR();
    await press(page, 'pass:partial');
    const loaded = () => page.evaluate(() => document.querySelector('video').dispatchEvent(new Event('loadeddata')));
    await loaded();
    await settle(100);
    assert.equal((await peek(page)).pass, 'partial', 'the same video: as you chose');
    await page.evaluate(() => history.pushState(null, '', location.pathname + '?v=next'));
    await loaded();
    await settle(100);
    assert.equal((await peek(page)).pass, 'none', 'the next video');
    await page.close();
  },
);

test(
  'PASSTHROUGH: the first press fades to black, then restarts VR; it still restarts when no frames come',
  { skip },
  async () => {
    const page = await startVR({ room: false });
    await page.evaluate(() => {
      window.__blacks = [];
      const gl = WebGL2RenderingContext.prototype,
        real = gl.uniform4fv;
      gl.uniform4fv = function (l, c) {
        if (c.length === 4 && !c[0] && !c[1] && !c[2] && c[3] > 0) window.__blacks.push(c[3]);
        return real.call(this, l, c);
      };
      window.__xrvp.vrActive().press('pass:partial');
    });
    await page.waitForFunction(() => window.__sessions.length === 2 && window.__xrvp.vrActive(), { timeout: 20000 });
    const blacks = await page.evaluate(() => window.__blacks);
    assert.ok(blacks.length > 1 && blacks.at(-1) === 1, 'gets darker, to all black: ' + blacks);
    assert.deepEqual(
      blacks,
      [...blacks].sort((a, b) => a - b),
    );
    await page.waitForFunction(() => window.__xrvp.vrActive().peek().pass === 'partial', { timeout: 20000 });
    await page.close();
    const stuck = await startVR({ room: false });
    await stuck.evaluate(() => {
      window.__session.requestAnimationFrame = () => 0;
      window.__xrvp.vrActive().press('pass:full');
    });
    await stuck.waitForFunction(() => window.__sessions.length === 2, { timeout: 5000 });
    await stuck.close();
  },
);

for (const castHere of [true, false])
  test(
    `ROOM COLOUR: passthrough switches with no VR restart when SteamVR shows your room for green, in the ${castHere ? 'Computer' : 'Framecast'} Browser`,
    { skip },
    async () => {
      const page = await browser.newPage();
      await page.evaluateOnNewDocument(fakeXR);
      await page.evaluateOnNewDocument(castHere => {
        window.__xrvpCastHere = castHere;
        window.__answers = { roomcolour: true };
        Object.defineProperty(navigator, 'userActivation', { configurable: true, value: { isActive: false } });
        const gl = WebGL2RenderingContext.prototype,
          real = gl.clearColor;
        gl.clearColor = function (...c) {
          window.__background = c.join();
          return real.apply(this, c);
        };
      }, castHere);
      await page.evaluateOnNewDocument(pageScript);
      await page.goto(base + '/watch');
      await page.waitForFunction(() => document.querySelector('video').readyState >= 2);
      await page.evaluate(() => void window.__xrvp.enterVR(document.querySelector('video'), 'flat'));
      await page.waitForFunction(() => window.__logs.some(l => /VR steady after/.test(l)), { timeout: 30000 });
      const wants = async () => (await calls(page, 'roomcolour')).map(c => c[1].want);
      const next = async pass => {
        await page.evaluate(() => window.__xrvp.onButton('fullpassthrough', true));
        await page.waitForFunction(p => window.__xrvp.vrActive().peek().pass === p, { timeout: 20000 }, pass);
        await settle(100);
        return page.evaluate(() => window.__background);
      };
      await settle(100);
      assert.equal(await page.evaluate(() => window.__background), '0,0,0,1', 'black around the video at first');
      assert.deepEqual(await wants(), [], 'nothing touches the picture until passthrough is chosen');
      // Pressed twice before the room is there: one press. The video stays as it is meanwhile.
      await page.evaluate(() => {
        window.__xrvp.onButton('fullpassthrough', true);
        window.__xrvp.onButton('fullpassthrough', true);
      });
      assert.equal(await page.evaluate(() => window.__background), '0,0,0,1', 'not before the camera is on');
      await page.waitForFunction(() => window.__xrvp.vrActive().peek().pass === 'partial', { timeout: 20000 });
      await settle(100);
      assert.equal(await page.evaluate(() => window.__background), '0,1,0,1');
      assert.equal(await next('full'), '0,1,0,1');
      assert.deepEqual(await wants(), ['room'], 'asked once');
      assert.equal(await next('none'), '0,0,0,1');
      assert.equal(await page.evaluate(() => window.__sessions.join()), 'immersive-vr', 'VR never restarted');
      assert.deepEqual(await wants(), ['room', 'off'], 'put back at None');
      const { chrome } = (await calls(page, 'roomcolour'))[0][1];
      assert.ok(chrome > 100, "Chrome's version: " + chrome);
      // SteamVR doesn't confirm it: the way it was before, a restart (a click is needed for that in your Chrome).
      await page.evaluate(() => {
        window.__answers.roomcolour = false;
        Object.defineProperty(navigator, 'userActivation', { configurable: true, value: { isActive: true } });
        window.__xrvp.vrActive().press('pass:full');
      });
      await page.waitForFunction(() => window.__sessions.join() === 'immersive-vr,immersive-ar', { timeout: 20000 });
      await page.close();
    },
  );

test('Cast here, before VR: the app closed or an old extension stops VR, saying what to do', { skip }, async () => {
  const page = await browser.newPage();
  await page.evaluateOnNewDocument(fakeXR);
  await page.evaluateOnNewDocument(() => {
    window.__xrvpCastHere = true;
  });
  await page.evaluateOnNewDocument(pageScript);
  await page.goto(base + '/watch');
  await page.waitForFunction(() => document.querySelector('video').readyState >= 2);
  const tryVR = answer =>
    page.evaluate(async a => {
      window.__answers = { ready: a };
      window.__sessions.length = 0;
      try {
        await window.__xrvp.enterVR(document.querySelector('video'), 'flat');
        return 'started';
      } catch (e) {
        return e.message;
      }
    }, answer);
  assert.equal(await tryVR('noapp'), 'Open Framecast first, then press Cast in VR.');
  assert.match(await tryVR('oldextension'), /^Framecast was updated: open chrome:\/\/extensions, press ↻ on Framecast/);
  assert.equal(await tryVR(null), 'Reload this page, then press Cast in VR.');
  assert.equal(await page.evaluate(() => window.__sessions.length), 0, 'VR never started');
  await page.close();
});

test(
  'VR ended by SteamVR (not by you or Framecast): the app is asked to start it again, up to 3 times a minute; ended by Framecast: not',
  { skip },
  async () => {
    const page = await startVR();
    await page.evaluate(() => window.__session.dispatchEvent(new Event('end'))); // SteamVR ends it (its passthrough on ⧉)
    await settle(100);
    assert.equal((await calls(page, 'vrrestart')).length, 1, 'start again');
    assert.ok(await page.evaluate(() => window.__logs.some(l => /VR ended without you leaving/.test(l))), 'logged');
    await page.close();
    const page2 = await startVR();
    await page2.evaluate(() => window.__session.end()); // Framecast ends it (Leave, an error...)
    await settle(100);
    assert.equal((await calls(page2, 'vrrestart')).length, 0);
    await page2.close();
  },
);

test(
  "SteamVR takes the view right after VR starts: VR ends, says to restart SteamVR, logs that VR didn't load",
  { skip },
  async () => {
    const page = await startVR({ room: false });
    await page.evaluate(() => {
      window.__reports = [];
      window.__xrvpError = (where, e) => window.__reports.push([where, e.message]); // the error log
      const app = window.__xrvpApp;
      window.__xrvpApp = async (a, arg) =>
        a === 'vrcheck' ? 'Chrome lost the VR view right after starting' : app(a, arg);
      window.__session.visibilityState = 'hidden'; // SteamVR covers the player...
      window.__session.dispatchEvent(new Event('visibilitychange')); // ...and 3 s later its log is read
    });
    const err = await page.evaluate(() => window.__vrDone.then(e => e && e.message));
    assert.match(err, /Restart SteamVR/);
    assert.deepEqual(await page.evaluate(() => window.__reports), [["VR didn't load", err]]);
    await page.close();
  },
);
