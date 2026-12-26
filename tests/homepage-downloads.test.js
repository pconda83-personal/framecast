// The homepage's downloads: Framecast is coming soon (founder, 2026-12-26), the Beta is a smaller link under it with the exact
// address the release gets (.github/workflows/release.yml, scripts/build-release.js).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const html = fs.readFileSync(path.join(__dirname, '..', 'site', 'index.html'), 'utf8');
const RELEASES = 'https://github.com/pconda83-personal/framecast/releases/download/';
const card = id => html.split(`id="${id}">`)[1].split('</div>')[0];

test('downloads: Framecast itself is coming soon, and the Beta is a smaller link under it, to that exact version', () => {
  const main = card('stable');
  assert.match(main, /On your Windows PC · Beta/);
  assert.match(main, /<span class="btn soonbtn"[^>]*>Coming soon<\/span>/);
  assert.doesNotMatch(main, /<a class="btn/, 'one plain link, no second big button');
  assert.ok(main.indexOf('Coming soon') < main.indexOf('id="beta"'), 'the Beta comes below it');
  const [, tag, zip] = main.match(new RegExp(`id="beta">[^]*href="${RELEASES}v([^/]+)/([^"]+)"`));
  assert.match(tag, /^\d+\.\d+\.\d+-beta\.\d+$/);
  assert.equal(zip, `Framecast-Beta-${tag}-windows.zip`);
  assert.ok(main.includes(`Version ${tag} `), 'the version shown is the one downloaded');
  const install = fs.readFileSync(path.join(__dirname, '..', 'site', 'install.html'), 'utf8');
  assert.ok(install.includes(zip), 'the install page downloads the same one');
  assert.doesNotMatch(html + install, /releases\/download\/v[\d.]+\//, 'nothing downloads a version that is not out');
});

test('both pages say why you would use your PC: it is more powerful than the headset', () => {
  const install = fs.readFileSync(path.join(__dirname, '..', 'site', 'install.html'), 'utf8');
  for (const words of [card('stable'), install.split('id="pc">')[1].split('</section>')[0]])
    assert.match(words, /Your PC is more powerful than the headset/);
});

test('the homepage says that protected sites do not play: beside what does, and in the questions', () => {
  assert.match(html, /<h1[^>]*>Most web videos\./);
  assert.doesNotMatch(html, /any web video/i, 'protected ones do not play');
  const plays = html.split('id="plays">')[1].split('</section>')[0];
  for (const words of ['YouTube', 'DeoVR', "aren't protected", 'Netflix', 'Disney+', "can't play"])
    assert.ok(plays.includes(words), words);
  assert.match(html, /<summary>Can I watch Netflix, Disney\+ or Prime Video\?<\/summary><p>No\./);
});

test('downloads: every other Download button leads to that section, and nothing says Alpha any more', () => {
  assert.doesNotMatch(html, /releases\/latest/, 'that link shows a bare list of files');
  const buttons = [...html.matchAll(/<a class="btn[^>]*href="([^"]+)"[^>]*>([^<]*Download[^<]*)</g)].map(m => [
    m[2],
    m[1],
  ]);
  assert.ok(buttons.length >= 1);
  for (const [words, to] of buttons) assert.ok(to === '#download' || to.startsWith(RELEASES), words + ' → ' + to);
  const hero = html.split('<section class="hero">')[1].split('</section>')[0];
  assert.match(hero, /href="#download"/);
  assert.match(hero, /href="#go"/);
  assert.doesNotMatch(html.replace(/<script[^]*?<\/script>/g, ''), /\bAlpha\b/);
});

test('the install page names the Beta: its button, the file to open, and which copy to replace', () => {
  const install = fs.readFileSync(path.join(__dirname, '..', 'site', 'install.html'), 'utf8');
  assert.match(install, />Download the Beta<\/a>/);
  assert.match(install, /open <b>Framecast Beta<\/b> in that folder/, 'the ZIP holds "Framecast Beta.exe"');
  assert.match(install, /<b>Already have the Beta\?<\/b>/, 'never unzipped over Framecast itself');
});

test('every link within the homepage leads to a part of it that is there', () => {
  for (const [, id] of html.matchAll(/href="#([^"]+)"/g)) assert.ok(html.includes(`id="${id}"`), '#' + id);
});
