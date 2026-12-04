// Links passed in (from the Chrome extension, the command line or a framecast:// link (or the old xrplayer:// one)).
// Accepts  framecast://open?url=...&kind=video|page&t=<seconds>&title=...&page=...&mode=<format>&tune=true
// or a plain http(s) address. Only http/https addresses are allowed, so a link
// can't make the app open local files or other kinds of links.

const webUrl = s => {
  try { const u = new URL(String(s || '').trim()); return u.protocol === 'http:' || u.protocol === 'https:' ? u.href : null; }
  catch { return null; }
};

// The video formats a request may ask for (the ids of MODES in page/formats.js).
const MODE_IDS = ['flat', 'sbs3d', 'tb3d', '180sbs', '180mono', '360mono', '360tb', '360sbs'];

// Turns whatever came in into a safe request, or null.
function cleanRequest(r) {
  if (!r) return null;
  if (r.kind === 'home') return { kind: 'home', url: '', t: 0, title: '', page: '' };
  const url = webUrl(r.url);
  if (!url) return null;
  const t = Math.max(0, Math.min(1e6, parseFloat(r.t) || 0));
  return {
    url, t,
    confirm: !!r.confirm,   // ask before opening (it came from a link a website could have made)
    kind: r.kind === 'video' ? 'video' : 'page',
    title: String(r.title || '').slice(0, 300),
    page: webUrl(r.page),
    mode: MODE_IDS.includes(r.mode) ? r.mode : null,   // a format picked in the extension, else the page works it out
    tune: r.tune === true || r.tune === 'true',        // the extension's wrench: open it in the app to adjust, no VR yet
  };
}

// The first usable link among the command-line arguments.
function requestFromArgs(argv) {
  for (const raw of argv) {
    const a = String(raw || '').trim();
    if (!a) continue;
    if (/^(framecast|xrplayer)(-beta)?:/i.test(a)) {   // the normal app's link or the Beta's, new name or old
      try { return cleanRequest(Object.fromEntries(new URL(a).searchParams)); } catch { return null; }
    }
    const r = cleanRequest({ url: a });
    if (r) return r;
  }
  return null;
}

module.exports = { webUrl, cleanRequest, requestFromArgs };
