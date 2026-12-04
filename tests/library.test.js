// Favourites, likes and the "up next" list (app/library.js).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

process.env.LOCALAPPDATA = fs.mkdtempSync(path.join(os.tmpdir(), 'framecast-library-'));
const library = require('../app/library');

test('a favourite is added once, then removed by the second toggle', () => {
  const v = { name: 'Alps', url: 'https://www.youtube.com/watch?v=abc' };
  assert.equal(library.toggle('favs', v), true);
  assert.deepEqual(library.list('favs'), [v]);
  assert.equal(library.toggle('favs', v), false);
  assert.deepEqual(library.list('favs'), []);
});

test('likes are kept apart from favourites; bad links and kinds are refused', () => {
  assert.equal(library.toggle('likes', { name: 'A', url: 'https://a.com/v' }), true);
  assert.equal(library.list('favs').length, 0);
  assert.equal(library.toggle('likes', { name: 'x', url: 'javascript:alert(1)' }), false);
  assert.equal(library.toggle('history', { name: 'x', url: 'https://a.com' }), false);
});

test('next and previous move along the list a video came from, and stop at its ends', () => {
  library.setQueue(['https://a.com/1', 'https://a.com/2', 'file:///C:/x'], 0);   // the file link is dropped
  assert.equal(library.step(1), 'https://a.com/2');
  assert.equal(library.step(1), null);
  assert.equal(library.step(-1), 'https://a.com/1');
  assert.equal(library.step(-1), null);
  library.setQueue([], 0);
  assert.equal(library.step(1), null);
});
