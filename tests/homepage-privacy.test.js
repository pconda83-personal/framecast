// The website's own privacy page and its way to the Beta, both linked from the Chrome Web Store listing.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { make } = require('../scripts/make-privacy-page');
const ROOT = path.join(__dirname, '..');
const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8').replace(/\r\n/g, '\n');
const text = html => html.replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');

test('the privacy page says exactly what PRIVACY.md says', () => {
  const html = read('site', 'privacy.html');
  assert.equal(html, make().replace(/\r\n/g, '\n'), 'PRIVACY.md changed: run node scripts/make-privacy-page.js');
  // Word for word, apart from Markdown's own signs: nothing lost or left as raw Markdown.
  const plain = s => s.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/<((?:https:|\w+@)[^>]+)>/g, '$1').replace(/^(#+|-) /gm, '').replace(/[*`]/g, '').replace(/\s+/g, ' ').trim();
  assert.equal(text(html.split('<main class="wrap">')[1].split('</main>')[0]).replace(/\s+/g, ' ').trim(), plain(read('PRIVACY.md')));
});

test('links inside the privacy page lead somewhere', () => {
  const html = read('site', 'privacy.html');
  for (const [, id] of html.matchAll(/href="#([^"]+)"/g)) assert.ok(html.includes(`id="${id}"`), '#' + id);
  for (const [, file] of html.matchAll(/(?:href|src)="((?!https:|mailto:|#|\.\/)[^"]+)"/g)) assert.ok(fs.existsSync(path.join(ROOT, 'site', file)), file);
});

test('the homepage links to its own privacy page, not GitHub\'s copy', () => {
  const html = read('site', 'index.html');
  assert.equal(html.match(/href="privacy\.html"/g).length, 2);
  assert.doesNotMatch(html, /PRIVACY\.md/);
});

test('the homepage has a Beta section, reached from the top, that leads to the Beta downloads', () => {
  const html = read('site', 'index.html');
  assert.match(html.split('<section class="hero">')[1].split('</section>')[0], /href="#beta"/);
  const beta = html.split('<section id="beta">')[1].split('</section>')[0];
  assert.match(beta, /href="https:\/\/github\.com\/pconda83-personal\/framecast\/releases"/);   // /latest never leads to a Beta once a normal version is out
  assert.match(beta, /Framecast Beta\.exe/);
});
