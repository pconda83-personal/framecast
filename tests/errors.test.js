// Error reports (app/errors.js): kept on the PC with private details removed, grouped, capped, and
// turned into a filled-in GitHub issue. Uses a temporary data folder (each test file runs in its own process).
const os = require('os');
const fs = require('fs');
const path = require('path');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'xrvp-err-'));
process.env.LOCALAPPDATA = tmp;
process.env.XRVP_LOG = path.join(tmp, 'test.log');

const test = require('node:test');
const assert = require('node:assert/strict');
const errors = require('../app/errors');
const home = os.homedir();
const user = os.userInfo().username;

test.beforeEach(() => { for (const f of fs.readdirSync(path.join(tmp, 'Framecast'), { withFileTypes: true }).filter(d => d.isFile()))
  fs.rmSync(path.join(tmp, 'Framecast', f.name)); });
fs.mkdirSync(path.join(tmp, 'Framecast'), { recursive: true });

test('nothing private is kept: addresses, the user folder and the user name are removed', () => {
  const e = new Error(`could not open https://www.example.com/watch?v=SECRET for ${user}`);
  e.stack = `Error: x\n    at open (${home}\\Downloads\\xr-player\\app\\browser.js:12:3)\n    at file:///${home.replace(/\\/g, '/').replace(/ /g, '%20')}/page.js:1:1`;
  const entry = errors.record('launcher', e);
  const saved = fs.readFileSync(errors.FILE, 'utf8');
  for (const secret of ['SECRET', '/watch', home, home.replace(/\\/g, '/'), encodeURI(home.replace(/\\/g, '/'))])
    assert.ok(!saved.includes(secret), 'kept: ' + secret);
  if (user.length > 2) assert.ok(!saved.toLowerCase().includes(user.toLowerCase()), 'kept the user name');
  assert.match(entry.message, /www\.example\.com/);
  assert.match(entry.stack, /<user-folder>\\Downloads\\xr-player\\app\\browser\.js:12:3/);
  assert.equal(entry.channel, 'dev');
  assert.ok(entry.node && entry.app);
});

test('a report never names a private site: one you made private, or a well-known adult one', () => {
  const library = require('../app/library');
  library.markAdult({ name: 'Mine', url: 'https://my-secret.example/' });
  errors.record('page', new Error('could not open https://www.my-secret.example/v/1, https://m.vrporn.com/x and https://youtu.be/a'));
  const g = errors.groups()[0], form = decodeURIComponent(errors.issueUrl(g).replace(/\+/g, ' '));
  for (const text of [errors.reportText(g), form]) {
    assert.doesNotMatch(text, /my-secret|vrporn/);
    assert.match(text, /<private site>/);
    assert.match(text, /youtu\.be/, 'other sites are still named');
  }
});

test('the same problem gets the same fingerprint, even with different numbers in it', () => {
  const a = errors.record('page: starting VR', { name: 'Error', message: 'timed out after 3000 ms', stack: 'Error\n    at x (C:\\a\\vr-session.js:40:5)' });
  const b = errors.record('page: starting VR', { name: 'Error', message: 'timed out after 4500 ms', stack: 'Error\n    at x (D:\\b\\vr-session.js:40:5)' });
  const c = errors.record('setup', { name: 'Error', message: 'timed out after 3000 ms', stack: '' });
  assert.equal(a.fp, b.fp);
  assert.notEqual(a.fp, c.fp);
  const groups = errors.groups();
  assert.equal(groups.length, 2);
  assert.equal(groups.find(g => g.fp === a.fp).count, 2);
});

test('reported or dismissed kinds leave the notice, and new ones still appear', () => {
  const a = errors.record('setup', new Error('one'));
  const b = errors.record('setup', new Error('two'));
  errors.markHandled(a.fp);
  assert.deepEqual(errors.pending().map(g => g.fp), [b.fp]);
});

test('only the newest 200 are kept', () => {
  for (let i = 0; i < 230; i++) errors.record('loop', new Error('n' + i));
  const lines = fs.readFileSync(errors.FILE, 'utf8').trim().split('\n');
  assert.equal(lines.length, 200);
  assert.match(lines[199], /n229/);
});

test('the GitHub issue is filled in from the form, and stays short enough to open', () => {
  const e = new Error('boom'); e.stack = 'Error: boom\n' + '    at f (C:\\x\\app\\browser.js:1:1)\n'.repeat(300);
  errors.record('launcher', e);
  const g = errors.groups()[0];
  const url = new URL(errors.issueUrl(g));
  assert.equal(url.origin + url.pathname, errors.REPO + '/issues/new');
  assert.equal(url.searchParams.get('template'), 'error-report.yml');
  assert.equal(url.searchParams.get('title'), 'Error: launcher: boom');
  assert.match(url.searchParams.get('report'), new RegExp('Fingerprint: ' + g.fp));
  assert.ok(url.href.length <= 7000, 'address length ' + url.href.length);
  assert.match(errors.REPO, /^https:\/\/github\.com\/[^/]+\/[^/]+$/);
  assert.equal(new URL(errors.issueUrl(null)).searchParams.get('report'), null, 'Report a problem with no error: empty form');
});

test('the form the link fills in exists, with a "report" field and the error-report label', () => {
  const form = fs.readFileSync(path.join(__dirname, '..', '.github', 'ISSUE_TEMPLATE', 'error-report.yml'), 'utf8');
  assert.match(form, /^labels: \[error-report\]/m);
  assert.match(form, /^\s+id: report$/m);
});

test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
