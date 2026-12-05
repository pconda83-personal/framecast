// The anonymous like counter: a small Cloudflare Worker (free plan) with one KV store, LIKES.
// No accounts. A like carries the video's key, link and title, and a random install ID made by the
// app (not linked to you). One like per install per video. Your internet address is only used,
// hashed, to limit how many likes one place can send in an hour, and is forgotten after that hour.
//
//   POST /like  { key, url, title, install, on }  ->  { count }
//   GET  /top                                     ->  [{ key, url, title, count }]  most liked first
//   GET  /recent                                  ->  [{ key, url, title, count }]  most recently liked first
//
// Deploy: see README.md in this folder.

const TOP_SIZE = 50;            // how many videos "Most liked" lists
const RECENT_SIZE = 50;         // how many videos "Recently liked" lists
const LIKES_PER_HOUR = 60;      // per internet address
const HOUR = 3600;

const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { 'Content-Type': 'application/json', 'Cache-Control': status === 200 ? 'public, max-age=300' : 'no-store' },
});
const text = (s, max) => String(s || '').slice(0, max);
const isWeb = u => /^https?:\/\//i.test(u || '');

// A one-way, salted hash of the internet address, so it is never stored as it is.
async function hashed(ip, salt) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(salt + ip));
  return [...new Uint8Array(bytes)].slice(0, 12).map(b => b.toString(16).padStart(2, '0')).join('');
}

// Likes or un-likes one video for one install; returns the video's new count.
async function like(req, env) {
  const b = await req.json().catch(() => null);
  if (!b || !text(b.key, 200) || !isWeb(b.url) || !/^[\w-]{16,64}$/.test(b.install || '')) return json({ error: 'bad request' }, 400);

  const hour = Math.floor(Date.now() / 1000 / HOUR);
  const who = await hashed(req.headers.get('CF-Connecting-IP') || '', env.SALT || 'framecast');
  const limitKey = `r:${who}:${hour}`;
  const sent = +(await env.LIKES.get(limitKey)) || 0;
  if (sent >= LIKES_PER_HOUR) return json({ error: 'too many likes, try later' }, 429);
  await env.LIKES.put(limitKey, String(sent + 1), { expirationTtl: 2 * HOUR });

  const mine = `u:${b.install}:${b.key}`, liked = !!(await env.LIKES.get(mine));
  const video = JSON.parse(await env.LIKES.get('v:' + b.key) || 'null') || { key: b.key, url: b.url, title: text(b.title, 200), count: 0 };
  const changed = b.on ? !liked : liked;
  if (b.on && !liked) video.count++;
  if (!b.on && liked) video.count = Math.max(0, video.count - 1);
  try {
    // The count is saved before "this install liked it": if the store stops part-way (the free plan's
    // daily write limit), the app sends the like again later and it is still counted.
    await env.LIKES.put('v:' + b.key, JSON.stringify(video));
    if (changed) await (b.on ? env.LIKES.put(mine, '1') : env.LIKES.delete(mine));
    await updateTop(env, video);
    if (b.on && !liked) await updateRecent(env, video);
  } catch {
    return json({ error: 'the counter is full for now, try later' }, 503);   // the app keeps the like and retries
  }
  return json({ count: video.count });
}

// Keeps the "Most liked" list up to date with this video's count.
async function updateTop(env, video) {
  const top = JSON.parse(await env.LIKES.get('top') || '[]').filter(v => v.key !== video.key);
  if (video.count > 0) top.push(video);
  top.sort((a, b) => b.count - a.count);
  await env.LIKES.put('top', JSON.stringify(top.slice(0, TOP_SIZE)));
}

// Keeps the "Recently liked" list: this video moves to the front (once, however often it's liked).
async function updateRecent(env, video) {
  const recent = JSON.parse(await env.LIKES.get('recent') || '[]').filter(v => v.key !== video.key);
  await env.LIKES.put('recent', JSON.stringify([video, ...recent].slice(0, RECENT_SIZE)));
}

export default {
  async fetch(req, env) {
    const { pathname } = new URL(req.url);
    if (req.method === 'POST' && pathname === '/like') return like(req, env);
    if (req.method === 'GET' && pathname === '/top') return json(JSON.parse(await env.LIKES.get('top') || '[]'));
    if (req.method === 'GET' && pathname === '/recent') {   // without videos since un-liked by everyone
      const recent = JSON.parse(await env.LIKES.get('recent') || '[]');
      const counts = await Promise.all(recent.map(async v => (JSON.parse(await env.LIKES.get('v:' + v.key) || 'null') || {}).count || 0));
      return json(recent.map((v, i) => ({ ...v, count: counts[i] })).filter(v => v.count > 0));
    }
    return json({ error: 'not found' }, 404);
  },
};
