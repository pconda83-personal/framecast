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
// The extension port: one of this test's own (normally 47810), so a Framecast running on this PC
// doesn't make the extension-port checks skip.
process.env.XRVP_PORT = '47895';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  handOver,
  closeOtherChannels,
  listen,
  EXT_PORT,
  PROTOCOL,
  extensionOrigin,
  runningExtension,
  rememberExtension,
  castHereAction,
} = require('../app/instance');
const { extensionId } = require('../app/setup');

const portFree = port =>
  new Promise(res => {
    const s = net
      .createServer()
      .once('error', () => res(false))
      .listen(port, '127.0.0.1', () => s.close(() => res(true)));
  });
const post = (port, pathName, body, origin) =>
  new Promise((res, rej) => {
    const data = JSON.stringify(body);
    const req = http.request(
      {
        host: '127.0.0.1',
        port,
        path: pathName,
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(data),
          ...(origin ? { Origin: origin } : {}),
        },
      },
      r => {
        r.resume();
        res(r.statusCode);
      },
    );
    req.on('error', rej);
    req.end(data);
  });
const close = s => new Promise(r => s.close(() => r()));
const get = (port, pathName, origin) =>
  new Promise((res, rej) => {
    http
      .get({ host: '127.0.0.1', port, path: pathName, headers: { Origin: origin } }, r => {
        let body = '';
        r.on('data', c => {
          body += c;
        });
        r.on('end', () => res({ status: r.statusCode, body }));
      })
      .on('error', rej);
  });
const logText = () => {
  try {
    return fs.readFileSync(process.env.XRVP_LOG, 'utf8');
  } catch {
    return '';
  }
};
const until = async check => {
  for (let i = 0; i < 50 && !check(); i++) await new Promise(r => setTimeout(r, 20));
};

test('with no app running, a second launch has nothing to hand over to', async () => {
  assert.equal(await handOver({ url: 'https://a.com' }), false);
});

test('a second launch hands its link to the running app, and the ports check who is asking', async t => {
  const extFree = await portFree(EXT_PORT);
  const got = [];
  let replaced = 0;
  const server = listen(
    r => got.push(r),
    () => replaced++,
  );
  // Always close both servers, even when a check fails: an open server keeps this file running forever.
  t.after(async () => {
    await close(server);
    if (server.extension.listening) await close(server.extension);
  });
  await until(() => fs.existsSync(path.join(tmp, 'Framecast', 'instance.json')));

  assert.equal(await handOver({ url: 'https://example.com/v', t: 3 }), true);
  await until(() => got.length);
  assert.equal(got[0].url, 'https://example.com/v');
  assert.equal(got[0].t, 3);

  const { port } = JSON.parse(fs.readFileSync(path.join(tmp, 'Framecast', 'instance.json'), 'utf8'));
  assert.equal(
    await post(port, '/open', { token: 'wrong', request: { url: 'https://evil.com' } }),
    403,
    'wrong secret',
  );

  // Started from another copy of the app (another folder): the running one closes so it takes over.
  const { token } = JSON.parse(fs.readFileSync(path.join(tmp, 'Framecast', 'instance.json'), 'utf8'));
  assert.equal(
    await post(port, '/open', { token, request: { url: 'https://example.com/w' }, from: 'C:/elsewhere/Framecast' }),
    409,
  );
  assert.equal(replaced, 1);
  assert.equal(got.length, 1, 'the other copy opens the link itself');

  if (!extFree) t.diagnostic(`port ${EXT_PORT} is in use (is the app running?): skipped the extension-port checks`);
  else {
    await until(() => server.extension.listening);
    assert.equal(await post(EXT_PORT, '/open', { url: 'https://a.com' }), 403, 'no Origin');
    assert.equal(await post(EXT_PORT, '/open', { url: 'https://a.com' }, 'https://evil.com'), 403, 'a website');
    assert.equal(
      await post(EXT_PORT, '/open', { url: 'https://a.com' }, 'chrome-extension://abcdefghijklmnopabcdefghijklmnop'),
      403,
      'another extension',
    );
    assert.equal(
      await post(EXT_PORT, '/open', { url: 'file:///C:/x' }, 'chrome-extension://' + extensionId()),
      400,
      'not a web address',
    );
    assert.equal(
      await post(EXT_PORT, '/open', { url: 'https://ok.com/v' }, 'chrome-extension://' + extensionId()),
      200,
      'our extension',
    );
    await until(() => got.length > 1);
    assert.equal(got[1].url, 'https://ok.com/v');

    // /ping says it's Framecast, which message version it speaks (the extension compares it) and
    // whether a newer app is out (none known in this test)
    const ping = await get(EXT_PORT, '/ping', 'chrome-extension://' + extensionId());
    assert.deepEqual(
      { ...JSON.parse(ping.body), version: 'x' },
      {
        app: 'framecast',
        version: 'x',
        protocol: PROTOCOL,
        update: null,
        extension: require('../extension/manifest.json').version,
      },
    ); // the extension that came with the app (Cast here checks it)
    assert.equal(
      await post(EXT_PORT, '/ping', {}, 'chrome-extension://' + extensionId()),
      200,
      'as the extension asks it',
    );
    // It says which version Chrome runs, kept for after an update (app/reload-extension.js); nonsense isn't
    await post(EXT_PORT, '/ping', { version: '1.2.3' }, 'chrome-extension://' + extensionId());
    await post(EXT_PORT, '/ping', { version: '<x>' }, 'chrome-extension://' + extensionId());
    assert.equal(runningExtension().version, '1.2.3');
    assert.equal(await post(EXT_PORT, '/ping', {}, 'https://evil.com'), 403, 'not a website');
    // That request had no version (an older extension): the log says to update the older one
    assert.match(logText(), /extension and app versions differ: extension old/);
    // The extension that talked is remembered, also on disk (for after a restart)
    assert.equal(extensionOrigin(), 'chrome-extension://' + extensionId());
    assert.equal(
      JSON.parse(fs.readFileSync(path.join(tmp, 'Framecast', 'extension.json'), 'utf8')).origin,
      'chrome-extension://' + extensionId(),
    );
    assert.match(logText(), /pages go back to extension/);
  }
});

