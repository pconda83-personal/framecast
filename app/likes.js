// Talks to the anonymous like counter (cloud/likes): sends your likes, and reads "Most liked".
// Sends a video's key, link and title and this install's random ID, nothing else (PRIVACY.md#likes).
// Adult sites are never sent. Until LIKES_URL is set (the counter is online), nothing is sent at all.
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

// Is this link on a site marked 18+?
const adultHost = url => library.adult().sites.some(s => new URL(url).hostname.replace(/^www\./, '') === s.host);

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
async function send({ name, url }, on) {
  if (!LIKES_URL || !library.settings().sharelikes) return;   // Settings → Share my likes is off: likes stay on this PC
  try { if (adultHost(url)) return; } catch { return; }
  await sendPending();
  const like = { key: videoKey(url), url, title: name, on };
  if (await post(like)) return;
  const waiting = loadPending();
  delete waiting[like.key]; waiting[like.key] = like;   // newest choice for this video, at the end
  savePending(waiting);
}

// The counter's lists, [{ key, url, title, count }] without adult sites ([] while it's offline):
//   "Most liked" (/top), read at most once an hour, and "Recently liked" (/recent), every 10 minutes.
const lists = {};
async function readList(path, every) {
  const l = lists[path] || (lists[path] = { at: 0, list: [] });
  if (LIKES_URL && Date.now() - l.at > every) {
    sendPending().catch(() => {});   // a good moment to retry likes that were waiting
    try {
      const r = await fetch(LIKES_URL + path, { signal: AbortSignal.timeout(TIMEOUT) });
      if (r.ok) Object.assign(l, { at: Date.now(), list: await r.json() });
    } catch (e) { log(path, 'not read from the like counter:', e.message); }
  }
  return l.list.filter(v => /^https?:\/\//.test(v.url) && !adultHost(v.url));
}
const mostLiked = () => readList('/top', TOP_EVERY);
const recentlyLiked = () => readList('/recent', 10 * 60 * 1000);

module.exports = { send, mostLiked, recentlyLiked, PENDING };
