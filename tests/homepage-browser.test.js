'use strict';
// The homepage and README promise Chrome only: nobody has tested Framecast in Edge with a headset.
// Once that test passes, Edge can go back on the page and this test can change.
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
