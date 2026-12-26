// Your library: favourites, likes, history, settings and adult-content settings (kept in
// library.json in the data folder, so the home page and the player share them), and the
// "up next" list (in memory). Videos are told apart by their key (app/video-key.js): no duplicates.
// app/likes.js shares likes with the anonymous counter, never private ones.
const fs = require('fs');
const crypto = require('crypto');
const path = require('path');
const { DATA } = require('./paths');
const { webUrl } = require('./requests');
const { videoKey } = require('./video-key');

const FILE = path.join(DATA, 'library.json');
const MAX_ITEMS = 1000; // keeps the file small even after years of use
const MAX_HISTORY = 200;

const load = () => {
  try {
    return JSON.parse(fs.readFileSync(FILE, 'utf8'));
  } catch {
    return {};
  }
};
const save = lib => {
  try {
    fs.mkdirSync(DATA, { recursive: true });
    fs.writeFileSync(FILE, JSON.stringify(lib, null, 2));
  } catch {
    /* read-only disk: keep going */
  }
};

// Favourites, likes, history or your own sites (mysites) as [{ name, url }], newest last.
function list(kind) {
  return load()[kind] || [];
}
// Is this video (any link to it) in the list?
const has = (kind, url) => list(kind).some(i => videoKey(i.url) === videoKey(url));

// Adds the video (or site) if it isn't there, removes it if it is. Returns true when it's now in the list.
function toggle(kind, { name, url } = {}) {
  url = webUrl(url);
  if (!url || !['favs', 'likes', 'mysites'].includes(kind)) return false;
  const lib = load(),
    items = lib[kind] || [],
    key = videoKey(url);
  const on = !items.some(i => videoKey(i.url) === key);
  lib[kind] = on
    ? [...items, { name: String(name || url).slice(0, 300), url }].slice(-MAX_ITEMS)
    : items.filter(i => videoKey(i.url) !== key);
  save(lib);
  return on;
}

// History: a video played in VR moves to the end (newest), never listed twice. clear: empties it.
function watched({ name, url } = {}) {
  url = webUrl(url);
  if (!url) return;
  const lib = load(),
    key = videoKey(url);
  lib.history = [
    ...(lib.history || []).filter(i => videoKey(i.url) !== key),
    { name: String(name || url).slice(0, 300), url },
  ].slice(-MAX_HISTORY);
  save(lib);
}
const clearHistory = () => {
  const lib = load();
  lib.history = [];
  save(lib);
};

// A random ID for this install, made once: lets the like counter count one like per install
// per video without knowing who you are (app/likes.js).
function installId() {
  const lib = load();
  if (!lib.install) {
    lib.install = crypto.randomUUID();
    save(lib);
  }
  return lib.install;
}

// Settings: straight = "Go straight to VR" (a video you pick or play casts by itself after a countdown), off by default;
// usage = "Help improve Framecast", the anonymous daily counts (app/usage.js), on unless turned off.
// minclip = "Skip clips shorter than" (seconds, 0-60): previews and ads are never cast (page/videos.js).
// countdown = Go straight to VR's countdown before casting (seconds, 3-30), which you can cancel.
// background = "Ready in the background": Framecast starts with Windows, without a window (app/autostart.js). Off unless
// you turn it on: Framecast and SteamVR open only when you ask (founder, 2026-12-25).
// skipads = "Skip ads": YouTube's Skip is pressed for you. Off: Cast in VR waits until the ad is over (page/ads.js).
// browsertip = the "two browsers" tip on the page bar was read (page/bar.js), so it shows only once.
const SETTINGS = {
  straight: false,
  countdown: 5,
  usage: true,
  sharelikes: true,
  errorlog: true,
  minclip: 30,
  browsertip: false,
  skipads: true,
  privateonly: false,
  background: false,
};
const settings = () => ({ ...SETTINGS, ...load().settings });
function setSetting({ name, value } = {}) {
  if (!(name in SETTINGS)) return settings();
  // minclip and countdown are seconds, kept within their range; the others are on / off.
  const RANGE = { minclip: [0, 60], countdown: [3, 30] };
  value = RANGE[name] ? Math.min(RANGE[name][1], Math.max(RANGE[name][0], Math.round(Number(value) || 0))) : !!value;
  const lib = load();
  lib.settings = { ...lib.settings, [name]: value };
  save(lib);
  return settings();
}

