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

test('your own sites (Sites → Add a site) are a list of their own', () => {
  const s = { name: 'My channel', url: 'https://example.com/' };
  assert.equal(library.toggle('mysites', s), true);
  assert.deepEqual(library.list('mysites'), [s]);
  assert.equal(library.list('favs').length, 0);
  assert.equal(library.toggle('mysites', s), false);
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

test('adult sites: hidden at every start; On always needs the PIN, chosen with the 18+ agreement the first time', () => {
  assert.equal(library.adult().on, false, 'hidden at the start');
  assert.equal(library.setAdult({ on: true, pin: '1234' }).on, false, 'no agreement, stays hidden');
  assert.equal(library.setAdult({ on: true, agreed: true }).on, false, 'no PIN chosen, stays hidden');
  assert.equal(library.setAdult({ on: true, agreed: true, pin: '12a4' }).on, false, 'not 4 digits');
  const first = library.setAdult({ on: true, agreed: true, pin: '1234' });
  assert.deepEqual([first.on, first.hasPin, first.agreed], [true, true, true], 'agreed, PIN chosen, shown');
  assert.equal(library.setAdult({ on: false }).on, false, 'Off hides them');
  assert.equal(library.setAdult({ on: true }).on, false, 'On without the PIN stays hidden');
  assert.equal(library.unlock('0000'), false);
  assert.equal(library.adult().unlocked, false);
  assert.equal(library.unlock('1234'), true, 'the right PIN shows them');
  library.setPin('5678');
  library.setAdult({ on: false });
  assert.equal(library.unlock('1234'), false, 'the PIN was changed');
  assert.equal(library.unlock('5678'), true);
  library.setPin('');
  assert.equal(library.adult().hasPin, true, 'the PIN cannot be removed');
  assert.doesNotMatch(fs.readFileSync(path.join(process.env.LOCALAPPDATA, 'Framecast', 'library.json'), 'utf8'), /5678|1234/, 'only a hash is kept');
  library.setAdult({ on: false });
});

test('marking: your mark wins over a detected label, and a site you unmark is not detected again', () => {
  library.markAdult({ url: 'https://www.x.example/v/1' }, 'detected');
  assert.deepEqual(library.adult().sites.map(s => [s.host, s.how]), [['x.example', 'detected']]);
  library.markAdult({ url: 'https://x.example/' }, 'marked');
  assert.equal(library.adult().sites[0].how, 'marked');
  library.unmarkAdult('x.example');
  library.markAdult({ url: 'https://x.example/' }, 'detected');
  assert.equal(library.adult().sites.length, 0);
});

test('Skip short clips: seconds, kept within 0-60; 30 at first', () => {
  assert.equal(library.settings().minclip, 30);
  assert.equal(library.setSetting({ name: 'minclip', value: 45 }).minclip, 45);
  assert.equal(library.setSetting({ name: 'minclip', value: 500 }).minclip, 60);
  assert.equal(library.setSetting({ name: 'minclip', value: -3 }).minclip, 0);
  library.setSetting({ name: 'minclip', value: 30 });
});

test('private videos: one video is marked by its key (any link to it), and unmarked again', () => {
  library.markAdultVideo({ name: 'Beach', url: 'https://www.youtube.com/watch?v=ioVU8ZIrVl4' });
  assert.deepEqual(library.adult().videos, ['youtube:ioVU8ZIrVl4']);
  library.markAdultVideo({ url: 'https://youtu.be/ioVU8ZIrVl4?t=30' });   // the same video: still one mark
  assert.equal(library.adult().videos.length, 1);
  library.markAdultVideo({ url: 'https://youtu.be/ioVU8ZIrVl4' }, false);
  assert.deepEqual(library.adult().videos, []);
});

test('one video, one place: another link to a saved video counts as the same; History never repeats', () => {
  library.toggle('favs', { name: 'Alps', url: 'https://www.youtube.com/watch?v=abcdefghijk' });
  assert.equal(library.has('favs', 'https://youtu.be/abcdefghijk?t=30'), true);
  assert.equal(library.toggle('favs', { name: 'Alps', url: 'https://youtu.be/abcdefghijk' }), false, 'second link removes it');
  library.clearHistory();
  library.watched({ name: 'A', url: 'https://a.com/1' });
  library.watched({ name: 'B', url: 'https://a.com/2' });
  library.watched({ name: 'A again', url: 'https://a.com/1?utm_source=x' });
  assert.deepEqual(library.list('history').map(h => h.name), ['B', 'A again']);
});

test('settings: Go straight to VR is off until turned on; unknown settings are ignored', () => {
  assert.equal(library.settings().straight, false);
  assert.equal(library.setSetting({ name: 'straight', value: true }).straight, true);
  assert.equal('evil' in library.setSetting({ name: 'evil', value: true }), false);
  assert.equal(library.settings().countdown, 5, 'Go straight to VR counts down 5 s at first');
  assert.equal(library.setSetting({ name: 'countdown', value: 99 }).countdown, 30);
  assert.equal(library.setSetting({ name: 'countdown', value: 1 }).countdown, 3);
  assert.equal(library.settings().privateonly, false, 'Only private: off at first');
  assert.equal(library.setSetting({ name: 'privateonly', value: true }).privateonly, true, 'and remembered once set');
});
