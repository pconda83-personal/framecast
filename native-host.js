// Chrome "native messaging" helper: lets the extension start XR Video Player when it is closed.
// Chrome runs this (through native-host.bat) only for the extension listed in
// com.xrvideoplayer.launcher.json. It reads one message, starts the app with it, and replies.
const { spawn } = require('child_process');
const path = require('path');

function reply(obj) {
  const body = Buffer.from(JSON.stringify(obj), 'utf8');
  const len = Buffer.alloc(4); len.writeUInt32LE(body.length, 0);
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
  try { msg = JSON.parse(buf.subarray(4, 4 + n).toString('utf8')); } catch { return reply({ ok: false, error: 'bad message' }); }
  const q = new URLSearchParams();
  for (const k of ['kind', 'url', 't', 'title', 'page']) {
    if (msg && msg[k] !== undefined && msg[k] !== null && msg[k] !== '') q.set(k, String(msg[k]).slice(0, 4000));
  }
  // The app checks the request again (web addresses only), same as an xrplayer:// link.
  const link = 'xrplayer://open?' + q.toString();
  try {
    const child = spawn('wscript.exe', [path.join(__dirname, 'XR Video Player.vbs'), link],
      { detached: true, stdio: 'ignore', windowsHide: true });
    child.unref();
    reply({ ok: true });
  } catch (e) {
    reply({ ok: false, error: e.message });
  }
});
process.stdin.on('end', () => process.exit(0));
