// The Alpha (the newest changes, for people who want them first) beside the Beta on one PC and in one Chrome: nothing shared, nothing sent.
const os = require('os');
const fs = require('fs');
const path = require('path');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'xrvp-alpha-'));
process.env.LOCALAPPDATA = tmp;
process.env.XRVP_LOG = path.join(tmp, 'test.log');
process.env.XRVP_CHANNEL = 'alpha';

const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('vm');
const { CHANNELS } = require('../app/channel');
const { ownNames } = require('../scripts/alpha');
const { writeExtensionPlayer } = require('../page');
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

test('Alpha: its name, data, port, helper, link and extension are its own', () => {
  const all = Object.values(CHANNELS);
  for (const k of ['id', 'name', 'data', 'port', 'host', 'scheme', 'appsKey'])
    assert.equal(new Set(all.map(c => c[k])).size, all.length, k + ' differs in every channel');
  assert.notEqual(CHANNELS.alpha.extensionKey, CHANNELS.beta.extensionKey);
  assert.deepEqual(CHANNELS.alpha.storeIds, [], 'never in the store');
});

test('Alpha: it offers newer Alphas only, the others never offer an Alpha, and it sends no usage counts', async () => {
  const { pick, newer, parse } = require('../app/updates');
  const rel = tag => ({ tag_name: tag, html_url: 'https://github.com/o/r/releases/tag/' + tag });
  const list = ['v1.4.0', 'v1.4.0-beta.2', 'v1.4.0-alpha.3', 'v1.4.0-alpha.2'].map(rel);
  assert.equal(pick(list, 'alpha', '1.4.0-alpha.2').version, '1.4.0-alpha.3');
  assert.equal(pick(list, 'alpha', '1.4.0-alpha.3'), null, 'a Beta or a normal version is another app');
  assert.equal(pick([rel('v9.0.0-alpha.1')], 'beta', '1.2.0-beta.1'), null);
  assert.equal(pick([rel('v9.0.0-alpha.1')], 'production', '1.2.0'), null);
  assert.ok(newer('1.4.0-beta.1', '1.4.0-alpha.9') && newer('1.4.0', '1.4.0-beta.9'));
  assert.equal(parse('1.4.0-gamma.1'), null);
  assert.equal(await require('../app/usage').sendDaily({ post: async () => { throw new Error('sent'); } }), 'off');
});

// One pretend page with both players' links to their extensions, and both relays.
test('Alpha and Beta buttons in one Chrome: on the same page each player hears only its own extension', async () => {
  const listeners = [];
  const window = { __xrvp: null };
  const page = { window, location: { origin: 'https://a.com' }, setTimeout: () => 0, Map, Promise, String,
    addEventListener: (t, f) => { if (t === 'message') listeners.push(f); },
    postMessage: data => queueMicrotask(() => listeners.forEach(f => f({ source: window, data }))) };
  const relay = fs.readFileSync(path.join(__dirname, '..', 'extension', 'relay.js'), 'utf8');
  writeExtensionPlayer(tmp);
  const player = fs.readFileSync(path.join(tmp, 'player.js'), 'utf8');
  const link = player.slice(0, player.indexOf('// page/begin.js'));   // the part that talks to the extension
  const asked = { beta: 0, alpha: 0 };
  for (const [who, names] of [['beta', t => t], ['alpha', ownNames]]) {
    const chrome = { runtime: { sendMessage: async () => { asked[who]++; return who; }, onMessage: { addListener() {} } } };
    vm.runInNewContext(`(function (chrome) {${names(relay)}\n})`, page)(chrome);
    vm.runInNewContext(names(link), page);
  }
  assert.equal(await window.__xrvpApp('settings'), 'beta');
  assert.equal(await window.__xrvpalphaApp('settings'), 'alpha');
  assert.deepEqual(asked, { beta: 1, alpha: 1 }, 'neither answered for the other');
  assert.doesNotMatch(ownNames(player), /xrvp(?!alpha)/, 'the whole player uses its own names');
  assert.doesNotMatch(ownNames(fs.readFileSync(path.join(__dirname, '..', 'extension', 'background.js'), 'utf8')), /xrvp(?!alpha)/);
});

test('Alpha: its Chrome button sends people without the app to the Alpha download', () => {
  const launch = fs.readFileSync(path.join(__dirname, '..', 'extension', 'launch.js'), 'utf8');
  const line = launch.match(/^const DOWNLOAD = .*$/m)[0];
  assert.equal(vm.runInNewContext(line + '; DOWNLOAD', { CHANNEL: { name: 'Framecast Alpha' } }), 'https://framecastvr.com/#alpha');
});
