// Makes the pictures of the real app (run after the look changes:  node scripts/make-store-images.js):
//   store/        Chrome Web Store: screenshot-1-home.png, screenshot-2-vr-menu.png (1280x800), promo-small.png (440x280)
//   docs/images/  README: home.png, extension-card.png, vr-menu.png
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');
const APP = path.join(__dirname, '..');
const puppeteer = require(path.join(APP, 'node_modules', 'puppeteer-core'));
const CHROME = ['C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', 'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  path.join(process.env.LOCALAPPDATA || '', 'Google\\Chrome\\Application\\chrome.exe')].find(p => fs.existsSync(p));
const store = f => path.join(APP, 'store', f);
const readme = f => path.join(APP, 'docs', 'images', f);
const fileUrl = (...parts) => pathToFileURL(path.join(APP, ...parts)).href;
const logo = 'data:image/svg+xml;base64,' + fs.readFileSync(path.join(APP, 'design', 'brand', 'framecast-logo.svg')).toString('base64');
const wait = ms => new Promise(r => setTimeout(r, ms));

// A store picture: a title and a line of text over a dark background, then the body.
const frame = (title, sub, body) => `<!DOCTYPE html><meta charset="utf-8"><style>
  body { margin: 0; width: 1280px; height: 800px; background: linear-gradient(135deg, #0d1b2a, #111318 55%, #1a1030);
         font: 16px system-ui, "Segoe UI", sans-serif; color: #e8e8ea; display: flex; flex-direction: column; align-items: center; }
  h1 { font-size: 40px; margin: 48px 0 6px; } p.sub { color: #9aa0a6; font-size: 20px; margin: 0 0 30px; }
</style><h1>${title}</h1><p class="sub">${sub}</p>${body}`;

(async () => {
  fs.mkdirSync(path.dirname(readme('x')), { recursive: true });
  const b = await puppeteer.launch({ executablePath: CHROME, headless: true,
    args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', `--user-data-dir=${path.join(process.env.TEMP || __dirname, 'framecast-images')}`] });
  const p = await b.newPage();

  // 1. The app's home page (dark theme), with a pretend app that has watched two of the top videos
  await p.evaluateOnNewDocument(() => {
    window.__xrvpApp = async a => a === 'history' ? window.VR_TOP[0].items.slice(3, 5).map(([name, url]) => ({ name, url }))
      : a === 'adult' ? { on: false, sites: [] } : a === 'settings' ? { straight: false } : a === 'favs' || a === 'mostliked' ? [] : null;
  });
  await p.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'dark' }]);
  await p.setViewport({ width: 1280, height: 800 });
  await p.goto(fileUrl('app', 'start.html'));
  await wait(2000);   // the video thumbnails load from YouTube
  await p.screenshot({ path: readme('home.png') });
  const home = await p.screenshot({ encoding: 'base64' });
  await p.setContent(frame('Click the extension on any video', 'It opens in Framecast on your PC and starts VR in SteamVR',
    `<img src="data:image/png;base64,${home}" style="width:900px;border-radius:14px;box-shadow:0 20px 60px #0009;border:1px solid #2f3238">`));
  await p.screenshot({ path: store('screenshot-1-home.png') });

  // 2. The VR player bar with its More sheet open above it, drawn by the app's own code
  await p.evaluateOnNewDocument(require(path.join(APP, 'page'))());
  await p.goto(fileUrl('app', 'start.html'));
  const menu = await p.evaluate(() => {
    const X = window.__xrvp, more = X.SHEETS.more, gap = 30;
    const s = { paused: false, modeLabel: '180° 3D', hover: 'more', canSee: true, room: true, see: false, title: 'Swiss Alps Hike: North Face Trail',
      time: 754, duration: 1830, fraction: 0.41, sphere: true, stereo: true, zoom: 1, depth: 0, yaw: 0, rot: 0, kind: 'sphere',
      modeId: '180sbs', saved: { like: true, fav: false }, rate: 1, pinned: false };
    const part = (w, h, draw) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d')); return c; };
    const c = part(X.MENU_W, more.h + gap + X.MENU_H, g => {
      g.drawImage(part(more.w, more.h, x => X.drawSheet(x, 'more', s)), (X.MENU_W - more.w) / 2, 0);
      g.drawImage(part(X.MENU_W, X.MENU_H, x => X.drawMenu(x, s)), 0, more.h + gap);
    });
    return c.toDataURL();
  });
  fs.writeFileSync(readme('vr-menu.png'), Buffer.from(menu.split(',')[1], 'base64'));
  await p.setContent(frame('Made for the headset', 'Flat, 3D, 180° and 360° videos, found automatically. Grab the picture to look around.',
    `<img src="${menu}" style="width:900px;margin-top:10px">
     <div style="display:flex;gap:18px;margin-top:24px;font-size:21px;color:#c9ccd1">
       <span>🎬 Auto format detection</span><span>🏠 See your room around the video</span><span>✋ Grab and drag</span><span>⟳ Rotate, zoom, 3D depth</span></div>`));
  await p.screenshot({ path: store('screenshot-2-vr-menu.png') });

  // 3. The extension's card on a light page (the page shows through the glass), with a pretend
  //    Chrome that has found a VR180 video. No countdown in the picture.
  const card = await b.newPage();
  await card.setViewport({ width: 560, height: 300, deviceScaleFactor: 2 });
  await card.goto(fileUrl('extension', 'launch.html'));   // any extension-folder page, so card.js can load the font
  await card.evaluate(() => {
    document.head.innerHTML = '<meta charset="utf-8">';
    document.body.style.cssText = 'margin:0;background:#fff;font:15px system-ui,sans-serif;color:#202124;overflow:hidden';
    document.body.innerHTML = `<div style="margin:24px;height:200px;border-radius:12px;background:linear-gradient(120deg,#7dd3fc,#a7f3d0 45%,#fde68a)"></div>
      <div style="margin:0 24px;font-weight:600;font-size:18px">Swiss Alps Hike: North Face Trail 8K VR180</div>`;
    window.chrome = { storage: { local: { get: async () => ({ seenCountdown: true }), set: async () => {} } }, runtime: { getURL: p => p, sendMessage: async () => ({ video: { title: 'Swiss Alps Hike: North Face Trail 8K VR180', mode: '180sbs', by: 'picture' } }) } };
    window.setTimeout = () => 0;
  });
  await card.addScriptTag({ path: path.join(APP, 'extension', 'look.js') });   // as background.js does
  await card.addScriptTag({ path: path.join(APP, 'extension', 'card.js') });
  await wait(500);
  await card.screenshot({ path: readme('extension-card.png') });

  // 4. Small promo tile
  await p.setViewport({ width: 440, height: 280 });
  await p.setContent(`<!DOCTYPE html><meta charset="utf-8"><style>body{margin:0;width:440px;height:280px;display:flex;align-items:center;gap:22px;padding:0 30px;box-sizing:border-box;
    background:linear-gradient(135deg,#0d1b2a,#1a1030);font:16px system-ui,"Segoe UI",sans-serif;color:#e8e8ea}</style>
    <img src="${logo}" style="width:150px"><div><div style="font-size:30px;font-weight:700;line-height:1.1">Framecast</div>
    <div style="color:#9aa0a6;margin-top:10px;font-size:17px">Watch web videos in VR<br>with one click</div></div>`);
  await p.screenshot({ path: store('promo-small.png') });

  await b.close();
  console.log('made the store/ and docs/images/ pictures');
})().catch(e => { console.error('FAILED', e.message); process.exit(1); });
