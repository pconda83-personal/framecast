// Talks to the anonymous like counter (cloud/likes): sends your likes, and reads "Most liked".
// Sends a video's key, link and title and this install's random ID, nothing else (PRIVACY.md#likes).
// Adult sites are never sent. Until LIKES_URL is set (the counter is online), nothing is sent at all.
const library = require('./library');
const { videoKey } = require('./video-key');
const { log } = require('./log');

const LIKES_URL = 'https://framecast-likes.pconda83.workers.dev';   // cloud/likes, on Cloudflare
const TOP_EVERY = 3600 * 1000;        // read "Most liked" at most once an hour
const TIMEOUT = 5000;

// Is this link on a site marked 18+?
const adultHost = url => library.adult().sites.some(s => new URL(url).hostname.replace(/^www\./, '') === s.host);

// Sends one like (on) or un-like; never waits long and never fails loudly.
async function send({ name, url }, on) {
  if (!LIKES_URL) return;
  try {
    if (adultHost(url)) return;
    await fetch(LIKES_URL + '/like', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(TIMEOUT),
      body: JSON.stringify({ key: videoKey(url), url, title: name, install: library.installId(), on }),
    });
  } catch (e) { log('like not sent:', e.message); }
}

// The counter's lists, [{ key, url, title, count }] without adult sites ([] while it's offline):
//   "Most liked" (/top), read at most once an hour, and "Recently liked" (/recent), every 10 minutes.
const lists = {};
async function readList(path, every) {
  const l = lists[path] || (lists[path] = { at: 0, list: [] });
  if (LIKES_URL && Date.now() - l.at > every) {
    try {
      const r = await fetch(LIKES_URL + path, { signal: AbortSignal.timeout(TIMEOUT) });
      if (r.ok) Object.assign(l, { at: Date.now(), list: await r.json() });
    } catch (e) { log(path, 'not read from the like counter:', e.message); }
  }
  return l.list.filter(v => /^https?:\/\//.test(v.url) && !adultHost(v.url));
}
const mostLiked = () => readList('/top', TOP_EVERY);
const recentlyLiked = () => readList('/recent', 10 * 60 * 1000);

module.exports = { send, mostLiked, recentlyLiked };
