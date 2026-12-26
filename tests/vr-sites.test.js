// The sites App home and Framecast Go suggest (app/vr-videos.js).
const test = require('node:test');
const assert = require('node:assert/strict');
const { VR_SITES, VR_TOP } = require('../app/vr-videos');
const { isBlocked } = require('../app/blocked');

test('sites: the first group, shown on Home, is eight different places, not just DeoVR; none appears twice', () => {
  const [first] = VR_SITES;
  assert.equal(first.items.length, 8);
  assert.ok(first.items.filter(([, url]) => url.includes('deovr.com')).length === 1);
  assert.ok(first.items.every(([name, , note]) => name && note));
  const urls = [...VR_SITES, ...VR_TOP].flatMap(g => g.items).map(([, url]) => url);
  assert.equal(new Set(urls).size, urls.length);
  for (const url of urls) assert.ok(/^https:/.test(url) && !isBlocked({ url }), url);
});
