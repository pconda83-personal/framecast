// Pictures for the home screen's tiles. When a page has been showing for a moment, the app takes a
// small screenshot of its video (or of the whole page, for a site with no video yet) and keeps it
// here, one per video and one per site. Tiles without a picture of their own use their site's.
// Kept on this PC only (DATA/thumbs), small JPEGs, the oldest removed past MAX.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { DATA } = require('./paths');
const { videoKey } = require('./video-key');

const DIR = path.join(DATA, 'thumbs');
const MAX = 400;
const WIDTH = 384; // pixels across: sharp enough for the largest tile

const hostOf = url => {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
};
const file = id => path.join(DIR, crypto.createHash('sha1').update(id).digest('hex') + '.jpg');

// Takes the picture from the app's page: rect is the video's place on screen, or null for the whole page.
async function capture(page, url, rect) {
  const view = await page.evaluate('({ width: innerWidth, height: innerHeight })'); // the page's visible size
  const r = rect && rect.width > 100 && rect.height > 60 ? rect : { x: 0, y: 0, ...view };
  const x = Math.max(0, r.x),
    y = Math.max(0, r.y);
  const clip = { x, y, width: Math.min(r.width, view.width - x), height: Math.min(r.height, view.height - y) };
  clip.scale = WIDTH / clip.width;
  const jpg = await page.screenshot({ type: 'jpeg', quality: 70, clip });
  fs.mkdirSync(DIR, { recursive: true });
  fs.writeFileSync(file('site:' + hostOf(url)), jpg);
  if (rect) fs.writeFileSync(file('video:' + videoKey(url)), jpg); // a video: its own picture too
  tidy();
}

// The pictures for these links, as data: addresses ({ url: 'data:image/jpeg;base64,…' }); a link
// with no picture of its own gets its site's, and one with neither is left out.
function forUrls(urls) {
  const out = {};
  for (const url of (Array.isArray(urls) ? urls : []).slice(0, 100)) {
    const f = [file('video:' + videoKey(url)), file('site:' + hostOf(url))].find(p => fs.existsSync(p));
    if (f) out[url] = 'data:image/jpeg;base64,' + fs.readFileSync(f).toString('base64');
  }
  return out;
}

// Keeps the folder small: past MAX pictures, the oldest go.
function tidy() {
  const all = fs.readdirSync(DIR).map(n => ({ p: path.join(DIR, n), t: fs.statSync(path.join(DIR, n)).mtimeMs }));
  all
    .sort((a, b) => b.t - a.t)
    .slice(MAX)
    .forEach(f => fs.rmSync(f.p, { force: true }));
}

module.exports = { capture, forUrls };
