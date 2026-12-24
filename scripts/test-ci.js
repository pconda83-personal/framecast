// The tests on GitHub's machine (npm run test:ci), which sometimes stands still for 10 to 20 seconds.
// Runs them all; if up to 3 test files fail, each runs once more, alone. A file that fails twice fails the
// run: a real fault does. One that passes the second time is named in a warning, so it can be made steadier.
//   node scripts/test-ci.js [test files or folder]
const { spawnSync } = require('child_process');
const path = require('path');

const MAX_FILES = 3; // more than this isn't one slow moment
const env = { ...process.env };
delete env.NODE_TEST_CONTEXT; // set inside a test run: the tests below would report to that one

function run(files) {
  const r = spawnSync(
    process.execPath,
    ['--test', '--test-reporter=tap', '--test-concurrency=2', '--test-timeout=600000', '--test-force-exit', ...files],
    { env, encoding: 'utf8', maxBuffer: 1 << 28 },
  );
  return { ok: r.status === 0, out: (r.stdout || '') + (r.stderr || '') };
}

// The test files with a failure: each "not ok" names its place a few lines below.
function failedFiles(out) {
  const files = new Set(),
    lines = out.split(/\r?\n/);
  lines.forEach((line, i) => {
    if (!/^\s*not ok /.test(line)) return;
    const at = lines
      .slice(i + 1, i + 5)
      .map(l => l.match(/^\s*location: '(.+?):\d+:\d+'/))
      .find(Boolean);
    files.add(at ? at[1].replaceAll('\\\\', '\\') : '');
  });
  return [...files];
}

const first = run(process.argv.length > 2 ? process.argv.slice(2) : ['tests/*.test.js']); // a pattern: Node 22 and newer take no folder
if (first.ok) {
  console.log(first.out);
  process.exit(0);
}
const files = failedFiles(first.out);
if (!files.length || files.includes('') || files.length > MAX_FILES) {
  console.log(first.out);
  process.exit(1);
}
// The first run's failures are kept, marked, so only a second failure reads as "not ok".
console.log(first.out.replace(/^(\s*)not ok /gm, '$1first try failed: '));
let ok = true;
for (const f of files) {
  console.log('\n===== Once more, alone: ' + path.basename(f));
  const again = run([f]);
  console.log(again.out);
  if (again.ok) console.log('::warning title=Passed on the second try::' + path.basename(f));
  ok = ok && again.ok;
}
process.exit(ok ? 0 : 1);
