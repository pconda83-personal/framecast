// "Ready in the background" (Settings, off unless you turn it on): Framecast starts with Windows, without a window (app/background.js),
// so the button in your own Chrome works with Framecast closed. It's one line in Windows' list of startup
// apps, for your account only; Windows Settings > Apps > Startup shows it too, and can turn it off.
// Only for releases: a copy run from source has no exe to start.
const { CHANNEL } = require('./channel');
const { log } = require('./log');
const { run } = require('./run');

const KEY = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run';
const reg = async args => {
  const { code, out } = await run('reg', args);
  return code === 0 ? out : null;
};
const releaseExe = () => (require('node:sea').isSea() ? process.execPath : null);

// Makes Windows' list match the setting. Changes it only when it's different (a moved folder counts).
async function sync(on, { ask = reg, exe = releaseExe(), name = CHANNEL.name } = {}) {
  if (!exe) return 'source';
  const command = `"${exe}" --quiet`;
  const now = await ask(['query', KEY, '/v', name]);
  if (on) {
    if (now && now.includes(command)) return 'same';
    const ok = await ask(['add', KEY, '/v', name, '/t', 'REG_SZ', '/d', command, '/f']);
    log('starts with Windows, without a window:', ok === null ? 'could not be set' : 'on');
    return ok === null ? 'failed' : 'on';
  }
  if (now === null) return 'same';
  await ask(['delete', KEY, '/v', name, '/f']);
  log('starts with Windows, without a window: off');
  return 'off';
}

module.exports = { sync, KEY };
