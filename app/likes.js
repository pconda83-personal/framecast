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

// "Most liked": [{ key, url, title, count }], without adult sites. [] while the counter is offline.
let top = { at: 0, list: [] };
async function mostLiked() {
  if (LIKES_URL && Date.now() - top.at > TOP_EVERY) {
    try {
      const r = await fetch(LIKES_URL + '/top', { signal: AbortSignal.timeout(TIMEOUT) });
      if (r.ok) top = { at: Date.now(), list: await r.json() };
    } catch (e) { log('most liked not read:', e.message); }
  }
  return top.list.filter(v => /^https?:\/\//.test(v.url) && !adultHost(v.url));
}

module.exports = { send, mostLiked };
