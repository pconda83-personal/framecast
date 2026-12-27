'use strict';
// The homepage asks people to use both apps: Framecast on the PC and Framecast Go on the headset. Until Framecast Go
// is released, the page must not look like you can download it. The branch go-launch changes this test on release day.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const html = fs.readFileSync(path.join(__dirname, '..', 'site', 'index.html'), 'utf8').replace(/\r\n/g, '\n');
const goCard = html.split('id="go">')[1].split('</div>')[0];

test('the homepage asks for both apps, side by side, and the menu leads there', () => {
  const downloads = html.split('<section id="download">')[1].split('</section>')[0];
  assert.match(downloads, /You can have both\./);
  assert.match(
    downloads,
    /1 · On your Windows PC[^]*<h3><img class="name"[^>]* alt="Framecast"><\/h3>[^]*2 · On your Steam Frame[^]*<h3><img class="name"[^>]* alt="Framecast Go"><\/h3>/,
  );
  assert.match(html, /<a href="#go">/);
});

test('Framecast Go is marked as a Beta that may have faults, with a way to get it, and no price or store link', () => {
  assert.match(goCard, /On your Steam Frame · Beta/);
  assert.match(goCard, /some things may not work yet/);
  assert.match(goCard, /href="install\.html#go"/);
  assert.doesNotMatch(goCard, /\$\d|releases\/|store\.steampowered\.com/);
});

test('both apps are described as free', () => {
  assert.match(goCard, /Free/);
  assert.doesNotMatch(html.replace(/\/\*[\s\S]*?\*\//g, ''), /\bpaid\b/i);
});

test("Framecast itself asks for Framecast Go too: on the welcome page and in the app's setup steps", () => {
  for (const f of [
    ['extension', 'welcome.html'],
    ['app', 'start.html'],
  ])
    assert.match(
      fs.readFileSync(path.join(__dirname, '..', ...f), 'utf8'),
      /href="https:\/\/framecastvr\.com\/#go"[^>]*>[^<]*Framecast Go/,
      f.join('/'),
    );
});
