// The Update button (app/self-update.js): the download is checked, the files are swapped all or not at all, and
// only App home can start it. A pretend release stands in for GitHub; tests/update-built.test.js uses the real exe.
const os = require('os');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFileSync } = require('child_process');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'xrvp-selfupd-'));
process.env.LOCALAPPDATA = tmp;
process.env.XRVP_LOG = path.join(tmp, 'test.log');
process.env.XRVP_CHANNEL = 'beta';

const test = require('node:test');
const assert = require('node:assert/strict');
const updates = require('../app/updates');
const { install, finish, cleanUp, swap, progress, WORK } = require('../app/self-update');

const NAME = 'Framecast Beta';
const write = (dir, files) => {
  for (const [name, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
    fs.writeFileSync(path.join(dir, name), text);
  }
  return dir;
};
const read = (...p) => fs.readFileSync(path.join(...p), 'utf8');
let count = 0;
const folder = files => write(path.join(tmp, 'case ' + ++count, NAME), files);
const OLD = { [NAME + '.exe']: 'old exe', 'app/a.js': 'old', 'app/gone.js': 'old only', 'launcher.log': 'my log' };
const NEW = { [NAME + '.exe']: 'new exe', 'app/a.js': 'new', 'extension/manifest.json': '{}' };

// A release ZIP like the build's, and what app/updates.js says about it.
function release(files = NEW) {
  const dir = folder(files);
  const zip = path.join(path.dirname(dir), 'r.zip');
  const tar = path.join(process.env.SystemRoot, 'System32', 'tar.exe');
  execFileSync(tar, ['-a', '-c', '-f', zip, NAME], { cwd: path.dirname(dir) });
  const bytes = fs.readFileSync(zip);
  const sha256 = crypto.createHash('sha256').update(bytes).digest('hex');
  return { bytes, latest: { version: '9.0.0-beta.1', file: { url: 'https://x/r.zip', size: bytes.length, sha256 } } };
}
const get = bytes => async () => new Response(bytes);

test('UPDATE: Update now downloads, checks and hands over; the new version then takes the folder, and your log stays', async () => {
  const root = folder(OLD);
  const { bytes, latest } = release();
  const checked = [],
    started = [];
  const start = (exe, args) => started.push([exe, ...args]);
  const answer = await install(latest, { root, get: get(bytes), check: async (...a) => checked.push(a), start });
  assert.equal(answer, 'restarting');
  assert.equal(progress().step, 'restart');
  assert.equal(await install(latest, { root }), 'busy', 'pressed twice: once is enough');
  const fresh = path.join(root, WORK, 'new', NAME);
  assert.deepEqual(checked, [[fresh, latest.version]]);
  assert.deepEqual(started, [[path.join(fresh, NAME + '.exe'), '--finish-update=' + root, '--after=' + process.pid]]);
  assert.equal(read(root, 'app/a.js'), 'old', 'nothing has moved while the old app is still open');

  started.length = 0;
  await finish(root, { from: fresh, start });
  assert.equal(read(root, 'app/a.js'), 'new');
  assert.equal(read(root, NAME + '.exe'), 'new exe');
  assert.ok(!fs.existsSync(path.join(root, 'app/gone.js')), "files the new version doesn't have are gone");
  assert.equal(read(root, 'launcher.log'), 'my log');
  assert.deepEqual(started, [[path.join(root, NAME + '.exe')]], 'the app opens from its usual folder');
  await cleanUp(root);
  assert.ok(!fs.existsSync(path.join(root, WORK)), 'the old version is deleted at the next start');
});

test('UPDATE: a file that is in use: everything goes back, the old version opens and says why', async () => {
  const root = folder(OLD);
  const fresh = write(path.join(root, WORK, 'new', NAME), NEW);
  // Windows refuses to move a folder another program works in: that program here is a real one.
  const busy = require('child_process').spawn('ping.exe', ['-n', '60', '127.0.0.1'], {
    cwd: path.join(root, 'app'),
    stdio: ['ignore', 'pipe', 'ignore'],
  });
  await new Promise(r => busy.stdout.once('data', r)); // only now does it surely hold the folder
  const started = [];
  try {
    await finish(root, { from: fresh, start: exe => started.push(exe), ms: 600 });
  } finally {
    busy.kill();
  }
  assert.equal(read(root, NAME + '.exe'), 'old exe', 'also what had moved already');
  assert.equal(read(root, 'app/a.js'), 'old');
  assert.equal(read(root, 'launcher.log'), 'my log');
  assert.ok(!fs.existsSync(path.join(root, 'extension')), 'nothing of the new one is left');
  assert.deepEqual(started, [path.join(root, NAME + '.exe')]);
  const { problem } = await updates.status({ getReleases: async () => [] });
  assert.match(problem, /EBUSY|EPERM|EACCES/);
  updates.setProblem('');
});

test('UPDATE: a file held only for a moment is waited for', async () => {
  const root = folder(OLD);
  const fresh = folder(NEW);
  const real = fs.renameSync;
  let refused = 0;
  fs.renameSync = (...a) => {
    if (refused++ < 2) throw Object.assign(new Error('in use'), { code: 'EBUSY' });
    return real(...a);
  };
  try {
    await swap(fresh, root, path.join(root, WORK, 'old'));
  } finally {
    fs.renameSync = real;
  }
  assert.equal(read(root, 'app/a.js'), 'new');
});

test('UPDATE: finish only touches the folder whose update it came from', async () => {
  const root = folder(OLD);
  await finish(root, { from: folder(NEW), start: () => {} });
  assert.equal(read(root, 'app/a.js'), 'old');
  updates.setProblem('');
});

test('UPDATE: what the home page is offered: this channel’s own ZIP from this repository, with its fingerprint', () => {
  const at = require('../package.json').homepage + '/releases/download/v9.0.0-beta.1/';
  const asset = more => ({
    name: 'Framecast-Beta-9.0.0-beta.1-windows.zip',
    size: 5,
    digest: 'sha256:' + 'a'.repeat(64),
    browser_download_url: at + 'x.zip',
    ...more,
  });
  const offered = (assets, tag = 'v9.0.0-beta.1') =>
    updates.pick([{ tag_name: tag, html_url: 'u', assets }], 'beta', '1.0.0').file;
  assert.deepEqual(offered([asset({ name: 'other.zip' }), asset()]), {
    url: at + 'x.zip',
    size: 5,
    sha256: 'a'.repeat(64),
  });
  assert.equal(offered([asset({ digest: null })]), null, 'no fingerprint: only the release page');
  assert.equal(offered([asset({ browser_download_url: 'https://evil.example/x.zip' })]), null);
  assert.equal(
    offered([asset({ name: 'Framecast-9.0.0-windows.zip' })], 'v9.0.0'),
    null,
    'the normal app is another app',
  );
  assert.equal(offered(undefined), null);
});

test('UPDATE: a website can not start one; neither can the extension', async () => {
  const { pageAsks } = require('../app/page-asks');
  const { CAST_HERE_ACTIONS } = require('../app/instance');
  const asked = [];
  const ask = pageAsks(async action => asked.push(action));
  for (const action of ['installupdate', 'updateprogress', 'openupdate']) {
    assert.equal(await ask(action, null, { url: () => 'https://a.com/' }), null);
    assert.ok(!CAST_HERE_ACTIONS.has(action));
  }
  assert.deepEqual(asked, []);
});

test("UPDATE: afterwards your Chrome's extension reads its folder again, only when that is sure to work", async () => {
  const { rememberExtension } = require('../app/instance');
  const { extensionId, replacedExtension } = require('../app/setup');
  const dir = path.join(__dirname, '..');
  assert.equal(replacedExtension({ dir, extension: '1.0.0' }, '2.0.0'), '1.0.0');
  assert.equal(replacedExtension({ dir, extension: '2.0.0' }, '2.0.0'), '');
  assert.equal(replacedExtension({ dir: 'C:\\elsewhere', extension: '1.0.0' }, '2.0.0'), '', 'unzipped somewhere else');
  assert.equal(replacedExtension(null, '2.0.0'), '', 'the first start');
  const { reloadExtension } = require('../app/reload-extension');
  const ours = 'chrome-extension://' + extensionId();
  const opened = [];
  const after = (was, chromeOpen = true) =>
    reloadExtension('chrome.exe', was, { chromeOpen: async () => chromeOpen, open: url => opened.push(url) });
  assert.equal(await after('1.0.0'), false, 'no extension seen yet');
  rememberExtension(ours, '1.0.0');
  assert.equal(await after(''), false, 'its extension did not change');
  assert.equal(await after('2.0.0'), false, 'Chrome runs one from another folder: updated.html may not be there');
  assert.equal(await after('1.0.0', false), false, 'Chrome is closed: it reads the folder when it starts');
  assert.deepEqual(opened, []);
  assert.equal(await after('1.0.0'), true);
  assert.deepEqual(opened, [ours + '/updated.html']);
});

// Last: a failed download leaves the button usable, so these run in a row in one test.
test('UPDATE: a damaged, longer or refused download, or a new version that does not start, changes nothing', async t => {
  // install() above ended in 'restart', as it does just before the app closes: a new copy of the module starts afresh.
  delete require.cache[require.resolve('../app/self-update')];
  const again = require('../app/self-update');
  const { bytes, latest } = release();
  const flipped = Buffer.from(bytes);
  flipped[40] ^= 1;
  const cases = {
    damaged: { get: get(flipped), says: /not the file GitHub published/ },
    longer: { get: get(Buffer.concat([bytes, bytes])), says: /not the file GitHub published/ },
    cut: { get: get(bytes.subarray(0, 50)), says: /not the file GitHub published/ },
    refused: { get: async () => new Response('', { status: 503 }), says: /503/ },
    'does not start': { get: get(bytes), says: /self-check/ }, // its exe is only text: the real check runs
  };
  for (const [name, { says, ...opts }] of Object.entries(cases))
    await t.test(name, async () => {
      const root = folder(OLD);
      const start = () => assert.fail('started');
      assert.match(await again.install(latest, { root, start, ...opts }), says);
      assert.equal(read(root, 'app/a.js'), 'old');
      assert.ok(!fs.existsSync(path.join(root, WORK)), 'no leftovers');
      assert.equal(again.progress().step, 'idle', 'it can be pressed again');
    });
});

test.after(() => fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5 }));
