// Makes the pictures of the real app (run after the look changes:  node scripts/make-store-images.js):
//   store/        Chrome Web Store: screenshot-1-player.png, screenshot-2-vr-menu.png (1280x800), promo-small.png (440x280)
//   docs/images/  README: home.png, vr-menu.png
const fs = require('fs');
const path = require('path');
const os = require('os');
const http = require('http');
const { pathToFileURL } = require('url');
const APP = path.join(__dirname, '..');
const puppeteer = require(path.join(APP, 'node_modules', 'puppeteer-core'));
const CHROME = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  path.join(process.env.LOCALAPPDATA || '', 'Google\\Chrome\\Application\\chrome.exe'),
].find(p => fs.existsSync(p));
const store = f => path.join(APP, 'store', f);
const readme = f => path.join(APP, 'docs', 'images', f);
const fileUrl = (...parts) => pathToFileURL(path.join(APP, ...parts)).href;
const logo =
  'data:image/svg+xml;base64,' +
  fs.readFileSync(path.join(APP, 'design', 'brand', 'framecast-logo.svg')).toString('base64');
const wait = ms => new Promise(r => setTimeout(r, ms));

// A video page of our own for the first picture (our drawing, so no one else's video is in the listing), with the
// extension's real player in it, as the build makes it. Stand-ins: the app's answers, and Chrome seeing a headset.
const SCENE = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720"><defs><linearGradient id="s" x2="0" y2="1"><stop stop-color="#1f3b73"/><stop offset=".6" stop-color="#e58a6a"/><stop offset="1" stop-color="#ffd59a"/></linearGradient>
  <linearGradient id="w" x2="0" y2="1"><stop stop-color="#d98b74"/><stop offset="1" stop-color="#17305c"/></linearGradient></defs>
  <rect width="1280" height="720" fill="url(#s)"/><circle cx="560" cy="330" r="52" fill="#fff1cf"/>
  <path d="M0 400 170 230 300 350 450 190 640 400 800 260 960 390 1120 220 1280 380V480H0z" fill="#5b5f8f"/><path d="M0 450 210 330 420 450 620 360 860 460 1060 350 1280 450V500H0z" fill="#343f6b"/>
  <rect y="480" width="1280" height="240" fill="url(#w)"/><path d="M500 505h120M470 540h180M510 580h100M480 625h160" stroke="#fff1cf" stroke-width="5" opacity=".55" stroke-linecap="round"/>
  <path d="M0 720V560l40-90 34 80 40-120 44 130 30-60 60 110 70 110zM1280 720V540l-44-100-36 90-44-130-46 150-40-50-70 120-60 100z" fill="#0f1b33"/></svg>`;
const VIDEO_PAGE = `<!DOCTYPE html><meta charset="utf-8"><title>Sunset over the lake</title><style>
  body { margin: 0; background: #f6f7f9; color: #1c1f26; font: 16px system-ui, "Segoe UI", sans-serif; } header { height: 52px; background: #fff; border-bottom: 1px solid #e2e4e8; display: flex; align-items: center; padding: 0 28px; font-weight: 700; }
  main { padding: 20px 28px; } video { width: 760px; height: 428px; border-radius: 10px; display: block; background: #000; } h2 { margin: 14px 0 4px; font-size: 22px; } p { margin: 0; color: #666c78; }</style>
  <header>Example video site</header><main><video id="v" muted></video><h2>Sunset over the lake</h2><p>A sample video page</p></main><script>
  const img = new Image(); img.onload = () => { const c = document.createElement('canvas'); c.width = 1280; c.height = 720; const g = c.getContext('2d');
    setInterval(() => g.drawImage(img, 0, 0, 1280, 720), 100); v.srcObject = c.captureStream(10); v.play(); }; img.src = '/scene.svg';</script>`;
async function playerPicture(p) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'framecast-player-'));
  require(path.join(APP, 'page')).writeExtensionPlayer(dir);
  const player = fs.readFileSync(path.join(dir, 'player.js'), 'utf8');
  fs.rmSync(dir, { recursive: true, force: true });
  const server = http.createServer((q, a) => {
    const svg = q.url === '/scene.svg';
    a.writeHead(200, { 'Content-Type': svg ? 'image/svg+xml' : 'text/html' });
    a.end(svg ? SCENE : VIDEO_PAGE);
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  try {
    await p.setViewport({ width: 1130, height: 600, deviceScaleFactor: 2 });
    await p.goto(`http://127.0.0.1:${server.address().port}/`);
    await p.waitForFunction(() => document.getElementById('v').readyState > 2);
    const font = fs.readFileSync(path.join(APP, 'app', 'fonts', 'InterVariable.woff2')).toString('base64');
    await p.evaluate(inter => {
      Object.defineProperty(navigator, 'xr', {
        configurable: true,
        value: { isSessionSupported: async m => m === 'immersive-vr', addEventListener() {} },
      });
      Object.defineProperty(navigator, 'userActivation', { configurable: true, value: { isActive: false } }); // no press: the panel asks for a click, not VR
      const answers = {
        vrstatus: { steamvr: 'on', headset: 'on', steam: 'on' },
        ready: 'ok',
        settings: { straight: false },
        saved: { fav: false, like: false },
        isadult: false,
        font: inter,
      };
      addEventListener('message', e => {
        const d = e.data;
        if (d && d.source === 'framecast-player')
          postMessage({ source: 'framecast-relay', id: d.id, result: answers[d.action] ?? null }, location.origin);
      });
      window.__xrvpShown = true;
    }, font);
    await p.evaluate(player);
    await wait(7000); // the panel finds the video, its format and the headset
    return await p.screenshot({ encoding: 'base64' });
  } finally {
    server.close();
    await p.setViewport({ width: 1280, height: 800 });
  }
}

