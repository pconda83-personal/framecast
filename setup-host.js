// Run by register.bat. Writes the two files that depend on this PC:
//  - native-host.bat: starts native-host.js with this PC's Node.js
//  - com.xrvideoplayer.launcher.json: tells Chrome where that helper is and which extension may use it
// The extension's ID comes from the public key in chrome-extension/manifest.json, so it is the
// same on every PC.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const manifest = JSON.parse(fs.readFileSync(path.join(__dirname, 'chrome-extension', 'manifest.json'), 'utf8'));
const der = Buffer.from(manifest.key, 'base64');
const extId = crypto.createHash('sha256').update(der).digest('hex').slice(0, 32)
  .replace(/./g, h => String.fromCharCode(97 + parseInt(h, 16)));

// XR Video Player.vbs reads this, so the app starts even where Node.js isn't on the PATH.
fs.writeFileSync(path.join(__dirname, 'node-path.txt'), process.execPath);
const bat = path.join(__dirname, 'native-host.bat');
fs.writeFileSync(bat, `@echo off\r\n"${process.execPath}" "%~dp0native-host.js" %*\r\n`);
fs.writeFileSync(path.join(__dirname, 'com.xrvideoplayer.launcher.json'), JSON.stringify({
  name: 'com.xrvideoplayer.launcher',
  description: 'Starts XR Video Player',
  path: bat,
  type: 'stdio',
  allowed_origins: [`chrome-extension://${extId}/`],
}, null, 2));
console.log('helper set up for extension', extId);
