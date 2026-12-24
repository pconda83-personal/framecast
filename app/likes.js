// Talks to the anonymous like counter (cloud/likes): sends your likes, and reads "Most liked".
// Sends a video's key, link and title, and this install's random ID, nothing else (PRIVACY.md#likes).
// Two things keep a video out, and they are not the same (docs/MODERATION.md):
//   Private: you made it private. It is never sent; one you shared before is taken back (takeBackPrivate).
//   Blocked: moderation. Adult sites and titles (app/blocked.js), and what you reported, are never sent or listed. Until LIKES_URL is set (the counter is online), nothing is sent at all.
const fs = require('fs');
const path = require('path');
const library = require('./library');
const { DATA } = require('./paths');
const { videoKey } = require('./video-key');
const { log } = require('./log');
const { isBlocked } = require('./blocked');

const LIKES_URL = 'https://framecast-likes.pconda83.workers.dev'; // cloud/likes, on Cloudflare
const TOP_EVERY = 3600 * 1000; // read "Most liked" at most once an hour
const TIMEOUT = 5000;
// Likes that didn't get through (offline, or the counter's daily limit on Cloudflare's free plan) wait
// here and are sent again later: before the next like, and when the lists are read. Newest choice per
// video wins, so the totals end up right instead of short.
const PENDING = path.join(DATA, 'likes-pending.json');
const loadPending = () => {
  try {
    return JSON.parse(fs.readFileSync(PENDING, 'utf8'));
  } catch {
    return {};
  }
};
const savePending = p => {
  try {
    fs.mkdirSync(DATA, { recursive: true });
    fs.writeFileSync(PENDING, JSON.stringify(p));
  } catch {}
};

// The videos and sites (their keys) this install has shared with the counter. Only these are ever taken
// back: asking the counter to forget one it never had would itself tell it what you keep private.
const SHARED = path.join(DATA, 'likes-shared.json');
// The first time (likes from before this list was kept): every like that was sent then, so all but those
// still waiting, unless Share my likes is off. not: the like being sent right now.
function loadShared(not) {
  try {
    return JSON.parse(fs.readFileSync(SHARED, 'utf8'));
  } catch {
    /* not kept yet */
  }
  const waiting = loadPending();
  const keys = library.settings().sharelikes
    ? library
        .list('likes')
        .filter(l => isPublic(l.url))
        .map(l => videoKey(l.url))
        .filter(k => k !== not && !(waiting[k] && waiting[k].on))
    : [];
  saveShared(keys);
  return keys;
}
const saveShared = keys => {
  try {
    fs.mkdirSync(DATA, { recursive: true });
    fs.writeFileSync(SHARED, JSON.stringify(keys));
  } catch {}
};
const setShared = (key, on) => saveShared([...loadShared(key).filter(k => k !== key), ...(on ? [key] : [])]);

// Is this link hidden on this PC: a video you made private, on a site you made private (or that labels itself
// adult), or blocked by moderation? false for a link that isn't a web address.
function isAdult(url, title) {
  let host;
  try {
    host = new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return false;
  }
  const a = library.adult();
  return a.videos.includes(videoKey(url)) || a.sites.some(s => host === s.host) || isBlocked({ url, title });
}

// Posts one like (on) or un-like to the counter. true if it was counted; false to try again later
// (no answer, the counter is full for today, or too many likes this hour). Never fails loudly.
async function post(like) {
  try {
    const r = await fetch(LIKES_URL + '/like', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(TIMEOUT),
      body: JSON.stringify({ ...like, install: library.installId() }),
    });
    if (r.ok) setShared(like.key, like.on);
    if (r.ok || r.status === 400) return true; // 400: the counter will never take it; don't keep it
    log('like not counted yet (counter answered ' + r.status + '): will try again later');
  } catch (e) {
    log('like not sent (' + e.message + '): will try again later');
  }
  return false;
}
// Sends the likes still waiting, oldest first; keeps any that still don't get through.
async function sendPending() {
  const waiting = loadPending();
  for (const key of Object.keys(waiting)) {
    if (waiting[key].on && isAdult(waiting[key].url, waiting[key].title)) {
      delete waiting[key];
      savePending(waiting);
      continue;
    } // made private while it waited (takeBackPrivate does the rest)
    if (!(await post(waiting[key]))) break; // still not getting through: leave the rest for later
    delete waiting[key];
    savePending(waiting);
    log('sent a like that was waiting');
  }
}

// Takes back the likes you shared before you made the video or site private. After each mark, and when the
// lists are read (so one that didn't get through is tried again). Works with Share my likes off too.
async function takeBackPrivate() {
  if (!LIKES_URL) return;
  const shared = loadShared();
  for (const { name, url } of library.list('likes')) {
    const key = videoKey(url);
    if (!shared.includes(key) || !isAdult(url, name)) continue;
    if (!(await post({ key, url, title: name, on: false }))) return;
    log('took back a like: it is private or blocked now');
  }
}

// Sends one like (on) or un-like; if it doesn't get through it waits and is sent again later.
// site: it's a site, not a video (the counter lists sites apart: ?sites=1).
async function send({ name, url, site }, on) {
  if (!LIKES_URL || !library.settings().sharelikes) return; // Settings → Share my likes is off: likes stay on this PC
  if (!isPublic(url)) return; // a page on your own network (a NAS, localhost): never shared
  const like = { key: videoKey(url), url, title: name, on, site: site === true };
  const shared = loadShared(like.key);
  if (isAdult(url, name) && (on || !shared.includes(like.key))) return; // private or blocked: only on this PC (an un-like still takes back a shared one)
  showMine(like); // first, so the page sees it when it reads the lists straight after
  lastLikeAt = Date.now();
  await sendPending();
  if (await post(like)) {
    if (on && isAdult(url, name)) await takeBackPrivate();
    return;
  } // made private while it was being sent
  const waiting = loadPending();
  delete waiting[like.key];
  waiting[like.key] = like; // newest choice for this video, at the end
  savePending(waiting);
}

