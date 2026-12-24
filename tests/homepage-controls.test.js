'use strict';
// The homepage says what every controller button does, twice: in the picture and in the phone list. Both
// must match the app's own list (page/controls.js). If a button's job changes, the first test fails: update
// scripts/site-controllers/draw.js (then run it), the phone list in site/index.html, and SITE below.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { picture } = require('../scripts/site-controllers/draw');

const read = (...p) => fs.readFileSync(path.join(__dirname, '..', ...p), 'utf8').replace(/\r\n/g, '\n');
const html = read('site', 'index.html');
const CONTROLS = new Function(read('page', 'controls.js') + '\nreturn CONTROLS;')();
const svg = html.match(/<svg [^>]*class="ctrl-pic">[\s\S]*?<\/svg>/)[0];
const list = html.match(/id="controls">[\s\S]*?Manage Controller/)[0].split('<h3>Left controller</h3>');
const phone = { right: list[0], left: list[1] };

// hand, button: [the app's words, the picture's words, the phone list's words]
const SITE = {
  'right Y': ['♡ Favourite', ['Favourite'], ['♡ Favourite']],
  'right B': ['Show / hide menu · hold: leave VR', ['Show / hide menu', 'hold: leave VR'], ['<kbd>B</kbd></dt><dd>Show / hide the menu · hold: leave VR']],
  'right X': ['👍 Like', ['Like'], ['👍 Like']],
  'right A': ['Play / pause', ['Play / pause'], ['Play / pause']],
  'right Stick': ['↑↓ volume · ←→ 10 s · click: reset view', ['🔊 Volume up', '🔉 Volume down', '⏪ 10 s', '10 s ⏩', 'Reset view'], ['Volume', 'Back / forward 10 s']],
  'right ☰': ['Show / hide menu · hold: leave VR', ['☰'], ['<kbd>☰</kbd></dt><dd>Show / hide the menu · hold: leave VR']],
  'right Bumper': ['Background passthrough on / off', ['Background passthrough'], ['<kbd>Bumper</kbd></dt><dd>Background passthrough']],
  'right Trigger': ['Point and click', ['Point and click'], ['Point and click']],
  'right Grip': ['Hold to look around', ['Hold to look around'], ['Hold and move to look around']],
  'left D-pad': ['← start over (twice: previous) · → next · ↑↓ format', ['← Start over', 'twice: previous video', '→ Next video', '↑ Next format', '↓ Previous format'], ['Start again · twice: previous video', 'Next video', 'Change format']],
  'left Stick': ['↑↓ larger / smaller screen · ←→ turn 90° · click: reset', ['Larger screen', 'Smaller screen', '⟲ Turn 90°', '⟳ Turn 90°'], ['Bigger / smaller', 'Rotate 90°', 'Reset the view']],
  'left Bumper': ['Full passthrough: hide / show video', ['Full passthrough', 'hide / show video'], ['<kbd>Bumper</kbd></dt><dd>Full passthrough']],
  'left Trigger': ['Point and click', ['Point and click'], []],
  'left Grip': ['Hold to look around', ['Hold to look around'], []],
};

test('the homepage was written for the jobs the buttons have now', () => {
  const app = Object.entries(CONTROLS).flatMap(([hand, rows]) => rows.map(c => [`${hand} ${c.key}`, c.does]));
  assert.deepEqual(Object.fromEntries(app), Object.fromEntries(Object.entries(SITE).map(([k, v]) => [k, v[0]])));
});

test('every button is in the picture and in the phone list', () => {
  for (const [name, [, inPicture, inList]] of Object.entries(SITE)) {
    for (const w of inPicture) assert.ok(svg.includes(`>${w}</text>`), `picture: ${name}: ${w}`);
    for (const w of inList) assert.ok(phone[name.split(' ')[0]].includes(w), `phone list: ${name}: ${w}`);
  }
});

test('the button SteamVR keeps (⧉) has no label', () => assert.doesNotMatch(svg + list.join(''), /⧉|Labels on/));

test('the picture on the page is the one draw.js makes, with nothing from Valve\'s model', () => {
  assert.equal(svg, picture());
  assert.doesNotMatch(html, /controllers\.webp|BY-NC|Controller model/);
  assert.ok(!fs.existsSync(path.join(__dirname, '..', 'site', 'img', 'controllers.webp')));
});
