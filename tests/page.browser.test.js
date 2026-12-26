// The page script and home page in a real (hidden) Chrome: format guessing, the VR menu, the video
// drawing, the Cast in VR panel, and the "Open this link?" card. Skipped if Chrome isn't installed.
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
// On GitHub's checks a missing Chrome is a failure, not a quiet skip.
if (skip && process.env.CI) throw new Error('Browser tests: ' + skip);

let browser, server, base;
// Little pages served from this PC; the app folder too, for start.html.
const PAGES = {
  '/blank': '<title>Test</title><body></body>',
  // Like YouTube: a player, and a recommended video whose title says VR (not a VR button).
  '/vrlink':
    '<body><div style="position:relative;width:640px;height:360px"><video style="width:640px;height:360px"></video></div>' +
    '<a href="/watch?v=2" title="Alps 8K VR180" style="display:block;width:168px;height:94px">Alps 8K VR180</a></body>',
  // A player whose VR button is in its control bar, just below the picture.
  '/vrbar':
    '<body><div class="video-player" style="width:640px"><video style="display:block;width:640px;height:360px"></video>' +
    '<div style="height:40px"><button aria-label="Enter VR" style="width:40px;height:30px">VR</button></div></div></body>',
  // DeoVR: no video until you press its own button, which says "Play in VR" only in its text
  '/vrtext':
    '<title>A film</title><body><div class="_playInVrWrapper_gk64r" style="display:inline-block;width:128px;height:48px">Play in VR</div></body>',
  // A player with its own VR button on the video.
  '/vrbutton':
    '<body><div style="position:relative;width:640px;height:360px"><video style="width:640px;height:360px"></video>' +
    '<button aria-label="Enter VR" style="position:absolute;right:8px;bottom:8px;width:40px;height:30px">VR</button></div></body>',
  // Like YouTube during an ad: its Skip button, hidden until the countdown ends. Only a real click
  // skips the ad (the button goes away); a click from page code is ignored.
  '/ytad':
    '<body><div class="html5-video-player"><video></video>' +
    '<button class="ytp-skip-ad-button" style="display:none" onclick="window.skipped = event.isTrusted ? &quot;real&quot; : &quot;from code&quot;; if (event.isTrusted) this.style.display = &quot;none&quot;">Skip</button></div></body>',
  // Like YouTube with subtitles: its caption lines and CC button (pressing it flips aria-pressed).
  '/subs':
    '<body><div id="movie_player"><video></video>' +
    '<div class="ytp-caption-window-container"><div class="caption-visual-line"><span>Hello there</span></div>' +
    '<div class="caption-visual-line"><span> General Kenobi </span></div></div>' +
    '<button class="ytp-subtitles-button" aria-pressed="false" onclick="this.setAttribute(&quot;aria-pressed&quot;, this.getAttribute(&quot;aria-pressed&quot;) === &quot;true&quot; ? &quot;false&quot; : &quot;true&quot;)">CC</button></div></body>',
  '/novideo': '<title>Hello</title><body><p>Nothing to watch here.</p></body>',
  '/embed':
    '<title>Blog</title><body><iframe src="https://player.invalid/embed/1" width="640" height="360" allow="autoplay; fullscreen"></iframe></body>',
  '/robot': '<title>Just a moment...</title><body>Checking your browser</body>',
  '/robot-es': '<title>Un momento</title><body>Verificando que eres humano. Marca: No soy un robot</body>',
  // A real check box on screen; and an ordinary page with Google's invisible reCAPTCHA frame and one
  // in a comment form far below (DeoVR, AirPano), which is no robot check.
  '/robot-box':
    '<title>Hold on</title><body><iframe src="/recaptcha/api2/anchor" width="304" height="78"></iframe></body>',
  '/quiet-captcha':
    '<title>A film</title><body><p>Watch the film.</p><iframe src="/recaptcha/api2/aframe" width="0" height="0" style="display:none"></iframe>' +
    '<div style="height:3000px"></div><div class="g-recaptcha" style="width:304px;height:78px"></div></body>',
  '/login': '<title>Mi cuenta</title><body><form><input name="u"><input type="password" name="p"></form></body>',
  '/video':
    '<title>A video</title><body><video src="/clip.webm" muted autoplay loop playsinline width="1280" height="720"></video></body>',
  // A site that adds its video only when you press its play button
  '/clicktoplay':
    '<title>A film</title><body><button aria-label="Play" id="p">▶</button><script>p.onclick = () => { const v = document.createElement(`video`); ' +
    'Object.assign(v, { src: `/clip.webm`, muted: true, loop: true, width: 1280, height: 720 }); p.replaceWith(v); };</script></body>',
  // A player like astalavr's: its video never goes on the page; the site draws it on a canvas itself.
  '/canvasplayer':
    '<title>A VR film</title><body><canvas id="c" width="1280" height="720"></canvas><button aria-label="Play" id="p">▶</button>' +
    '<script>const v = document.createElement(`video`); Object.assign(v, { src: `/clip.webm`, muted: true, loop: true }); const g = c.getContext(`2d`);' +
    'p.onclick = () => { v.play(); (function draw() { g.drawImage(v, 0, 0, 1280, 720); requestAnimationFrame(draw); })(); };</script></body>',
  '/twovideos':
    '<title>A film</title><body><div id="movie_player"><video id="main" src="/clip.webm" autoplay muted playsinline width="1280" height="720"></video></div>' +
    '<video id="ghost" src="/clip.webm" autoplay muted playsinline style="width:0;height:0"></video></body>',
  '/preview':
    '<title>Previews</title><body><video src="/clip.webm" muted autoplay loop playsinline width="300" height="250"></video></body>',
};
test.before(async () => {
  if (skip) return;
  server = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    // /strict: a page that, like YouTube, lets scripts write HTML only through a named policy (Trusted Types).
    if (u.pathname === '/strict') {
      res.writeHead(200, {
        'Content-Type': 'text/html',
        'Content-Security-Policy': "require-trusted-types-for 'script'",
      });
      return res.end(PAGES['/video']);
    }
    if (PAGES[u.pathname]) {
      res.writeHead(200, { 'Content-Type': 'text/html' });
      return res.end(PAGES[u.pathname]);
    }
    if (u.pathname === '/clip.webm') {
      res.writeHead(200, { 'Content-Type': 'video/webm' });
      return res.end(fs.readFileSync(path.join(__dirname, 'fixtures', 'flat-62s.webm')));
    }
    const file = path.join(__dirname, '..', 'app', path.basename(u.pathname));
    if (u.pathname.startsWith('/app/') && fs.existsSync(file)) {
      res.writeHead(200, { 'Content-Type': file.endsWith('.js') ? 'text/javascript' : 'text/html' });
      return res.end(fs.readFileSync(file));
    }
    res.writeHead(404);
    res.end();
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  base = 'http://127.0.0.1:' + server.address().port;
  browser = await puppeteer.launch({
    executablePath: exe,
    headless: true,
    args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-first-run'],
  });
});
test.after(async () => {
  if (browser) await browser.close();
  if (server) server.close();
});

// A page with the page script added, like the app does. panel: show the Cast in VR panel.
async function open(pathName, { panel = false } = {}) {
  const page = await browser.newPage();
  page.on('pageerror', e => {
    throw e;
  });
  if (!panel)
    await page.evaluateOnNewDocument(() => {
      window.__xrvpNoPanel = true;
    });
  await page.evaluateOnNewDocument(pageScript);
  await page.goto(base + pathName);
  return page;
}

test('format guess from the title, address and shape', { skip }, async () => {
  const page = await open('/blank');
  const got = await page.evaluate(() => {
    localStorage.clear();
    const { guessMode } = window.__xrvp;
    const v = (title, w, h, src = '') => ({ dataset: { title }, currentSrc: src, videoWidth: w, videoHeight: h });
    return {
      plain: guessMode(v('Holiday clip', 1920, 1080)),
      vr180: guessMode(v('Beach VR180', 5760, 2880)),
      sbs: guessMode(v('Movie SBS', 3840, 1080)),
      tb: guessMode(v('Concert', 3840, 3840, 'https://a.com/show_TB.mp4')),
      t360: guessMode(v('City 360 tour', 3840, 1920)),
      vrShape: guessMode(v('Oculus demo', 5400, 2700)),
      res360p: guessMode(v('Low quality', 640, 360, 'https://a.com/v_360p.mp4')),
    };
  });
  assert.deepEqual(got, {
    plain: 'flat',
    vr180: '180sbs',
    sbs: 'sbs3d',
    tb: '360tb',
    t360: '360mono',
    vrShape: '180sbs',
    res360p: 'flat',
  });
  await page.close();
});

test('format guess from the picture: two matching halves mean 3D', { skip }, async () => {
  const page = await open('/blank');
  const got = await page.evaluate(async () => {
    localStorage.clear();
    // The format code looks at most once every 1.5 s, counted from page load.
    await new Promise(r => setTimeout(r, Math.max(0, 1600 - performance.now())));
    const { lookAtFrame, sampleLooks, pictureLayout, guessMode, formatOrder } = window.__xrvp;
    // A frame of random blocks; for 3D, the same blocks in both halves.
    function frame(w, h, layout) {
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      const g = c.getContext('2d');
      const eyeW = layout === 'sbs' ? w / 2 : w,
        eyeH = layout === 'tb' ? h / 2 : h,
        n = 12;
      let seed = 7;
      const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
      for (let y = 0; y < n; y++)
        for (let x = 0; x < n; x++) {
          const shade = Math.floor(rnd() * 255);
          g.fillStyle = `rgb(${shade},${shade},${shade})`;
          g.fillRect((x * eyeW) / n, (y * eyeH) / n, eyeW / n + 1, eyeH / n + 1);
        }
      if (layout === 'sbs') g.drawImage(c, 0, 0, eyeW, h, eyeW, 0, eyeW, h);
      if (layout === 'tb') g.drawImage(c, 0, 0, w, eyeH, 0, eyeH, w, eyeH);
      // Looks enough like a playing video for the format code.
      Object.assign(c, { videoWidth: w, videoHeight: h, readyState: 4, seeking: false, currentTime: 1 });
      return c;
    }
    const out = {};
    for (const [name, w, h, layout] of [
      ['sbs180', 1920, 960, 'sbs'],
      ['sbsMovie', 1920, 1080, 'sbs'],
      ['tbSquare', 1024, 1024, 'tb'],
      ['flat', 1280, 720, null],
    ]) {
      const c = frame(w, h, layout);
      const a = lookAtFrame(c);
      sampleLooks(c);
      out[name] = { sbs: a.sbs > 0.8, tb: a.tb > 0.8, layout: pictureLayout(c).layout, mode: guessMode(c) };
      if (name === 'sbs180') out.order = formatOrder(c, 'flat');
    }
    return out;
  });
  assert.deepEqual(got.sbs180, { sbs: true, tb: false, layout: 'sbs', mode: '180sbs' });
  assert.deepEqual(got.sbsMovie, { sbs: true, tb: false, layout: 'sbs', mode: 'sbs3d' });
  assert.equal(got.tbSquare.layout, 'tb');
  assert.equal(got.tbSquare.mode, '360tb');
  assert.deepEqual(got.flat, { sbs: false, tb: false, layout: 'mono', mode: 'flat' });
  // The Format button: current first, then the guess, then the other side-by-side formats.
  assert.deepEqual(got.order.slice(0, 4), ['flat', '180sbs', 'sbs3d', '360sbs']);
  await page.close();
});

test(
  'format from the picture: halves that only look alike are not 3D, and 3D with depth still is',
  { skip },
  async () => {
    const page = await open('/blank');
    const got = await page.evaluate(() => {
      const { lookAtFrame, guessMode } = window.__xrvp;
      const canvas = (w, h, paint) => {
        const c = Object.assign(document.createElement('canvas'), {
          width: w,
          height: h,
          videoWidth: w,
          videoHeight: h,
        });
        paint(c.getContext('2d'), c);
        return c;
      };
      // One eye's picture, as YouTube sends for many VR180 videos: bright water above, dark below, the same on both sides.
      const seabed = canvas(1280, 720, g => {
        const light = g.createLinearGradient(0, 0, 0, 720);
        light.addColorStop(0, '#fff');
        light.addColorStop(0.4, '#2a8');
        light.addColorStop(1, '#010');
        g.fillStyle = light;
        g.fillRect(0, 0, 1280, 720);
        g.fillStyle = '#021';
        g.fillRect(780, 200, 120, 50); // a seal
        g.fillRect(200, 520, 200, 40); // a rock
      });
      // Two eyes: near things (low in the picture) sit further apart than far ones.
      const deep = canvas(1920, 960, g => {
        let seed = 7;
        const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
        for (let i = 0; i < 260; i++) {
          const [x, y, s] = [random() * 900, random() * 900, 25 + random() * 60],
            apart = (y / 900) * 30;
          g.fillStyle = `hsl(${random() * 360} 60% ${random() * 90}%)`;
          for (const eye of [0, 1]) {
            g.save();
            g.beginPath();
            g.rect(eye * 960, 0, 960, 960);
            g.clip();
            g.fillRect(eye * 960 + x + eye * apart, y, s, s);
            g.restore();
          }
        }
      });
      const named = (title, w, h) => guessMode({ dataset: { title }, currentSrc: '', videoWidth: w, videoHeight: h });
      localStorage.clear();
      return {
        seabed: lookAtFrame(seabed).sbs < 0.6,
        deep: lookAtFrame(deep).sbs > 0.8,
        console360: named('Xbox 360 review', 1920, 1080),
        tour: named('City 360 tour', 3840, 1920),
      };
    });
    assert.deepEqual(got, { seabed: true, deep: true, console360: 'flat', tour: '360mono' });
    await page.close();
  },
);

test('Cast in VR says Loading, and can not be pressed, until the video and VR are ready', { skip }, async () => {
  const page = await browser.newPage();
  await page.evaluateOnNewDocument(() => {
    window.__xrvpCastHere = true;
    const vrReady = new Promise(r => (window.__vrReady = () => r(true)));
    window.__xrvpApp = async () => null;
    Object.defineProperty(navigator, 'xr', {
      value: { isSessionSupported: () => vrReady }, // slow, as in the headset
    });
  });
  await page.evaluateOnNewDocument(pageScript);
  await page.goto(base + '/video');
  const cdp = await page.createCDPSession(); // evaluate counts as a click, which would start VR
  const ask = async expression =>
    (await cdp.send('Runtime.evaluate', { expression, userGesture: false, returnByValue: true })).result.value;
  const panel = `document.querySelector('[data-xrvp]').shadowRoot`;
  for (let i = 0; i < 80 && !(await ask(`!!document.querySelector('[data-xrvp]')`)); i++)
    await new Promise(r => setTimeout(r, 100));
  await ask('void window.__xrvp.show()');
  await new Promise(r => setTimeout(r, 1500)); // the panel has looked at the page again meanwhile
  assert.equal(await ask(`${panel}.querySelector('.go').textContent`), 'Loading the video…');
  assert.equal(await ask(`${panel}.querySelector('.go').disabled`), true);
  await ask('window.__vrReady()');
  for (
    let i = 0;
    i < 40 && !(await ask(`/Ready! Click the video/.test(${panel}.querySelector('.msg').textContent)`));
    i++
  ) {
    await ask('window.__vrReady()');
    await new Promise(r => setTimeout(r, 100));
  }
  assert.match(await ask(`${panel}.querySelector('.msg').textContent`), /Ready! Click the video/);
  assert.equal(await ask(`${panel}.querySelector('.go').textContent`), '▶ Cast in VR');
  assert.equal(await ask(`${panel}.querySelector('.go').disabled`), false);
  await page.close();
});

test('ADULT: a YouTube video with an age limit is reported to the app once, others are not', { skip }, async () => {
  const page = await browser.newPage();
  await page.evaluateOnNewDocument(pageScript);
  await page.goto(base + '/blank');
  const told = await page.evaluate(async () => {
    const said = [];
    window.__xrvpApp = async (action, arg) => {
      if (action === 'detected') said.push([arg.url, arg.video]);
      return null;
    };
    const player = Object.assign(document.createElement('div'), { id: 'movie_player' });
    document.body.append(player);
    for (const [id, safe] of [
      ['aaaaaaaaaaa', true],
      ['bbbbbbbbbbb', false],
    ]) {
      player.getPlayerResponse = () => ({
        videoDetails: { videoId: id },
        microformat: { playerMicroformatRenderer: { isFamilySafe: safe } },
      });
      await new Promise(r => setTimeout(r, 2300));
    }
    return said;
  });
  assert.deepEqual(told, [['https://www.youtube.com/watch?v=bbbbbbbbbbb', true]]);
  await page.close();
});

