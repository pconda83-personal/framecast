// The extension's card (popup.html). Asks background.js to find the video on this tab, shows the
// format it will open as, and sends it after 4 seconds unless you change something first.
// With no video on the page it opens the app home instead (as the prototype does).
const $ = id => document.getElementById(id);
const COUNTDOWN_MS = 4000;

// The player's formats (ids from page/formats.js): short name, long name, why it might be picked.
const FORMATS = {
  auto:      ['Auto', 'Framecast looks at the picture', 'Framecast looks at the picture and picks'],
  flat:      ['Flat 2D', 'Flat screen (2D)', 'A normal video on a big screen'],
  sbs3d:     ['3D SBS', '3D screen, side by side', 'Two pictures side by side'],
  tb3d:      ['3D TB', '3D screen, top/bottom', 'Two pictures top and bottom'],
  '180sbs':  ['180° 3D', '180° 3D, side by side', 'Found “VR180” in the title'],
  '180mono': ['180° 2D', '180° 2D', 'Found “180” in the title'],
  '360mono': ['360° 2D', '360° 2D', 'Found “360” in the title'],
  '360tb':   ['360° 3D TB', '360° 3D, top/bottom', 'Found “360” and “top/bottom” in the title'],
  '360sbs':  ['360° 3D SBS', '360° 3D, side by side', 'Found “360” and “3D” in the title'],
};

// A first guess from words in the title or address. The app checks the picture itself when it's Auto.
function guessFormat(text) {
  const t = text.toLowerCase();
  if (/\b360/.test(t)) return /\b(tb|top.?bottom|over.?under)\b/.test(t) ? '360tb' : /\b(sbs|3d|stereo)\b/.test(t) ? '360sbs' : '360mono';
  if (/\b(vr ?)?180\b/.test(t)) return /\b(2d|mono)\b/.test(t) ? '180mono' : '180sbs';
  if (/\b(sbs|side.?by.?side|3d)\b/.test(t)) return 'sbs3d';
  return 'auto';
}

// A small picture of a format: the frame (round for 180°/360°, with the number), split for the two eyes.
function pic(id, w) {
  const deg = (id.match(/^(180|360)/) || [])[1], tb = /tb/.test(id), sbs = /sbs/.test(id);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${w * 0.6}" viewBox="0 0 44 26" style="flex:none">
    <rect x="1" y="1" width="42" height="24" rx="${deg ? 12 : 3}" fill="rgba(255,255,255,.12)" stroke="currentColor" stroke-width="1.6"/>
    ${sbs ? '<path d="M22 1v24" stroke="currentColor" stroke-width="1.6" stroke-dasharray="2 2"/>' : ''}
    ${tb ? '<path d="M1 13h42" stroke="currentColor" stroke-width="1.6" stroke-dasharray="2 2"/>' : ''}
    ${deg ? `<text x="22" y="${tb ? 10 : 17}" text-anchor="middle" font-size="8" font-weight="700" fill="currentColor" font-family="Inter,Segoe UI,sans-serif">${deg}</text>` : ''}</svg>`;
  return new DOMParser().parseFromString(svg, 'image/svg+xml').documentElement;
}

let tab, mode = 'auto', auto = true, timer;
const ask = msg => chrome.runtime.sendMessage({ ...msg, tab });

// One state at a time: busy (spinner) or found (the format card).
function busy(title, text = '') {
  clearTimeout(timer);
  $('found').hidden = true; $('busy').hidden = false;
  $('busytitle').textContent = title; $('busytext').textContent = text;
}
function showFormat() {
  $('pic').replaceChildren(pic(mode, 52));
  $('fmt').textContent = FORMATS[mode][0];
  $('long').textContent = FORMATS[mode][1];
  $('why').replaceChildren(Object.assign(document.createElement('b'), { textContent: auto ? 'Auto: ' : 'Your choice: ' }),
    auto ? FORMATS[mode][2] : 'remembered for this video next time');
}
// Hands the video to the app; the card closes once Chrome has passed it on.
async function send() {
  busy('Sending to Framecast', `As ${FORMATS[mode][0]} · pausing the video here…`);
  await ask({ type: 'send', mode: mode === 'auto' ? undefined : mode });
  setTimeout(() => window.close(), 900);
}
async function openHome(title, text) {
  busy(title, text);
  await ask({ type: 'home' });
  setTimeout(() => window.close(), 1400);
}
// The countdown stops as soon as you point at the card (you're reading it).
function stopCountdown() { clearTimeout(timer); $('bar').hidden = true; }

// Change format: every format as a button; picking one shows it (the countdown stays stopped).
function togglePicks() {
  stopCountdown();
  const box = $('picks');
  box.hidden = !box.hidden;
  $('change').textContent = box.hidden ? 'Change format' : 'Close';
  box.replaceChildren(...Object.keys(FORMATS).map(id => {
    const b = Object.assign(document.createElement('button'), { className: id === mode ? 'on' : '' });
    b.append(pic(id, 30), FORMATS[id][0]);
    b.addEventListener('click', () => { mode = id; auto = false; showFormat(); togglePicks(); });
    return b;
  }));
}

$('home').addEventListener('click', () => openHome('Opening Framecast home'));
$('send').addEventListener('click', send);
$('change').addEventListener('click', togglePicks);
document.body.addEventListener('mouseenter', stopCountdown);

(async () => {
  [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const found = await ask({ type: 'find' });
  if (!found || !found.video) return openHome('Opening Framecast home', 'No video on this page, so we’ll take you to the app.');
  mode = guessFormat(found.video.title + ' ' + tab.url);
  showFormat();
  $('busy').hidden = true; $('found').hidden = false;
  requestAnimationFrame(() => requestAnimationFrame(() => { $('count').style.width = '0'; }));
  timer = setTimeout(send, COUNTDOWN_MS);
})();
