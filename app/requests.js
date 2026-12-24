// Links passed in (from the Chrome extension, the command line or a framecast:// link (or the old xrplayer:// one)).
// Accepts  framecast://open?url=...&kind=video|page&t=<seconds>&title=...&page=...&mode=<format>&tune=true&ref=<click reference>
// or a plain http(s) address. Only http/https addresses are allowed, so a link
// can't make the app open local files or other kinds of links.

const webUrl = s => {
  try {
    const u = new URL(String(s || '').trim());
    return u.protocol === 'http:' || u.protocol === 'https:' ? u.href : null;
  } catch {
    return null;
  }
};

// The video formats a request may ask for (the ids in page/look.js FORMATS; a test keeps them in step).
const MODE_IDS = ['flat', 'sbs3d', 'tb3d', '180sbs', '180mono', '360mono', '360tb', '360sbs'];

// A click's reference from the extension (for the logs): a few letters and digits, else none.
const refOf = s => (/^[a-z0-9]{1,8}$/i.test(String(s || '')) ? String(s) : '');

// Turns whatever came in into a safe request, or null.
function cleanRequest(r) {
  if (!r) return null;
  if (r.kind === 'home') return { kind: 'home', url: '', t: 0, title: '', page: '', ref: refOf(r.ref) };
  const url = webUrl(r.url);
  if (!url) return null;
  // Cast here: the extension plays this page in your Computer Browser; the app only starts SteamVR.
  if (r.kind === 'casthere') return { kind: 'casthere', url, t: 0, title: '', page: '', ref: refOf(r.ref) };
  const t = Math.max(0, Math.min(1e6, parseFloat(r.t) || 0));
  return {
    url,
    t,
    confirm: !!r.confirm, // ask before opening (it came from a link a website could have made)
    kind: r.kind === 'video' ? 'video' : 'page',
    title: String(r.title || '').slice(0, 300),
    page: webUrl(r.page),
    file: webUrl(r.file), // the page's video file, as your Chrome loaded it: played if the page hits a robot check
    found: ['file', 'stream', 'none', 'unreadable'].includes(r.found) ? r.found : '', // what the extension saw (for the log)
    probe: String(r.probe || '')
      .replace(/[^\w .,:%|()-]/g, '')
      .slice(0, 200), // with no video: what the player is made of (for the log)
    mode: MODE_IDS.includes(r.mode) ? r.mode : null, // a format picked in the extension, else the page works it out
    tune: r.tune === true || r.tune === 'true', // the extension's "Open in app first": adjust in the app, no VR yet
    picked: r.picked === true || r.picked === 'true', // you chose mode (remember it); else it's the extension's guess
    ref: refOf(r.ref), // the extension's reference for this click (logs)
  };
}

// The native helper's message from the extension, as the framecast:// link it starts the app with
// (app/native-host.js). Every field the extension sends is passed on; the app checks them again.
const MESSAGE_FIELDS = ['kind', 'url', 't', 'title', 'page', 'file', 'found', 'probe', 'mode', 'tune', 'picked', 'ref'];
function linkFromMessage(msg, scheme) {
  const q = new URLSearchParams();
  for (const k of MESSAGE_FIELDS) {
    if (msg && msg[k] !== undefined && msg[k] !== null && msg[k] !== '') q.set(k, String(msg[k]).slice(0, 4000));
  }
  return scheme + '://open?' + q.toString();
}

// The first usable link among the command-line arguments.
function requestFromArgs(argv) {
  for (const raw of argv) {
    const a = String(raw || '').trim();
    if (!a) continue;
    if (/^(framecast|xrplayer)(-beta)?:/i.test(a)) {
      // the normal app's link or the Beta's, new name or old
      try {
        return cleanRequest(Object.fromEntries(new URL(a).searchParams));
      } catch {
        return null;
      }
    }
    const r = cleanRequest({ url: a });
    if (r) return r;
  }
  return null;
}

module.exports = { webUrl, cleanRequest, requestFromArgs, linkFromMessage };