test('a YouTube ad is flat, and nothing seen or picked during it counts for the video after it', { skip }, async () => {
  const page = await open('/blank');
  const got = await page.evaluate(async () => {
    localStorage.clear();
    await new Promise(r => setTimeout(r, Math.max(0, 1600 - performance.now()))); // it looks once every 1.5 s
    const { guessMode, sampleLooks, pictureLayout } = window.__xrvp;
    const player = Object.assign(document.createElement('div'), { id: 'movie_player', className: 'ad-showing' });
    player.getPlayerResponse = () => ({ streamingData: { adaptiveFormats: [{ projectionType: 'EQUIRECTANGULAR' }] } });
    document.body.append(player);
    const v = Object.assign(document.createElement('canvas'), {
      width: 640,
      height: 360,
      videoWidth: 640,
      videoHeight: 360,
    });
    Object.assign(v, { readyState: 4, seeking: false, currentTime: 1 });
    const g = v.getContext('2d');
    for (let i = 0; i < 40; i++) {
      g.fillStyle = `hsl(0 0% ${(i * 37) % 100}%)`;
      g.fillRect((i * 97) % 640, (i * 53) % 360, 90, 60);
    }
    sampleLooks(v);
    const ad = { format: guessMode(v), seen: pictureLayout(v).layout };
    player.className = '';
    return { ad, video: { format: guessMode(v), seen: pictureLayout(v).layout } };
  });
  assert.deepEqual(got, { ad: { format: 'flat', seen: 'mono' }, video: { format: '360mono', seen: null } });
  await page.close();
});

test("YouTube's 3D 360° video: each eye gets its own half, the right way round", { skip }, async () => {
  const page = await open('/blank');
  const got = await page.evaluate(() => {
    const { createRenderer, MODES } = window.__xrvp;
    const gl = Object.assign(document.createElement('canvas'), { width: 100, height: 100 }).getContext('webgl2', {
      preserveDrawingBuffer: true,
    });
    if (!gl) return null;
    // As YouTube sends it (seen 2026-12-25). Each half: left, front, right up the first column, lying on their left
    // side; down, back, up in the second. Front: its sky half (to the left) and its ground half differ, and so do the eyes.
    const picture = Object.assign(document.createElement('canvas'), { width: 400, height: 300 }),
      g = picture.getContext('2d');
    g.fillStyle = '#000';
    g.fillRect(0, 0, 400, 300);
    for (const [eye, sky, ground] of [
      [0, '#f00', '#0f0'],
      [1, '#00f', '#ff0'],
    ]) {
      g.fillStyle = sky;
      g.fillRect(eye * 200, 100, 50, 100);
      g.fillStyle = ground;
      g.fillRect(eye * 200 + 50, 100, 50, 100);
    }
    const r = createRenderer(gl);
    r.upload(r.videoTex, picture);
    const ahead = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, -1, -1, 0, 0, -0.2, 0]); // looking ahead, 90° wide
    const at = (eye, y) => {
      gl.viewport(0, 0, 100, 100);
      r.begin();
      const view = { zoom: 1, depth: 0, cube: true };
      r.drawVideo(
        ahead,
        eye,
        MODES.find(m => m.id === '360sbs'),
        400,
        300,
        { y: 0, dist: 1, width: 1 },
        [0, 0, 0],
        view,
      );
      r.end();
      const px = new Uint8Array(4);
      gl.readPixels(50, y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
      return [...px.slice(0, 3)].map(c => (c > 128 ? 1 : 0)).join('');
    };
    return { left: [at(0, 70), at(0, 30)], right: [at(1, 70), at(1, 30)] }; // above the middle, below it
  });
  if (got) assert.deepEqual(got, { left: ['100', '010'], right: ['001', '110'] });
  await page.close();
});

test('pointing at the VR menu finds the right button', { skip }, async () => {
  const page = await open('/blank');
  const got = await page.evaluate(() => {
    const { menuTarget, sheetTarget, SHEETS, MENU_W, MENU_H, hitPanel, beamMatrix } = window.__xrvp;
    const on = (x, y, W = MENU_W, H = MENU_H) => ({ u: x / W, v: 1 - y / H }); // a point on a panel, in its pixels
    const sheet = (kind, x, y) => sheetTarget(kind, on(x, y, SHEETS[kind].w, SHEETS[kind].h)).id;
    // The bottom row, left to right, through its middle (y 270)
    const row = [100, 710, 850, 990, 1300, 1604].map(x => menuTarget(on(x, 270)).id);
    const icons = [MENU_W - 186, MENU_W - 94].map(x => menuTarget(on(x, 70)).id);
    const more = [
      [80, 140],
      [440, 140],
      [600, 140],
      [600, 260],
      [1200, 140],
      [1060, 260],
      [200, 540],
      [700, 540],
    ].map(([x, y]) => sheet('more', x, y));
    const leave = [
      [200, 200],
      [600, 200],
      [400, 360],
    ].map(([x, y]) => sheet('leave', x, y));
    const picks = [
      [100, 150],
      [1100, 260],
    ].map(([x, y]) => sheet('formats', x, y));
    const bar = menuTarget(on(MENU_W / 2, 156));
    const edge = menuTarget(on(MENU_W / 2, MENU_H - 10)).id;
    // A panel 2 m ahead, 2 m wide and 1 m tall, facing you.
    const p = { c: [0, 0, -2], r: [1, 0, 0], u: [0, 1, 0], n: [0, 0, 1], w: 2, h: 1 };
    const tag = labels => SHEETS.more.items.find(b => b.id === 'labels').icon({ labels }); // Labels on controllers: its icon
    return {
      row,
      icons,
      more,
      leave,
      picks,
      bar,
      edge,
      tags: [tag(true), tag(false)],
      ahead: hitPanel(p, [0, 0, 0], [0, 0, -1]),
      upRight: hitPanel(p, [0.5, 0.25, 0], [0, 0, -1]),
      away: hitPanel(p, [0, 0, 0], [0, 0, 1]),
      beside: hitPanel(p, [3, 0, 0], [0, 0, -1]),
      // A pointer beam from a controller at 1 m up, pointing ahead 2 m: where its two ends land
      beam: (m => [
        [m[4] * -0.5 + m[12], m[5] * -0.5 + m[13], m[6] * -0.5 + m[14]],
        [m[4] * 0.5 + m[12], m[5] * 0.5 + m[13], m[6] * 0.5 + m[14]],
      ])(beamMatrix({ o: [0, 1, 0], d: [0, 0, -1], len: 2 }, [0, 1.6, 0.3])),
    };
  });
  assert.deepEqual(got.row, ['mode', 'back', 'play', 'fwd', 'more', 'leave']);
  assert.deepEqual(got.icons, ['like', 'fav']);
  assert.deepEqual(got.more, ['small', 'big', 'pass:none', 'pass:full', 'formats', 'slower', 'labels', 'adult18']); // More (Screen: under Passthrough): the settings (beside Labels: Private video)
  assert.deepEqual(got.tags, ['labels', 'labelsoff'], 'Labels on controllers: a tag, struck through when off');
  assert.deepEqual(got.leave, ['apphome', 'chrome', 'stay']); // ✕: where to go
  assert.deepEqual(got.picks, ['fmt:flat', 'fmt:360sbs']); // holding Format: every format
  assert.equal(got.bar.id, 'bar');
  assert.ok(Math.abs(got.bar.frac - 0.5) < 0.01);
  assert.equal(got.edge, 'panel');
  assert.deepEqual(got.ahead, { u: 0.5, v: 0.5, t: 2 });
  assert.deepEqual(got.upRight, { u: 0.75, v: 0.75, t: 2 });
  assert.equal(got.away, null);
  assert.equal(got.beside, null);
  assert.deepEqual(
    got.beam.map(e => e.map(n => Math.round(n * 1000) / 1000 + 0)),
    [
      [0, 1, 0],
      [0, 1, -2],
    ],
    'the beam starts at the controller and ends where it points',
  );
  await page.close();
});

