'use strict';
// The homepage shows Framecast Go (the headset-only app) as planned. Until it is released, the page must
// not look like you can download it. Change this test on release day.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const html = fs.readFileSync(path.join(__dirname, '..', 'site', 'index.html'), 'utf8');
const goCard = (html.match(/<div class="glass way reveal d1">[\s\S]*?<\/section>/) || [''])[0];

test('the homepage offers both apps, and the menu leads there', () => {
  assert.match(html, /<section id="go">/);
  assert.match(html, /<a href="#go">/);
  assert.match(goCard, /<h3>Framecast Go<\/h3>/);
});

test('Framecast Go is marked as planned, with no price, download or store link', () => {
  assert.match(goCard, /Planned/);
  assert.match(goCard, /isn't ready to download yet/);
  assert.doesNotMatch(goCard, /\$\d|releases\/|store\.steampowered\.com/);
});

test('both apps are described as free', () => {
  assert.match(goCard, /Planned · free/);
  assert.doesNotMatch(html.replace(/\/\*[\s\S]*?\*\//g, ''), /\bpaid\b/i);
});
