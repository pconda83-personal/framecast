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

test('Chrome Web Store: the Beta app answers the Beta store extension, and only the Beta does', () => {
  const { execFileSync } = require('child_process');
  const store = 'jfamkeoogddiliiiopfoeceiojgjdcfl';
  const ids = channel =>
    JSON.parse(
      execFileSync(process.execPath, ['-p', "JSON.stringify(require('./app/setup').allowedIds())"], {
        cwd: require('path').join(__dirname, '..'),
        env: { ...process.env, XRVP_CHANNEL: channel },
        encoding: 'utf8',
      }),
    );
  assert.match(store, /^[a-p]{32}$/);
  assert.ok(ids('beta').includes(store));
  assert.ok(!ids('production').includes(store));
});

test('Chrome Web Store: the short description fits, and says what the extension itself does', () => {
  const { description } = require('../extension/manifest.json');
  assert.ok(description.length <= 132, description.length + ' characters');
  assert.match(description, /^Adds a VR player to the video page/);
});

test("the app needs nothing extra installed: no Python, SteamVR's own vrcmd instead", () => {
  const fs = require('fs'),
    path = require('path');
  const dir = path.join(__dirname, '..', 'app');
  for (const f of fs.readdirSync(dir).filter(f => /\.(js|ps1)$/.test(f)))
    assert.doesNotMatch(fs.readFileSync(path.join(dir, f), 'utf8'), /execFile\(\s*'python'|\bpython(\.exe)?['"]/i, f);
  assert.equal(require('../app/steamvr').DESKTOP_VIEW, 'system.desktop.1');
});
