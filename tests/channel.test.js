// The normal app and the Beta side by side (app/channel.js): nothing they register may clash, and every
// place that repeats a channel's names (the extension, the uninstaller) must agree with app/channel.js.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');
const crypto = require('crypto');
const { execFileSync } = require('child_process');
const { CHANNELS, readChannel } = require('../app/channel');
const ROOT = path.join(__dirname, '..');
const { production: P, beta: B } = CHANNELS;

test('run from source with no channel.json, it is the normal app', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'xrvp-ch-'));
  const saved = process.env.XRVP_CHANNEL;
  delete process.env.XRVP_CHANNEL;
  try {
    assert.equal(readChannel(dir).id, 'production');
    fs.writeFileSync(path.join(dir, 'channel.json'), '{"channel":"beta"}');
    assert.equal(readChannel(dir).id, 'beta');
    fs.writeFileSync(path.join(dir, 'channel.json'), '{"channel":"nonsense"}');
    assert.equal(readChannel(dir).id, 'production');
  } finally {
    if (saved !== undefined) process.env.XRVP_CHANNEL = saved;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('the Beta and the normal app share nothing that would clash', () => {
  for (const k of ['name', 'data', 'port', 'host', 'scheme', 'appsKey']) assert.notEqual(P[k], B[k], k);
  const id = key =>
    crypto
      .createHash('sha256')
      .update(Buffer.from(key, 'base64'))
      .digest('hex')
      .slice(0, 32)
      .replace(/./g, h => String.fromCharCode(97 + parseInt(h, 16)));
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'extension', 'manifest.json'), 'utf8'));
  assert.equal(id(B.extensionKey), 'lfmfgbjhpeajhaikhgeeandapfjnhmmc');
  assert.notEqual(id(B.extensionKey), id(manifest.key));
});

test("XRVP_CHANNEL=beta: the app uses the Beta's data folder and port", () => {
  const out = execFileSync(
    process.execPath,
    [
      '-e',
      "const p=require('./app/paths'),i=require('./app/instance');console.log(JSON.stringify({data:require('path').basename(p.DATA),port:i.EXT_PORT}))",
    ],
    {
      cwd: ROOT,
      env: { ...process.env, XRVP_CHANNEL: 'beta', XRVP_LOG: path.join(os.tmpdir(), 'xrvp-ch.log') },
      encoding: 'utf8',
    },
  );
  assert.deepEqual(JSON.parse(out), { data: 'Framecast-Beta', port: 47811 });
});

test('the extension in the repo talks to the normal app', () => {
  const ctx = vm.createContext({});
  vm.runInContext(
    fs.readFileSync(path.join(ROOT, 'extension', 'channel.js'), 'utf8').replace('const CHANNEL', 'var CHANNEL'),
    ctx,
  );
  assert.deepEqual(
    { ...ctx.CHANNEL },
    { name: P.name, port: P.port, host: P.host, oldHost: P.old.host, scheme: P.scheme },
  );
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'extension', 'manifest.json'), 'utf8'));
  assert.deepEqual(manifest.host_permissions, [`http://127.0.0.1:${P.port}/*`]);
});

test('the uninstaller uses the same names as app/channel.js', () => {
  const ps = fs.readFileSync(path.join(ROOT, 'app', 'uninstall.ps1'), 'utf8');
  for (const c of [P, B]) {
    const line = ps.split('\n').find(l => l.includes(`$name = '${c.name}';`));
    assert.ok(line, `uninstall.ps1 sets $name = '${c.name}'`);
    for (const part of [`$dataName = '${c.data}';`, `$hostName = '${c.host}';`, `$scheme = '${c.scheme}'`])
      assert.ok(line.includes(part), part);
    assert.equal(c.appsKey, c.data, 'uninstall.ps1 removes the Installed apps entry by the data folder name');
  }
});
