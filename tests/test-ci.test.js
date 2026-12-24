// GitHub's test run (scripts/test-ci.js): a file that fails once passes with a warning; one that fails twice fails the run.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const script = path.join(__dirname, '..', 'scripts', 'test-ci.js');
function runOn(files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fc-ci-'));
  try {
    for (const [name, body] of Object.entries(files))
      fs.writeFileSync(
        path.join(dir, name + '.test.js'),
        "const test = require('node:test'), fs = require('fs');\n" + body,
      );
    const r = spawnSync(process.execPath, [script, ...Object.keys(files).map(n => path.join(dir, n + '.test.js'))], {
      encoding: 'utf8',
    });
    return { code: r.status, out: r.stdout };
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}
const GOOD = "test('good', () => {});";
const ONCE =
  "test('stalls', async t => { await t.test('inner', () => { const f = __filename + '.ran'; if (!fs.existsSync(f)) { fs.writeFileSync(f, ''); throw new Error('slow'); } }); });";
const BAD = "test('broken', () => { throw new Error('a real fault'); });";

test('a file that fails once and then passes: the run passes, with a warning and no "not ok"', () => {
  const { code, out } = runOn({ good: GOOD, once: ONCE });
  assert.equal(code, 0, out);
  assert.match(out, /::warning title=Passed on the second try::once\.test\.js/);
  assert.match(out, /first try failed: /);
  assert.doesNotMatch(out, /^\s*not ok /m);
});
test('a file that fails twice fails the run, also beside one that recovers', () => {
  const { code, out } = runOn({ bad: BAD, once: ONCE });
  assert.equal(code, 1);
  assert.match(out, /^not ok .*broken/m);
});
test('many failing files: no second try', () => {
  const { code, out } = runOn({ a: BAD, b: BAD, c: BAD, d: BAD });
  assert.equal(code, 1);
  assert.doesNotMatch(out, /Once more/);
});
// Node 22 and newer refuse a folder name: GitHub ran no test at all, and called it one failure (24 December 2026).
test('with nothing named, it runs the files in tests/', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fc-ci-'));
  try {
    fs.mkdirSync(path.join(dir, 'tests'));
    fs.writeFileSync(path.join(dir, 'tests', 'good.test.js'), "require('node:test')('found me', () => {});\n");
    const r = spawnSync(process.execPath, [script], { cwd: dir, encoding: 'utf8' });
    assert.equal(r.status, 0, r.stdout);
    assert.match(r.stdout, /^ok 1 - found me/m);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  const npmTest = require('../package.json').scripts.test;
  assert.match(npmTest, /"tests\/\*\.test\.js"$/, 'npm test names files too');
});
