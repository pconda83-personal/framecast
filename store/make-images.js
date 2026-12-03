// Makes the Chrome Web Store images in this folder from the real app:
//   screenshot-1-home.png (1280x800), screenshot-2-vr-menu.png (1280x800), promo-small.png (440x280)
// Run:  node store/make-images.js
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');
const APP = path.join(__dirname, '..');
const puppeteer = require(path.join(APP, 'node_modules', 'puppeteer-core'));
const CHROME = ['C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', 'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  path.join(process.env.LOCALAPPDATA || '', 'Google\\Chrome\\Application\\chrome.exe')].find(p => fs.existsSync(p));
const out = f => path.join(__dirname, f);
const icon = 'data:image/png;base64,' + fs.readFileSync(path.join(APP, 'chrome-extension', 'icon128.png')).toString('base64');

const frame = (title, sub, body) => `<!DOCTYPE html><meta charset="utf-8"><style>
  body { margin: 0; width: 1280px; height: 800px; background: linear-gradient(135deg, #0d1b2a, #111318 55%, #1a1030);
         font: 16px system-ui, "Segoe UI", sans-serif; color: #e8e8ea; display: flex; flex-direction: column; align-items: center; }
  h1 { font-size: 40px; margin: 48px 0 6px; } p.sub { color: #9aa0a6; font-size: 20px; margin: 0 0 30px; }
</style><h1>${title}</h1><p class="sub">${sub}</p>${body}`;

(async () => {
  const b = await puppeteer.launch({ executablePath: CHROME, headless: true,
    args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', `--user-data-dir=${path.join(process.env.TEMP || __dirname, 'xrvp-store-images')}`] });
  const p = await b.newPage();

  // 1. The app's home page, inside a frame
  await p.setViewport({ width: 1100, height: 900, deviceScaleFactor: 1 });
  await p.goto(pathToFileURL(path.join(APP, 'start.html')).href);
  const home = await p.screenshot({ encoding: 'base64' });
  await p.setViewport({ width: 1280, height: 800 });
  await p.setContent(frame('Click the extension on any video', 'It opens in XR Video Player on your PC and starts VR in SteamVR',
    `<img src="data:image/png;base64,${home}" style="width:880px;height:600px;object-fit:cover;object-position:top;border-radius:14px;box-shadow:0 20px 60px #0009;border:1px solid #2f3238">`));
  await p.screenshot({ path: out('screenshot-1-home.png') });

  // 2. The VR menu, drawn by the app's own code
  await p.evaluateOnNewDocument(fs.readFileSync(path.join(APP, 'inject.js'), 'utf8'));
  await p.goto(pathToFileURL(path.join(APP, 'start.html')).href);
  const menu = await p.evaluate(() => {
    const X = window.__xrvp, c = document.createElement('canvas'); c.width = X.MENU_W; c.height = X.MENU_H;
    X.drawMenu(c.getContext('2d'), { paused: false, modeLabel: '180\u00b0 3D', hover: 'mode', canSee: true, room: true, see: false,
      time: 754, duration: 1830, fraction: 0.41, sphere: true, stereo: true, zoom: 1, depth: 0, yaw: 0, rot: 0, kind: 'sphere' });
    return c.toDataURL();
  });
  await p.setContent(frame('Made for the headset', 'Flat, 3D, 180\u00b0 and 360\u00b0 videos, found automatically. Grab the picture to look around.',
    `<img src="${menu}" style="width:1150px;border-radius:14px;box-shadow:0 20px 60px #0009;margin-top:110px">
     <div style="display:flex;gap:18px;margin-top:80px;font-size:21px;color:#c9ccd1">
       <span>🎬 Auto format detection</span><span>🏠 See your room around the video</span><span>✋ Grab and drag</span><span>⟳ Rotate, zoom, 3D depth</span></div>`));
  await p.screenshot({ path: out('screenshot-2-vr-menu.png') });

  // 3. Small promo tile
  await p.setViewport({ width: 440, height: 280 });
  await p.setContent(`<!DOCTYPE html><meta charset="utf-8"><style>body{margin:0;width:440px;height:280px;display:flex;align-items:center;gap:22px;padding:0 30px;box-sizing:border-box;
    background:linear-gradient(135deg,#0d1b2a,#1a1030);font:16px system-ui,"Segoe UI",sans-serif;color:#e8e8ea}</style>
    <img src="${icon}" style="width:110px;height:110px"><div><div style="font-size:30px;font-weight:700;line-height:1.1">XR Video Player</div>
    <div style="color:#9aa0a6;margin-top:10px;font-size:17px">Watch web videos in VR<br>with one click</div></div>`);
  await p.screenshot({ path: out('promo-small.png') });

  await b.close();
  console.log('made', ['screenshot-1-home.png', 'screenshot-2-vr-menu.png', 'promo-small.png'].join(', '));
})().catch(e => { console.error('FAILED', e.message); process.exit(1); });