test('only our own extensions are remembered for sending pages back', () => {
  rememberExtension('chrome-extension://abcdefghijklmnopabcdefghijklmnop');
  assert.notEqual(extensionOrigin(), 'chrome-extension://abcdefghijklmnopabcdefghijklmnop');
});

test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

test('only one Framecast at a time: the Beta open while the normal app starts is asked to close', async t => {
  const asked = [];
  // A pretend Beta: it answers like a running app from another folder (409, and it closes).
  const beta = http
    .createServer((req, res) => {
      let body = '';
      req.on('data', c => {
        body += c;
      });
      req.on('end', () => {
        asked.push(JSON.parse(body));
        res.writeHead(409);
        res.end('closing');
      });
    })
    .listen(0, '127.0.0.1');
  t.after(() => close(beta));
  await new Promise(r => beta.once('listening', r));
  const ended = require('child_process').spawnSync(process.execPath, ['-e', '']).pid; // a process that already ended
  fs.mkdirSync(path.join(tmp, 'Framecast-Beta'), { recursive: true });
  fs.writeFileSync(
    path.join(tmp, 'Framecast-Beta', 'instance.json'),
    JSON.stringify({ port: beta.address().port, token: 't0k', pid: ended }),
  );

  await closeOtherChannels();
  assert.equal(asked.length, 1);
  assert.equal(asked[0].token, 't0k');
  assert.equal(asked[0].from, path.join(__dirname, '..'), 'says which folder is starting, so the Beta closes');
  assert.match(logText(), /Framecast Beta was open: it closes so only one Framecast runs/);
});

// Cast here's questions (POST /action), with a pretend request and reply.
async function askAction(body, onAction) {
  const { PassThrough } = require('stream');
  const req = new PassThrough(),
    out = {};
  const res = {
    writeHead: (code, h) => {
      out.code = code;
      out.headers = h;
    },
    end: t => {
      out.body = t;
      out.done();
    },
  };
  const finished = new Promise(r => {
    out.done = r;
  });
  castHereAction(req, res, {}, onAction);
  req.end(JSON.stringify(body));
  await finished;
  return out;
}

test('Cast here: the app answers its short list only (controller models and the switches for this video yes, the rest of your library no)', async () => {
  const asked = [];
  const onAction = async (a, arg) => {
    asked.push(a);
    return a === 'controllermodel'
      ? { verts: 'x', hand: arg }
      : { minclip: 15, straight: true, skipads: false, pin: 'secret' };
  };
  const ok = await askAction({ action: 'controllermodel', arg: 'left' }, onAction);
  assert.equal(ok.code, 200);
  assert.deepEqual(JSON.parse(ok.body), { result: { verts: 'x', hand: 'left' } });
  const settings = await askAction({ action: 'settings' }, onAction);
  assert.deepEqual(
    JSON.parse(settings.body),
    { result: { minclip: 15, straight: true, skipads: false } },
    'only what the player reads, nothing else from settings',
  );
  for (const action of [
    'clearhistory',
    'favs',
    'history',
    'openinchrome',
    'close',
    'setpin',
    'setsetting',
    'setadult',
  ]) {
    assert.equal((await askAction({ action, arg: {} }, onAction)).code, 403, action + ' is refused');
  }
  assert.equal(
    (await askAction({ action: 'framecast', arg: { url: 'https://a.com/v', t: 3 } }, onAction)).code,
    200,
    'the video can go to the Framecast Browser',
  );
  for (const action of ['buttons', 'buttonpresses', 'roomcolour', 'backtotab'])
    // the Frame's extra buttons; Leave VR → Computer Browser
    assert.equal((await askAction({ action, arg: 'on' }, onAction)).code, 200, action + ' is answered');
  assert.deepEqual(
    asked,
    ['controllermodel', 'settings', 'framecast', 'buttons', 'buttonpresses', 'roomcolour', 'backtotab'],
    'refused actions never reach the app',
  );
});
