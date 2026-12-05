// Your library: favourites, likes, history, settings and adult-content settings (kept in
// library.json in the data folder, so the home page and the player share them), and the
// "up next" list (in memory). Videos are told apart by their key (app/video-key.js): no duplicates.
// Likes stay on this PC for now; the anonymous like counter comes later (docs/REBUILD.md, step 8).
const fs = require('fs');
const crypto = require('crypto');
const path = require('path');
const { DATA } = require('./paths');
const { webUrl } = require('./requests');
const { videoKey } = require('./video-key');

const FILE = path.join(DATA, 'library.json');
const MAX_ITEMS = 1000;   // keeps the file small even after years of use
const MAX_HISTORY = 200;

const load = () => { try { return JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch { return {}; } };
const save = lib => { try { fs.mkdirSync(DATA, { recursive: true }); fs.writeFileSync(FILE, JSON.stringify(lib, null, 2)); } catch { /* read-only disk: keep going */ } };

// Favourites, likes or history as [{ name, url }], newest last.
function list(kind) { return load()[kind] || []; }
// Is this video (any link to it) in the list?
const has = (kind, url) => list(kind).some(i => videoKey(i.url) === videoKey(url));

// Adds the video if it isn't there, removes it if it is. Returns true when it's now in the list.
function toggle(kind, { name, url } = {}) {
  url = webUrl(url);
  if (!url || !['favs', 'likes'].includes(kind)) return false;
  const lib = load(), items = lib[kind] || [], key = videoKey(url);
  const on = !items.some(i => videoKey(i.url) === key);
  lib[kind] = on ? [...items, { name: String(name || url).slice(0, 300), url }].slice(-MAX_ITEMS) : items.filter(i => videoKey(i.url) !== key);
  save(lib);
  return on;
}

// History: a video played in VR moves to the end (newest), never listed twice. clear: empties it.
function watched({ name, url } = {}) {
  url = webUrl(url);
  if (!url) return;
  const lib = load(), key = videoKey(url);
  lib.history = [...(lib.history || []).filter(i => videoKey(i.url) !== key), { name: String(name || url).slice(0, 300), url }].slice(-MAX_HISTORY);
  save(lib);
}
const clearHistory = () => { const lib = load(); lib.history = []; save(lib); };

// A random ID for this install, made once: lets the like counter count one like per install
// per video without knowing who you are (app/likes.js).
function installId() {
  const lib = load();
  if (!lib.install) { lib.install = crypto.randomUUID(); save(lib); }
  return lib.install;
}

// Settings: straight = "Go straight to VR" (picking a video skips its page), off by default;
// usage = "Help improve Framecast", the anonymous daily counts (app/usage.js), on unless turned off.
const SETTINGS = { straight: false, usage: true, sharelikes: true, errorlog: true };
const settings = () => ({ ...SETTINGS, ...load().settings });
function setSetting({ name, value } = {}) {
  if (!(name in SETTINGS)) return settings();
  const lib = load(); lib.settings = { ...lib.settings, [name]: !!value }; save(lib);
  return settings();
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

// ---------- Adult (18+) sites ----------
// Off by default; turning on needs the 18+ agreement. An optional 4-digit PIN keeps them hidden
// until it's entered; they lock again when the app closes. Only a salted hash of the PIN is kept.
// sites: [{ name, url, host, how }], how = 'marked' (by you) or 'detected' (the site's adult label).
// cleared: hosts you unmarked, so a detected label doesn't mark them again.
let unlocked = false;   // in memory only: closing the app locks again
const pinHash = (pin, salt) => crypto.scryptSync(String(pin), salt, 32).toString('hex');
const adultOf = lib => ({ on: false, pin: null, sites: [], cleared: [], ...lib.adult });

// What the home page needs: is it on, is there a PIN, is it unlocked, and which sites are 18+.
function adult() {
  const a = adultOf(load());
  return { on: a.on, hasPin: !!a.pin, unlocked: a.on && (!a.pin || unlocked), sites: a.sites };
}
// Changes and saves the adult settings with fn(settings).
function changeAdult(fn) { const lib = load(); lib.adult = adultOf(lib); fn(lib.adult); save(lib); return adult(); }

// Turning on needs agreed: true (the 18+ agreement). Turning off also removes the PIN.
const setAdult = ({ on, agreed } = {}) => changeAdult(a => {
  if (on && !agreed) return;
  a.on = !!on; if (on) a.agreedAt = new Date().toISOString(); else a.pin = null;
});
// A 4-digit PIN, or '' to remove it. Setting one leaves this run unlocked.
const setPin = pin => changeAdult(a => {
  if (pin === '') { a.pin = null; return; }
  if (!a.on || !/^\d{4}$/.test(String(pin))) return;
  const salt = crypto.randomBytes(16).toString('hex');
  a.pin = { salt, hash: pinHash(pin, salt) }; unlocked = true;
});
// Unlocks with the right PIN. Returns true or false.
function unlock(pin) {
  const a = adultOf(load());
  unlocked = !!a.pin && /^\d{4}$/.test(String(pin)) && crypto.timingSafeEqual(Buffer.from(pinHash(pin, a.pin.salt), 'hex'), Buffer.from(a.pin.hash, 'hex'));
  return unlocked;
}
// Marks a site as 18+ (how: 'marked' or 'detected'), or removes your mark (unmark).
const markAdult = ({ name, url } = {}, how = 'marked') => changeAdult(a => {
  url = webUrl(url);
  if (!url) return;
  const host = new URL(url).hostname.replace(/^www\./, '');
  if (how === 'detected' && a.cleared.includes(host)) return;
  a.cleared = a.cleared.filter(h => h !== host);
  if (!a.sites.some(x => x.host === host)) a.sites.push({ name: String(name || host).slice(0, 100), url: new URL(url).origin + '/', host, how });
  else if (how === 'marked') a.sites.find(x => x.host === host).how = 'marked';   // your mark wins over a detected one
});
const unmarkAdult = host => changeAdult(a => { a.sites = a.sites.filter(x => x.host !== host); a.cleared = [...a.cleared, String(host)].slice(-MAX_ITEMS); });

module.exports = { installId, list, has, toggle, watched, clearHistory, settings, setSetting, setQueue, step, adult, setAdult, setPin, unlock, markAdult, unmarkAdult };
