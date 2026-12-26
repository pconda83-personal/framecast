// Starts this same app again, on its own, with these arguments.
const path = require('path');
const { spawn } = require('child_process');
const { isSea } = require('node:sea');

const ROOT = path.join(__dirname, '..');
// A release is one exe (Framecast.exe); from source, Node runs launcher.js.
const copyArgs = args => (isSea() ? args : [path.join(ROOT, 'launcher.js'), ...args]);
const startCopy = args =>
  spawn(process.execPath, copyArgs(args), {
    detached: true,
    stdio: 'ignore',
    windowsHide: true,
    cwd: ROOT,
  }).unref();

module.exports = { startCopy, copyArgs };