test('the video is drawn the right way up, and Rotate turns it', { skip }, async () => {
  const page = await open('/blank');
  const got = await page.evaluate(() => {
    const { createRenderer, MODES } = window.__xrvp;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 400;
    const gl = canvas.getContext('webgl2', { preserveDrawingBuffer: true });
    if (!gl) return { noWebGL: true };
    const r = createRenderer(gl);
    // A test picture: red on one side, blue on the other.
    const pic = split => {
      const c = document.createElement('canvas');
      c.width = c.height = 64;
      const g = c.getContext('2d');
      g.fillStyle = 'blue';
      g.fillRect(0, 0, 64, 64);
      g.fillStyle = 'red';
      if (split === 'top') g.fillRect(0, 0, 64, 32);
      else g.fillRect(0, 0, 32, 64);
      return c;
    };
    const I = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
    const flat = MODES.find(m => m.id === 'flat');
    // Colour near the top middle of the drawn picture (readPixels counts rows from the bottom).
    const topColour = (split, rot) => {
      r.upload(r.videoTex, pic(split));
      gl.viewport(0, 0, 400, 400);
      gl.clearColor(0, 0, 0, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
      r.begin();
      r.drawVideo(I, 0, flat, 64, 64, { y: 0, dist: 0.5, width: 1 }, [0, 0, 0], { zoom: 1, depth: 0, rot });
      r.end();
      const px = new Uint8Array(4);
      gl.readPixels(200, 260, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
      return px[0] > 128 && px[2] < 128 ? 'red' : px[2] > 128 && px[0] < 128 ? 'blue' : `other ${[...px]}`;
    };
    return {
      upright: topColour('top', 0),
      upsideDown: topColour('top', 2),
      quarter: topColour('left', 1),
      back: topColour('left', 3),
    };
  });
  if (got.noWebGL) return; // no WebGL2 on this machine
  assert.deepEqual(got, { upright: 'red', upsideDown: 'blue', quarter: 'red', back: 'blue' });
  await page.close();
});

// The panel lives in a shadow root; its main button says what it will do.
const panelButton = page =>
  page.evaluate(() => {
    const root = document.querySelector('[data-xrvp]')?.shadowRoot;
    return root
      ? {
          go: root.querySelector('.go:not(.inchrome)').textContent,
          inChrome: root.querySelector('.inchrome').style.display !== 'none',
        }
      : null;
  });
const waitPanel = (page, check) => page.waitForFunction(check, { timeout: 20000 }).catch(() => {});
// The error steps on the panel (page/steps.js): the next fix and its "where" line, or null when none show.
const stepsShown = page =>
  page.evaluate(() => {
    const box = document.querySelector('[data-xrvp]')?.shadowRoot?.querySelector('.steps');
    return box && box.style.display !== 'none'
      ? {
          next: box.querySelector('.sp-next').textContent,
          where: box.querySelector('.sp-where').textContent,
          tried: box.querySelector('.sp-tried').innerText,
          other: [...box.querySelectorAll('[data-fix]')].map(b => b.dataset.fix),
        }
      : null;
  });
// Problems are shown after a short wait (a robot check: 5 s, as many pass by themselves).
const waitSteps = page =>
  page
    .waitForFunction(
      () => document.querySelector('[data-xrvp]')?.shadowRoot?.querySelector('.steps')?.style.display === '',
      { timeout: 20000 },
    )
    .catch(() => {});

test(
  'Cast in VR when the window lost SteamVR: the app restarts it, or (just restarted) says to reopen Framecast',
  { skip },
  async () => {
    for (const [answer, words] of [
      ['restarting', /Restarting it, then back to this video/],
      ['recent', /Close Framecast and open it again/],
    ]) {
      const page = await browser.newPage();
      page.on('pageerror', e => {
        throw e;
      });
      await page.evaluateOnNewDocument(answer => {
        window.__reports = [];
        window.__asked = [];
        window.__xrvpApp = async (action, arg) => {
          window.__asked.push([action, arg]);
          return action === 'restartwindow' ? answer : 'ok';
        };
        window.__xrvpError = (where, e) => window.__reports.push([where, e.name]); // the error log
        // Chrome's answer after SteamVR cut it off.
        Object.defineProperty(navigator, 'xr', {
          value: {
            isSessionSupported: async () => true,
            requestSession: async () => {
              throw new DOMException('The specified session configuration is not supported.', 'NotSupportedError');
            },
          },
        });
      }, answer);
      await page.evaluateOnNewDocument(pageScript);
      await page.goto(base + '/video');
      await page.waitForFunction(
        () => {
          const g = document.querySelector('[data-xrvp]')?.shadowRoot?.querySelector('.go');
          return g && !g.disabled && /VR/.test(g.textContent);
        },
        { timeout: 20000 },
      );
      await page.evaluate(() => document.querySelector('[data-xrvp]').shadowRoot.querySelector('.go').click());
      await page.waitForFunction(
        () => document.querySelector('[data-xrvp]')?.shadowRoot?.querySelector('.msg')?.dataset.err === '1',
        { timeout: 20000 },
      );
      assert.match(
        await page.evaluate(() => document.querySelector('[data-xrvp]').shadowRoot.querySelector('.msg').textContent),
        words,
      );
      const restart = (await page.evaluate(() => window.__asked)).find(([a]) => a === 'restartwindow');
      assert.equal(restart && restart[1].url, base + '/video', 'the app reopens this page');
      assert.deepEqual(await page.evaluate(() => window.__reports), [["VR didn't load", 'NotSupportedError']]);
      await page.close();
    }
  },
);

test(
  'a page that only allows HTML through a named policy (YouTube, in your own Chrome) still gets the panel',
  { skip },
  async () => {
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.evaluateOnNewDocument(pageScript); // no setBypassCSP: the page's rules stay on, as in Cast here
    await page.goto(base + '/strict');
    await page.waitForFunction(() => document.querySelector('[data-xrvp]')?.shadowRoot?.querySelector('.go'), {
      timeout: 20000,
    });
    assert.deepEqual(errors, []);
    await page.close();
  },
);

test(
  'Cast here, no fresh press (the page just reloaded): the panel shows, SteamVR starts then; one click on the video casts (Go straight to VR: a countdown, then any click)',
  { skip },
  async () => {
    for (const straight of [true, false]) {
      const page = await browser.newPage();
      await page.evaluateOnNewDocument(straight => {
        window.__xrvpCastHere = true;
        window.__vr = 0;
        window.__asked = [];
        // 6 s: longer than Chrome counts the test's own call as a click (5 s)
        window.__xrvpApp = async (action, arg) => {
          if (action === 'ready') return 'ok'; // the extension: app open, up to date
          window.__asked.push(action + (arg === 'early' ? ':early' : ''));
          return action === 'settings' ? { straight, countdown: 6 } : null;
        };
        Object.defineProperty(navigator, 'xr', {
          value: {
            isSessionSupported: async () => true,
            requestSession: async mode => {
              window.__vr += !navigator.userActivation.isActive ? 100 : mode === 'immersive-vr' ? 1 : 0;
              throw new DOMException('stop here', 'NotSupportedError');
            },
          },
        }); // 100: Chrome would refuse (no recent click)
      }, straight);
      await page.evaluateOnNewDocument(pageScript);
      await page.setViewport({ width: 1600, height: 900 }); // room beside the 1280×720 video to click
      await page.goto(base + '/video');
      await page.waitForFunction(() => document.querySelector('[data-xrvp]'), { timeout: 20000 });
      await new Promise(r => setTimeout(r, 1000));
      const shown = () => page.evaluate(() => document.querySelector('[data-xrvp]').style.display !== 'none');
      const panel = q =>
        page.evaluate(q => {
          const el = document.querySelector('[data-xrvp]').shadowRoot.querySelector(q);
          return el.style.display === '' ? el.textContent : null;
        }, q);
      assert.equal(await shown(), false, 'not shown until you press the button');
      // What the extension does, without your press still counting (evaluate counts as a click for 5 s).
      await new Promise(r => setTimeout(r, 5500));
      const cdp = await page.createCDPSession();
      await cdp.send('Runtime.evaluate', { expression: 'void window.__xrvp.show()', userGesture: false });
      assert.equal(await shown(), true);
      assert.ok(
        await page.evaluate(() => window.__asked.includes('startsteamvr:early')),
        'SteamVR is started at once, ready by your click',
      );
      const counted = await page
        .waitForFunction(
          () => document.querySelector('[data-xrvp]').shadowRoot.querySelector('.countdown').style.display === '',
          { timeout: 10000 },
        )
        .then(
          () => true,
          () => false,
        );
      assert.equal(counted, straight, straight ? 'the countdown runs' : 'setting off: no countdown');
      await new Promise(r => setTimeout(r, 6500));
      assert.equal(await page.evaluate(() => window.__vr), 0, 'no click on the page yet: VR is not asked for');
      assert.match(
        await panel('.msg'),
        straight ? /Click anywhere on the page to start VR/ : /Click the video to watch it in VR/,
      );
      await page.mouse.click(1400, 800); // your click on the page, beside the video (the panel is top right)
      await new Promise(r => setTimeout(r, 400));
      assert.equal(
        await page.evaluate(() => window.__vr),
        straight ? 1 : 0,
        straight ? 'any click starts VR' : 'a click beside the video stays yours',
      );
      if (!straight) {
        await page.mouse.click(200, 100); // your click on the video
        await new Promise(r => setTimeout(r, 400));
        assert.equal(await page.evaluate(() => window.__vr), 1, 'a click on the video starts VR');
        await page.mouse.click(200, 100);
        await new Promise(r => setTimeout(r, 400));
        assert.equal(
          await page.evaluate(() => window.__vr),
          1,
          "only once: a later click on the video is the site's again",
        );
      }
      await page.close();
    }
  },
);

test(
  'Cast here, SteamVR still starting at your click: the panel says so, and your next click on the video tries again',
  { skip },
  async () => {
    const page = await browser.newPage();
    await page.evaluateOnNewDocument(() => {
      window.__xrvpCastHere = true;
      window.__tries = 0;
      window.__xrvpApp = async action => {
        if (action === 'ready') return 'ok';
        if (action === 'startsteamvr') {
          window.__tries++;
          return 'starting';
        }
        return action === 'settings' ? { straight: false } : null;
      };
      Object.defineProperty(navigator, 'xr', { value: { isSessionSupported: async () => false } }); // no headset yet
    });
    await page.evaluateOnNewDocument(pageScript);
    await page.setViewport({ width: 1600, height: 900 });
    await page.goto(base + '/video');
    await page.waitForFunction(() => document.querySelector('[data-xrvp]'), { timeout: 20000 });
    await page.evaluate(() => {
      window.__xrvp.show();
    });
    const msg = () =>
      page.evaluate(() => document.querySelector('[data-xrvp]').shadowRoot.querySelector('.msg').textContent);
    await page.waitForFunction(
      () => /Click the video/.test(document.querySelector('[data-xrvp]').shadowRoot.querySelector('.msg').textContent),
      { timeout: 20000 },
    );
    const early = await page.evaluate(() => window.__tries); // the button's early start
    await page.mouse.click(200, 100);
    await page.waitForFunction(
      () =>
        /SteamVR is starting/.test(document.querySelector('[data-xrvp]').shadowRoot.querySelector('.msg').textContent),
      { timeout: 20000 },
    );
    assert.match(await msg(), /click the video to watch it in VR/);
    await page.mouse.click(200, 100); // once SteamVR shows: click again
    await page.waitForFunction(n => window.__tries > n + 1, { timeout: 20000 }, early);
    await page.close();
  },
);

test(
  'Cast here, SteamVR off when you press the button: no click is asked for until Chrome sees the headset',
  { skip },
  async () => {
    const page = await browser.newPage();
    await page.evaluateOnNewDocument(() => {
      window.__xrvpCastHere = true;
      window.__vr = 0;
      window.__sees = false;
      window.__status = { steamvr: 'off', headset: '' };
      window.__xrvpApp = async action =>
        action === 'ready'
          ? 'ok'
          : action === 'vrstatus'
            ? window.__status
            : action === 'settings'
              ? { straight: false }
              : null;
      Object.defineProperty(navigator, 'xr', {
        value: {
          isSessionSupported: async () => window.__sees,
          requestSession: async mode => {
            if (mode === 'immersive-vr') window.__vr++;
            throw new DOMException('stop here', 'NotSupportedError');
          },
        },
      });
    });
    await page.evaluateOnNewDocument(pageScript);
    await page.setViewport({ width: 1600, height: 900 });
    await page.goto(base + '/video');
    await page.waitForFunction(() => document.querySelector('[data-xrvp]'), { timeout: 20000 });
    await page.evaluate(() => {
      window.__xrvp.show();
    });
    const says = words =>
      page.waitForFunction(
        w => document.querySelector('[data-xrvp]').shadowRoot.querySelector('.msg').textContent.includes(w),
        { timeout: 20000 },
        words,
      );
    await says('Starting SteamVR');
    await page.mouse.click(200, 100); // too early: the site's click, no failed start
    await page.evaluate(() => {
      window.__status = { steamvr: 'on', headset: 'off' };
    });
    await says('Turn on your headset');
    await page.evaluate(() => {
      window.__status = { steamvr: 'on', headset: 'on' };
    });
    await says('Getting VR ready');
    assert.equal(await page.evaluate(() => window.__vr), 0, 'VR not tried before the headset is seen');
    await page.evaluate(() => {
      window.__sees = true;
    });
    await says('Click the video to watch it in VR');
    await page.mouse.click(200, 100);
    await page.waitForFunction(() => window.__vr === 1, { timeout: 20000 }); // the first click after that starts VR
    await page.close();
  },
);

test('Cast here, Steam closed: the panel says Steam is the problem, not the headset', { skip }, async () => {
  const page = await browser.newPage();
  await page.evaluateOnNewDocument(() => {
    window.__xrvpCastHere = true;
    window.__status = { steamvr: 'on', headset: 'off', steam: 'off' };
    window.__xrvpApp = async action =>
      action === 'ready'
        ? 'ok'
        : action === 'vrstatus'
          ? window.__status
          : action === 'settings'
            ? { straight: false }
            : null;
    Object.defineProperty(navigator, 'xr', { value: { isSessionSupported: async () => false } });
  });
  await page.evaluateOnNewDocument(pageScript);
  await page.goto(base + '/video');
  await page.waitForFunction(() => document.querySelector('[data-xrvp]'), { timeout: 20000 });
  await page.evaluate(() => {
    window.__xrvp.show();
  });
  const says = words =>
    page.waitForFunction(
      w => document.querySelector('[data-xrvp]').shadowRoot.querySelector('.msg').textContent.includes(w),
      { timeout: 20000 },
      words,
    );
  await says('Steam is closed');
  await page.evaluate(() => {
    window.__status = { steamvr: 'off', headset: '', steam: 'signin' };
  });
  await says('sign in');
  await page.evaluate(() => {
    window.__status = { steamvr: 'on', headset: 'off', steam: 'on' };
  });
  await says('Turn on your headset');
  await page.close();
});

test(
  'Cast here, Cast in VR pressed while waiting for the headset: it keeps waiting, and still says when to click',
  { skip },
  async () => {
    const page = await browser.newPage();
    await page.evaluateOnNewDocument(() => {
      window.__xrvpCastHere = true;
      window.__vr = 0;
      window.__sees = false;
      window.__xrvpApp = async action =>
        action === 'ready'
          ? 'ok'
          : action === 'vrstatus'
            ? { steamvr: 'on', headset: 'off', steam: 'on' }
            : action === 'startsteamvr'
              ? 'noheadset'
              : action === 'settings'
                ? { straight: false }
                : null;
      Object.defineProperty(navigator, 'xr', {
        value: {
          isSessionSupported: async () => window.__sees,
          requestSession: async mode => {
            if (mode === 'immersive-vr') window.__vr++;
            throw new DOMException('stop here', 'NotSupportedError');
          },
        },
      });
    });
    await page.evaluateOnNewDocument(pageScript);
    await page.setViewport({ width: 1600, height: 900 });
    await page.goto(base + '/video');
    await page.waitForFunction(() => document.querySelector('[data-xrvp]'), { timeout: 20000 });
    await page.evaluate(() => {
      window.__xrvp.show();
    });
    const says = words =>
      page.waitForFunction(
        w => document.querySelector('[data-xrvp]').shadowRoot.querySelector('.msg').textContent.includes(w),
        { timeout: 20000 },
        words,
      );
    await says('Turn on your headset');
    await page.evaluate(() =>
      [...document.querySelector('[data-xrvp]').shadowRoot.querySelectorAll('button')]
        .find(b => /Cast in VR/.test(b.textContent))
        .click(),
    );
    await new Promise(r => setTimeout(r, 5000)); // longer than a failed try takes (4 s)
    await says('This says when to click');
    await page.evaluate(() => {
      window.__sees = true;
    });
    await says('Click the video to watch it in VR');
    await page.mouse.click(200, 100);
    await page.waitForFunction(() => window.__vr === 1, { timeout: 20000 });
    await page.close();
  },
);

test(
  'Cast here, Chrome opened before SteamVR: it is reconnected once, by itself, and then you are asked for the click',
  { skip },
  async () => {
    const page = await browser.newPage();
    await page.evaluateOnNewDocument(() => {
      window.__xrvpCastHere = true;
      window.__sees = false;
      window.__reconnects = 0;
      window.__xrvpApp = async action => {
        if (action === 'reconnectvr') {
          window.__reconnects++;
          setTimeout(() => {
            window.__sees = true;
          }, 2500);
          return 'ok';
        }
        return action === 'ready'
          ? 'ok'
          : action === 'vrstatus'
            ? { steamvr: 'on', headset: 'on', steam: 'on' }
            : action === 'settings'
              ? { straight: false }
              : null;
      };
      Object.defineProperty(navigator, 'xr', { value: { isSessionSupported: async () => window.__sees } });
    });
    await page.evaluateOnNewDocument(pageScript);
    await page.goto(base + '/video');
    await page.waitForFunction(() => document.querySelector('[data-xrvp]'), { timeout: 20000 });
    await page.evaluate(() => {
      window.__xrvp.show();
    });
    const says = words =>
      page.waitForFunction(
        w => document.querySelector('[data-xrvp]').shadowRoot.querySelector('.msg').textContent.includes(w),
        { timeout: 20000 },
        words,
      );
    await says('Connecting your browser to VR');
    await says('Click the video to watch it in VR');
    assert.equal(await page.evaluate(() => window.__reconnects), 1);
    await page.close();
  },
);

test(
  'Cast here, headset connected but Chrome never sees it: the panel offers to restart the browser; missing SteamVR says so',
  { skip },
  async () => {
    for (const [status, words, restart] of [
      [{ steamvr: 'on', headset: 'on' }, 'your browser can’t see it', true],
      [{ steamvr: 'missing', headset: '' }, 'isn’t installed', false],
    ]) {
      const page = await browser.newPage();
      await page.evaluateOnNewDocument(status => {
        window.__xrvpCastHere = true;
        window.__xrvpApp = async action =>
          action === 'ready'
            ? 'ok'
            : action === 'vrstatus'
              ? status
              : action === 'settings'
                ? { straight: false }
                : null;
        Object.defineProperty(navigator, 'xr', { value: { isSessionSupported: async () => false } });
      }, status);
      await page.evaluateOnNewDocument(pageScript);
      await page.setViewport({ width: 1600, height: 900 });
      await page.goto(base + '/video');
      await page.waitForFunction(() => document.querySelector('[data-xrvp]'), { timeout: 20000 });
      await page.evaluate(() => {
        window.__xrvp.show();
      });
      await page.waitForFunction(
        w => document.querySelector('[data-xrvp]').shadowRoot.querySelector('.msg').textContent.includes(w),
        { timeout: 25000 },
        words,
      );
      await new Promise(r => setTimeout(r, 300));
      assert.equal(
        await page.evaluate(
          () => document.querySelector('[data-xrvp]').shadowRoot.querySelector('.restart').style.display !== 'none',
        ),
        restart,
      );
      await page.close();
    }
  },
);

test(
  "Cast here, first VR on a site: the panel says to choose Allow in Chrome's question, and how to undo Block; once VR started there, neither",
  { skip },
  async () => {
    const page = await browser.newPage();
    await page.evaluateOnNewDocument(() => {
      window.__xrvpCastHere = true;
      window.__said = [];
      window.__xrvpApp = async action =>
        action === 'ready' ? 'ok' : action === 'settings' ? { straight: false } : null;
      const msg = () => document.querySelector('[data-xrvp]').shadowRoot.querySelector('.msg').textContent;
      // Chrome's question shows now (open 1.5 s, the panel refreshing meanwhile): note what the panel says
      // as it closes. The fake session then stops the start.
      Object.defineProperty(navigator, 'xr', {
        value: {
          isSessionSupported: async mode => mode !== 'immersive-ar', // a headset without passthrough
          requestSession: async () => {
            await new Promise(r => setTimeout(r, 1500));
            window.__said.push(msg());
            if ([1, 4].includes(window.__said.length)) throw new DOMException('stop here', 'NotSupportedError');
            return {};
          },
        },
      });
    });
    await page.evaluateOnNewDocument(pageScript);
    await page.setViewport({ width: 1600, height: 900 }); // wide: the test video isn't "only a small video" (that message would cover these)
    await page.goto(base + '/video');
    await page.waitForFunction(() => document.querySelector('[data-xrvp]'), { timeout: 20000 });
    await page.evaluate(() => {
      localStorage.removeItem('xrvpPlainAllowed');
    }); // other tests start VR on this site too
    await new Promise(r => setTimeout(r, 5500)); // no fresh press (evaluate counts as a click for 5 s): the panel asks for one
    await (
      await page.createCDPSession()
    ).send('Runtime.evaluate', { expression: 'void window.__xrvp.show()', userGesture: false });
    await page.waitForFunction(
      () => /Click the video/.test(document.querySelector('[data-xrvp]').shadowRoot.querySelector('.msg').textContent),
      { timeout: 20000 },
    ); // ready, as you see it
    const press = async n => {
      await page.waitForFunction(
        () => !document.querySelector('[data-xrvp]').shadowRoot.querySelector('.go').disabled,
        { timeout: 20000 },
      );
      await page.evaluate(() => document.querySelector('[data-xrvp]').shadowRoot.querySelector('.go').click());
      await page.waitForFunction(k => window.__said.length >= k, { timeout: 20000 }, n);
    };
    const shown = () =>
      page.evaluate(() => {
        const r = document.querySelector('[data-xrvp]').shadowRoot;
        return {
          msg: r.querySelector('.msg').textContent,
          restart: r.querySelector('.restart').style.display !== 'none',
        };
      });
    await press(1); // VR didn't start (Block, or no VR): still asked next time
    await page.waitForFunction(
      () =>
        /Chrome didn’t start VR/.test(
          document.querySelector('[data-xrvp]').shadowRoot.querySelector('.msg').textContent,
        ),
      { timeout: 20000 },
    );
    assert.match((await shown()).msg, /chose Block.*set Virtual reality and Augmented reality to Allow/);
    assert.ok((await shown()).restart, 'Restart your browser is there too');
    assert.equal(await page.evaluate(() => localStorage.getItem('xrvpPlainAllowed')), null);
    await press(2); // VR started this time
    await page.waitForFunction(() => localStorage.getItem('xrvpPlainAllowed') === '1', { timeout: 20000 });
    await press(3);
    const said = await page.evaluate(() => window.__said);
    assert.deepEqual(said.slice(0, 2), [
      'Chrome asks once for this site: choose Allow.',
      'Chrome asks once for this site: choose Allow.',
    ]);
    assert.doesNotMatch(said[2], /choose Allow/, 'VR started here once: no hint');
    await press(4); // VR started here before, so not a Block: the lost-link message
    await page.waitForFunction(
      () =>
        /doesn’t see the headset/.test(
          document.querySelector('[data-xrvp]').shadowRoot.querySelector('.msg').textContent,
        ),
      { timeout: 20000 },
    );
    await page.close();
  },
);

test(
  'the panel shows whether SteamVR is on and the headset connected, and nothing when the app is not open',
  { skip },
  async () => {
    const cases = [
      [{ steamvr: 'on', headset: 'on' }, 'ok', 'Headset connected'],
      [{ steamvr: 'on', headset: 'off' }, 'warn', 'SteamVR is on · headset not connected'],
      [{ steamvr: 'on', headset: '' }, 'ok', 'SteamVR is on'],
      [{ steamvr: 'off', headset: '' }, '', 'SteamVR is off · Cast in VR starts it'],
      [{ steamvr: 'missing', headset: '' }, 'warn', 'SteamVR isn’t installed'],
      [null, null, null], // the app isn't open
    ];
    for (const [answer, cls, words] of cases) {
      const page = await browser.newPage();
      await page.evaluateOnNewDocument(answer => {
        window.__xrvpApp = async action =>
          action === 'vrstatus' ? answer : action === 'settings' ? { straight: false } : null;
      }, answer);
      await page.evaluateOnNewDocument(pageScript);
      await page.goto(base + '/video');
      await page.waitForFunction(() => document.querySelector('[data-xrvp]')?.shadowRoot?.querySelector('.vrstate'), {
        timeout: 20000,
      });
      await new Promise(r => setTimeout(r, 500));
      const st = await page.evaluate(() => {
        const el = document.querySelector('[data-xrvp]').shadowRoot.querySelector('.vrstate');
        return {
          shown: el.style.display !== 'none',
          cls: el.className.replace('vrstate', '').trim(),
          words: el.textContent,
        };
      });
      if (!answer) assert.equal(st.shown, false, 'hidden');
      else assert.deepEqual(st, { shown: true, cls, words });
      await page.close();
    }
  },
);

test(
  'Cast in VR with SteamVR off: the app is asked to start it, and the message says what to do',
  { skip },
  async () => {
    for (const [answer, words] of [
      ['started', /Starting SteamVR/],
      ['missing', /isn't installed/],
      ['noheadset', /Turn on your headset/],
    ]) {
      const page = await browser.newPage();
      await page.evaluateOnNewDocument(answer => {
        window.__asked = [];
        window.__xrvpApp = async action => {
          window.__asked.push(action);
          return action === 'startsteamvr' ? answer : 'ok';
        };
        Object.defineProperty(navigator, 'xr', { value: { isSessionSupported: async () => false } }); // no headset: SteamVR off
      }, answer);
      await page.evaluateOnNewDocument(pageScript);
      await page.goto(base + '/video');
      await page.waitForFunction(
        () => {
          const g = document.querySelector('[data-xrvp]')?.shadowRoot?.querySelector('.go');
          return g && !g.disabled && /VR/.test(g.textContent);
        },
        { timeout: 20000 },
      );
      await page.evaluate(() => document.querySelector('[data-xrvp]').shadowRoot.querySelector('.go').click());
      await page.waitForFunction(
        () => document.querySelector('[data-xrvp]')?.shadowRoot?.querySelector('.msg')?.dataset.err === '1',
        { timeout: 20000 },
      );
      assert.match(
        await page.evaluate(() => document.querySelector('[data-xrvp]').shadowRoot.querySelector('.msg').textContent),
        words,
      );
      assert.ok((await page.evaluate(() => window.__asked)).includes('startsteamvr'));
      // Nothing counted twice: the app counts these itself (steamvroff, steamvrmissing, noheadset)
      assert.ok(
        !(await page.evaluate(() => window.__asked)).includes('problem'),
        answer + ': not counted again as other',
      );
      // The headset is off: not a lost link, so no restart
      if (answer === 'noheadset')
        assert.doesNotMatch(
          await page.evaluate(() => document.querySelector('[data-xrvp]').shadowRoot.querySelector('.msg').textContent),
          /Restart/,
        );
      await page.close();
    }
  },
);

test(
  'Cast here, your Chrome open across a SteamVR restart: the panel restarts it first (if you say yes), else carries on',
  { skip },
  async () => {
    for (const [stale, yes] of [
      [true, true],
      [true, false],
      [false, false],
    ]) {
      const page = await browser.newPage();
      await page.evaluateOnNewDocument(
        (stale, yes) => {
          window.__xrvpCastHere = true;
          window.__asked = [];
          Object.defineProperty(navigator, 'xr', { value: { isSessionSupported: async () => false } }); // its link is broken: it sees no headset
          window.__xrvpApp = async (action, arg) => {
            window.__asked.push([action, arg === undefined ? null : arg]);
            if (action === 'stalechrome') return stale;
            if (action === 'restartbrowser') return yes ? 'ok' : null; // null: you said no
            return action === 'settings' ? { straight: false } : null;
          };
        },
        stale,
        yes,
      );
      await page.evaluateOnNewDocument(pageScript);
      await page.setViewport({ width: 1600, height: 900 });
      await page.goto(base + '/video');
      await page.waitForFunction(() => document.querySelector('[data-xrvp]'), { timeout: 20000 });
      await page.evaluate(() => {
        window.__xrvp.show();
      });
      if (stale && yes)
        await page.waitForFunction(() => window.__asked.some(([a]) => a === 'restartbrowser'), { timeout: 20000 });
      else
        await page.waitForFunction(
          () =>
            /Click the video/.test(document.querySelector('[data-xrvp]').shadowRoot.querySelector('.msg').textContent),
          { timeout: 20000 },
        );
      await new Promise(r => setTimeout(r, 300));
      const asked = (await page.evaluate(() => window.__asked)).filter(
        ([a]) => !['vrstatus', 'font', 'settings', 'saved', 'isadult', 'thumb', 'fromchrome', 'log'].includes(a),
      );
      const names = asked.map(([a, g]) => (a === 'problem' ? 'problem:' + g.kind : g ? a + ':' + g : a));
      // presscast: was this video picked in Framecast? Then the app presses Cast in VR (app/youtube.js).
      if (names.at(-1).startsWith('presscast:xrvp-cast-')) names[names.length - 1] = 'presscast';
      if (!stale) assert.deepEqual(names, ['stalechrome', 'startsteamvr:early', 'presscast']);
      else if (yes) {
        assert.deepEqual(
          names,
          ['stalechrome', 'problem:stalelink', 'restartbrowser:stalelink'],
          'restarted before SteamVR is started',
        );
        assert.equal(
          await page.evaluate(() => sessionStorage.getItem('xrvpShowFor')),
          await page.evaluate(() => location.href),
          'the panel shows again once your tabs are back',
        );
      } else {
        assert.deepEqual(names, [
          'stalechrome',
          'problem:stalelink',
          'restartbrowser:stalelink',
          'startsteamvr:early',
          'presscast',
        ]);
        assert.equal(await page.evaluate(() => sessionStorage.getItem('xrvpShowFor')), null);
      }
      await page.close();
    }
  },
);

test(
  'Cast here, headset off at your click: the panel says to turn it on, and your next click on the video tries again',
  { skip },
  async () => {
    const page = await browser.newPage();
    await page.evaluateOnNewDocument(() => {
      window.__xrvpCastHere = true;
      window.__tries = 0;
      window.__asked = [];
      window.__xrvpApp = async (action, arg) => {
        if (action === 'ready') return 'ok';
        window.__asked.push(action);
        if (action === 'startsteamvr') {
          window.__tries++;
          return arg === 'early' ? 'running' : 'noheadset';
        }
        return action === 'settings' ? { straight: false } : null;
      };
      Object.defineProperty(navigator, 'xr', { value: { isSessionSupported: async () => false } }); // headset off
    });
    await page.evaluateOnNewDocument(pageScript);
    await page.setViewport({ width: 1600, height: 900 });
    await page.goto(base + '/video');
    await page.waitForFunction(() => document.querySelector('[data-xrvp]'), { timeout: 20000 });
    await page.evaluate(() => {
      window.__xrvp.show();
    });
    const msg = () =>
      page.evaluate(() => document.querySelector('[data-xrvp]').shadowRoot.querySelector('.msg').textContent);
    await page.waitForFunction(
      () => /Click the video/.test(document.querySelector('[data-xrvp]').shadowRoot.querySelector('.msg').textContent),
      { timeout: 20000 },
    );
    const early = await page.evaluate(() => window.__tries);
    await page.mouse.click(200, 100);
    await page.waitForFunction(
      () =>
        /Turn on your headset/.test(document.querySelector('[data-xrvp]').shadowRoot.querySelector('.msg').textContent),
      { timeout: 20000 },
    );
    assert.match(await msg(), /click the video to watch it in VR/);
    assert.equal(
      await page.evaluate(
        () => getComputedStyle(document.querySelector('[data-xrvp]').shadowRoot.querySelector('.restart')).display,
      ),
      'none',
      'no Restart my browser',
    );
    await page.mouse.click(200, 100); // headset on: click again
    await page.waitForFunction(n => window.__tries > n + 1, { timeout: 20000 }, early);
    await page.close();
  },
);

test(
  'Cast here, first cast on a site: ONE question, for plain VR; passthrough is never asked for at the start',
  { skip },
  async () => {
    const page = await browser.newPage();
    await page.evaluateOnNewDocument(() => {
      window.__xrvpCastHere = true;
      window.__asked = [];
      window.__xrvpApp = async action =>
        action === 'ready' ? 'ok' : action === 'settings' ? { straight: false } : null;
      const msg = () => document.querySelector('[data-xrvp]').shadowRoot.querySelector('.msg').textContent;
      Object.defineProperty(navigator, 'xr', {
        value: {
          isSessionSupported: async () => true,
          requestSession: async mode => {
            await new Promise(r => setTimeout(r, 300)); // Chrome's question is open: what does the panel say?
            window.__asked.push([mode, /choose Allow/.test(msg())]);
            return {}; // not a real session: the start stops here
          },
        },
      });
    });
    await page.evaluateOnNewDocument(pageScript);
    await page.setViewport({ width: 1600, height: 900 });
    await page.goto(base + '/video');
    const forget = () =>
      page.evaluate(() => {
        ['xrvpARAllowed', 'xrvpARBlocked', 'xrvpPlainAllowed'].forEach(k => localStorage.removeItem(k));
        window.__asked.length = 0;
      });
    await forget();
    await page.waitForFunction(() => document.querySelector('[data-xrvp]'), { timeout: 20000 });
    await page.evaluate(() => {
      window.__xrvp.show();
    });
    const cast = async asked => {
      await page.waitForFunction(
        () => !document.querySelector('[data-xrvp]').shadowRoot.querySelector('.go').disabled,
        { timeout: 20000 },
      );
      await page.evaluate(() => {
        delete navigator.userActivation;
        document.querySelector('[data-xrvp]').shadowRoot.querySelector('.go').click();
      });
      await page.waitForFunction(
        n =>
          window.__asked.length >= n && !document.querySelector('[data-xrvp]').shadowRoot.querySelector('.go').disabled,
        { timeout: 20000 },
        asked,
      );
      return page.evaluate(() => window.__asked.splice(0));
    };
    // show() casts by itself when the evaluate above still counts as a click: wait for that try to end.
    await new Promise(r => setTimeout(r, 1500));
    await forget();
    assert.ok(
      await page.evaluate(() => !document.querySelector('[data-xrvp]').shadowRoot.querySelector('.allowar')),
      'no separate button',
    );
    assert.deepEqual(await cast(1), [['immersive-vr', true]], 'one question, and the panel says to choose Allow');
    assert.deepEqual(await cast(1), [['immersive-vr', false]], 'next time: no hint, straight to VR');
    await page.close();
  },
);

test(
  'the app\'s own home page gets no Cast in VR panel (and no "site VR button" from its own buttons)',
  { skip },
  async () => {
    const page = await browser.newPage();
    const lines = [];
    await page.exposeFunction('__xrvpLog', m => lines.push(m));
    await page.evaluateOnNewDocument(pageScript);
    await page.goto(require('url').pathToFileURL(path.join(__dirname, '..', 'app', 'start.html')).href);
    await new Promise(r => setTimeout(r, 1500)); // the panel would be built at once and checked each second
    assert.equal(await page.evaluate(() => !!document.querySelector('[data-xrvp]')), false);
    assert.ok(!lines.some(l => /site VR button/.test(l)), lines.join(' | '));
    await page.close();
  },
);

test('the Cast in VR panel: no video, an embedded player, a robot check', { skip }, async () => {
  let page = await open('/novideo', { panel: true });
  await waitPanel(page, () => document.querySelector('[data-xrvp]')?.shadowRoot?.querySelector('.go'));
  await waitPanel(page, () =>
    /Pick a video/.test(document.querySelector('[data-xrvp]')?.shadowRoot.querySelector('.go').textContent),
  );
  assert.deepEqual(await panelButton(page), { go: 'Pick a video to cast in VR', inChrome: false });
  await page.close();

  page = await open('/embed', { panel: true });
  await waitPanel(page, () =>
    /embedded/.test(document.querySelector('[data-xrvp]')?.shadowRoot?.querySelector('.go')?.textContent || ''),
  );
  assert.equal((await panelButton(page)).go, '▶ Open the embedded video');
  await page.close();

  // A robot check in English or another language: the steps say to go back to your own browser
  // (it often loops in Framecast's window). A sign-in page known by its password box: open it there.
  for (const [p, first] of [
    ['/robot', 'Open in Computer Browser'],
    ['/robot-es', 'Open in Computer Browser'],
    ['/robot-box', 'Open in Computer Browser'],
    ['/login', 'Open in Computer Browser'],
  ]) {
    page = await open(p, { panel: true });
    await waitSteps(page);
    const got = await stepsShown(page);
    assert.equal(got && got.next, first, p + ': ' + first + ' is the first step');
    assert.match(got.where, /STEP 1 · In Computer Browser/);
    await page.close();
  }
  page = await open('/quiet-captcha', { panel: true });
  await new Promise(r => setTimeout(r, 6500));
  {
    const got = await stepsShown(page); // on a slow machine "no video" may show by now: fine, it isn't the robot step
    assert.ok(
      !got || got.next === 'Pick a video on this page',
      'an invisible or far-down reCAPTCHA is not a robot check: ' + JSON.stringify(got),
    );
  }
  await page.close();
});

test(
  'a video file played directly says in the log whether the site let it play (site name only)',
  { skip },
  async () => {
    for (const [file, want] of [
      ['/clip.webm', /^video file from 127\.0\.0\.1: plays \(\d+x\d+\)$/],
      ['/no-such.webm', /^video file from 127\.0\.0\.1: refused/],
    ]) {
      const page = await browser.newPage();
      await page.evaluateOnNewDocument(() => {
        window.logged = [];
        window.__xrvpLog = m => window.logged.push(m);
      });
      await page.goto(base + '/app/start.html?' + new URLSearchParams({ video: base + file }));
      await page.waitForFunction(() => window.logged.some(m => m.startsWith('video file from')), { timeout: 20000 });
      const line = await page.evaluate(() => window.logged.find(m => m.startsWith('video file from')));
      assert.match(line, want, file);
      assert.doesNotMatch(line, /clip|no-such/, 'never the full address');
      await page.close();
    }
  },
);

test(
  'Cast here: in a tab of the Computer Browser, the player catches a video the site draws on a canvas, and talks to the app through the extension',
  { skip },
  async () => {
    const page = await browser.newPage();
    page.on('pageerror', e => {
      throw e;
    });
    // The extension's player.js as the build makes it, and a stand-in for relay.js that answers like the app.
    const dir = fs.mkdtempSync(path.join(require('os').tmpdir(), 'xrvp-player-'));
    require('../page').writeExtensionPlayer(dir);
    await page.evaluateOnNewDocument(() => {
      window.asked = [];
      addEventListener('message', e => {
        const d = e.data;
        if (!d || d.source !== 'framecast-player') return;
        window.asked.push(d.action);
        postMessage(
          { source: 'framecast-relay', id: d.id, result: d.action === 'settings' ? { minclip: 0 } : null },
          location.origin,
        );
      });
    });
    await page.evaluateOnNewDocument(fs.readFileSync(path.join(dir, 'player.js'), 'utf8'));
    fs.rmSync(dir, { recursive: true, force: true });
    await page.goto(base + '/canvasplayer');
    await page.waitForSelector('[data-xrvp]');
    assert.equal(await page.$('[data-xrvp-bar]'), null, 'no browser bar: the Computer Browser has its own');
    await page.click('#p'); // you press the site's play button
    await page.waitForFunction(
      () => {
        const v = window.__xrvp.pickVideo();
        return v && !v.isConnected && v.currentTime > 0.5;
      },
      { timeout: 20000 },
    );
    await page.waitForFunction(
      () => {
        const go = document.querySelector('[data-xrvp]').shadowRoot.querySelector('.go');
        return go && !go.disabled && /Cast in VR/.test(go.textContent);
      },
      { timeout: 20000 },
    );
    // The player reaches the app through the extension: here its first questions arrived.
    assert.ok(
      (await page.evaluate(() => window.asked)).includes('settings'),
      'the player asked the app (through relay.js)',
    );
    assert.equal(await page.evaluate(() => window.__xrvpApp('controllermodel', 'left')), null, 'an answer comes back');
    await page.close();
  },
);

test('a link from outside the app waits for you to click Open', { skip }, async () => {
  const page = await browser.newPage();
  const target = 'https://example.com/watch?v=1';
  await page.goto(base + '/app/start.html?' + new URLSearchParams({ confirm: target, kind: 'page' }));
  const got = await page.evaluate(() => ({
    shown: document.getElementById('confirm').style.display !== 'none',
    site: document.getElementById('confirmsite').textContent,
    url: document.getElementById('confirmurl').textContent,
  }));
  assert.deepEqual(got, { shown: true, site: 'example.com', url: target });
  // Not a web address: no card.
  await page.goto(base + '/app/start.html?' + new URLSearchParams({ confirm: 'file:///C:/x', kind: 'page' }));
  assert.equal(await page.evaluate(() => document.getElementById('confirm').style.display), 'none');
  // Cancel goes back to the plain home page.
  await page.goto(base + '/app/start.html?' + new URLSearchParams({ confirm: target, kind: 'page' }));
  await Promise.all([page.waitForNavigation(), page.click('#confirmno')]);
  assert.equal(new URL(page.url()).search, '');
  await page.close();
});

test(
  'the home page shows a problem the app noticed, and Report it asks the app to open the form',
  { skip },
  async () => {
    const page = await browser.newPage();
    await page.evaluateOnNewDocument(() => {
      window.__calls = [];
      window.__xrvpApp = async (action, arg) => {
        window.__calls.push([action, arg]);
        return action === 'errors'
          ? [{ fp: 'abc123', where: 'page: starting VR', message: 'it broke', count: 3, last: '' }]
          : 'ok';
      };
    });
    await page.goto(base + '/app/start.html');
    await page.waitForFunction(() => document.getElementById('problem').style.display === 'block', { timeout: 20000 });
    assert.equal(await page.$eval('#problemwhat', e => e.textContent), 'page: starting VR: it broke · 3 times');
    await page.click('#report');
    await page.waitForFunction(() => window.__calls.some(c => c[0] === 'report'));
    assert.deepEqual(await page.evaluate(() => window.__calls.find(c => c[0] === 'report')), ['report', 'abc123']);
    await page.click('#dismiss');
    await page.waitForFunction(() => document.getElementById('problem').style.display === 'none');
    await page.close();
  },
);

test('no problems: no notice', { skip }, async () => {
  const page = await browser.newPage();
  await page.evaluateOnNewDocument(() => {
    window.__xrvpApp = async a => (a === 'errors' ? [] : 'ok');
  });
  await page.goto(base + '/app/start.html');
  await new Promise(r => setTimeout(r, 300));
  assert.equal(await page.$eval('#problem', e => getComputedStyle(e).display), 'none');
  await page.close();
});

test('the home page offers a newer version, and Download asks the app to open it', { skip }, async () => {
  const page = await browser.newPage();
  await page.evaluateOnNewDocument(() => {
    window.__calls = [];
    window.__xrvpApp = async (action, arg) => {
      window.__calls.push([action, arg]);
      if (action === 'update')
        return {
          current: '1.0.0',
          channel: 'production',
          enabled: true,
          checks: true,
          latest: { version: '1.2.0', beta: false, url: 'https://github.com/o/r/releases/tag/v1.2.0' },
        };
      return action === 'errors' ? [] : 'ok';
    };
  });
  await page.goto(base + '/app/start.html');
  await page.waitForFunction(() => document.getElementById('update').style.display === 'block', { timeout: 20000 });
  assert.equal(await page.$eval('#updatewhat', e => e.textContent), '⬆ Update available: 1.2.0 (you have 1.0.0)');
  assert.match(await page.$eval('#version', e => e.textContent), /^Version 1\.0\.0 \(production\) · Update check on/);
  await page.click('#updatego');
  await page.click('#updateskip');
  await page.waitForFunction(() => document.getElementById('update').style.display === 'none');
  const calls = await page.evaluate(() => window.__calls.map(c => c.join(':')));
  assert.ok(calls.includes('openupdate:'), calls.join(' '));
  assert.ok(calls.includes('skipupdate:1.2.0'), calls.join(' '));
  await page.close();
});

test('the labels beside a controller: no two lines ever cross', { skip }, async () => {
  const page = await open('/blank');
  const crossings = await page.evaluate(() => {
    const { labelRows } = window.__xrvp;
    // Segments a-b and c-d cross when each one's ends are on opposite sides of the other.
    const side = (p, q, r) => Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]));
    const cross = ([a, b], [c, d]) => side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0;
    let seed = 7;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    let bad = 0;
    for (let t = 0; t < 200; t++) {
      // 200 random controllers, 3 to 9 buttons each
      const buttons = Array.from({ length: 3 + Math.floor(rnd() * 7) }, () => [
        rnd() * 0.08 - 0.04,
        rnd() * 0.1 - 0.05,
      ]);
      const rows = labelRows(buttons, 0.05, 0.03);
      const lines = buttons.map((b, i) => [b, [0.05, rows[i]]]);
      for (let i = 0; i < lines.length; i++)
        for (let j = i + 1; j < lines.length; j++) if (cross(lines[i], lines[j])) bad++;
      if (new Set(rows).size !== rows.length) bad++; // one label per row
    }
    return bad;
  });
  assert.equal(crossings, 0);
  await page.close();
});

