// The extension's card (popup.html). Asks background.js to find the video on this tab, shows the
// format it will open as, and sends it after 4 seconds unless you change something first.
const $ = id => document.getElementById(id);
const COUNTDOWN_MS = 4000;

// The player's formats (ids from page/formats.js), with a plain description of each.
const FORMATS = {
  auto:      ['Auto', 'Framecast looks at the picture and picks'],
  flat:      ['Flat 2D', 'A normal video on a big screen'],
  sbs3d:     ['3D SBS', '3D screen, two pictures side by side'],
  tb3d:      ['3D TB', '3D screen, two pictures top and bottom'],
  '180sbs':  ['180° 3D', 'VR180: wraps around the front, in 3D'],
  '180mono': ['180° 2D', 'Wraps around the front, flat'],
  '360mono': ['360° 2D', 'All around you, flat'],
  '360tb':   ['360° 3D TB', 'All around you, 3D top and bottom'],
  '360sbs':  ['360° 3D SBS', 'All around you, 3D side by side'],
};

// A first guess from words in the title or address. The app checks the picture itself when it's Auto.
function guessFormat(text) {
  const t = text.toLowerCase();
  if (/\b360/.test(t)) return /\b(tb|top.?bottom|over.?under)\b/.test(t) ? '360tb' : /\b(sbs|3d|stereo)\b/.test(t) ? '360sbs' : '360mono';
  if (/\b(vr ?)?180\b/.test(t)) return /\b(2d|mono)\b/.test(t) ? '180mono' : '180sbs';
  if (/\b(sbs|side.?by.?side|3d)\b/.test(t)) return 'sbs3d';
  return 'auto';
}

let tab, mode = 'auto', timer;
const ask = msg => chrome.runtime.sendMessage({ ...msg, tab });

function showFormat(why) {
  $('fmt').textContent = FORMATS[mode][0];
  $('why').innerHTML = '';
  $('why').append(Object.assign(document.createElement('b'), { textContent: why + ' ' }), FORMATS[mode][1]);
}
// Hands the video to the app, says so, then closes the card.
async function send() {
  clearTimeout(timer);
  say('Sending to Framecast…');
  await ask({ type: 'send', mode: mode === 'auto' ? undefined : mode });
  say('Sent. Put on your headset.');
  setTimeout(() => window.close(), 1200);
}
function stopCountdown() { clearTimeout(timer); $('bar').hidden = true; }
function say(text) { $('found').hidden = $('none').hidden = true; $('status').hidden = false; $('status').textContent = text; }

// Change format: every format as a button; picking one sends with it.
function showPicks() {
  stopCountdown();
  const box = $('picks');
  box.hidden = !box.hidden;
  box.replaceChildren(...Object.keys(FORMATS).map(id => {
    const b = Object.assign(document.createElement('button'), { textContent: FORMATS[id][0], className: id === mode ? 'on' : '' });
    b.addEventListener('click', () => { mode = id; showFormat('Your choice:'); box.hidden = true; });
    return b;
  }));
}

$('home').addEventListener('click', async () => { await ask({ type: 'home' }); window.close(); });
$('openhome').addEventListener('click', async () => { await ask({ type: 'home' }); window.close(); });
$('send').addEventListener('click', send);
$('change').addEventListener('click', showPicks);
document.body.addEventListener('mouseenter', stopCountdown);   // reading the card: wait for a click

(async () => {
  [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const found = await ask({ type: 'find' });
  $('finding').hidden = true;
  if (!found || !found.video) { $('none').hidden = false; return; }
  mode = guessFormat(found.video.title + ' ' + tab.url);
  showFormat(mode === 'auto' ? 'Auto:' : 'From the title:');
  $('found').hidden = false;
  requestAnimationFrame(() => requestAnimationFrame(() => { $('count').style.width = '0'; }));
  timer = setTimeout(send, COUNTDOWN_MS);
})();
