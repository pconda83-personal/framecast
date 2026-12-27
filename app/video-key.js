// One video, one key. Different links to the same video (youtu.be/ID, m.youtube.com/watch?v=ID,
// a start time, a playlist) give the same key, so the video is saved, liked and listed only once.
// Also: are two titles the same video? Used by the app (app/library.js) and the home page (start.html).

// Address parts that don't change which video it is.
const NOT_THE_VIDEO = /^(utm_.*|t|start|list|index|si|feature|fbclid|gclid|ref|pp|ab_channel)$/i;

// A short, stable key for a link: 'youtube:ID', 'vimeo:ID', or host + path + the query that matters.
function videoKey(url) {
  let u;
  try {
    u = new URL(url);
  } catch {
    return String(url || '');
  }
  const host = u.hostname.toLowerCase().replace(/^(www|m)\./, '');
  if (host === 'youtu.be') return 'youtube:' + u.pathname.slice(1, 12);
  if (/(^|\.)youtube\.com$/.test(host)) {
    const id = u.searchParams.get('v') || (u.pathname.match(/^\/(shorts|embed|live)\/([\w-]{11})/) || [])[2];
    if (id) return 'youtube:' + id;
    if (u.pathname === '/playlist' && u.searchParams.get('list'))
      return 'youtube:playlist:' + u.searchParams.get('list'); // each playlist its own
  }
  if (host === 'vimeo.com' && /^\/\d+/.test(u.pathname)) return 'vimeo:' + u.pathname.match(/^\/(\d+)/)[1];
  const query = [...u.searchParams]
    .filter(([k]) => !NOT_THE_VIDEO.test(k))
    .sort()
    .map(([k, v]) => k + '=' + v)
    .join('&');
  return host + u.pathname.replace(/(?<!\/)\/+$/, '') + (query ? '?' + query : '');
}

// Words about quality or format: the same video is often uploaded as "8K", "VR180", "4K 60fps"...
const QUALITY = /^(\d+k|\d+p|\d+fps|vr|vr180|vr360|180|360|3d|2d|sbs|tb|hd|uhd|hdr|4k|8k|video|official|full)$/;
const words = title =>
  String(title || '')
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(w => w && !QUALITY.test(w));

// Two titles are the same video when nearly all their words match (85%), quality words aside.
function sameTitle(a, b) {
  const A = new Set(words(a)),
    B = new Set(words(b));
  if (A.size < 2 || B.size < 2) return false; // too short to tell
  const shared = [...A].filter(w => B.has(w)).length;
  return shared / Math.max(A.size, B.size) >= 0.85;
}

if (typeof module !== 'undefined') module.exports = { videoKey, sameTitle };