// The counter's lists, [{ key, url, title, count }] ([] while it's offline):
//   "Most liked" (/top), read at most once an hour, and "Recently liked" (/recent), every 10 minutes.
// Never an 18+ or private one, whatever Show private says: other people's are never recommended to you.
const lists = {};
let lastLikeAt = 0; // a read right after a like could beat the like to the counter: the cache is kept then
// A public web address: not this PC, a .local name or a private network address.
function isPublic(url) {
  let h;
  try {
    h = new URL(url).hostname.toLowerCase();
  } catch {
    return false;
  }
  return !(
    h === 'localhost' ||
    h.endsWith('.local') ||
    h.endsWith('.localhost') ||
    !h.includes('.') ||
    /^(127|10)\./.test(h) ||
    /^192\.168\./.test(h) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(h) ||
    /^169\.254\./.test(h) ||
    h.startsWith('[')
  );
}
async function readList(base, every, sites = false) {
  const path = base + (sites ? '?sites=1' : '');
  const l = lists[path] || (lists[path] = { at: 0, list: [] });
  if (LIKES_URL && Date.now() - l.at > every && (!l.at || Date.now() - lastLikeAt > 10000)) {
    await takeBackPrivate().catch(() => {});
    await sendReports().catch(() => {});
    await sendPending().catch(() => {}); // retry likes that were waiting first, so the list has them
    try {
      const r = await fetch(LIKES_URL + path, { signal: AbortSignal.timeout(TIMEOUT) });
      if (r.ok) {
        Object.assign(l, { at: Date.now(), list: await r.json() });
        for (const like of Object.values(loadPending())) showMine(like, l, path); // still waiting: shown as yours
      }
    } catch (e) {
      log(path, 'not read from the like counter:', e.message);
    }
  }
  const reported = loadReports();
  return l.list.filter(v => /^https?:\/\//.test(v.url) && !v.adult && !isAdult(v.url, v.title) && !(v.key in reported));
}

// Report on a tile in the shared lists: hidden for you at once, and counted (once per install) by the counter, which
// hides a video from everyone when enough people report it (cloud/likes/worker.mjs). Only its key and your install's
// random ID are sent. Kept as { key: sent? }; one that doesn't get through is sent when the lists are read again.
const REPORTS = path.join(DATA, 'reported.json');
const loadReports = () => {
  try {
    return JSON.parse(fs.readFileSync(REPORTS, 'utf8'));
  } catch {
    return {};
  }
};
const saveReports = r => {
  try {
    fs.mkdirSync(DATA, { recursive: true });
    fs.writeFileSync(REPORTS, JSON.stringify(r));
  } catch {}
};
async function sendReports() {
  for (const [key, sent] of Object.entries(loadReports())) {
    if (sent) continue;
    const r = await fetch(LIKES_URL + '/report', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(TIMEOUT),
      body: JSON.stringify({ key, install: library.installId() }),
    });
    if (!r.ok && r.status !== 400) return log('report not sent yet (counter answered ' + r.status + ')');
    saveReports({ ...loadReports(), [key]: true });
  }
}
async function reportVideo({ url } = {}) {
  if (!url || !isPublic(url)) return 'bad url';
  const key = videoKey(url),
    reported = loadReports();
  if (!(key in reported)) saveReports({ ...reported, [key]: false });
  await sendReports().catch(e => log('report not sent (' + e.message + '): will try again later'));
  return 'ok';
}
// Your own like (or un-like) shows in the lists at once: the counter's lists are only read again
// later (Most liked once an hour), and you'd otherwise wonder where your like went. The next read
// replaces this with the counter's own numbers.
// only: one list (with its path) instead of every cached one.
function showMine({ key, url, title, on, site }, only, onlyPath) {
  for (const [path, l] of only ? [[onlyPath, only]] : Object.entries(lists)) {
    if (path.includes('sites=1') !== !!site) continue; // a site goes in the sites lists only, a video in the videos lists
    const i = l.list.findIndex(v => v.key === key),
      old = l.list[i];
    const count = (old ? old.count : 0) + (on ? 1 : -1);
    if (old && count > 0 && !on) {
      l.list[i] = { ...old, count };
      continue;
    } // taken back: same place
    if (old) l.list.splice(i, 1);
    if (count <= 0) continue;
    const v = { ...(old || { key, url, title: String(title || url) }), count };
    if (path.startsWith('/recent'))
      l.list.unshift(v); // newest first
    else {
      l.list.push(v);
      l.list.sort((a, b) => b.count - a.count);
    } // most liked first
  }
}
const mostLiked = () => readList('/top', TOP_EVERY);
const recentlyLiked = () => readList('/recent', 10 * 60 * 1000);
const mostLikedSites = () => readList('/top', TOP_EVERY, true);

module.exports = {
  send,
  mostLiked,
  recentlyLiked,
  mostLikedSites,
  takeBackPrivate,
  reportVideo,
  isAdult,
  PENDING,
  SHARED,
  REPORTS,
};
