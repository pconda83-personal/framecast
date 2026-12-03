// Shown only if the extension couldn't start XR Video Player by itself.
// The button tries the helper on this PC first, then the xrplayer:// link.
const params = new URLSearchParams(location.search);
const req = Object.fromEntries(params);
const link = CHANNEL.scheme + '://open?' + params.toString();   // CHANNEL: channel.js
const title = params.get('title');
if (title) document.getElementById('what').textContent = `Click the button to start it with “${title}”.`;
const hint = document.getElementById('hint');

async function start() {
  hint.textContent = 'Starting…';
  try {
    const res = await chrome.runtime.sendNativeMessage(CHANNEL.host, req);
    if (res && res.ok) {
      hint.textContent = 'XR Video Player is starting. This tab closes by itself.';
      setTimeout(() => window.close(), 2500);
      return;
    }
    hint.textContent = 'The helper answered: ' + JSON.stringify(res);
  } catch (e) {
    // "Specified native messaging host not found": the app isn't installed (or never started) on this PC.
    if (/not found/i.test(e.message)) {
      hint.textContent = 'XR Video Player isn\'t set up on this PC yet.';
      document.getElementById('getapp').style.fontWeight = '600';
      return;
    }
    hint.textContent = 'Helper not available (' + e.message + '). Trying the xrplayer:// link…';
  }
  const a = document.createElement('a');
  a.href = link; document.body.appendChild(a); a.click(); a.remove();
}
document.getElementById('go').addEventListener('click', start);
