// Your library: favourites and likes (kept in library.json in the data folder, so the home page
// and the player share them), and the "up next" list (kept in memory while the app runs).
// Likes stay on this PC for now; the anonymous like counter comes later (docs/REBUILD.md, step 8).
const fs = require('fs');
const path = require('path');
const { DATA } = require('./paths');
const { webUrl } = require('./requests');

const FILE = path.join(DATA, 'library.json');
const MAX_ITEMS = 1000;   // keeps the file small even after years of use

const load = () => { try { return JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch { return {}; } };
const save = lib => { try { fs.mkdirSync(DATA, { recursive: true }); fs.writeFileSync(FILE, JSON.stringify(lib, null, 2)); } catch { /* read-only disk: keep going */ } };

// Favourites or likes as [{ name, url }], newest last.
function list(kind) { return load()[kind] || []; }

// Adds the item if it isn't there, removes it if it is. Returns true when it's now in the list.
function toggle(kind, { name, url } = {}) {
  url = webUrl(url);
  if (!url || !['favs', 'likes'].includes(kind)) return false;
  const lib = load(), items = lib[kind] || [];
  const on = !items.some(i => i.url === url);
  lib[kind] = on ? [...items, { name: String(name || url).slice(0, 300), url }].slice(-MAX_ITEMS) : items.filter(i => i.url !== url);
  save(lib);
  return on;
}

// Up next: the list a video was started from on the home page (a site group, Top videos or
// Favourites), so the player's previous/next buttons can move along it.
let queue = { urls: [], at: -1 };
function setQueue(urls, at) {
  urls = (Array.isArray(urls) ? urls : []).map(webUrl).filter(Boolean);
  queue = { urls, at: Number.isInteger(at) && at >= 0 && at < urls.length ? at : -1 };
}
// The next (step 1) or previous (step -1) address, or null at either end / without a list.
function step(by) {
  const at = queue.at + by;
  if (queue.at < 0 || at < 0 || at >= queue.urls.length) return null;
  queue.at = at;
  return queue.urls[at];
}

module.exports = { list, toggle, setQueue, step };
