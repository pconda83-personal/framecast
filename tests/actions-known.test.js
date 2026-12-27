// Every button a page can press must exist in the app: a renamed or mistyped one used to be answered "ok" and do nothing.
const os = require('os');
const fs = require('fs');
const path = require('path');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'xrvp-known-'));
process.env.LOCALAPPDATA = tmp;
process.env.XRVP_LOG = path.join(tmp, 'test.log');

const test = require('node:test');
const assert = require('node:assert/strict');
const { makeAppAction } = require('../app/actions');
const { CAST_HERE_ACTIONS } = require('../app/instance');
const { run } = require('../app/run');
const act = makeAppAction({ browser: {}, exe: 'not-started', goHome: async () => {}, openPage: async () => {} });

const ROOT = path.join(__dirname, '..');
const asked = file =>
  [...fs.readFileSync(path.join(ROOT, file), 'utf8').matchAll(/\b(?:app|askApp|appAsk|__xrvpApp)\('(\w+)'/g)].map(
    m => m[1],
  );

test('ACTIONS: every button the player and App home press exists in the app', () => {
  const files = [...fs.readdirSync(path.join(ROOT, 'page')).map(f => 'page/' + f), 'app/start.html'];
  const names = new Set(files.filter(f => /\.(js|html)$/.test(f)).flatMap(asked));
  assert.ok(names.size > 30, `found only ${names.size}: has the way pages ask changed?`);
  // Answered by extension/background.js, before the app; the last two only by Framecast Go's.
  const byExtension = ['log', 'ready', 'videoformat', 'vragain'];
  assert.deepEqual(
    [...names].filter(n => !act.known.includes(n) && !byExtension.includes(n)),
    [],
  );
});

test('ACTIONS: everything your own Chrome may ask for exists too', () => {
  const missing = [...CAST_HERE_ACTIONS].filter(n => n !== 'log' && !act.known.includes(n)); // log: app/instance.js
  assert.deepEqual(missing, []);
});

test('ACTIONS: an unknown button is said to be unknown, not done', async () => {
  assert.equal(await act('nosuchbutton'), null);
  assert.equal(await act('constructor'), null, 'nor anything JavaScript gives every object');
  assert.match(fs.readFileSync(process.env.XRVP_LOG, 'utf8'), /unknown app button: nosuchbutton/);
});

test('RUN: says what came out, what went wrong, and never throws', async () => {
  const node = (script, options) => run(process.execPath, ['-e', script], { ms: 20000, ...options });
  assert.deepEqual(await node('process.stdout.write(process.env.WHO)', { env: { WHO: 'me' } }), {
    code: 0,
    out: 'me',
    why: '',
  });
  assert.equal((await node('process.exit(3)')).code, 3);
  assert.equal((await node('setTimeout(() => {}, 60000)', { ms: 500 })).why, 'timed out');
  assert.equal((await node('process.stdin.pipe(process.stdout)', { input: 'typed' })).out, 'typed');
  assert.notEqual((await run('no-such-program.exe', [])).code, 0);
});

test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