test(
  'Lying down: the screen stays while you glance, and glides to where you look once you settle there',
  { skip },
  async () => {
    const page = await open('/blank');
    const got = await page.evaluate(() => {
      const { followHead } = window.__xrvp;
      const tilt = deg => {
        const a = (deg * Math.PI) / 360;
        return [Math.sin(a), 0, 0, Math.cos(a)];
      }; // looking deg up (minus: down)
      const head = deg => ({ p: [0, 0, 0], q: tilt(deg) });
      const at = r => Math.round((Math.atan2(r.q[0], r.q[3]) * 360) / Math.PI); // where the screen is, in degrees up
      const f = { p: [0, 0, 0], q: tilt(0), away: null, glide: null };
      const out = {};
      out.glance = at(followHead(f, head(30), 0)) + at(followHead(f, head(30), 5000)); // 30°: never moves
      followHead(f, head(-80), 10000); // face down, on your front
      out.waiting = at(followHead(f, head(-80), 11900));
      out.starts = at(followHead(f, head(-80), 12000));
      out.halfway = at(followHead(f, head(-80), 12250));
      out.there = at(followHead(f, head(-80), 12600));
      followHead(f, head(0), 20000);
      followHead(f, head(25), 21000); // still moving: the wait starts again
      out.moving = at(followHead(f, head(25), 22500));
      return out;
    });
    assert.equal(got.glance, 0, 'a glance (30°, however long) leaves it where it is');
    assert.equal(got.waiting, 0, 'looked away for 1.9 s: not yet');
    assert.equal(got.starts, 0, 'after 2 s it starts to glide');
    assert.ok(got.halfway < -20 && got.halfway > -60, 'half a second of gliding: on its way (' + got.halfway + '°)');
    assert.equal(got.there, -80, 'then where you look, face down');
    assert.equal(got.moving, -80, 'while your head keeps moving it waits');
    await page.close();
  },
);

