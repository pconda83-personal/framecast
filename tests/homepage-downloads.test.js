// The homepage's downloads: every Download button leads to the Beta and the Alpha, and each link has the exact
// address the release gets (.github/workflows/release.yml, scripts/build-release.js).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const html = fs.readFileSync(path.join(__dirname, '..', 'site', 'index.html'), 'utf8');
const RELEASES = 'https://github.com/pconda83-personal/framecast/releases/download/';
const card = id => html.split(`id="${id}">`)[1].split('</div>')[0];

for (const [id, name] of [['beta', 'Beta'], ['alpha', 'Alpha']]) test(`downloads: the ${name} card downloads the ${name} app itself, and shows its version`, () => {
  const [, tag, zip] = card(id).match(new RegExp(`href="${RELEASES}v([^/]+)/([^"]+)"`));
  assert.match(tag, new RegExp(`^\\d+\\.\\d+\\.\\d+-${id}\\.\\d+$`));
  assert.equal(zip, `Framecast-${name}-${tag}-windows.zip`);
  assert.ok(card(id).includes(`Version ${tag} `), 'the version shown is the one downloaded');
});

test('downloads: every other Download button leads to that section, and the top of the page to both versions', () => {
  assert.doesNotMatch(html, /releases\/latest/, 'there is no normal release yet: that link shows a bare list of files');
  const buttons = [...html.matchAll(/<a class="btn[^>]*href="([^"]+)"[^>]*>([^<]*Download[^<]*)</g)].map(m => [m[2], m[1]]);
  assert.ok(buttons.length >= 6);
  for (const [words, to] of buttons) assert.ok(to === '#download' || (/the (Beta|Alpha)$/.test(words) && to.startsWith(RELEASES)), words + ' → ' + to);
  const hero = html.split('<section class="hero">')[1].split('</section>')[0];
  assert.match(hero, /href="#beta"/); assert.match(hero, /href="#alpha"/);
});
