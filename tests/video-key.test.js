// One video, one key (app/video-key.js).
const test = require('node:test');
const assert = require('node:assert/strict');
const { videoKey, sameTitle } = require('../app/video-key');

test('every kind of YouTube link to one video gives one key', () => {
  for (const u of [
    'https://www.youtube.com/watch?v=abcdefghijk',
    'https://m.youtube.com/watch?v=abcdefghijk&t=42',
    'https://youtu.be/abcdefghijk?si=x',
    'https://www.youtube.com/shorts/abcdefghijk',
    'https://youtube.com/watch?list=PL1&v=abcdefghijk&index=3',
    'https://www.youtube.com/embed/abcdefghijk',
  ])
    assert.equal(videoKey(u), 'youtube:abcdefghijk', u);
});

test('a site whose name only ends in youtube.com is not YouTube', () => {
  assert.equal(videoKey('https://notyoutube.com/watch?v=abcdefghijk'), 'notyoutube.com/watch?v=abcdefghijk');
});

test('other sites: same page and video, same key; tracking and start times do not count', () => {
  assert.equal(videoKey('https://vimeo.com/123456?share=copy'), 'vimeo:123456');
  assert.equal(videoKey('https://www.deovr.com/abc123/?utm_source=x'), videoKey('https://deovr.com/abc123'));
  assert.notEqual(videoKey('https://site.com/watch?id=1'), videoKey('https://site.com/watch?id=2'));
  assert.notEqual(videoKey('https://site.com/a'), videoKey('https://site.com/b'), 'same site, different video');
});

test('titles: the same video uploaded in another quality is the same; a different video is not', () => {
  assert.equal(
    sameTitle('Swiss Alps Hike: North Face Trail 8K VR180', 'Swiss Alps Hike - North Face Trail (4K 360)'),
    true,
  );
  assert.equal(sameTitle('Swiss Alps Hike: North Face Trail', 'Swiss Alps Hike: South Ridge'), false);
  assert.equal(sameTitle('8K VR', '8K VR'), false, 'nothing left to compare');
});

test('each YouTube playlist has its own key; a video in a playlist is still the video', () => {
  const { videoKey } = require('../app/video-key');
  assert.notEqual(
    videoKey('https://www.youtube.com/playlist?list=PLa'),
    videoKey('https://www.youtube.com/playlist?list=PLb'),
  );
  assert.equal(
    videoKey('https://youtube.com/playlist?list=PLa&si=x'),
    videoKey('https://www.youtube.com/playlist?list=PLa'),
  );
  assert.equal(videoKey('https://www.youtube.com/watch?v=abcdefghijk&list=PLa'), 'youtube:abcdefghijk');
});
