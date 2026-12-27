// The welcome page's step 1: is the Framecast app running? Asks it every few seconds (its /ping
// the app answers, app/instance.js), so the step turns to "✓ running" as soon as you start the app.
// (POST: with a GET Chrome doesn't say which extension asks, and the app then refuses.)
// Not running: is it installed? Then it says so and offers Start, not Download (people who set up
// the app first, then added the extension, were told to download it again).
const PING = 'http://127.0.0.1:' + CHANNEL.port + '/ping'; // CHANNEL: channel.js
const CHECK_EVERY_MS = 3000;
let logged = null; // what was last logged, so each change is logged once
let installed = null; // asked once (isInstalled)

// Asks the helper the app set up on this PC, new name first (app/native-host.js answers { check }
// without starting anything; an older app's helper starts the app instead, which also does the job).
// Chrome says "not found" when no helper is set up: the app isn't installed.
async function isInstalled() {
  if (!(globalThis.chrome && chrome.runtime && chrome.runtime.sendNativeMessage)) return false;
  for (const host of [CHANNEL.host, CHANNEL.oldHost]) {
    try {
      const r = await chrome.runtime.sendNativeMessage(host, { check: true });
      if (r && r.ok) return true;
    } catch {
      /* not this one */
    }
  }
  return false;
}

async function checkApp() {
  let running = false;
  try {
    running = (await fetch(PING, { method: 'POST' })).ok;
  } catch {
    /* not running */
  }
  if (!running && installed === null) installed = await isInstalled();
  const state = running ? 'running' : installed ? 'installed' : 'missing';
  document.getElementById('appok').hidden = state !== 'running';
  document.getElementById('appclosed').hidden = state !== 'installed';
  document.getElementById('getapp').hidden = state !== 'missing';
  if (state !== logged)
    console.info(
      '[Framecast] welcome page:',
      {
        running: 'the app is running',
        installed: 'the app is installed but not open (showing Start)',
        missing: 'the app isn’t running yet (showing Download)',
      }[state],
    );
  logged = state;
  if (!running) setTimeout(checkApp, CHECK_EVERY_MS);
}

// Start Framecast: the helper starts the app (an empty request opens App home).
document.getElementById('startapp').addEventListener('click', async () => {
  const b = document.getElementById('startapp');
  b.textContent = 'Starting…';
  try {
    await chrome.runtime.sendNativeMessage(CHANNEL.host, {});
  } catch {
    b.textContent = 'Start Framecast';
  }
});
if (CHANNEL.name.includes('Beta')) document.querySelector('#getapp a').href = 'https://framecastvr.com/#beta';
checkApp();

// Another browser than Google Chrome (google-chrome.js): only that is said, no steps.
if (!inGoogleChrome()) {
  document.getElementById('otherbrowser').hidden = false;
  for (const step of document.querySelectorAll('.step')) step.hidden = true;
}

// Step 3: Framecast on all sites, so Chrome doesn't ask on each new one (background.js castHere asks
// per site otherwise). Chrome asks you here, on your click.
const ALL_SITES = { origins: ['https://*/*', 'http://*/*'] };
async function showAllSites() {
  const on = !!(
    globalThis.chrome &&
    chrome.permissions &&
    (await chrome.permissions.contains(ALL_SITES).catch(() => false))
  );
  document.getElementById('allok').hidden = !on;
  document.getElementById('allowall').hidden = on;
}
document.getElementById('allowall').addEventListener('click', async () => {
  const on = await chrome.permissions.request(ALL_SITES).catch(() => false);
  console.info('[Framecast] welcome page:', on ? 'allowed on all sites' : 'all sites not allowed');
  showAllSites();
});
showAllSites();
