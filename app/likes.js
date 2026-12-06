// Talks to the anonymous like counter (cloud/likes): sends your likes, and reads "Most liked".
// Sends a video's key, link and title, whether it's 18+, and this install's random ID, nothing else
// (PRIVACY.md#likes). Until LIKES_URL is set (the counter is online), nothing is sent at all.
const fs = require('fs');
const path = require('path');
const library = require('./library');
const { DATA } = require('./paths');
const { videoKey } = require('./video-key');
const { log } = require('./log');

const LIKES_URL = 'https://framecast-likes.pconda83.workers.dev';   // cloud/likes, on Cloudflare
const TOP_EVERY = 3600 * 1000;        // read "Most liked" at most once an hour
const TIMEOUT = 5000;
// Likes that didn't get through (offline, or the counter's daily limit on Cloudflare's free plan) wait
// here and are sent again later: before the next like, and when the lists are read. Newest choice per
// video wins, so the totals end up right instead of short.
const PENDING = path.join(DATA, 'likes-pending.json');
const loadPending = () => { try { return JSON.parse(fs.readFileSync(PENDING, 'utf8')); } catch { return {}; } };
const savePending = p => { try { fs.mkdirSync(DATA, { recursive: true }); fs.writeFileSync(PENDING, JSON.stringify(p)); } catch {} };

const ADULT_HOSTS = require('./adult-hosts.json').hosts;

// Is this link 18+: a video you marked 18+, on a site you marked 18+ (or that labels itself adult),
// or on a well-known adult site?
// false for a link that isn't a web address.
function isAdult(url) {
  let host;
  try { host = new URL(url).hostname.replace(/^www\./, ''); } catch { return false; }
  const a = library.adult();
  return a.videos.includes(videoKey(url)) || a.sites.some(s => host === s.host) || ADULT_HOSTS.some(h => host === h || host.endsWith('.' + h));
}

// Posts one like (on) or un-like to the counter. true if it was counted; false to try again later
// (no answer, the counter is full for today, or too many likes this hour). Never fails loudly.
async function post(like) {
  try {
    const r = await fetch(LIKES_URL + '/like', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(TIMEOUT),
      body: JSON.stringify({ ...like, install: library.installId() }),
    });
    if (r.ok || r.status === 400) return true;   // 400: the counter will never take it; don't keep it
    log('like not counted yet (counter answered ' + r.status + '): will try again later');
  } catch (e) { log('like not sent (' + e.message + '): will try again later'); }
  return false;
}
// Sends the likes still waiting, oldest first; keeps any that still don't get through.
async function sendPending() {
  const waiting = loadPending();
  for (const key of Object.keys(waiting)) {
    if (!(await post(waiting[key]))) break;   // still not getting through: leave the rest for later
    delete waiting[key]; savePending(waiting);
    log('sent a like that was waiting');
  }
}

// Sends one like (on) or un-like; if it doesn't get through it waits and is sent again later.
// site: it's a site, not a video (the counter lists sites apart: ?sites=1).
async function send({ name, url, site }, on) {
  if (!LIKES_URL || !library.settings().sharelikes) return;   // Settings → Share my likes is off: likes stay on this PC
  if (!isPublic(url)) return;   // a page on your own network (a NAS, localhost): never shared
  // adult: tagged so the counter only lists it for people who have adult sites turned on.
  const like = { key: videoKey(url), url, title: name, on, adult: isAdult(url), site: site === true };
  showMine(like);   // first, so the page sees it when it reads the lists straight after
  lastLikeAt = Date.now();
  await sendPending();
  if (await post(like)) return;
  const waiting = loadPending();
  delete waiting[like.key]; waiting[like.key] = like;   // newest choice for this video, at the end
  savePending(waiting);
}

// The counter's lists, [{ key, url, title, count, adult }] ([] while it's offline):
//   "Most liked" (/top), read at most once an hour, and "Recently liked" (/recent), every 10 minutes.
// 18+ videos only while adult sites are turned on (App home → Settings): then the counter is asked
// for them too (?adult=1), and any the counter didn't tag but this PC knows are 18+ are tagged here.
const lists = {};
let lastLikeAt = 0;   // a read right after a like could beat the like to the counter: the cache is kept then
// A public web address: not this PC, a .local name or a private network address.
function isPublic(url) {
  let h; try { h = new URL(url).hostname.toLowerCase(); } catch { return false; }
  return !(h === 'localhost' || h.endsWith('.local') || h.endsWith('.localhost') || !h.includes('.') ||
    /^(127|10)\./.test(h) || /^192\.168\./.test(h) || /^172\.(1[6-9]|2\d|3[01])\./.test(h) || /^169\.254\./.test(h) || h.startsWith('['));
}
async function readList(base, every, sites = false) {
  const shown = library.adult().on, q = [shown && 'adult=1', sites && 'sites=1'].filter(Boolean).join('&');
  const path = base + (q ? '?' + q : '');
  const l = lists[path] || (lists[path] = { at: 0, list: [] });
  if (LIKES_URL && Date.now() - l.at > every && (!l.at || Date.now() - lastLikeAt > 10000)) {
    await sendPending().catch(() => {});   // retry likes that were waiting first, so the list has them
    try {
      const r = await fetch(LIKES_URL + path, { signal: AbortSignal.timeout(TIMEOUT) });
      if (r.ok) {
        Object.assign(l, { at: Date.now(), list: await r.json() });
        for (const like of Object.values(loadPending())) showMine(like, l, path);   // still waiting: shown as yours
      }
    } catch (e) { log(path, 'not read from the like counter:', e.message); }
  }
  return l.list.filter(v => /^https?:\/\//.test(v.url))
    .map(v => ({ ...v, adult: !!v.adult || isAdult(v.url) }))
    .filter(v => shown || !v.adult);
}
// Your own like (or un-like) shows in the lists at once: the counter's lists are only read again
// later (Most liked once an hour), and you'd otherwise wonder where your like went. The next read
// replaces this with the counter's own numbers.
// only: one list (with its path) instead of every cached one.
function showMine({ key, url, title, on, adult, site }, only, onlyPath) {
  for (const [path, l] of only ? [[onlyPath, only]] : Object.entries(lists)) {
    if (path.includes('sites=1') !== !!site) continue;   // a site goes in the sites lists only, a video in the videos lists
    const i = l.list.findIndex(v => v.key === key), old = l.list[i];
    const count = (old ? old.count : 0) + (on ? 1 : -1);
    if (old && count > 0 && !on) { l.list[i] = { ...old, count }; continue; }   // taken back: same place
    if (old) l.list.splice(i, 1);
    if (count <= 0) continue;
    const v = { ...(old || { key, url, title: String(title || url), adult }), count };
    if (path.startsWith('/recent')) l.list.unshift(v);   // newest first
    else { l.list.push(v); l.list.sort((a, b) => b.count - a.count); }   // most liked first
  }
}
const mostLiked = () => readList('/top', TOP_EVERY);
const recentlyLiked = () => readList('/recent', 10 * 60 * 1000);
const mostLikedSites = () => readList('/top', TOP_EVERY, true);

module.exports = { send, mostLiked, recentlyLiked, mostLikedSites, isAdult, PENDING };
