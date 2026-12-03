// One app at a time, and the extension's port (app/instance.js). Uses a temporary data folder and log,
// so the real app's files are not touched. (node --test runs each file in its own process.)
const os = require('os');
const fs = require('fs');
const path = require('path');
const net = require('net');
const http = require('http');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'xrvp-test-'));
process.env.LOCALAPPDATA = tmp;
process.env.XRVP_LOG = path.join(tmp, 'test.log');

const test = require('node:test');
const assert = require('node:assert/strict');
const { handOver, listen, EXT_PORT } = require('../app/instance');
const { extensionId } = require('../app/setup');

const portFree = port => new Promise(res => {
  const s = net.createServer().once('error', () => res(false)).listen(port, '127.0.0.1', () => s.close(() => res(true)));
});
const post = (port, pathName, body, origin) => new Promise((res, rej) => {
  const data = JSON.stringify(body);
  const req = http.request({ host: '127.0.0.1', port, path: pathName, method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data), ...(origin ? { Origin: origin } : {}) } },
    r => { r.resume(); res(r.statusCode); });
  req.on('error', rej); req.end(data);
});
const close = s => new Promise(r => s.close(() => r()));
const until = async check => { for (let i = 0; i < 50 && !check(); i++) await new Promise(r => setTimeout(r, 20)); };

test('with no app running, a second launch has nothing to hand over to', async () => {
  assert.equal(await handOver({ url: 'https://a.com' }), false);
});

test('a second launch hands its link to the running app, and the ports check who is asking', async t => {
  const extFree = await portFree(EXT_PORT);
  const got = [];
  const server = listen(r => got.push(r));
  await until(() => fs.existsSync(path.join(tmp, 'XRVideoPlayer', 'instance.json')));

  assert.equal(await handOver({ url: 'https://example.com/v', t: 3 }), true);
  await until(() => got.length);
  assert.equal(got[0].url, 'https://example.com/v');
  assert.equal(got[0].t, 3);

  const { port } = JSON.parse(fs.readFileSync(path.join(tmp, 'XRVideoPlayer', 'instance.json'), 'utf8'));
  assert.equal(await post(port, '/open', { token: 'wrong', request: { url: 'https://evil.com' } }), 403, 'wrong secret');

  if (!extFree) t.diagnostic(`port ${EXT_PORT} is in use (is the app running?): skipped the extension-port checks`);
  else {
    await until(() => server.extension.listening);
    assert.equal(await post(EXT_PORT, '/open', { url: 'https://a.com' }), 403, 'no Origin');
    assert.equal(await post(EXT_PORT, '/open', { url: 'https://a.com' }, 'https://evil.com'), 403, 'a website');
    assert.equal(await post(EXT_PORT, '/open', { url: 'https://a.com' }, 'chrome-extension://abcdefghijklmnopabcdefghijklmnop'), 403, 'another extension');
    assert.equal(await post(EXT_PORT, '/open', { url: 'file:///C:/x' }, 'chrome-extension://' + extensionId()), 400, 'not a web address');
    assert.equal(await post(EXT_PORT, '/open', { url: 'https://ok.com/v' }, 'chrome-extension://' + extensionId()), 200, 'our extension');
    await until(() => got.length > 1);
    assert.equal(got[1].url, 'https://ok.com/v');
  }
  await close(server);
  if (server.extension.listening) await close(server.extension);
});

test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