test(
  'Lying down: looking straight up, the screen and the menu are overhead, facing down at you',
  { skip },
  async () => {
    const page = await open('/blank');
    const got = await page.evaluate(() => {
      const { inFront, anchored, trs } = {
        ...window.__xrvp,
        trs: (x, y, z) => new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1]),
      };
      // On your back, eyes 0.5 m up, looking at the ceiling, the top of your head toward -z.
      const head = { matrix: new Float32Array([-1, 0, 0, 0, 0, 0, -1, 0, 0, -1, 0, 0, 0, 0.5, 0, 1]) };
      const r = v => [...v].map(n => Math.round(n * 100) / 100 + 0);
      const screen = anchored({ anchor: head.matrix }, trs(0, 0, -3.5));
      return {
        lyingMenu: inFront(head, 1.2, 0.38, true),
        levelMenu: inFront(head, 1.2, 0.38, false),
        screenAt: r([screen[12], screen[13], screen[14]]),
        level: r(anchored({}, trs(0, 0, -3.5)).slice(12, 15)),
        r: null,
      };
    });
    const r = v => v.map(n => Math.round(n * 100) / 100 + 0);
    assert.deepEqual(r(got.lyingMenu.n), [0, -1, 0], 'the menu faces down at you');
    assert.deepEqual(r(got.lyingMenu.c), [0, 1.7, 0.38], '1.2 m above your eyes, a little toward your feet');
    assert.deepEqual(r(got.lyingMenu.u), [0, 0, -1], 'its top toward the top of your head');
    assert.deepEqual(r(got.levelMenu.u), [0, 1, 0], 'off: upright as before');
    assert.deepEqual(got.screenAt, [0, 4, 0], 'the screen 3.5 m overhead');
    assert.deepEqual(got.level, [0, 0, -3.5], 'off: in front, as before');
    await page.close();
  },
);

test(
  "one controls table for the labels, the page's Controls list and the helper; the bumpers: full passthrough and the menu",
  { skip },
  async () => {
    const page = await open('/blank');
    const actions = JSON.parse(
      fs.readFileSync(path.join(__dirname, '..', 'app', 'vr-input', 'actions.json'), 'utf8'),
    ).actions.map(a => a.name.split('/').pop());
    const got = await page.evaluate(names => {
      const { HELP_SECTIONS, HELPER_ACTIONS, CONTROLS, drawCallout, CALLOUT_W, CALLOUT_H } = window.__xrvp;
      const c = document.createElement('canvas');
      c.width = CALLOUT_W;
      c.height = CALLOUT_H;
      drawCallout(c.getContext('2d'), 'A', 'Play / pause', false, 'play'); // draws without failing
      return {
        bumpers: [HELPER_ACTIONS.fullpassthrough, HELPER_ACTIONS.menu],
        view: HELPER_ACTIONS.help || HELPER_ACTIONS.labels,
        titles: HELP_SECTIONS.map(s => s.title),
        rightKeys: CONTROLS.right.map(c => c.key),
        leftKeys: CONTROLS.left.map(c => c.key),
        unhandled: names.filter(n => !HELPER_ACTIONS[n]),
        parts: [
          ...new Set(
            Object.values(CONTROLS)
              .flat()
              .map(c => c.part),
          ),
        ].sort(),
        icons: Object.values(CONTROLS)
          .flat()
          .filter(c => c.icon)
          .map(c => c.key + ' ' + c.icon),
      };
    }, actions);
    assert.deepEqual(got.bumpers, ['passnext', 'menuhold'], 'left bumper: none, partial, full; right bumper: the menu');
    assert.equal(got.view, undefined, "⧉ is SteamVR's (its own passthrough): Framecast gives it no job");
    assert.deepEqual(got.titles, ['Right controller', 'Left controller']);
    assert.deepEqual(got.rightKeys, ['Y', 'B', 'X', 'A', 'Stick', 'Bumper', 'Trigger', 'Grip'], '☰ has no job');
    assert.deepEqual(got.leftKeys, ['D-pad', 'Stick', 'Bumper', 'Trigger', 'Grip']);
    assert.deepEqual(got.icons, ['Y fav', 'X like', 'A play'], "labels show the VR menu's icon for the same job");
    assert.deepEqual(got.unhandled, [], 'every helper action (app/vr-input/actions.json) has a job in the player');
    // The Steam Frame model's names for these buttons (frame_controller_*.json components).
    assert.deepEqual(got.parts, [
      'bumper',
      'button_a',
      'button_b',
      'button_grip',
      'button_x',
      'button_y',
      'dpad',
      'thumbstick',
      'trigger',
    ]);
    await page.close();
  },
);

test(
  'stick repeats: once at the push, again after 0.5 s, then every 0.3 s; skips 30 s after 2 s held',
  { skip },
  async () => {
    const page = await open('/blank');
    const got = await page.evaluate(() => {
      const { stickRepeat, skipStep } = window.__xrvp;
      let state = null;
      const fires = [];
      for (let t = 0; t <= 2600; t += 50) {
        const r = stickRepeat(1, state, t);
        state = r.state;
        if (r.fire) fires.push(t);
      }
      const step = skipStep(state, 2600),
        early = skipStep({ since: 0 }, 1000);
      const back = stickRepeat(-1, state, 2650).fire,
        letGo = stickRepeat(0, state, 2700).state;
      return { fires, step, early, back, letGo };
    });
    assert.deepEqual(got.fires, [0, 500, 800, 1100, 1400, 1700, 2000, 2300, 2600]);
    assert.equal(got.early, 10);
    assert.equal(got.step, 30);
    assert.equal(got.back, true, 'the other way fires at once');
    assert.equal(got.letGo, null);
    await page.close();
  },
);

// A pretend app for the adult tests: one marked site and one favourite on it.
// pin: the PIN that is set ('' = none yet: the first time). Mirrors app/library.js setAdult.
function adultApp(pin) {
  let on = false;
  const sites = [{ name: 'adult.example', url: 'https://adult.example/', host: 'adult.example', how: 'marked' }];
  const state = () => ({ on, unlocked: on, agreed: !!pin, hasPin: !!pin, sites });
  window.__xrvpApp = async (action, arg) => {
    if (action === 'adult') return state();
    if (action === 'setadult') {
      if (!arg.on) on = false;
      else if (!pin) {
        if (arg.agreed && /^\d{4}$/.test(arg.pin)) {
          pin = arg.pin;
          on = true;
        }
      } else on = arg.pin === pin;
      return state();
    }
    if (action === 'favs') return [{ name: 'Adult fav', url: 'https://adult.example/v/1' }];
    return action === 'errors' ? [] : 'ok';
  };
}
const adultShown = page =>
  page.evaluate(() => ({
    group: !!document.querySelector('#adultsites .tile'),
    fav: document.querySelectorAll('#favlist .tile').length,
    home: [...document.querySelectorAll('#home .tile')].some(t => t.href.includes('adult.example')),
  }));

