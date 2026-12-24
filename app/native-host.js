// Chrome "native messaging" helper: lets the extension start Framecast when it is closed.
// Chrome runs this (through native-host.bat) only for the extension listed in
// com.framecast.launcher.json. It reads one message, starts the app with it, and replies.
const { spawn } = require('child_process');
const path = require('path');
const { CHANNEL } = require('./channel');
const { linkFromMessage } = require('./requests');
const { log } = require('./log'); // launcher.log: never stdout, which is Chrome's channel

function reply(obj) {
  const body = Buffer.from(JSON.stringify(obj), 'utf8');
  const len = Buffer.alloc(4);
  len.writeUInt32LE(body.length, 0);
  process.stdout.write(Buffer.concat([len, body]), () => process.exit(0));
}

let buf = Buffer.alloc(0);
process.stdin.on('data', chunk => {
  buf = Buffer.concat([buf, chunk]);
  if (buf.length < 4) return;
  const n = buf.readUInt32LE(0);
  if (n > 64 * 1024) return reply({ ok: false, error: 'message too large' });
  if (buf.length < 4 + n) return;
  let msg;
  try {
    msg = JSON.parse(buf.subarray(4, 4 + n).toString('utf8')) || {};
  } catch {
    return reply({ ok: false, error: 'bad message' });
  }
  // Chrome tells this helper which extension called (an argument like chrome-extension://<id>/): the
  // app remembers it, so it can send pages back to that extension's card ("back to your Chrome").
  const caller = process.argv.find(a => a.startsWith('chrome-extension://'));
  if (caller) require('./instance').rememberExtension(caller.replace(/\/$/, ''));
  // { check: true }: the extension's welcome page asking "is Framecast set up on this PC?". It is
  // (this helper ran), so say so, without starting the app.
  if (msg.check) return reply({ ok: true, installed: true });
  // The app checks the request again (web addresses only), same as a framecast:// link.
  const link = linkFromMessage(msg, CHANNEL.scheme);
  log('native helper: starting the app with', msg.kind || 'page', msg.url || '', msg.ref ? '#' + msg.ref : '');
  try {
    // Start the app directly with this same Node.js. "--trusted": the request came from our own
    // extension (Chrome only lets the extension IDs in com.framecast.launcher.json run this helper),
    // so the app opens it straight away. framecast:// links typed or clicked on websites don't have it.
    // From a release, this runs inside "Framecast.exe", which starts the app when given no flag.
    const args = require('node:sea').isSea()
      ? ['--trusted', link]
      : [path.join(__dirname, '..', 'launcher.js'), '--trusted', link];
    const child = spawn(process.execPath, args, {
      detached: true,
      stdio: 'ignore',
      windowsHide: true,
      cwd: path.join(__dirname, '..'),
    });
    child.unref();
    reply({ ok: true });
  } catch (e) {
    log('native helper: could not start the app:', e.message);
    require('./errors').record('native helper', e);
    reply({ ok: false, error: e.message });
  }
});
process.stdin.on('end', () => process.exit(0));
