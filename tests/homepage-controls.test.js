'use strict';
// The homepage says what every controller button does, twice: in the picture and in the phone list. Both
// must match the app's own list (page/controls.js). If a button's job changes, the first test fails: update
// LABELS in scripts/site-controllers/render.js (then run it), the phone list in site/index.html, and SITE below.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const read = (...p) => fs.readFileSync(path.join(__dirname, '..', ...p), 'utf8').replace(/\r\n/g, '\n');
const html = read('site', 'index.html');
const CONTROLS = new Function(read('page', 'controls.js') + '\nreturn CONTROLS;')();
const svg = html.match(/<svg [^>]*class="ctrl-pic">[\s\S]*?<\/svg>/)[0];
const list = html.match(/id="controls">[\s\S]*?Manage Controller/)[0].split('<h3>Left controller</h3>');
const phone = { right: list[0], left: list[1] };

// hand, button: [the app's words, the picture's words, the phone list's words]
const SITE = {
  'right Y': ['Favourite', ['Favourite'], ['♡ Favourite']],
  'right B': [
    'Show / hide menu · hold: leave VR',
    ['Show / hide menu', 'hold: leave VR'],
    ['<kbd>B</kbd></dt><dd>Show / hide the menu · hold: leave VR'],
  ],
  'right X': ['Like', ['Like'], ['👍 Like']],
  'right A': ['Play / pause', ['Play / pause'], ['Play / pause']],
  'right Stick': [
    '↑↓ volume · ←→ 10 s · click: reset view',
    ['🔊 Volume up', '🔉 Volume down', '⏪ 10 s', '10 s ⏩', 'Reset view'],
    ['Volume', 'Back / forward 10 s'],
  ],
  'right Bumper': [
    'Controllers: tips, plain, hidden',
    ['Controllers', 'tips, plain, hidden'],
    ['<kbd>Bumper</kbd></dt><dd>Controllers: with tips, plain or hidden'],
  ],
  'right Trigger': ['Point and click', ['Point and click'], ['Point and click']],
  'right Grip': ['Hold to look around', ['Hold to look around'], ['Hold and move to look around']],
  'left D-pad': [
    '←→ turn 90° · ↑↓ format',
    ['← → Turn 90°', '↑ Next format', '↓ Previous format'],
    ['D-pad ← →</kbd></dt><dd>Turn 90°', 'Change format'],
  ],
  'left Stick': [
    '↑↓ larger / smaller screen · click: reset',
    ['Larger screen', 'Smaller screen', 'Reset view'],
    ['Bigger / smaller', 'Reset the view'],
  ],
  'left Bumper': [
    'Passthrough: none, partial, full',
    ['Passthrough', 'none, partial, full'],
    ['<kbd>Bumper</kbd></dt><dd>Passthrough: none, partial'],
  ],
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

test('phones get the picture too, with its credit, above the list', () => {
  const figure = html.match(/<figure class="ctrl-phone[\s\S]*?<\/figure>/)[0];
  assert.match(figure, /src="img\/controllers\.webp"[\s\S]*© Valve, CC BY-NC-SA 4\.0/);
  assert.ok(html.indexOf(figure) < html.indexOf('id="controls"'));
  assert.match(html, /max-width: 760px\) \{[^\n]*\.ctrl-phone \{ display: block; \}/);
});

test("the app's Help page lists the same buttons, in the app's own words", () => {
  const help = read('app', 'start.html').match(/In VR \(controllers\)<\/b><table>([\s\S]*?)<\/table>/)[1];
  const rows = [...help.matchAll(/<tr><td>(.*?)<\/td><td>(.*?)<\/td><\/tr>/g)].map(m => [m[1], m[2]]);
  const side = hand => hand[0].toUpperCase() + hand.slice(1);
  const same = c => ['Trigger', 'Grip'].includes(c.key); // on both hands: listed once
  const app = Object.entries(CONTROLS).flatMap(([hand, all]) =>
    all.map(c => [same(c) ? c.key : `${side(hand)} ${c.key}`, c.does]),
  );
  assert.deepEqual(Object.fromEntries(rows), Object.fromEntries(app));
});

test('the buttons with no job in Framecast (⧉ and ☰) have no label', () =>
  assert.doesNotMatch(svg + list.join(''), /⧉|☰|Labels on/));

test("the picture is the one render.js made from Valve's CAD, and it credits Valve and its licence", () => {
  assert.equal(svg, read('scripts', 'site-controllers', 'picture.svg').trim());
  assert.match(svg, /href="img\/controllers\.webp"/);
  assert.match(svg, /© Valve, CC BY-NC-SA 4\.0/);
  assert.match(
    html.match(/<footer>[\s\S]*<\/footer>/)[0],
    /© Valve, <a href="https:\/\/creativecommons\.org\/licenses\/by-nc-sa\/4\.0\/">/,
    "the page's end says it too",
  );
  assert.ok(fs.statSync(path.join(__dirname, '..', 'site', 'img', 'controllers.webp')).size > 20000);
});
