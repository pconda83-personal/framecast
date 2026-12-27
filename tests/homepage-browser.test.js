'use strict';
// Google Chrome only (the owner, 2026-12-27): on the homepage, in the README, in the app and in the extension.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const read = (...p) => fs.readFileSync(path.join(__dirname, '..', ...p), 'utf8');

test('the homepage asks for Chrome and does not promise Edge', () => {
  const html = read('site', 'index.html');
  assert.match(html, /<span class="chip">Google Chrome<\/span>/);
  assert.match(html, /with SteamVR, and Google Chrome\./);
  assert.doesNotMatch(html, /\bEdge\b/);
});

test('the README asks for Chrome and does not promise Edge', () => {
  const readme = read('README.md');
  assert.match(readme, /^- \*\*Google Chrome\*\*\r?$/m);
  assert.doesNotMatch(readme, /\bEdge\b/);
});

test('CHROME ONLY: the app opens no other browser, and sets itself up in no other', () => {
  for (const file of ['launcher.js', 'app/paths.js', 'app/setup.js', 'app/windows.js'])
    assert.doesNotMatch(read(file), /\bEdge\b|msedge/, file);
  assert.match(
    read('app', 'uninstall.ps1'),
    /Microsoft\\Edge\\NativeMessagingHosts/,
    'uninstalling clears what old versions added',
  );
});
