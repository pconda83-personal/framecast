// Moderation (docs/MODERATION.md): what is never shared or listed, the tools around it, and the rules a release must pass.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { isBlocked, canBeShared, isBlockedSite, hideBlockedSites } = require('../app/blocked');
const { VR_SITES, VR_TOP } = require('../app/vr-videos');
const { add, counterCopy, FILE, COPY } = require('../scripts/block');
const { columns, missing, decide } = require('../scripts/counter');
const { tried } = require('../scripts/headset-gate');

const ROOT = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\r\n/g, '\n');

test('MODERATION: adult sites and titles are blocked, and ordinary ones are not', () => {
  for (const v of [
    { url: 'https://blocked.example/v/1' },
    { url: 'https://m.blocked.example/' },
    { url: 'https://any.site/watch/a-blockedtestword-film' },
    { url: 'https://any.site/1', title: 'New: BlockedTestWord!' },
    { url: 'https://any.site/%E0%A4%A/blockedtestword' }, // an address that isn't valid text
  ])
    assert.equal(isBlocked(v), true, JSON.stringify(v));
  for (const v of [
    { url: 'https://notblocked.example/v/1' },
    { url: 'https://www.essex.gov.uk/', title: 'Essex and Sussex by drone' },
    { url: 'https://youtu.be/abc', title: 'Scunthorpe cocktail analysis, 8K' },
    { url: 'not a link' },
    {},
  ])
    assert.equal(isBlocked(v), false, JSON.stringify(v));
  assert.equal(isBlockedSite('localhost'), false);
  assert.equal(hideBlockedSites('at www.blocked.example, vr.js and youtu.be', '<x>'), 'at <x>, vr.js and youtu.be');
});

test('MODERATION: nothing Framecast recommends is blocked', () => {
  const items = [...VR_SITES, ...VR_TOP].flatMap(g => g.items);
  assert.ok(items.length > 20);
  assert.deepEqual(
    items.filter(([title, url]) => isBlocked({ title, url })),
    [],
  );
});

// The codes are only worth having if no file spells a name out. Every address in the project is put through the list itself.
test('MODERATION: likes are shared from checked sites only: an unknown site never is', () => {
  for (const url of ['https://youtu.be/abc', 'https://m.youtube.com/watch?v=1', 'https://deovr.com/x'])
    assert.equal(canBeShared({ url }), true, url);
  for (const url of [
    'https://unknown.example/1',
    'https://notyoutube.com/1',
    'https://youtube.com.evil.example/1',
    'https://blocked.example/youtube.com',
    'not a link',
  ])
    assert.equal(canBeShared({ url }), false, url);
  assert.equal(canBeShared({ url: 'https://youtu.be/abc', title: 'BlockedTestWord' }), false);
});

test('MODERATION: the code names no blocked site anywhere', () => {
  const files = require('child_process')
    .execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], { cwd: ROOT, encoding: 'utf8' })
    .split('\n')
    .filter(f => /\.(js|mjs|json|html|md|yml|css|bat|txt|sql|toml)$/.test(f) && fs.existsSync(path.join(ROOT, f)));
  assert.ok(files.length > 100);
  const found = files.flatMap(f =>
    [...read(f).matchAll(/[\w-]+(?:\.[\w-]+)+/g)]
      .map(m => m[0])
      .filter(name => isBlockedSite(name) && !/blocked\.example$/.test(name))
      .map(() => f),
  );
  assert.deepEqual([...new Set(found)], []);
});

test('MODERATION: the counter uses the same list, and scripts/block.js adds to it without the name', () => {
  assert.equal(read(path.relative(ROOT, COPY)), counterCopy(read(path.relative(ROOT, FILE))));
  const more = add(read('app/blocked.js'), 'BLOCKED_WORDS', ['anothertestword']);
  assert.doesNotMatch(more, /anothertestword/);
  const m = { exports: {} };
  new Function('module', more)(m);
  assert.equal(m.exports.isBlocked({ url: 'https://a.com/', title: 'anothertestword' }), true);
  assert.equal(m.exports.isBlocked({ url: 'https://blocked.example/' }), true, 'the rest is kept');
  assert.match(decide("https://a.com/it's", 'ok'), /'a\.com\/it''s'/, 'a quote in a link stays inside the value');
  assert.throws(() => decide('a.com', 'ok'));
});

test('RELEASE: a Beta nobody tried in a headset cannot become Framecast', () => {
  const lines = '| Beta | Date | Result | Notes |\n|---|---|---|---|\n';
  assert.equal(tried('v1.3.0-beta.1', lines), false);
  assert.equal(tried('v1.3.0-beta.1', lines + '| 1.3.0-beta.1 | 2026-12-25 | failed | no picture |'), false);
  assert.equal(tried('v1.3.0-beta.1', lines + '| 1.3.0-beta.10 | 2026-12-25 | worked | |'), false);
  assert.equal(tried('v1.3.0-beta.1', lines + '| 1.3.0-beta.1 | 2026-12-25 | worked | all |'), true);
  const release = read('.github/workflows/release.yml');
  assert.ok(release.indexOf('headset-gate.js') < release.indexOf('gh release create "$TAG" promote/'));
});

test('RELEASE: the homepage goes online only when its downloads exist', () => {
  const homepage = read('.github/workflows/homepage.yml');
  assert.ok(homepage.indexOf('curl -sfIL') > 0);
  assert.ok(homepage.indexOf('curl -sfIL') < homepage.indexOf('deploy-pages'));
});

test('RELEASE: a database without a column the counter uses is found before the counter goes online', () => {
  const wanted = columns(read('cloud/likes/schema.sql'));
  assert.deepEqual(wanted.limits, ['who', 'hour', 'sent']);
  assert.ok(wanted.usage_days.includes('problems') && !wanted.usage_days.includes('PRIMARY'));
  // As it was on 24 December 2026, when the daily report failed: made before "problems", with columns added later.
  const live = columns(
    "CREATE TABLE usage_days (\n day TEXT NOT NULL,\n install TEXT, version TEXT, channel TEXT, -- x\n casts INTEGER, formats TEXT NOT NULL DEFAULT '{}', PRIMARY KEY (day, install)\n);",
  );
  assert.deepEqual(missing({ usage_days: wanted.usage_days }, live), ['usage_days.problems']);
  assert.deepEqual(missing({ reports: ['key'] }, live), ['reports']);
  assert.deepEqual(missing(wanted, wanted), []);
});
