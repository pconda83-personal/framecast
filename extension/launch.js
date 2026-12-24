// Shown only if the extension couldn't start Framecast by itself. why (from background.js):
//   missing: the app isn't set up on this PC  -> Download comes first
//   moved:   it was, but its folder moved or was deleted -> open it from its folder, or download again
//   closed:  it's there but didn't start      -> Start Framecast
// The Start button tries the helper on this PC first, then the framecast:// link.
const params = new URLSearchParams(location.search);
const why = params.get('why') || 'closed';
params.delete('why');   // not part of the request for the app
const req = Object.fromEntries(params);
const DOWNLOAD = CHANNEL.name.includes('Alpha') ? 'https://framecastvr.com/#alpha' : CHANNEL.name.includes('Beta') ? 'https://github.com/pconda83-personal/framecast/releases' : 'https://framecastvr.com/';
const say = (id, text) => { document.getElementById(id).textContent = text; };
if (why !== 'closed') {
  say('title', why === 'missing' ? 'Get the Framecast app first' : 'Framecast can’t be found');
  say('what', why === 'missing'
    ? 'This button sends videos to the Framecast app on your PC, which plays them in your Steam Frame. It’s free.'
    : 'It may have been moved or deleted. Open Framecast once from its folder, or download it again.');
  say('go', '⬇ Download Framecast');
  document.getElementById('getapp').innerHTML = 'Installed it already? Open it once, then press the Framecast button again.';
}
const link = CHANNEL.scheme + '://open?' + params.toString();   // CHANNEL: channel.js
const title = params.get('title');
if (title) {   // "Start it and we'll send <title> to your headset straight away."
  const b = Object.assign(document.createElement('b'), { textContent: title });
  if (why === 'closed') document.getElementById('what').replaceChildren("Start it and we'll send ", b, ' to your headset straight away.');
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
document.getElementById('go').addEventListener('click', () => why === 'closed' ? start() : open(DOWNLOAD, '_blank'));
