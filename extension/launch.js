// Shown only if the extension couldn't start Framecast by itself.
// The button tries the helper on this PC first, then the framecast:// link.
const params = new URLSearchParams(location.search);
const req = Object.fromEntries(params);
const link = CHANNEL.scheme + '://open?' + params.toString();   // CHANNEL: channel.js
const title = params.get('title');
if (title) {   // "Start it and we'll send <title> to your headset straight away."
  const b = Object.assign(document.createElement('b'), { textContent: title });
  document.getElementById('what').replaceChildren("Start it and we'll send ", b, ' to your headset straight away.');
}
const hint = document.getElementById('hint');

async function start() {
  hint.textContent = 'Starting… If Chrome asks "Open Framecast?", tick Always allow and click Open.';
  try {
    // The helper's new name, or its old one if the app on this PC hasn't been updated yet
    const res = await chrome.runtime.sendNativeMessage(CHANNEL.host, req)
      .catch(() => chrome.runtime.sendNativeMessage(CHANNEL.oldHost, req));
    if (res && res.ok) {
      hint.textContent = 'Framecast is starting. This tab closes by itself.';
      setTimeout(() => window.close(), 2500);
      return;
    }
    hint.textContent = 'The helper answered: ' + JSON.stringify(res);
  } catch (e) {
    // "Specified native messaging host not found": the app isn't installed (or never started) on this PC.
    if (/not found/i.test(e.message)) {
      hint.textContent = 'Framecast isn\'t set up on this PC yet.';
      document.getElementById('getapp').style.color = '#fff';
      return;
    }
    hint.textContent = 'Helper not available (' + e.message + '). Trying the framecast:// link…';
  }
  const a = document.createElement('a');
  a.href = link; document.body.appendChild(a); a.click(); a.remove();
}
document.getElementById('go').addEventListener('click', start);
