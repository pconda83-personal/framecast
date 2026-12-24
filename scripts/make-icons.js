// Makes every icon from the one logo file, design/brand/framecast-logo.svg:
//   extension/icon16/32/48/128.png   the extension's toolbar and store icons
//   app/framecast.ico                the app's window, shortcut and Installed apps icon
//   app/logo.svg, extension/logo.svg copies for the home page and the extension pages
// Each icon is the color logo on a dark rounded tile, so it stands out on light and dark toolbars.
// Run after changing the logo:  node scripts/make-icons.js
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const puppeteer = require(path.join(ROOT, 'node_modules', 'puppeteer-core'));
const CHROME = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  path.join(process.env.LOCALAPPDATA || '', 'Google\\Chrome\\Application\\chrome.exe'),
].find(p => fs.existsSync(p));

const LOGO = fs.readFileSync(path.join(ROOT, 'design', 'brand', 'framecast-logo.svg'), 'utf8');
const EXTENSION_SIZES = [16, 32, 48, 128];
const ICO_SIZES = [16, 24, 32, 48, 64, 128, 256];
const TILE = '#111318'; // the app's dark background

// The logo centred on a rounded tile, size x size pixels.
const tile = size => `<body style="margin:0;background:transparent">
  <div style="width:${size}px;height:${size}px;border-radius:${size * 0.22}px;background:${TILE};
              display:flex;align-items:center;justify-content:center">
    <img src="data:image/svg+xml;base64,${Buffer.from(LOGO).toString('base64')}" style="width:${size * 0.86}px">
  </div></body>`;

// An .ico file holding PNG images (Windows Vista and later read these).
function ico(pngs) {
  const head = Buffer.alloc(6 + 16 * pngs.length);
  head.writeUInt16LE(1, 2);
  head.writeUInt16LE(pngs.length, 4); // type 1 = icon, image count
  let offset = head.length;
  pngs.forEach(({ size, data }, i) => {
    const e = 6 + 16 * i;
    head[e] = size % 256;
    head[e + 1] = size % 256; // 0 means 256
    head.writeUInt16LE(1, e + 4);
    head.writeUInt16LE(32, e + 6); // planes, bits per pixel
    head.writeUInt32LE(data.length, e + 8);
    head.writeUInt32LE(offset, e + 12);
    offset += data.length;
  });
  return Buffer.concat([head, ...pngs.map(p => p.data)]);
}

(async () => {
  const browser = await puppeteer.launch({ executablePath: CHROME, headless: true });
  const page = await browser.newPage();
  const render = async size => {
    await page.setViewport({ width: size, height: size });
    await page.setContent(tile(size));
    return page.screenshot({ omitBackground: true, clip: { x: 0, y: 0, width: size, height: size } });
  };
  for (const size of EXTENSION_SIZES)
    fs.writeFileSync(path.join(ROOT, 'extension', `icon${size}.png`), await render(size));
  const pngs = [];
  for (const size of ICO_SIZES) pngs.push({ size, data: await render(size) });
  fs.writeFileSync(path.join(ROOT, 'app', 'framecast.ico'), ico(pngs));
  await browser.close();
  for (const dir of ['app', 'extension'])
    fs.copyFileSync(path.join(ROOT, 'design', 'brand', 'framecast-logo.svg'), path.join(ROOT, dir, 'logo.svg'));
  console.log('icons made');
})();
