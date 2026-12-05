// The welcome page's step 1: is the Framecast app running? Asks it every few seconds (the same /ping
// the card uses, background.js), so the step turns to "✓ running" as soon as you start the app.
const PING = 'http://127.0.0.1:' + CHANNEL.port + '/ping';   // CHANNEL: channel.js
const CHECK_EVERY_MS = 3000;

async function checkApp() {
  let running = false;
  try { running = (await fetch(PING)).ok; } catch { /* not running */ }
  document.getElementById('appok').hidden = !running;
  document.getElementById('getapp').hidden = running;
  if (!running) setTimeout(checkApp, CHECK_EVERY_MS);
}
checkApp();