test(
  'adult sites: hidden when App home opens, no PIN asked; On asks for the PIN, then they show only under Sites',
  { skip },
  async () => {
    const page = await browser.newPage();
    await page.evaluateOnNewDocument(adultApp, '1234');
    await page.goto(base + '/app/start.html');
    await page.waitForFunction(() => !!document.getElementById('adulton'));
    await new Promise(r => setTimeout(r, 800));
    assert.equal(await page.evaluate(() => document.getElementById('dlg').open), false, 'nothing asked at the start');
    assert.deepEqual(await adultShown(page), { group: false, fav: 0, home: false });
    // On: the PIN. A wrong one keeps the dialog open; the right one shows the 18+ group and the favourite, never Home.
    await page.evaluate(() => document.getElementById('adulton').click());
    await page.waitForFunction(() => document.getElementById('dlg').open);
    await page.type('#dlgbody input', '0000');
    await page.click('#dlgacts button:last-child');
    await page.waitForFunction(() => /isn't right/.test(document.getElementById('dlgtext').textContent));
    await page.type('#dlgbody input', '1234');
    await page.click('#dlgacts button:last-child');
    await page.waitForFunction(() => !!document.querySelector('#adultsites .tile'));
    assert.deepEqual(await adultShown(page), { group: true, fav: 1, home: false });
    // Off hides them again.
    await page.evaluate(() => document.getElementById('adultoff').click());
    await page.waitForFunction(() => !document.querySelector('#adultsites .tile'));
    await page.close();
  },
);

test(
  'adult sites: the first time, On asks for the 18+ agreement and a new PIN; no PIN, no adult sites',
  { skip },
  async () => {
    const page = await browser.newPage();
    await page.evaluateOnNewDocument(adultApp, '');
    await page.goto(base + '/app/start.html');
    await page.waitForFunction(() => !!document.getElementById('adulton'));
    await page.evaluate(() => document.getElementById('adulton').click());
    await page.waitForFunction(() => document.getElementById('dlg').open);
    assert.match(await page.$eval('#dlgtext', e => e.textContent), /18 and over.*Choose a 4-digit PIN/);
    await page.click('#dlgacts button:last-child'); // no PIN typed
    await page.waitForFunction(() => /must be 4 digits/.test(document.getElementById('dlgtext').textContent));
    assert.deepEqual(await adultShown(page), { group: false, fav: 0, home: false });
    await page.type('#dlgbody input', '4321');
    await page.click('#dlgacts button:last-child');
    await page.waitForFunction(() => !!document.querySelector('#adultsites .tile'), { timeout: 20000 });
    await page.close();
  },
);

test('saving a video already saved under another link warns first; History lists newest first', { skip }, async () => {
  const page = await browser.newPage();
  await page.evaluateOnNewDocument(() => {
    window.__calls = [];
    window.__xrvpApp = async (action, arg) => {
      window.__calls.push(action);
      if (action === 'favs')
        return [{ name: 'Swiss Alps Hike: North Face Trail (8K VR180)', url: 'https://other.example/alps' }];
      if (action === 'history')
        return [
          { name: 'Old', url: 'https://a.example/1' },
          { name: 'New', url: 'https://a.example/2' },
        ];
      return action === 'errors' ? [] : 'ok';
    };
  });
  await page.goto(base + '/app/start.html');
  await page.waitForFunction(() => document.querySelectorAll('#histlist .tile').length === 2); // the default wait: the build PCs can be slow
  assert.deepEqual(await page.$$eval('#histlist .tile b', bs => bs.map(b => b.textContent)), ['New', 'Old']);
  // The same hike from YouTube: the warning, with the saved one's link; nothing saved yet.
  await page.evaluate(() =>
    [...document.querySelectorAll('#vrrec .tile')]
      .find(t => /North Face/.test(t.textContent))
      .querySelector('.heart')
      .click(),
  );
  await page.waitForFunction(() => document.getElementById('dlg').open);
  assert.equal(await page.$eval('#dlgtitle', e => e.textContent), 'Saved before');
  assert.equal(await page.$eval('#dlgbody a', a => a.href), 'https://other.example/alps');
  assert.equal(await page.evaluate(() => window.__calls.includes('fav')), false);
  await page.click('#dlgacts button:last-child'); // Save anyway
  await page.waitForFunction(() => window.__calls.includes('fav'));
  await page.close();
});

test(
  'a page from your own Chrome that wants a sign-in goes back there; one opened in the app stays',
  { skip },
  async () => {
    for (const fromChrome of [true, false]) {
      const page = await browser.newPage();
      await page.evaluateOnNewDocument(c => {
        window.calls = [];
        window.__xrvpApp = async (a, arg) => {
          window.calls.push(a);
          return a === 'fromchrome' ? c : null;
        };
      }, fromChrome);
      await page.evaluateOnNewDocument(pageScript);
      await page.goto(base + '/login');
      await new Promise(r => setTimeout(r, 7000)); // the page waits 5 s first: many checks pass by themselves
      assert.equal(
        (await page.evaluate(() => window.calls)).includes('backtochrome'),
        fromChrome,
        'from Chrome: ' + fromChrome,
      );
      await page.close();
    }
  },
);

test(
  'a robot check on a page from your Chrome: the app is asked for its video file, and Open in Computer Browser sends you there',
  { skip },
  async () => {
    const page = await browser.newPage();
    await page.evaluateOnNewDocument(() => {
      window.calls = [];
      window.__xrvpApp = async (a, arg) => {
        window.calls.push([a, arg]);
        return a === 'fromchrome' ? true : null;
      };
    });
    await page.evaluateOnNewDocument(pageScript);
    await page.goto(base + '/robot');
    const t0 = Date.now();
    await waitSteps(page);
    assert.ok(Date.now() - t0 < 3000, 'a robot check shows at once, not after 5 seconds');
    await new Promise(r => setTimeout(r, 1500));
    assert.ok(
      !(await page.evaluate(() => window.calls.some(c => c[0] === 'backtochrome'))),
      'it does not go back by itself',
    );
    assert.ok(
      await page.evaluate(() => window.calls.some(c => c[0] === 'robotfile')),
      'it asks the app to play the video file your Chrome loaded',
    );
    assert.equal((await stepsShown(page)).next, 'Open in Computer Browser');
    assert.deepEqual((await stepsShown(page)).other, [], 'the one way out: no other buttons');
    await page.$eval('[data-xrvp]', h => h.shadowRoot.querySelector('.steps button').click());
    const sent = await page.evaluate(() => window.calls.find(c => c[0] === 'backtomine'));
    assert.ok(sent && /\/robot$/.test(sent[1]), 'asks the app to go back to your browser with this page');
    await page.close();
  },
);

test(
  'a site VR button: one on the video or its control bar counts, or one that says Play in VR; a link to a video titled VR180 does not',
  { skip },
  async () => {
    for (const [path, want] of [
      ['/vrlink', false],
      ['/vrbutton', true],
      ['/vrbar', true],
      ['/vrtext', true],
    ]) {
      const page = await browser.newPage();
      await page.evaluateOnNewDocument(() => {
        window.__xrvpNoPanel = true;
        window.__xrvpApp = async () => 'ok';
      });
      await page.evaluateOnNewDocument(pageScript);
      await page.goto(base + path);
      assert.equal(await page.evaluate(() => !!window.__xrvp.findSiteVRButton()), want, path);
      await page.close();
    }
  },
);

test('Inter: the app hands its font to the page for the VR panels', { skip }, async () => {
  const page = await browser.newPage();
  const font = fs.readFileSync(path.join(__dirname, '..', 'app', 'fonts', 'InterVariable.woff2')).toString('base64');
  await page.exposeFunction('__xrvpApp', async a => (a === 'font' ? font : null));
  await page.evaluateOnNewDocument(() => {
    window.__xrvpNoPanel = true;
  });
  await page.evaluateOnNewDocument(pageScript);
  await page.goto(base + '/blank');
  const loaded = await page.evaluate(async () => {
    await window.__xrvp.loadInter();
    return [...document.fonts].some(f => f.family.replace(/"/g, '') === 'Framecast Inter' && f.status === 'loaded');
  });
  assert.equal(loaded, true);
  await page.close();
});

test("the extension's format: a guess is used once, a choice is remembered", { skip }, async () => {
  const page = await open('/blank');
  const result = await page.evaluate(() => {
    const v = document.createElement('video');
    window.__xrvpGuessMode = '360mono';
    const guess = window.__xrvp.guessMode(v);
    const keptGuess = localStorage.getItem('xrvpModeSite');
    window.__xrvpGuessMode = null;
    window.__xrvpWantMode = '180sbs';
    const choice = window.__xrvp.guessMode(v);
    return { guess, keptGuess, choice, keptChoice: localStorage.getItem('xrvpModeSite') };
  });
  assert.deepEqual(result, { guess: '360mono', keptGuess: null, choice: '180sbs', keptChoice: '180sbs' });
  await page.close();
});

test('a saved Flat gives way on a page that says it is 360°; other saved formats still win', { skip }, async () => {
  const page = await open('/blank');
  const result = await page.evaluate(() => {
    const v = document.createElement('video');
    document.title = '360° VR Gameplay in 360 VR Video';
    localStorage.clear();
    const key = 'xrvpMode:' + location.origin + location.pathname + location.search;
    localStorage.setItem(key, 'flat');
    const flat = window.__xrvp.guessMode(v);
    localStorage.setItem(key, '360tb');
    const other = window.__xrvp.guessMode(v);
    localStorage.removeItem(key);
    document.title = '';
    return { flat, other };
  });
  assert.deepEqual(result, { flat: '360mono', other: '360tb' });
  await page.close();
});

// Every button on the Cast in VR panel (page/panel.js), with a pretend app recording what each asks it
// to do. A last check fails if a button is added to the panel without a line here.
const PANEL_BUTTONS = {
  inchrome: { calls: [['openinchrome', 'PAGE']] },
  restart: { calls: [['restartbrowser', 'lostlink']] }, // Cast here: shown when the browser lost SteamVR
  apphome: { calls: [['home', null]] },
  stopcast: { own: 'the countdown test' }, // Cancel on the countdown: needs a countdown running
  go: { page: '/embed', goes: 'https://player.invalid/embed/1' }, // no video of its own: opens the embedded player
  back: { goes: 'BACK' },
  fav: { calls: [['fav', { name: 'Hello', url: 'PAGE' }]] }, // Favourite
  like: { calls: [['like', { name: 'Hello', url: 'PAGE' }]] }, // Like
  x: {
    shows: root =>
      root.querySelector('.full').style.display === 'none' && root.querySelector('.mini').style.display === '',
  },
  adult18: { shows: root => root.querySelector('.adult18').classList.contains('on') }, // Private
};

test('every Cast in VR panel button does its job', { skip }, async t => {
  for (const [name, want] of Object.entries(PANEL_BUTTONS)) {
    await t.test(name, { skip: want.own && 'tested in ' + want.own }, async () => {
      const page = await browser.newPage();
      await page.evaluateOnNewDocument(() => {
        window.calls = [];
        window.__xrvpApp = async (action, arg) => {
          if (!['fromchrome', 'font', 'thumb', 'isadult', 'saved', 'settings', 'vrstatus', 'problem'].includes(action))
            window.calls.push([action, arg === undefined ? null : arg]);
          return null;
        };
      });
      await page.evaluateOnNewDocument(pageScript);
      if (want.goes === 'BACK') await page.goto(base + '/blank');
      await page.goto(base + (want.page || '/novideo'));
      await waitPanel(page, () => document.querySelector('[data-xrvp]')?.shadowRoot?.querySelector('.go'));
      if (want.page === '/embed')
        await waitPanel(page, () =>
          /embedded/.test(document.querySelector('[data-xrvp]').shadowRoot.querySelector('.go').textContent),
        );
      const at = page.url();
      const click = () =>
        page.evaluate(
          n =>
            document
              .querySelector('[data-xrvp]')
              .shadowRoot.querySelector('.' + n)
              .click(),
          name,
        );
      if (want.goes === 'BACK') {
        // back to the page before (it may come from Chrome's memory, not the network)
        await Promise.all([page.waitForNavigation({ timeout: 5000 }).catch(() => {}), click()]);
        assert.equal(page.url(), base + '/blank');
      } else if (want.goes) {
        // it navigates there (the address asked for; it needn't load)
        const to = want.goes === 'PAGE' ? at : want.goes;
        const [asked] = await Promise.all([
          page.waitForRequest(r => r.isNavigationRequest() && r.url() === to, { timeout: 20000 }).catch(() => null),
          click(),
        ]);
        assert.ok(asked, 'went to ' + to);
      } else {
        await click();
        await new Promise(r => setTimeout(r, 150));
        const sub = v => JSON.parse(JSON.stringify(v).replaceAll('"PAGE"', JSON.stringify(at))); // PAGE: this page's address, at any depth
        if (want.calls)
          assert.deepEqual(
            await page.evaluate(() => window.calls),
            want.calls.map(([a, g]) => [a, sub(g)]),
          );
        if (want.shows)
          assert.equal(await page.evaluate(`(${want.shows})(document.querySelector('[data-xrvp]').shadowRoot)`), true);
      }
      await page.close();
    });
  }
});

// Like YouTube when its player broke: the error stays after a reload, as it can on the real site.
PAGES['/broken'] =
  '<title>Broken</title><body><div class="ytp-error" style="width:400px;height:200px">Something went wrong. Refresh or try again later.</div></body>';

test(
  "the site's player broke: it reloads once by itself, then goes to the Computer Browser (once), and the steps never offer a fix twice",
  { skip },
  async () => {
    const page = await browser.newPage();
    page.on('pageerror', e => {
      throw e;
    });
    const asked = [];
    await page.exposeFunction('__note', (action, arg) => asked.push([action, arg]));
    await page.evaluateOnNewDocument(() => {
      window.__xrvpApp = async (action, arg) => {
        window.__note(action, arg);
        return null;
      };
    });
    await page.evaluateOnNewDocument(pageScript);
    const loads = []; // counted from the start: on a slow machine it reloads before goto returns
    page.on('load', () => loads.push(Date.now()));
    await page.goto(base + '/broken');
    await waitSteps(page);
    assert.equal(loads.length, 2, 'reloaded once by itself');
    let got = await stepsShown(page);
    assert.equal(got.next, '↻ Reload');
    assert.match(got.tried, /Reloaded once by itself/);
    assert.deepEqual(got.other, []); // one step at a time: no other ways listed
    // Still broken after the reload: the app opens it in your Computer Browser, which casts the site from then on
    assert.deepEqual(
      asked.filter(([a]) => a === 'backtomine'),
      [['backtomine', { url: base + '/broken', why: 'stops' }]],
    );
    assert.equal(
      await page.evaluate(() => document.querySelector('[data-xrvp]').shadowRoot.querySelector('.go').style.display),
      'none',
      'Cast in VR makes way for the steps',
    );
    // You press Reload: the next step is your Computer Browser, and Reload isn't offered again
    await Promise.all([
      page.waitForNavigation(),
      page.evaluate(() => document.querySelector('[data-xrvp]').shadowRoot.querySelector('.sp-next').click()),
    ]);
    await waitSteps(page);
    got = await stepsShown(page);
    assert.equal(got.next, 'Open in Computer Browser');
    assert.match(got.where, /STEP 2 · In Computer Browser/);
    assert.deepEqual(got.other, []);
    assert.match(got.tried, /Reloaded once by itself\s+✓ You reloaded the page/);
    assert.equal(asked.filter(([a]) => a === 'backtomine').length, 2, 'once per page load: this load asked again');
    // You hid the panel; auto VR gave up: the panel opens, and the steps stay instead of its message
    await page.evaluate(() => {
      const r = document.querySelector('[data-xrvp]').shadowRoot;
      r.querySelector('.x').click();
      window.__xrvp.needsYou('We couldn’t start this video in VR by ourselves.');
    });
    assert.deepEqual(
      await page.evaluate(() => {
        const r = document.querySelector('[data-xrvp]').shadowRoot;
        return [r.querySelector('.full').style.display, r.querySelector('.msg').style.display];
      }),
      ['', 'none'],
    );
    await page.close();
  },
);

test(
  'Cast here, no video: the steps are in your Computer Browser (Reload there), never "Open in Computer Browser"',
  { skip },
  async () => {
    const page = await browser.newPage();
    await page.evaluateOnNewDocument(u => {
      window.__xrvpCastHere = true;
      window.__xrvpShown = true;
      window.__xrvpApp = async () => null;
      if (!sessionStorage.getItem('xrvpSteps:' + u))
        sessionStorage.setItem('xrvpSteps:' + u, JSON.stringify({ tried: ['pick'], said: [], quiet: [] })); // Pick a video: done
    }, base + '/novideo');
    await page.evaluateOnNewDocument(pageScript);
    await page.goto(base + '/novideo');
    const stepsOpen = () =>
      page.waitForFunction(
        () => document.querySelector('[data-xrvp]')?.shadowRoot?.querySelector('.steps')?.style.display === '',
        { timeout: 20000 },
      );
    await stepsOpen();
    let got = await stepsShown(page);
    assert.equal(got.next, '↻ Reload');
    assert.match(got.where, /In Computer Browser/);
    await Promise.all([
      page.waitForNavigation(),
      page.evaluate(() => document.querySelector('[data-xrvp]').shadowRoot.querySelector('.sp-next').click()),
    ]);
    await stepsOpen();
    got = await stepsShown(page);
    assert.equal(got.next, '← Go back', 'next is Go back: no Open in Computer Browser, you are in it');
    await page.close();
  },
);

test(
  'Cast here, a protected video: Watch on the big screen, first in the steps and from Cast in VR (full screen, the app opens the SteamVR desktop view)',
  { skip },
  async () => {
    const page = await browser.newPage();
    await page.evaluateOnNewDocument(() => {
      window.__xrvpCastHere = true;
      window.__xrvpShown = true;
      window.asked = [];
      window.counted = [];
      Object.defineProperty(navigator, 'xr', { value: { isSessionSupported: async () => false } }); // not this PC's real headset, if one is on
      window.__xrvpApp = async (action, arg) => {
        window.asked.push(action);
        if (action === 'problem') window.counted.push(arg.kind + (arg.fix ? '.' + arg.fix : ''));
        return null;
      };
      Object.defineProperty(HTMLMediaElement.prototype, 'mediaKeys', { get: () => ({}) }); // as if DRM-protected
    });
    await page.evaluateOnNewDocument(pageScript);
    await page.goto(base + '/video');
    await page.waitForFunction(
      () => document.querySelector('[data-xrvp]')?.shadowRoot?.querySelector('.steps')?.style.display === '',
      { timeout: 20000 },
    );
    const got = await stepsShown(page);
    assert.equal(got.next, '⛶ Watch on the big screen');
    assert.match(got.where, /In Computer Browser/);
    assert.equal(
      await page.evaluate(
        () => document.querySelector('[data-xrvp]').shadowRoot.querySelector('.saverow').style.display,
      ),
      'none',
      'no Favourite, Like or Private for a protected video (it usually needs a sign-in)',
    );
    await page.evaluate(() => document.querySelector('[data-xrvp]').shadowRoot.querySelector('.sp-next').click());
    await page.waitForFunction(() => window.asked.includes('bigscreen') && document.fullscreenElement, {
      timeout: 20000,
    });
    assert.equal(
      await page.evaluate(() => document.fullscreenElement.tagName),
      'VIDEO',
      'the player (here just the video) is full screen',
    );
    assert.deepEqual(
      await page.evaluate(() => window.counted),
      ['drm', 'drm.bigscreen'],
      'counted: the card once, then the fix pressed',
    );
    // Cast in VR on a protected video does the same, and says what to do.
    await page.evaluate(() => document.exitFullscreen());
    await page.evaluate(() => {
      window.asked = [];
      const go = document.querySelector('[data-xrvp]').shadowRoot.querySelector('.go');
      go.style.display = '';
      go.disabled = false;
      go.click();
    });
    await page.waitForFunction(() => window.asked.includes('bigscreen'), { timeout: 20000 });
    assert.match(
      await page.evaluate(() => document.querySelector('[data-xrvp]').shadowRoot.textContent),
      /Put on your headset/,
    );
    assert.ok(!(await page.evaluate(() => window.asked.includes('vrstarting'))), 'VR itself is not tried');
    await page.close();
  },
);

test(
  'STORE: Report this problem asks for the email, and from your own Chrome says which problem showed',
  { skip },
  async () => {
    for (const castHere of [true, false]) {
      const page = await browser.newPage();
      await page.evaluateOnNewDocument(here => {
        if (here) window.__xrvpCastHere = true;
        window.__xrvpShown = true;
        window.asked = [];
        Object.defineProperty(navigator, 'xr', { value: { isSessionSupported: async () => false } }); // not this PC's real headset, if one is on
        window.__xrvpApp = async (action, arg) => {
          if (action === 'report') window.asked.push([action, arg === undefined ? null : arg]);
          return null;
        };
        Object.defineProperty(HTMLMediaElement.prototype, 'mediaKeys', { get: () => ({}) }); // as if DRM-protected
        sessionStorage.setItem(
          'xrvpSteps:' + location.href,
          JSON.stringify({ tried: ['bigscreen', 'chrome', 'back'], said: [], quiet: [] }),
        ); // the other steps are done
      }, castHere);
      await page.evaluateOnNewDocument(pageScript);
      await page.goto(base + '/video');
      await page.waitForFunction(
        () => document.querySelector('[data-xrvp]')?.shadowRoot?.querySelector('.steps')?.style.display === '',
        { timeout: 15000 },
      );
      assert.equal((await stepsShown(page)).next, 'Report this problem');
      await page.evaluate(() => document.querySelector('[data-xrvp]').shadowRoot.querySelector('.sp-next').click());
      assert.deepEqual(await page.evaluate(() => window.asked), [['report', castHere ? 'drm' : null]]);
      await page.close();
    }
  },
);

test('a page with no video says so after a while, with "Pick a video" first', { skip }, async () => {
  const page = await open('/novideo', { panel: true });
  await page.waitForFunction(
    () => document.querySelector('[data-xrvp]')?.shadowRoot?.querySelector('.steps')?.style.display === '',
    { timeout: 20000 },
  );
  const got = await stepsShown(page);
  assert.equal(got.next, 'Pick a video on this page');
  assert.deepEqual(got.other, []);
  // Picking one is yours to do on the page: the steps go, and the bar waits for you
  await page.evaluate(() => document.querySelector('[data-xrvp]').shadowRoot.querySelector('.sp-next').click());
  assert.equal(await stepsShown(page), null);
  await page.waitForFunction(
    () =>
      /Waiting for you/.test(document.querySelector('[data-xrvp-bar]').shadowRoot.querySelector('.chip').textContent),
    { timeout: 20000 },
  );
  await page.close();
});

test(
  'the browser bar: how far the page has got, its buttons, the address, and the two-browsers tip once',
  { skip },
  async () => {
    const page = await browser.newPage();
    page.on('pageerror', e => {
      throw e;
    });
    await page.evaluateOnNewDocument(() => {
      window.calls = [];
      window.__xrvpApp = async (a, arg) => {
        if (['home', 'setsetting'].includes(a)) window.calls.push([a, arg === undefined ? null : arg]);
        return a === 'settings' ? { browsertip: false } : null;
      };
    });
    await page.evaluateOnNewDocument(pageScript);
    await page.goto(base + '/video');
    const bar = () =>
      page.evaluate(() => {
        const r = document.querySelector('[data-xrvp-bar]').shadowRoot;
        return {
          chip: r.querySelector('.chip').textContent,
          url: r.querySelector('input').value,
          tip: r.querySelector('.tip').classList.contains('on'),
        };
      });
    await page.waitForFunction(
      () =>
        /Video ready/.test(document.querySelector('[data-xrvp-bar]')?.shadowRoot?.querySelector('.chip')?.textContent),
      { timeout: 20000 },
    );
    let got = await bar();
    assert.equal(got.url, base + '/video');
    assert.ok(got.tip, 'the tip shows the first time');
    assert.ok(
      await page.evaluate(() =>
        document.querySelector('[data-xrvp]').shadowRoot.querySelector('.go').classList.contains('ready'),
      ),
      'Cast in VR lights up',
    );
    const click = sel =>
      page.evaluate(s => document.querySelector('[data-xrvp-bar]').shadowRoot.querySelector(s).click(), sel);
    await click('.gotit');
    await click('.home');
    assert.deepEqual(await page.evaluate(() => window.calls), [
      ['setsetting', { name: 'browsertip', value: true }],
      ['home', null],
    ]);
    assert.equal((await bar()).tip, false);
    await click('.mark');
    assert.equal((await bar()).tip, true, 'the Framecast mark shows it again');
    // A typed address opens here (https added); a word that isn't an address goes nowhere
    const type = text =>
      page.evaluate(t => {
        const i = document.querySelector('[data-xrvp-bar]').shadowRoot.querySelector('input');
        i.value = t;
        i.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
      }, text);
    await type('hello');
    assert.equal(page.url(), base + '/video');
    const [asked] = await Promise.all([
      page.waitForRequest(r => r.isNavigationRequest(), { timeout: 20000 }).catch(() => null),
      type('example.invalid/watch'),
    ]);
    assert.equal(asked && asked.url(), 'https://example.invalid/watch');
    await page.close();
  },
);

test('the countdown before casting by itself: it goes ahead, or Cancel stops it', { skip }, async () => {
  const page = await open('/blank', { panel: true });
  await waitPanel(page, () => document.querySelector('[data-xrvp]')?.shadowRoot?.querySelector('.go'));
  const ahead = await page.evaluate(() => window.__xrvp.castSoon());
  assert.equal(ahead, true);
  const stopped = await page.evaluate(() => {
    const p = window.__xrvp.castSoon();
    document.querySelector('[data-xrvp]').shadowRoot.querySelector('.stopcast').click();
    return p;
  });
  assert.equal(stopped, false);
  assert.equal(
    await page.evaluate(
      () => document.querySelector('[data-xrvp]').shadowRoot.querySelector('.countdown').style.display,
    ),
    'none',
  );
  await page.close();
});

test('every button on the panel has a line in this test', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'page', 'panel.js'), 'utf8');
  const names = [...src.matchAll(/<button class="([^"]+)"/g)].map(m => m[1].split(' ').at(-1));
  assert.deepEqual(
    names.filter(n => !(n in PANEL_BUTTONS)),
    [],
    'add these buttons to PANEL_BUTTONS above',
  );
});

