// Tile pictures (app/thumbs.js), with a pretend page in place of the app's browser.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
process.env.LOCALAPPDATA = fs.mkdtempSync(path.join(os.tmpdir(), 'framecast-thumbs-'));
const thumbs = require('../app/thumbs');

// A page 1280×720 wide; its "screenshot" says which part was taken.
const page = {
  evaluate: async () => ({ width: 1280, height: 720 }),
  screenshot: async ({ clip }) => Buffer.from(JSON.stringify(clip)),
};
const clipOf = dataUrl => JSON.parse(Buffer.from(dataUrl.split(',')[1], 'base64').toString());

test('a video gets its own picture, and its site shares it', async () => {
  await thumbs.capture(page, 'https://a.com/watch?v=1', { x: 100, y: 80, width: 640, height: 360 });
  const pics = thumbs.forUrls(['https://a.com/watch?v=1', 'https://a.com/other', 'https://b.com/']);
  assert.equal(clipOf(pics['https://a.com/watch?v=1']).width, 640, 'just the video');
  assert.ok(pics['https://a.com/other'], 'another page on that site uses the site picture');
  assert.equal(pics['https://b.com/'], undefined, 'nothing for a site never opened');
});

test('a page with no video: the whole page, small', async () => {
  await thumbs.capture(page, 'https://c.com/', null);
  const clip = clipOf(thumbs.forUrls(['https://c.com/'])['https://c.com/']);
  assert.deepEqual({ w: clip.width, h: clip.height, scale: clip.scale }, { w: 1280, h: 720, scale: 384 / 1280 });
});
