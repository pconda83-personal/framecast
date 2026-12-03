// The log keeps site names only (app/log.js), and the extension ID setup registers (app/setup.js).
const test = require('node:test');
const assert = require('node:assert/strict');
const { siteOnly } = require('../app/log');
const { extensionId, allowedIds } = require('../app/setup');

test('the log keeps the site name, never the page or video address', () => {
  const out = siteOnly('opened page https://www.youtube.com/watch?v=SECRET123 at 5s');
  assert.equal(out, 'opened page www.youtube.com at 5s');
  assert.doesNotMatch(siteOnly('link xrplayer://open?url=https%3A%2F%2Fa.com%2Fprivate'), /private/);
  assert.equal(siteOnly('no links here'), 'no links here');
});

test('the extension ID comes from the key in its manifest', () => {
  assert.equal(extensionId(), 'neagalnpebocepfanbdaaeifopmbhedj');
  assert.ok(allowedIds().includes(extensionId()));
});
