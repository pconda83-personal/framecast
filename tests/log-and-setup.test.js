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

test('the app needs nothing extra installed: no Python, SteamVR\'s own vrcmd instead', () => {
  const fs = require('fs'), path = require('path');
  const dir = path.join(__dirname, '..', 'app');
  for (const f of fs.readdirSync(dir).filter(f => /\.(js|ps1)$/.test(f)))
    assert.doesNotMatch(fs.readFileSync(path.join(dir, f), 'utf8'), /execFile\(\s*'python'|\bpython(\.exe)?['"]/i, f);
  assert.equal(require('../app/steamvr').DESKTOP_VIEW, 'system.desktop.1');
});