test(
  "the VR log: timing each second, visibility, asking SteamVR's log when still covered, and a summary at the end",
  { skip },
  async () => {
    const page = await open('/blank');
    const out = await page.evaluate(async () => {
      const lines = [],
        asked = [],
        problems = [];
      window.__xrvpLog = m => lines.push(m);
      window.__xrvpApp = async a => {
        asked.push(a);
        return a === 'vrcheck' ? 'Chrome lost the VR view right after starting' : 'ok';
      };
      // A pretend VR session and video: only what page/vr-log.js reads.
      const session = Object.assign(new EventTarget(), {
        visibilityState: 'visible',
        environmentBlendMode: 'alpha-blend',
      });
      const video = document.createElement('video');
      const vrlog = window.__xrvp.makeVRLog(session, video, { onProblem: p => problems.push(p) });
      for (let t = 0; t <= 1100; t += 11) vrlog.frame(t); // just over a second at 90 Hz
      vrlog.frame(1150); // one late frame (50 ms gap)
      vrlog.videoFrame();
      session.visibilityState = 'visible-blurred';
      session.dispatchEvent(new Event('visibilitychange'));
      await new Promise(r => setTimeout(r, 3300)); // still covered 3 s later
      vrlog.end();
      session.dispatchEvent(new Event('visibilitychange')); // after the end: not written
      return { lines, asked, problems };
    });
    const all = out.lines.join('\n');
    assert.match(out.lines[0], /^VR session started; visibility visible blend alpha-blend video 0x0$/);
    assert.match(all, /timing 1s: frames 9\d, late 0/);
    assert.match(all, /VR visibility -> visible-blurred at \d/);
    assert.match(all, /SteamVR log says: Chrome lost the VR view/);
    assert.deepEqual(out.problems, ['Chrome lost the VR view right after starting']);
    assert.match(
      all,
      /VR session ended after [\d.]+ s: frames 10\d video frames 1 covered [3-9]\.\d s, problem: Chrome lost/,
    );
    assert.deepEqual(out.asked, ['vrheld', 'vrcheck', 'vrended']);
    assert.equal(out.lines.filter(l => /visibility ->/.test(l)).length, 1);
    await page.close();
  },
);

test('CLASH: SteamVR drops the picture while Chrome says visible: noticed within 2 s, once', { skip }, async () => {
  const page = await open('/blank');
  const out = await page.evaluate(async () => {
    let dropped = 0,
      held = 0;
    window.__xrvpLog = () => {};
    const run = async answer => {
      window.__xrvpApp = async a => (a === 'vrheld' ? answer : 'ok');
      const session = Object.assign(new EventTarget(), { visibilityState: 'visible', environmentBlendMode: 'opaque' });
      return window.__xrvp.makeVRLog(session, document.createElement('video'), {
        onDropped: () => (answer.dropped ? dropped++ : held++),
      });
    };
    const bad = await run({ dropped: true });
    await new Promise(r => setTimeout(r, 2000));
    const soon = dropped;
    const good = await run({ dropped: false });
    await new Promise(r => setTimeout(r, 4300));
    bad.end();
    good.end();
    return { soon, dropped, held };
  });
  assert.deepEqual(out, { soon: 1, dropped: 1, held: 0 });
  await page.close();
});

test('the VR log: covered only for a moment is not a problem, and SteamVR is not asked', { skip }, async () => {
  const page = await open('/blank');
  const out = await page.evaluate(async () => {
    const lines = [],
      asked = [];
    window.__xrvpLog = m => lines.push(m);
    window.__xrvpApp = async a => {
      asked.push(a);
      return '';
    };
    const session = Object.assign(new EventTarget(), { visibilityState: 'visible' });
    const vrlog = window.__xrvp.makeVRLog(session, document.createElement('video'));
    session.visibilityState = 'visible-blurred';
    session.dispatchEvent(new Event('visibilitychange'));
    await new Promise(r => setTimeout(r, 500));
    session.visibilityState = 'visible';
    session.dispatchEvent(new Event('visibilitychange'));
    await new Promise(r => setTimeout(r, 3000));
    vrlog.end();
    return { lines, asked };
  });
  assert.match(out.lines.join('\n'), /VR visibility -> visible at [\d.]+ s \(covered 0\.\d s\)/);
  assert.ok(!out.asked.includes('vrcheck'), 'not asked why');
  assert.equal(out.asked.at(-1), 'vrended');
  await page.close();
});

test(
  'the VR log: SteamVR handing the view back later on is reported (onBack); early on it is not',
  { skip },
  async () => {
    const page = await open('/blank');
    const backs = await page.evaluate(async () => {
      window.__xrvpLog = () => {};
      window.__xrvpApp = async () => '';
      const real = performance.now.bind(performance);
      let skew = 0;
      performance.now = () => real() + skew; // pretend time passes
      const cover = async session => {
        session.visibilityState = 'visible-blurred';
        session.dispatchEvent(new Event('visibilitychange'));
        await new Promise(r => setTimeout(r, 50));
        session.visibilityState = 'visible';
        session.dispatchEvent(new Event('visibilitychange'));
      };
      let n = 0;
      const session = Object.assign(new EventTarget(), { visibilityState: 'visible' });
      const vrlog = window.__xrvp.makeVRLog(session, document.createElement('video'), { onBack: () => n++ });
      await cover(session); // in the first 15 s: SteamVR switching over at the start
      const early = n;
      skew = 16000;
      await cover(session); // later: SteamVR's passthrough on ⧉, then back
      vrlog.end();
      performance.now = real;
      return { early, later: n };
    });
    assert.deepEqual(backs, { early: 0, later: 1 });
    await page.close();
  },
);

test('ads: the page asks the app to press Skip only once YouTube shows the Skip button', { skip }, async () => {
  const page = await open('/ytad');
  const asked = await page.evaluate(async () => {
    const calls = [];
    window.__xrvpApp = async (a, arg) => {
      calls.push([a, arg]);
      return 'skipped';
    };
    await new Promise(r => setTimeout(r, 1200)); // hidden: nothing asked
    const before = calls.length;
    document.querySelector('.ytp-skip-ad-button').style.display = '';
    await new Promise(r => setTimeout(r, 1200)); // shown: asked once (then waits 1.5 s)
    return { before, calls };
  });
  assert.equal(asked.before, 0);
  assert.equal(asked.calls.filter(c => c[0] === 'skipad').length, 1);
  assert.equal(asked.calls[0][1], base + '/ytad');
  await page.close();
});

test("ads: the app presses YouTube's Skip with a real click, and does nothing without one", { skip }, async () => {
  process.env.XRVP_LOG = path.join(require('os').tmpdir(), 'xrvp-ads-test.log'); // not the app's own log
  const { makeAppAction } = require('../app/actions');
  const act = makeAppAction({ browser, exe: 'not-started', goHome: async () => {}, openPage: async () => {} });
  const page = await browser.newPage(); // no page script: only the app clicks
  await page.goto(base + '/ytad');
  assert.equal(await act('skipad', base + '/ytad'), 'no button'); // hidden: nothing to press
  await page.evaluate(() => {
    document.querySelector('.ytp-skip-ad-button').style.display = '';
  });
  assert.equal(await act('skipad', base + '/ytad'), 'skipped');
  assert.equal(await page.evaluate(() => window.skipped), 'real');
  // A press that doesn't make the ad go away is reported as such, not as skipped.
  await page.evaluate(() => {
    const b = document.querySelector('.ytp-skip-ad-button');
    b.onclick = null;
    b.style.display = '';
  });
  assert.equal(await act('skipad', base + '/ytad'), 'not skipped');
  assert.equal(await act('skipad', base + '/blank'), 'no button'); // a page that isn't open
  await page.close();
});

test('ads: the page and the app look for the same Skip button names', () => {
  const page = fs.readFileSync(path.join(__dirname, '..', 'page', 'ads.js'), 'utf8');
  assert.ok(page.includes(`const SKIP_AD = '${require('../app/actions').SKIP_AD}';`));
});

test(
  'subtitles: YouTube caption lines are read, its CC button is the switch, and the strip redraws only on a change',
  { skip },
  async () => {
    const page = await open('/subs');
    const out = await page.evaluate(() => {
      const X = window.__xrvp,
        video = document.querySelector('video');
      let uploads = 0;
      const r = {
        makeTex: () => ({}),
        upload: () => {
          uploads++;
        },
      }; // a pretend renderer: counts redraws
      const c = X.makeCaptions(video, r);
      const result = { text: X.captionText(video), available: c.available(), before: c.on() };
      c.toggle();
      result.after = c.on();
      result.words = c.update(1000);
      result.first = uploads;
      c.update(1300);
      result.same = uploads; // same words: no redraw
      document.querySelector('.caption-window-container, .ytp-caption-window-container').innerHTML = '';
      result.cleared = c.update(1600);
      result.gone = uploads; // words gone: one redraw (empty strip)
      return result;
    });
    assert.equal(out.text, 'Hello there\nGeneral Kenobi');
    assert.equal(out.available, true);
    assert.equal(out.before, false);
    assert.equal(out.after, true);
    assert.equal(out.words, true);
    assert.deepEqual([out.first, out.same, out.gone], [1, 1, 2]);
    assert.equal(out.cleared, false);
    await page.close();
  },
);

test("subtitles: on other sites the video's own subtitle track is the switch; none means none", { skip }, async () => {
  const page = await open('/blank');
  const out = await page.evaluate(() => {
    const X = window.__xrvp,
      r = { makeTex: () => ({}), upload: () => {} };
    const plain = document.createElement('video');
    const none = X.makeCaptions(plain, r).available();
    const video = document.createElement('video');
    const track = video.addTextTrack('subtitles', 'English', 'en');
    track.mode = 'disabled';
    const c = X.makeCaptions(video, r);
    const result = { none, available: c.available(), before: c.on() };
    c.toggle();
    result.on = c.on();
    result.mode = track.mode;
    c.toggle();
    result.off = c.on();
    return result;
  });
  assert.deepEqual(out, { none: false, available: true, before: false, on: true, mode: 'showing', off: false });
  await page.close();
});

test(
  'subtitles: on a flat screen the strip sits across the bottom of the picture, in front of it',
  { skip },
  async () => {
    const page = await open('/blank');
    const m = await page.evaluate(() => [
      ...window.__xrvp.captionMatrix(
        { kind: 'screen' },
        { dist: 3.5, width: 6.4, y: 0 },
        { yaw: 0, pitch: 0 },
        [0, 0, 0],
        16 / 9,
      ),
    ]);
    const height = 6.4 / (16 / 9),
      bottom = -height / 2;
    assert.ok(m[13] > bottom && m[13] < bottom + height * 0.25, 'low on the picture, y = ' + m[13]);
    assert.ok(Math.abs(m[14] - (-3.5 + 0.01)) < 1e-6, 'just in front of the picture');
    assert.ok(Math.abs(m[0] - 6.4 * 0.8) < 1e-6, '80% of the picture wide');
    await page.close();
  },
);

