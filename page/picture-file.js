// page/picture-file.js: reads from a video file how its picture is stored (H.264, H.265, ...).
// One part of the page script. It needs none of the others: Framecast Go's background runs it too (extension/background.js).

// The names inside video files and streams, and what people call them.
const PICTURE_FORMATS = {
  avc1: 'H.264',
  avc3: 'H.264',
  hvc1: 'H.265',
  hev1: 'H.265',
  dvh1: 'H.265 (Dolby Vision)',
  dvhe: 'H.265 (Dolby Vision)',
  av01: 'AV1',
  vp08: 'VP8',
  vp09: 'VP9',
  vp8: 'VP8',
  vp9: 'VP9',
  mp4v: 'MPEG-4',
};
const PICTURE_CODE = new RegExp(`(${Object.keys(PICTURE_FORMATS).join('|')})\\b[\\w.]*`, 'g');
const READ_AT_ONCE = 65536, // bytes
  READ_MOST_MS = 8000;

// The bytes of a file from this place on, at most READ_AT_ONCE; empty when they can't be read.
async function readSome(url, from) {
  const stop = new AbortController(),
    late = setTimeout(() => stop.abort(), READ_MOST_MS);
  const bytes = new Uint8Array(READ_AT_ONCE);
  let have = 0;
  try {
    const headers = { Range: `bytes=${from}-${from + READ_AT_ONCE - 1}` },
      answer = await fetch(url, { headers, credentials: 'omit', signal: stop.signal });
    if (!answer.ok || (from && answer.status !== 206)) return bytes.subarray(0, 0);
    const reader = answer.body.getReader();
    for (let part; have < READ_AT_ONCE && !(part = await reader.read()).done;) {
      const piece = part.value.subarray(0, READ_AT_ONCE - have);
      bytes.set(piece, have);
      have += piece.length;
    }
  } catch {
    // The site doesn't allow it, or was too slow: what we have is all there is, and the log says unknown.
  } finally {
    clearTimeout(late);
    stop.abort(); // some sites send the whole film
  }
  return bytes.subarray(0, have);
}

// An MP4 file is a row of boxes, each with its size and name. The one called moov says how the picture is stored:
// 'hvc1', say. '' when it isn't found. It asks the site again only for a box it doesn't have yet: not all allow that.
async function codeInFile(url) {
  let bytes = await readSome(url, 0),
    from = 0; // where in the file they start
  for (let at = 0, boxes = 0; boxes < 6; boxes++) {
    if (at - from + 16 > bytes.length) {
      bytes = await readSome(url, at);
      from = at;
    }
    if (bytes.length < 16) return '';
    const box = bytes.subarray(at - from),
      view = new DataView(box.buffer, box.byteOffset),
      name = String.fromCharCode(...box.subarray(4, 8)),
      size = view.getUint32(0) === 1 ? Number(view.getBigUint64(8)) : view.getUint32(0);
    if (name === 'moov') {
      const more = box.length < size && at > from ? await readSome(url, at) : box; // cut off where our reading stopped
      return (new TextDecoder('latin1').decode(more.length ? more : box).match(PICTURE_CODE) || [])[0] || '';
    }
    if (size < 8) return '';
    at += size;
  }
  return '';
}
