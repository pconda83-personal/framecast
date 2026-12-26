// The VR player with a pretend headset, on a real playing video in a hidden Chrome. Not a test itself.
//
// The pretend headset (fakeXR below) gives the player what a headset would: a session that draws a
// frame every 11 ms (90 Hz), a head position, and passthrough. The player code runs unchanged.
const fs = require('fs');
const path = require('path');
const { skip, startChrome } = require('./chrome');
const pageScript = require('../../page')();

const VIDEO = fs.readFileSync(path.join(__dirname, '..', 'fixtures', 'flat-62s.webm'));
const chrome = startChrome(
  (req, res) => {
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
  },
  ['--autoplay-policy=no-user-gesture-required'],
);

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
    // window.__handAt: [x, y, z], somewhere else for it, still pointing straight ahead.
    getPose: space => {
      if (!space || !space.hand) return null;
      const [x, y, z] = window.__handAt || [0.2, 1.3, -0.4];
      return {
        transform: { ...hand, position: { x, y, z }, matrix: Float32Array.of(...hand.matrix.slice(0, 12), x, y, z, 1) },
      };
    },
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
  answers = null, // what the pretend app says from the start: { settings: { ... } }
} = {}) {
  const page = waitOnTimer(await chrome.browser.newPage());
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
  if (answers) await page.evaluateOnNewDocument(a => (window.__answers = a), answers);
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
  await page.goto(chrome.base + '/watch');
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

module.exports = { chrome, skip, VIDEO, pageScript, fakeXR, waitOnTimer, startVR, press, peek, seekTo, calls, settle };