test(
  "best quality: YouTube's player is asked for its highest quality, once, and again when the video plays",
  { skip },
  async () => {
    const page = await open('/blank');
    const out = await page.evaluate(() => {
      const X = window.__xrvp,
        asked = [];
      const result = { noPlayer: X.bestQuality() };
      // A pretend YouTube player with the functions its settings menu uses.
      let current = 'hd720';
      const p = Object.assign(document.createElement('div'), {
        id: 'movie_player',
        getAvailableQualityLevels: () => ['hd2160', 'hd1440', 'hd1080', 'hd720', 'auto'],
        getPlaybackQuality: () => current,
        setPlaybackQualityRange: (lo, hi) => {
          asked.push([lo, hi]);
          current = hi;
        },
      });
      document.body.append(p);
      result.first = X.bestQuality();
      result.again = X.bestQuality(); // already the best: nothing to do
      current = 'hd720'; // the next video starts lower
      const video = document.createElement('video'),
        done = new AbortController();
      X.keepBestQuality(video, done.signal); // asks at once
      current = 'hd720'; // YouTube chose again (after an ad)
      video.dispatchEvent(new Event('playing')); // asks again
      done.abort();
      current = 'hd720';
      video.dispatchEvent(new Event('playing')); // after the session: not asked
      return { ...result, asked };
    });
    assert.equal(out.noPlayer, '');
    assert.equal(out.first, 'hd2160');
    assert.equal(out.again, '');
    assert.deepEqual(out.asked, [
      ['hd2160', 'hd2160'],
      ['hd2160', 'hd2160'],
      ['hd2160', 'hd2160'],
    ]); // first, at VR start, after the ad
    await page.close();
  },
);

// A pretend YouTube player for the next tests: an 8K video, starting at 720p.
function fakeYouTube8K() {
  const asked = [];
  let current = 'hd720';
  document.body.append(
    Object.assign(document.createElement('div'), {
      id: 'movie_player',
      getAvailableQualityLevels: () => ['highres', 'hd2160', 'hd1440', 'hd1080', 'hd720', 'large', 'auto'],
      getPlaybackQuality: () => current,
      setPlaybackQualityRange: (lo, hi) => {
        asked.push(hi);
        current = hi;
      },
    }),
  );
  return asked;
}

test('best quality: the highest the video has, 8K included (a slow PC steps it down)', { skip }, async () => {
  const page = await open('/blank');
  const asked = await page.evaluate(
    fakeYouTube8K.toString() + '; const a = fakeYouTube8K(); window.__xrvp.bestQuality(); a',
  );
  assert.deepEqual(asked, ['highres']);
  await page.close();
});

test('SHARED: best quality on the headset itself starts at 4K, not 8K', { skip }, async () => {
  const page = await browser.newPage();
  await page.setUserAgent('Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/157.0.0.0');
  await page.evaluateOnNewDocument(pageScript);
  await page.goto(base + '/blank');
  const asked = await page.evaluate(
    fakeYouTube8K.toString() + '; const a = fakeYouTube8K(); window.__xrvp.bestQuality(); a',
  );
  assert.deepEqual(asked, ['hd2160']);
  await page.close();
});

test(
  'best quality: when the headset falls behind for 3 s it steps down one quality at a time, never below 720p',
  { skip },
  async () => {
    const page = await open('/blank');
    const out = await page.evaluate(
      fakeYouTube8K.toString() +
        `; (() => {
    const asked = fakeYouTube8K(), video = document.createElement('video'), done = new AbortController(), said = [];
    Object.defineProperty(video, 'paused', { value: false });
    Object.defineProperty(video, 'readyState', { value: 4 });   // not waiting for the internet
    const q = window.__xrvp.keepBestQuality(video, done.signal, { onStepDown: t => said.push(t) });   // asks for 8K
    const slow = { frames: 60, late: 30 }, smooth = { frames: 90, late: 0 };
    let now = 0;
    const seconds = (s, n) => { for (let i = 0; i < n; i++) q.second(s, now += 1000); };
    seconds(slow, 2); seconds(smooth, 1); seconds(slow, 2);       // never 3 slow in a row: stays
    seconds({ frames: 8, late: 4 }, 10);                          // headset asleep: not the video's fault
    const steady = asked.slice();
    seconds(slow, 3);                                             // 3 in a row: one step down
    seconds(slow, 3);                                             // still settling (6 s): no change
    const afterOne = asked.slice();
    for (let i = 0; i < 10; i++) seconds(slow, 9);                // keeps falling behind
    done.abort();
    return { steady, afterOne, all: asked, said, saved: sessionStorage.getItem('xrvpQualityCap') };
  })()`,
    );
    assert.deepEqual(out.steady, ['highres'], 'a slow second here and there changes nothing');
    assert.deepEqual(out.afterOne, ['highres', 'hd2160']);
    assert.deepEqual(
      out.all,
      ['highres', 'hd2160', 'hd1440', 'hd1080', 'hd720'],
      'one step at a time, and no lower than 720p',
    );
    assert.equal(out.said[0], 'Lowered to 4K: VR was falling behind', 'says why in VR');
    assert.equal(out.saved, 'hd720', 'kept for this tab');
    await page.close();
  },
);

test(
  'best quality: 10 frames a second on your head steps it down (8K on the Steam Frame); on a table it stays',
  { skip },
  async () => {
    const page = await open('/blank');
    const out = await page.evaluate(
      fakeYouTube8K.toString() +
        `; (() => {
    // Ten seconds at 10 frames a second, through the real VR log. sway: how far the head moves, in metres.
    const run = sway => {
      sessionStorage.clear(); document.getElementById('movie_player')?.remove();
      const asked = fakeYouTube8K(), video = document.createElement('video'), done = new AbortController();
      Object.defineProperty(video, 'paused', { value: false });
      Object.defineProperty(video, 'readyState', { value: 4 });
      const session = Object.assign(new EventTarget(), { visibilityState: 'visible', environmentBlendMode: 'opaque' });
      const quality = window.__xrvp.keepBestQuality(video, done.signal);
      let t = 0;
      const vrlog = window.__xrvp.makeVRLog(session, video, { onSecond: s => quality.second(s, t) });
      for (; t <= 5000; t += 100) vrlog.frame(t, { x: Math.sin(t / 300) * sway, y: 1.6, z: 0 });
      vrlog.end(); done.abort();
      return asked;
    };
    return { worn: run(0.004), table: run(0.0001) };
  })()`,
    );
    assert.deepEqual(out.worn, ['highres', 'hd2160']);
    assert.deepEqual(out.table, ['highres']);
    await page.close();
  },
);

// A pretend video for the step-down checks: playing, with Chrome's frame counts and readyState set by the test.
function fakePlayingVideo() {
  const video = document.createElement('video'),
    counts = { total: 0, dropped: 0 };
  Object.defineProperty(video, 'paused', { value: false });
  let ready = 4;
  Object.defineProperty(video, 'readyState', { get: () => ready });
  video.getVideoPlaybackQuality = () => ({ totalVideoFrames: counts.total, droppedVideoFrames: counts.dropped });
  return {
    video,
    counts,
    setReady: r => {
      ready = r;
    },
  };
}

test(
  'best quality: steps down when the PC drops video frames, or the video keeps waiting for the internet; says why',
  { skip },
  async () => {
    const page = await open('/blank');
    const out = await page.evaluate(
      fakeYouTube8K.toString() +
        fakePlayingVideo.toString() +
        `; (() => {
    const smooth = { frames: 90, late: 0 }, run = (setup) => {
      sessionStorage.clear(); document.getElementById('movie_player')?.remove();
      const asked = fakeYouTube8K(), f = fakePlayingVideo(), done = new AbortController(), said = [];
      const q = window.__xrvp.keepBestQuality(f.video, done.signal, { onStepDown: t => said.push(t) });
      setup(f, s => q.second(smooth, s * 1000));
      done.abort();
      return { asked, said };
    };
    const video = run((f, at) => { for (let s = 1; s <= 3; s++) { f.counts.total += 30; f.counts.dropped += 10; at(s); } });
    const internet = run((f, at) => { f.setReady(2); for (let s = 1; s <= 5; s++) at(s); });
    const fine = run((f, at) => { f.setReady(2); for (let s = 1; s <= 4; s++) at(s); f.setReady(4); at(5); f.setReady(2); for (let s = 6; s <= 9; s++) at(s); });
    const perSecond = (total, dropped) => run((f, at) => {
      for (let s = 1; s <= 30; s++) { f.counts.total += total; f.counts.dropped += dropped; at(s); }
    }).asked;
    return { video, internet, fine, slowScreen: perSecond(60, 11), slowPC: perSecond(60, 30) };
  })()`,
    );
    assert.deepEqual(out.video.asked, ['highres', 'hd2160'], 'the headset kept up, but the video dropped frames');
    assert.deepEqual(out.video.said, ['Lowered to 4K: video was stuttering']);
    assert.deepEqual(out.internet.asked, ['highres', 'hd2160']);
    assert.deepEqual(out.internet.said, ['Lowered to 4K: internet too slow']);
    assert.deepEqual(out.fine.asked, ['highres'], 'a short wait now and then changes nothing');
    assert.deepEqual(out.slowScreen, ['highres'], 'a 60-a-second video on a 50 Hz screen keeps its quality');
    assert.equal(out.slowPC[1], 'hd2160', 'half of its frames lost: a lower quality helps');
    await page.close();
  },
);

test(
  'best quality: a quality stepped down to is where the next VR start begins (no 8K stutter again)',
  { skip },
  async () => {
    const page = await open('/blank');
    const asked = await page.evaluate(
      fakeYouTube8K.toString() +
        `; (() => {
    sessionStorage.setItem('xrvpQualityCap', 'hd1440');
    const a = fakeYouTube8K(), done = new AbortController();
    window.__xrvp.keepBestQuality(document.createElement('video'), done.signal);
    done.abort();
    return a;
  })()`,
    );
    assert.deepEqual(asked, ['hd1440']);
    await page.close();
  },
);

// YouTube's player says how a video is laid out (seen 2026-12-05): MESH for its cube-map 360° videos
// (AirPano) and for VR180 (marked partialSpherical), EQUIRECTANGULAR_THREED_TOP_BOTTOM for 360° 3D.
test(
  'YouTube says the format: a cube map or VR180 is 3D only when the picture is, 3D 360° is top/bottom',
  { skip },
  async () => {
    const page = await open('/blank');
    const got = await page.evaluate(() => {
      const { youTubeFormat, guessMode } = window.__xrvp,
        video = document.createElement('video');
      const player = document.createElement('div');
      player.id = 'movie_player';
      document.body.append(player);
      const as = (projectionType, vrConfig) => {
        player.getPlayerResponse = () => ({
          streamingData: { adaptiveFormats: [{ projectionType: 'RECTANGULAR' }, { projectionType }] },
          playerConfig: vrConfig ? { vrConfig } : {},
        });
        return { ...youTubeFormat(), guess: guessMode(video), in3d: youTubeFormat('sbs').mode };
      };
      localStorage.clear();
      localStorage.setItem('xrvpModeSite', '360tb'); // a format picked before, while it looked wrong
      return {
        cube: as('MESH'),
        vr180: as('MESH', { partialSpherical: true }),
        tb: as('EQUIRECTANGULAR_THREED_TOP_BOTTOM'),
        pano: as('EQUIRECTANGULAR'),
        normal: as('RECTANGULAR'),
      };
    });
    assert.deepEqual(got.cube, { mode: '360mono', cube: true, guess: '360mono', in3d: '360sbs' });
    assert.deepEqual(got.vr180, { mode: '180mono', cube: false, guess: '180mono', in3d: '180sbs' });
    assert.deepEqual(got.tb, { mode: '360tb', cube: false, guess: '360tb', in3d: '360tb' });
    assert.deepEqual(got.pano, { mode: '360mono', cube: false, guess: '360mono', in3d: '360mono' });
    assert.equal(got.normal.mode, null, 'a normal video: YouTube says nothing, the usual guessing decides');
    await page.close();
  },
);

test(
  'short clips and small previews are never the main video; Skip short clips sets how short (0-60 s)',
  { skip },
  async () => {
    let page = await open('/preview');
    await page.waitForFunction(() => document.querySelector('video').readyState >= 1);
    assert.equal(await page.evaluate(() => window.__xrvp.pickVideo()), null, 'shown 300 px wide: a preview');
    await page.close();
    page = await open('/video'); // the test clip is 62 s long, shown 1280 px wide
    await page.waitForFunction(() => document.querySelector('video').readyState >= 1);
    const picked = min =>
      page.evaluate(m => {
        window.__xrvpMinClip = m;
        return !!window.__xrvp.pickVideo();
      }, min);
    assert.equal(await picked(30), true, '62 s is longer than 30 s');
    assert.equal(await picked(60), true);
    assert.equal(await picked(70), false, 'shorter than the setting: skipped');
    assert.equal(await picked(0), true, 'Off');
    await page.close();
  },
);

// YouTube, 2026-12-23: with an ad playing, a second, muted video was cast instead of the player's. It was empty a
// second later: 47 s of a dark player in the headset. (Likely cause: the ad was skipped as a short clip.)
test('YouTube with a short ad playing: its own player is the video, not a hidden muted clip', { skip }, async () => {
  const page = await open('/twovideos?v=abcdefghijk');
  await page.waitForFunction(() => [...document.querySelectorAll('video')].every(v => v.readyState >= 1), {
    timeout: 20000,
  });
  const picked = () =>
    page.evaluate(() => {
      const v = window.__xrvp.pickVideo();
      return v ? v.id : null;
    });
  await page.evaluate(() => {
    window.__xrvpMinClip = 60;
    Object.defineProperty(document.getElementById('main'), 'duration', { value: 15, configurable: true });
  }); // the ad: 15 s
  assert.equal(await picked(), 'main');
  // Another site, the same moment: wait for the real video rather than cast something you can't see.
  await page.evaluate(() => {
    document.getElementById('movie_player').id = 'other';
  });
  assert.equal(await picked(), null, 'a hidden muted clip is never cast while a real player shows');
  await page.evaluate(() => {
    delete document.getElementById('main').duration;
  }); // the ad is over
  assert.equal(await picked(), 'main');
  await page.close();
});

test(
  'while VR waits to start by itself, the page presses the site’s play button so the video loads',
  { skip },
  async () => {
    const page = await open('/clicktoplay', { panel: true });
    const loaded = await page.evaluate(async () => {
      for (let i = 0; i < 48; i++) {
        // up to 12 s, asked every 250 ms as the app does
        window.__xrvp.autoReady && window.__xrvp.autoReady();
        const v = document.querySelector('video');
        if (v && v.readyState >= 2) return true;
        await new Promise(r => setTimeout(r, 250));
      }
      return false;
    });
    assert.equal(loaded, true, 'the play button was pressed and the video loaded');
    await page.close();
  },
);

// A player that draws its video itself, like DeoVR: the <video> is never on the page.
PAGES['/drawn'] =
  '<title>A film · VR180 3D</title><body><canvas width="640" height="360"></canvas><script>' +
  'const v = document.createElement("video"); v.muted = true; v.loop = true; v.src = "/clip.webm"; v.play();</script></body>';
// Like AirPano: the video is a YouTube player in the page.
PAGES['/ytembed'] =
  '<title>Lupins</title><body><iframe src="https://www.youtube.com/embed/9xiHPKzYSgo?autoplay=1" width="640" height="360" allow="autoplay; fullscreen"></iframe></body>';

test(
  'taking over a site’s player: a video drawn off the page is found, and its VR button is not pointed out',
  { skip },
  async () => {
    const page = await open('/drawn', { panel: true });
    await waitPanel(page, () =>
      /Cast in VR/.test(document.querySelector('[data-xrvp]')?.shadowRoot?.querySelector('.go')?.textContent || ''),
    );
    const got = await page.evaluate(() => {
      const v = window.__xrvp.pickVideo();
      return {
        found: !!v,
        onPage: v && v.isConnected,
        go: document.querySelector('[data-xrvp]').shadowRoot.querySelector('.go').disabled,
      };
    });
    assert.deepEqual(got, { found: true, onPage: false, go: false });
    await page.close();
  },
);

test('taking over a site’s player: a YouTube player in the page opens on YouTube itself', { skip }, async () => {
  const page = await open('/ytembed', { panel: true });
  await waitPanel(page, () =>
    /embedded/.test(document.querySelector('[data-xrvp]')?.shadowRoot?.querySelector('.go')?.textContent || ''),
  );
  const [asked] = await Promise.all([
    page
      .waitForRequest(r => r.isNavigationRequest() && r.frame() === page.mainFrame(), { timeout: 5000 })
      .catch(() => null),
    page.evaluate(() => document.querySelector('[data-xrvp]').shadowRoot.querySelector('.go').click()),
  ]);
  assert.equal(asked && asked.url(), 'https://www.youtube.com/watch?v=9xiHPKzYSgo');
  await page.close();
});
