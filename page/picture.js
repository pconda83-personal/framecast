// page/picture.js: how the video's picture is stored, for the log, and whether this browser can show it.
// One part of the page script: page/index.js joins the parts, in order, into one function.
//
// Chrome plays a video whose picture it can't read as sound alone: it is "playing", and 0 pixels wide. In VR that was
// a black screen, five videos in a row (Steam Frame, 2026-12-26). Now we say so before VR, and the log says why.

// Streams (most large sites) name their format to the browser as they start: what this page named, and what the browser
// refused. Only on the headset: a PC's Chrome shows nearly all of them, and there the page is left as it is.
const streamed = new Set(),
  refused = new Set();
if (ON_HEADSET && window.MediaSource) {
  const { isTypeSupported } = MediaSource,
    { addSourceBuffer } = MediaSource.prototype;
  const note = (list, type) => (String(type).match(PICTURE_CODE) || []).forEach(code => list.add(code));
  MediaSource.isTypeSupported = type => {
    const ok = isTypeSupported.call(MediaSource, type);
    if (!ok) note(refused, type);
    return ok;
  };
  MediaSource.prototype.addSourceBuffer = function (type) {
    note(streamed, type);
    return addSourceBuffer.call(this, type);
  };
}

const named = codes => [...codes].map(code => `${PICTURE_FORMATS[code.match(/^\w+/)[0]]} (${code})`).join(', ');
// 'H.265 (hvc1.2.4.L156), a stream', or 'unknown, one file'. Most sites keep a file on another address, which a page
// can't read; Framecast Go's background can.
async function pictureFormat(v) {
  const src = v.currentSrc;
  if (/^https?:/.test(src)) {
    const code = (await codeInFile(src)) || (window.__xrvpAlone && (await askApp('videoformat', src)));
    return `${PICTURE_FORMATS[code] ? named([code]) : 'unknown'}, one file`;
  }
  return `${named(streamed) || 'unknown'}, a stream${refused.size ? `; this browser can't show ${named(refused)}` : ''}`;
}

// The video found to have no picture this browser can show, and the address it had then.
let blindVideo = null,
  blindSrc = '';
const lacksPicture = v => !!v && v === blindVideo && !v.videoWidth && v.currentSrc === blindSrc;
// Before VR: is there a picture? A video may be about to get its first one, so wait a moment for that.
const PICTURE_MOST_MS = 1500;
async function hasPicture(v) {
  for (const began = Date.now(); Date.now() - began < PICTURE_MOST_MS; await wait(100)) if (v.videoWidth) return true;
  if (v.readyState < v.HAVE_CURRENT_DATA) return true; // still loading: not known yet
  blindVideo = v;
  blindSrc = v.currentSrc;
  return false;
}
