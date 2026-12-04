// The extension's card (popup.html). Asks background.js to find the video on this tab, shows the
// format it will open as, and sends it after 4 seconds unless you change something first.
const $ = id => document.getElementById(id);
const COUNTDOWN_MS = 4000;

// The player's formats (ids from page/formats.js): short name, long name, and a plain description.
const FORMATS = {
  auto:      ['Auto', 'Framecast looks at the picture', 'Framecast looks at the picture and picks'],
  flat:      ['Flat 2D', 'Flat screen (2D)', 'A normal video on a big screen'],
  sbs3d:     ['3D SBS', '3D screen, side by side', 'Two pictures side by side'],
  tb3d:      ['3D TB', '3D screen, top/bottom', 'Two pictures top and bottom'],
  '180sbs':  ['180° 3D', '180° 3D, side by side', 'VR180: wraps around the front, in 3D'],
  '180mono': ['180° 2D', '180° 2D', 'Wraps around the front, flat'],
  '360mono': ['360° 2D', '360° 2D', 'All around you, flat'],
  '360tb':   ['360° 3D TB', '360° 3D, top/bottom', 'All around you, 3D top and bottom'],
  '360sbs':  ['360° 3D SBS', '360° 3D, side by side', 'All around you, 3D side by side'],
};

// A small picture of a format: the frame (round for 180°/360°, with the number), split for the two eyes.
function pic(id, w) {
  const deg = (id.match(/^(180|360)/) || [])[1], tb = /tb/.test(id), sbs = /sbs/.test(id), q = id === 'auto';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${w * 0.6}" viewBox="0 0 44 26" style="flex:none">
    <rect x="1" y="1" width="42" height="24" rx="${deg ? 12 : 3}" fill="rgba(255,255,255,.12)" stroke="currentColor" stroke-width="1.6"/>
    ${sbs ? '<path d="M22 1v24" stroke="currentColor" stroke-width="1.6" stroke-dasharray="2 2"/>' : ''}
    ${tb ? '<path d="M1 13h42" stroke="currentColor" stroke-width="1.6" stroke-dasharray="2 2"/>' : ''}
    ${deg || q ? `<text x="22" y="${tb ? 10 : 17}" text-anchor="middle" font-size="8" font-weight="700" fill="currentColor">${q ? 'A' : deg}</text>` : ''}</svg>`;
  return new DOMParser().parseFromString(svg, 'image/svg+xml').documentElement;
}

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
  $('pic').replaceChildren(pic(mode, 52));
  $('fmt').textContent = FORMATS[mode][0];
  $('long').textContent = FORMATS[mode][1];
  $('why').replaceChildren(Object.assign(document.createElement('b'), { textContent: why + ' ' }), FORMATS[mode][2]);
}
// Hands the video to the app, says so, then closes the card.
async function send() {
  clearTimeout(timer);
  say('Sending to Framecast', `As ${FORMATS[mode][0]} · pausing the video here…`);
  await ask({ type: 'send', mode: mode === 'auto' ? undefined : mode });
  say('Sent', 'Put on your headset.');
  setTimeout(() => window.close(), 1200);
}
function stopCountdown() { clearTimeout(timer); $('bar').hidden = true; }
function say(text, more = '') {
  $('found').hidden = $('none').hidden = true; $('status').hidden = false;
  $('statustext').textContent = text; $('statusmore').textContent = more;
}

// Change format: every format as a button; picking one sends with it.
function showPicks() {
  stopCountdown();
  const box = $('picks');
  box.hidden = !box.hidden;
  $('change').textContent = box.hidden ? 'Change format' : 'Close';
  box.replaceChildren(...Object.keys(FORMATS).map(id => {
    const b = Object.assign(document.createElement('button'), { className: id === mode ? 'on' : '' });
    b.append(pic(id, 30), FORMATS[id][0]);
    b.addEventListener('click', () => { mode = id; showFormat('Your choice:'); box.hidden = true; $('change').textContent = 'Change format'; });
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