// ---------- Adult (18+) sites ----------
// Hidden every time the app starts. You show them with Settings → Adult sites → On, which always
// needs the 4-digit PIN: the first time you agree to the 18+ terms and choose the PIN; after that
// On asks for it. Off hides them again. The PIN can be changed (while shown), never removed.
// Only a salted hash of the PIN is kept.
// sites: [{ name, url, host, how }], how = 'marked' (by you) or 'detected' (the site's adult label).
// cleared: hosts you unmarked, so a detected label doesn't mark them again.
// labelled: hosts and video keys that say themselves they are 18+. Kept apart from your marks: whatever you
// unmark, these can't be liked (app/likes.js).
// videos: [{ key, name, url }], single videos you marked 18+ (on a site that isn't all adult, such
// as YouTube). Hidden the same way as an 18+ site's videos.
let shown = false; // in memory only: every start begins hidden
const pinHash = (pin, salt) => crypto.scryptSync(String(pin), salt, 32).toString('hex');
const adultOf = lib => ({ pin: null, sites: [], cleared: [], videos: [], labelled: [], ...lib.adult });
const pinRight = (a, pin) =>
  !!a.pin &&
  /^\d{4}$/.test(String(pin)) &&
  crypto.timingSafeEqual(Buffer.from(pinHash(pin, a.pin.salt), 'hex'), Buffer.from(a.pin.hash, 'hex'));

// What the home page needs: shown now (on), agreed before, is there a PIN, and which sites are 18+.
// unlocked is the same as on (kept for the home page's older name).
function adult() {
  const a = adultOf(load());
  return {
    on: shown,
    unlocked: shown,
    agreed: !!a.agreedAt,
    hasPin: !!a.pin,
    sites: a.sites,
    videos: a.videos.map(v => v.key),
  };
}
// Changes and saves the adult settings with fn(settings).
function changeAdult(fn) {
  const lib = load();
  lib.adult = adultOf(lib);
  fn(lib.adult);
  save(lib);
  return adult();
}

const newPin = pin => {
  const salt = crypto.randomBytes(16).toString('hex');
  return { salt, hash: pinHash(pin, salt) };
};

// Show (on: true) or hide (on: false) adult sites for this run. Showing always needs the PIN:
// with none set yet (the first time), agreed: true (the 18+ terms) and pin, a new 4-digit PIN;
// after that, the right pin.
const setAdult = ({ on, agreed, pin } = {}) =>
  changeAdult(a => {
    delete a.on; // older versions kept "on" across starts; now every start begins hidden
    if (!on) {
      shown = false;
      return;
    }
    if (!a.pin) {
      if (!(agreed || a.agreedAt) || !/^\d{4}$/.test(String(pin))) return;
      a.pin = newPin(pin);
      a.agreedAt = a.agreedAt || new Date().toISOString();
    } else if (!pinRight(a, pin)) return;
    shown = true;
  });
// A new 4-digit PIN, only while adult sites are shown (so the old one was entered). Never removed.
const setPin = pin =>
  changeAdult(a => {
    if (shown && /^\d{4}$/.test(String(pin))) a.pin = newPin(pin);
  });
// Shows them with the right PIN. Returns true or false. (The same as setAdult({ on: true, pin }).)
function unlock(pin) {
  return setAdult({ on: true, pin }).on;
}
// Marks a site as 18+ (how: 'marked' or 'detected'), or removes your mark (unmark).
const markAdult = ({ name, url } = {}, how = 'marked') =>
  changeAdult(a => {
    url = webUrl(url);
    if (!url) return;
    const host = new URL(url).hostname.replace(/^www\./, '');
    if (how === 'detected' && a.cleared.includes(host)) return;
    a.cleared = a.cleared.filter(h => h !== host);
    if (!a.sites.some(x => x.host === host))
      a.sites.push({ name: String(name || host).slice(0, 100), url: new URL(url).origin + '/', host, how });
    else if (how === 'marked') a.sites.find(x => x.host === host).how = 'marked'; // your mark wins over a detected one
  });
// Marks one video as 18+ (on: true) or takes your mark off (on: false).
const markAdultVideo = ({ name, url } = {}, on = true) =>
  changeAdult(a => {
    url = webUrl(url);
    if (!url) return;
    const key = videoKey(url);
    a.videos = a.videos.filter(v => v.key !== key);
    if (on) a.videos = [...a.videos, { key, name: String(name || url).slice(0, 300), url }].slice(-MAX_ITEMS);
  });
// The site, or only this video (video: true), says it is 18+.
const labelAdult = ({ url, video } = {}) =>
  changeAdult(a => {
    url = webUrl(url);
    if (!url) return;
    const what = video ? videoKey(url) : new URL(url).hostname.replace(/^www\./, '');
    if (!a.labelled.includes(what)) a.labelled = [...a.labelled, what].slice(-MAX_ITEMS);
  });
function saysAdult(url) {
  const { labelled } = adultOf(load());
  return (
    URL.canParse(url) &&
    (labelled.includes(videoKey(url)) || labelled.includes(new URL(url).hostname.replace(/^www\./, '')))
  );
}
const unmarkAdult = host =>
  changeAdult(a => {
    a.sites = a.sites.filter(x => x.host !== host);
    a.cleared = [...a.cleared, String(host)].slice(-MAX_ITEMS);
  });

module.exports = {
  installId,
  list,
  has,
  toggle,
  watched,
  clearHistory,
  settings,
  setSetting,
  adult,
  setAdult,
  setPin,
  unlock,
  markAdult,
  labelAdult,
  saysAdult,
  unmarkAdult,
  markAdultVideo,
};
