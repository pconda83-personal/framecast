// framecastvr.com/install (site/install.html): short, the same download as the homepage, and no step that can't be done yet.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const SITE = path.join(__dirname, '..', 'site');
const read = f => fs.readFileSync(path.join(SITE, f), 'utf8');
const html = read('install.html');
const card = id => new RegExp(`<section class="app" id="${id}"[^]*?</section>`).exec(html)[0];

test('INSTALL: three steps for each app, and the homepage leads there', () => {
  for (const id of ['pc', 'go']) assert.equal(card(id).match(/<li>/g).length, 3, id);
  assert.match(read('index.html'), /href="install\.html"/);
});

test('INSTALL: Framecast is the same version as on the homepage', () => {
  const [link] = /https:[^"]+\/Framecast-(?:Beta-)?[\w.-]+-windows\.zip/.exec(html);
  assert.ok(read('index.html').includes(link), link);
});

test('INSTALL: Framecast Go is offered only once its files are on the website', () => {
  const offered = !/data-soon/.test(card('go').split('>')[0]);
  const there = [
    'Install Framecast Go.desktop',
    'install.sh',
    'framecast-go.tar.gz',
    'framecast-go.tar.gz.sha256',
  ].every(f => fs.existsSync(path.join(SITE, 'go', f)));
  assert.equal(offered, there);
});
