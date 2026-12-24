// Framecast (the most stable) and Framecast Beta (the latest) on one PC and in one Chrome: nothing shared.
const os = require('os');
const fs = require('fs');
const path = require('path');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'xrvp-side-'));
process.env.LOCALAPPDATA = tmp;
process.env.XRVP_LOG = path.join(tmp, 'test.log');
process.env.XRVP_CHANNEL = 'beta';

const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('vm');
const { CHANNELS } = require('../app/channel');
const { ownNames } = require('../scripts/beta-extension');
const { writeExtensionPlayer } = require('../page');
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

test('versions: only Framecast and Framecast Beta exist, and everything they register is their own', () => {
  assert.deepEqual(Object.keys(CHANNELS).sort(), ['beta', 'production']);
  const all = Object.values(CHANNELS);
  for (const k of ['id', 'name', 'data', 'port', 'host', 'scheme', 'appsKey'])
    assert.equal(new Set(all.map(c => c[k])).size, all.length, k + ' differs');
});

test('versions: Framecast is offered stable versions only, the Beta whatever is newest', () => {
  const { pick, parse } = require('../app/updates');
  const rel = tag => ({ tag_name: tag, html_url: 'https://github.com/o/r/releases/tag/' + tag });
  const list = ['v1.3.0-beta.2', 'v1.3.0-beta.1', 'v1.2.1', 'v1.2.0', 'v9.0.0-alpha.1'].map(rel);
  assert.equal(pick(list, 'production', '1.2.0').version, '1.2.1');
  assert.equal(pick(list, 'beta', '1.2.0-beta.3').version, '1.3.0-beta.2');
  assert.equal(parse('9.0.0-alpha.1'), null, 'the old Alpha is offered to nobody');
});

// One pretend page with both players' links to their extensions, and both relays.
test('versions: both buttons in one Chrome: on the same page each player hears only its own extension', async () => {
  const listeners = [];
  const window = { __xrvp: null };
  const page = {
    window,
    location: { origin: 'https://a.com' },
    setTimeout: () => 0,
    Map,
    Promise,
    String,
    addEventListener: (t, f) => {
      if (t === 'message') listeners.push(f);
    },
    postMessage: data => queueMicrotask(() => listeners.forEach(f => f({ source: window, data }))),
  };
  const relay = fs.readFileSync(path.join(__dirname, '..', 'extension', 'relay.js'), 'utf8');
  writeExtensionPlayer(tmp);
  const player = fs.readFileSync(path.join(tmp, 'player.js'), 'utf8');
  const link = player.slice(0, player.indexOf('// page/begin.js')); // the part that talks to the extension
  const asked = { framecast: 0, beta: 0 };
  for (const [who, names] of [
    ['framecast', t => t],
    ['beta', ownNames],
  ]) {
    const chrome = {
      runtime: {
        sendMessage: async () => {
          asked[who]++;
          return who;
        },
        onMessage: { addListener() {} },
      },
    };
    vm.runInNewContext(`(function (chrome) {${names(relay)}\n})`, page)(chrome);
    vm.runInNewContext(names(link), page);
  }
  assert.equal(await window.__xrvpApp('settings'), 'framecast');
  assert.equal(await window.__xrvpbetaApp('settings'), 'beta');
  assert.deepEqual(asked, { framecast: 1, beta: 1 }, 'neither answered for the other');
  assert.doesNotMatch(ownNames(player), /xrvp(?!beta)/, 'the whole player uses its own names');
  assert.doesNotMatch(
    ownNames(fs.readFileSync(path.join(__dirname, '..', 'extension', 'background.js'), 'utf8')),
    /xrvp(?!beta)/,
  );
});

test("versions: the Beta's button is purple, so you can tell the two apart", () => {
  const dir = path.join(tmp, 'ext');
  fs.cpSync(path.join(__dirname, '..', 'extension'), dir, { recursive: true });
  writeExtensionPlayer(dir);
  require('../scripts/beta-extension').setApart(dir);
  for (const n of [16, 32, 48, 128])
    assert.ok(
      !fs
        .readFileSync(path.join(dir, `icon${n}.png`))
        .equals(fs.readFileSync(path.join(__dirname, '..', 'extension', `icon${n}.png`))),
      n + ' px',
    );
});
