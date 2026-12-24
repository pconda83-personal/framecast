// "Ready in the background" (Settings): Framecast starts with Windows, without a window (app/background.js),
// so the button in your own Chrome works with Framecast closed. It's one line in Windows' list of startup
// apps, for your account only; Windows Settings > Apps > Startup shows it too, and can turn it off.
// Only for releases: a copy run from source has no exe to start.
const { execFile } = require('child_process');
const { CHANNEL } = require('./channel');
const { log } = require('./log');

const KEY = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run';
const reg = args =>
  new Promise(resolve =>
    execFile('reg', args, { windowsHide: true, timeout: 5000 }, (err, out) => resolve(err ? null : String(out))),
  );
const releaseExe = () => (require('node:sea').isSea() ? process.execPath : null);

// Makes Windows' list match the setting. Changes it only when it's different (a moved folder counts).
async function sync(on, { run = reg, exe = releaseExe(), name = CHANNEL.name } = {}) {
  if (!exe) return 'source';
  const command = `"${exe}" --quiet`;
  const now = await run(['query', KEY, '/v', name]);
  if (on) {
    if (now && now.includes(command)) return 'same';
    const ok = await run(['add', KEY, '/v', name, '/t', 'REG_SZ', '/d', command, '/f']);
    log('starts with Windows, without a window:', ok === null ? 'could not be set' : 'on');
    return ok === null ? 'failed' : 'on';
  }
  if (now === null) return 'same';
  await run(['delete', KEY, '/v', name, '/f']);
  log('starts with Windows, without a window: off');
  return 'off';
}

module.exports = { sync, KEY };
