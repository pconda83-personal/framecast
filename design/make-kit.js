// Builds the design hand-off kit: screenshots of every screen, rendered from the real code, plus the
// UI source files and the brief, zipped as dist/XR-Video-Player-design-kit.zip
// Run:  node design/make-kit.js
const fs = require('fs');
const path = require('path');
const http = require('http');
const { pathToFileURL } = require('url');
const { execFileSync } = require('child_process');
const APP = path.join(__dirname, '..');
const puppeteer = require(path.join(APP, 'node_modules', 'puppeteer-core'));
const CHROME = ['C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', 'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  path.join(process.env.LOCALAPPDATA || '', 'Google\\Chrome\\Application\\chrome.exe')].find(p => fs.existsSync(p));
const SHOTS = path.join(__dirname, 'screens');
const INJECT = require(path.join(APP, 'page'))();
const START = pathToFileURL(path.join(APP, 'start.html')).href;
const shot = f => path.join(SHOTS, f);

// A stand-in web page with a playing video (a moving gradient), for showing the in-page panel.
const VIDEO_PAGE = `<!DOCTYPE html><meta charset="utf-8"><title>Example video site</title>
<body style="margin:0;font:15px system-ui;background:#fafafa;color:#222">
<div style="height:56px;background:#fff;border-bottom:1px solid #ddd;display:flex;align-items:center;padding:0 20px;font-weight:700">ExampleTube</div>
<div style="padding:20px"><video id=v width=900 height=506 muted autoplay loop style="background:#000;border-radius:12px"></video>
<h2 style="margin:14px 0 4px">Iceland & Beyond: VR180 Showreel (8K)</h2><div style="color:#666">1.2M views · example page</div></div>
<script>const c=document.createElement('canvas');c.width=1920;c.height=1080;const g=c.getContext('2d');let t=0;
setInterval(()=>{t+=.02;const gr=g.createLinearGradient(0,0,1920,1080);gr.addColorStop(0,'hsl('+(200+40*Math.sin(t))+',60%,35%)');gr.addColorStop(1,'hsl('+(260+40*Math.cos(t))+',60%,20%)');
g.fillStyle=gr;g.fillRect(0,0,1920,1080);g.fillStyle='rgba(255,255,255,.85)';g.beginPath();g.arc(960+400*Math.sin(t),540,120,0,7);g.fill();},40);
v.srcObject=c.captureStream(25);</script>`;
const ROBOT_PAGE = '<!DOCTYPE html><meta charset="utf-8"><title>Just a moment...</title><body style="font:16px system-ui;padding:80px;text-align:center"><h2>Verify you are human</h2><p>example.com needs to review the security of your connection before proceeding.</p>';

(async () => {
  fs.rmSync(SHOTS, { recursive: true, force: true }); fs.mkdirSync(SHOTS, { recursive: true });
  const site = http.createServer((q, r) => { r.writeHead(200, { 'Content-Type': 'text/html' }); r.end(q.url === '/robot' ? ROBOT_PAGE : VIDEO_PAGE); });
  await new Promise(r => site.listen(0, '127.0.0.1', r));
  const base = 'http://127.0.0.1:' + site.address().port;
  const b = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader',
    '--autoplay-policy=no-user-gesture-required', `--user-data-dir=${path.join(process.env.TEMP || __dirname, 'xrvp-design-kit')}`] });
  const p = await b.newPage();
  await p.setViewport({ width: 1280, height: 860 });
  p.on('pageerror', e => console.log('page error:', e.message.slice(0, 160)));
  await p.exposeFunction('__xrvpApp', () => 'C:\\XR Video Player\\chrome-extension');   // so app-only buttons show as in the app
  await p.exposeFunction('__xrvpLog', () => {});

  // 1-3. The app's home page
  await p.goto(START); await p.screenshot({ path: shot('01-home-full.png'), fullPage: true });
  await p.goto(START + '?welcome=1'); await p.screenshot({ path: shot('02-home-first-run.png') });
  await p.goto(START + '?' + new URLSearchParams({ confirm: 'https://www.example.com/watch?v=abc', kind: 'page' })); await p.screenshot({ path: shot('03-home-confirm-link.png') });

  // 4-6. The panel the app adds to every web page (top-right)
  await p.evaluateOnNewDocument(INJECT);
  await p.goto(base + '/video'); await new Promise(r => setTimeout(r, 2500));
  await p.screenshot({ path: shot('04-panel-on-a-video-page.png') });
  await p.evaluate(() => [...document.querySelectorAll('[data-xrvp]')][0].shadowRoot.querySelector('.helpbtn').click());
  await new Promise(r => setTimeout(r, 300)); await p.screenshot({ path: shot('05-panel-controls-open.png') });
  await p.goto(base + '/robot'); await new Promise(r => setTimeout(r, 4000)); await p.waitForFunction(() => { const h = document.querySelector('[data-xrvp]'); return h && h.shadowRoot.querySelector('.inchrome').style.display !== 'none'; }, { timeout: 10000 }).catch(() => {});
  await p.screenshot({ path: shot('06-panel-robot-check.png') });

  // 7-9. In the headset: the VR menu and help panel (canvas textures, drawn by inject.js)
  const draws = await p.evaluate(() => {
    const X = window.__xrvp, out = {};
    const menu = s => { const c = document.createElement('canvas'); c.width = X.MENU_W; c.height = X.MENU_H; X.drawMenu(c.getContext('2d'), s); return c.toDataURL(); };
    const base = { paused: false, modeLabel: '180\u00b0 3D', hover: null, canSee: true, room: false, see: false, time: 754, duration: 1830, fraction: 0.41, sphere: true, stereo: true, zoom: 1, depth: 0, yaw: 0, rot: 0, kind: 'sphere' };
    out.menu = menu({ ...base, hover: 'mode' });
    out.menuStates = menu({ ...base, paused: true, modeLabel: 'Flat 2D', kind: 'screen', sphere: false, stereo: false, room: true, rot: 1, hover: 'room' });
    const h = document.createElement('canvas'); h.width = X.HELP_W; h.height = X.HELP_H; X.drawHelp(h.getContext('2d')); out.help = h.toDataURL();
    return out;
  });
  const save = (f, d) => fs.writeFileSync(shot(f), Buffer.from(d.split(',')[1], 'base64'));
  save('07-vr-menu.png', draws.menu); save('08-vr-menu-states.png', draws.menuStates); save('09-vr-help.png', draws.help);

  // 10-11. The Chrome extension: the page it shows when the app isn't running, and its icons
  const p2 = await b.newPage(); await p2.setViewport({ width: 1000, height: 640 });
  await p2.goto(pathToFileURL(path.join(APP, 'chrome-extension', 'launch.html')).href + '?title=Iceland%20%26%20Beyond');
  await p2.screenshot({ path: shot('10-extension-app-not-running.png') });
  const icon = s => 'data:image/png;base64,' + fs.readFileSync(path.join(APP, 'chrome-extension', `icon${s}.png`)).toString('base64');
  await p2.setContent(`<body style="margin:0;display:flex;font:14px system-ui">${['#f1f3f4', '#202124'].map(bg => `<div style="background:${bg};color:${bg === '#202124' ? '#eee' : '#222'};padding:30px;display:flex;gap:30px;align-items:end">
    ${[16, 32, 48, 128].map(s => `<div style="text-align:center"><img src="${icon(s)}" width=${s} height=${s}><div>${s}px</div></div>`).join('')}</div>`).join('')}</body>`);
  await p2.setViewport({ width: 1000, height: 220 }); await p2.screenshot({ path: shot('11-extension-icons.png') });
  await b.close(); site.close();

  // Zip: brief + screens + the UI source files + store images
  const DIST = path.join(APP, 'dist'), KIT = path.join(DIST, 'design-kit');
  fs.rmSync(KIT, { recursive: true, force: true }); fs.mkdirSync(path.join(KIT, 'source'), { recursive: true });
  fs.copyFileSync(path.join(__dirname, 'DESIGN-BRIEF.md'), path.join(KIT, 'DESIGN-BRIEF.md'));
  fs.cpSync(SHOTS, path.join(KIT, 'screens'), { recursive: true });
  for (const f of ['start.html', 'vr-videos.js', 'xr-player.ico']) fs.copyFileSync(path.join(APP, f), path.join(KIT, 'source', f));
  fs.writeFileSync(path.join(KIT, 'source', 'inject.js'), INJECT);   // the page script, joined from page/*.js
  fs.cpSync(path.join(APP, 'chrome-extension'), path.join(KIT, 'source', 'chrome-extension'), { recursive: true });
  fs.mkdirSync(path.join(KIT, 'store'));
  for (const f of fs.readdirSync(path.join(APP, 'store')).filter(f => f.endsWith('.png'))) fs.copyFileSync(path.join(APP, 'store', f), path.join(KIT, 'store', f));
  const ZIP = path.join(DIST, 'XR-Video-Player-design-kit.zip'); fs.rmSync(ZIP, { force: true });
  execFileSync(path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe'), ['-a', '-c', '-f', ZIP, ...fs.readdirSync(KIT)], { cwd: KIT });
  console.log('screens:', fs.readdirSync(SHOTS).join(', '));
  console.log(`kit: ${ZIP} (${(fs.statSync(ZIP).size / 1048576).toFixed(1)} MB)`);
})().catch(e => { console.error('FAILED', e.message); process.exit(1); });
