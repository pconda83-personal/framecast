// What "XR Video Player.exe" runs (release ZIPs only; scripts/make-exe.js builds it).
// The exe is Node.js with this small script built in (a Node "single executable application"). It runs
// the app's files next to it, so the ZIP needs no separate node.exe and no script to start it:
//   XR Video Player.exe [link]        the app (launcher.js), like "XR Video Player.vbs" from source
//   XR Video Player.exe --native-host the extension helper (app/native-host.js), started by Chrome
//   XR Video Player.exe --selftest    prints what it found and quits (the release build checks this)
const path = require('path');
const { createRequire } = require('module');

const dir = path.dirname(process.execPath);                   // the app folder: the exe sits at its top
const load = createRequire(path.join(dir, 'launcher.js'));    // loads the app's own files from that folder
const args = process.argv.slice(2);

if (args.includes('--selftest')) {
  const out = { exe: process.execPath, node: process.version, sea: require('node:sea').isSea() };
  try {
    out.version = load('./package.json').version;
    out.channel = load('./app/channel.js').CHANNEL_LABEL;
    out.puppeteer = typeof load('puppeteer-core').launch === 'function';
    out.pageScript = load('./page')().length;
    out.ok = out.sea && out.puppeteer && out.pageScript > 1000;
  } catch (e) { out.error = e.message; out.ok = false; }
  process.stdout.write(JSON.stringify(out) + '\n', () => process.exit(out.ok ? 0 : 1));
} else if (args.includes('--native-host')) {
  load('./app/native-host.js');
} else {
  load('./launcher.js');
}
