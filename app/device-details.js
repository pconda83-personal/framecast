// Takes what identifies you or your devices out of SteamVR's log before it goes in a report: SteamVR writes serial numbers,
// network addresses, folders and which apps you ran. What happened, and when, stays.
// Framecast and Framecast Go both use it (Go copies this file), so it runs in Node and in a browser page.
function hideDeviceDetails(text) {
  const apps = new Map();
  const appNumber = id => apps.get(id) || apps.set(id, apps.size + 1).get(id);
  // (?<!…): starts at the first letter of a word only. Trying every letter took seconds for a very long one.
  return String(text)
    .replace(/(?<![\w.+-])[\w.+-]+@[\w-]+\.[\w.]+/g, '<email>')
    .replace(/\b(?:[0-9a-f]{2}[:-]){5}[0-9a-f]{2}\b/gi, '<device>')
    .replace(/\b(?!127\.0\.0\.1\b|0\.0\.)\d{1,3}(?:\.\d{1,3}){3}\b/g, '<address>')
    .replace(/\b[A-Z]:([\\/])(?:[^\\/"'<>|:\r\n]+\1)+/gi, '<folder>/') // the file's own name stays
    .replace(/\/(?:home|run\/media|media)\/[^\s"'/]+/g, '<folder>')
    .replace(/\bsteam\.app\.(\d+)/g, (all, id) => `app${appNumber(id)}`) // the same app keeps the same number
    .replace(/\b(?=[A-Z0-9]*[A-Z])(?=[A-Z0-9]*\d)[A-Z0-9]{10,}\b/g, '<serial>')
    .replace(/\b\d{15,}\b/g, '<id>');
}

if (typeof module !== 'undefined') module.exports = { hideDeviceDetails };