// A store picture: a title and a line of text over a dark background, then the body.
const frame = (title, sub, body) => `<!DOCTYPE html><meta charset="utf-8"><style>
  body { margin: 0; width: 1280px; height: 800px; background: linear-gradient(135deg, #0d1b2a, #111318 55%, #1a1030);
         font: 16px system-ui, "Segoe UI", sans-serif; color: #e8e8ea; display: flex; flex-direction: column; align-items: center; }
  h1 { font-size: 40px; margin: 48px 0 6px; } p.sub { color: #9aa0a6; font-size: 20px; margin: 0 0 30px; }
</style><h1>${title}</h1><p class="sub">${sub}</p>${body}`;

(async () => {
  fs.mkdirSync(path.dirname(readme('x')), { recursive: true });
  const b = await puppeteer.launch({
    executablePath: CHROME,
    headless: true,
    args: [
      '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader',
      `--user-data-dir=${path.join(process.env.TEMP || __dirname, 'framecast-images')}`,
    ],
  });
  const p = await b.newPage();

  // 1. The app's home page (dark theme), with a pretend app that has watched two of the top videos
  await p.evaluateOnNewDocument(() => {
    window.__xrvpApp = async a =>
      a === 'history'
        ? window.VR_TOP[0].items.slice(3, 5).map(([name, url]) => ({ name, url }))
        : a === 'adult'
          ? { on: false, sites: [] }
          : a === 'settings'
            ? { straight: false }
            : a === 'favs' || a === 'mostliked'
              ? []
              : null;
  });
  await p.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'dark' }]);
  await p.setViewport({ width: 1280, height: 800 });
  await p.goto(fileUrl('app', 'start.html'));
  await wait(2000); // the video thumbnails load from YouTube
  await p.screenshot({ path: readme('home.png') });

  // The extension's player on a video page
  const p1 = await b.newPage();
  const page = await playerPicture(p1);
  await p1.goto('about:blank');
  await p1.setContent(
    frame(
      'Watch the video on a page in your headset',
      'Press the Framecast button and its VR player appears on the page',
      `<img src="data:image/png;base64,${page}" style="width:1130px;border-radius:14px;box-shadow:0 20px 60px #0009;border:1px solid #2f3238">`,
    ),
  );
  await p1.screenshot({ path: store('screenshot-1-player.png') });
  await p1.close();

  // 2. The VR player bar with its More sheet open above it, drawn by the app's own code
  await p.evaluateOnNewDocument(require(path.join(APP, 'page'))());
  await p.goto(fileUrl('app', 'start.html'));
  const menu = await p.evaluate(() => {
    const X = window.__xrvp,
      more = X.SHEETS.more,
      gap = 30;
    const s = {
      paused: false,
      modeLabel: '180° 3D',
      hover: 'more',
      canSee: true,
      room: true,
      see: false,
      title: 'Swiss Alps Hike: North Face Trail',
      time: 754,
      duration: 1830,
      fraction: 0.41,
      screenMode: 'normal',
      labels: true,
      subsOff: true,
      adult18: false,
      sphere: true,
      stereo: true,
      zoom: 1,
      depth: 0,
      yaw: 0,
      rot: 0,
      kind: 'sphere',
      modeId: '180sbs',
      saved: { like: true, fav: false },
      rate: 1,
      pinned: false,
    };
    const part = (w, h, draw) => {
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      draw(c.getContext('2d'));
      return c;
    };
    const c = part(X.MENU_W, more.h + gap + X.MENU_H, g => {
      g.drawImage(
        part(more.w, more.h, x => X.drawSheet(x, 'more', s)),
        (X.MENU_W - more.w) / 2,
        0,
      );
      g.drawImage(
        part(X.MENU_W, X.MENU_H, x => X.drawMenu(x, s)),
        0,
        more.h + gap,
      );
    });
    return c.toDataURL();
  });
  fs.writeFileSync(readme('vr-menu.png'), Buffer.from(menu.split(',')[1], 'base64'));
  await p.setContent(
    frame(
      'Made for the headset',
      'Flat, 3D, 180° and 360° videos, found automatically. Grab the picture to look around.',
      `<img src="${menu}" style="width:900px;margin-top:10px">
     <div style="display:flex;gap:18px;margin-top:24px;font-size:21px;color:#c9ccd1">
       <span>🎬 Auto format detection</span><span>🏠 See your room around the video</span><span>✋ Grab and drag</span><span>⟳ Rotate, zoom, 3D depth</span></div>`,
    ),
  );
  await p.screenshot({ path: store('screenshot-2-vr-menu.png') });

  // 3. Small promo tile
  await p.setViewport({ width: 440, height: 280 });
  await p.setContent(`<!DOCTYPE html><meta charset="utf-8"><style>body{margin:0;width:440px;height:280px;display:flex;align-items:center;gap:22px;padding:0 30px;box-sizing:border-box;
    background:linear-gradient(135deg,#0d1b2a,#1a1030);font:16px system-ui,"Segoe UI",sans-serif;color:#e8e8ea}</style>
    <img src="${logo}" style="width:150px"><div><div style="font-size:30px;font-weight:700;line-height:1.1">Framecast</div>
    <div style="color:#9aa0a6;margin-top:10px;font-size:17px">Watch web videos in VR<br>with one click</div></div>`);
  await p.screenshot({ path: store('promo-small.png') });

  await b.close();
  console.log('made the store/ and docs/images/ pictures');
})().catch(e => {
  console.error('FAILED', e.message);
  process.exit(1);
});
