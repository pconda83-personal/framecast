// Single instance and the local ports.
// The running app listens on 127.0.0.1 with a random port and a secret token kept in
// %LOCALAPPDATA%\Framecast\instance.json (Framecast-Beta for the Beta). A second launch hands its link over and quits.
// The Chrome extension talks to the app on a fixed port (EXT_PORT), from our extension only.
const fs = require('fs');
const http = require('http');
const crypto = require('crypto');
const { CHANNEL, DATA, INSTANCE } = require('./paths');
const { log } = require('./log');
const { cleanRequest } = require('./requests');

// Second launch: give the request to the app that's already running. Resolves true if it took it.
function handOver(request) {
  let info;
  try { info = JSON.parse(fs.readFileSync(INSTANCE, 'utf8')); } catch { return Promise.resolve(false); }
  const body = JSON.stringify({ token: info.token, request });
  return new Promise(resolve => {
    const req = http.request({ host: '127.0.0.1', port: info.port, path: '/open', method: 'POST', timeout: 3000,
      headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) } },
      res => { res.resume(); resolve(res.statusCode === 200); });
    req.on('error', () => resolve(false));
    req.on('timeout', () => { req.destroy(); resolve(false); });
    req.end(body);
  });
}

// Running app: accept requests from later launches (token) and from the extension. onOpen(request).
function listen(onOpen) {
  const token = crypto.randomBytes(24).toString('hex');
  const server = http.createServer((req, res) => {
    if (req.method !== 'POST' || req.url !== '/open') { res.writeHead(404); return res.end(); }
    let data = '';
    req.on('data', c => { data += c; if (data.length > 1e5) req.destroy(); });
    req.on('end', async () => {
      let msg = {};
      try { msg = JSON.parse(data); } catch {}
      if (msg.token !== token) { res.writeHead(403); return res.end(); }
      res.writeHead(200); res.end('ok');
      onOpen(cleanRequest(msg.request));
    });
  });
  server.listen(0, '127.0.0.1', () => {
    fs.mkdirSync(DATA, { recursive: true });
    fs.writeFileSync(INSTANCE, JSON.stringify({ port: server.address().port, token, pid: process.pid }));
  });
  server.extension = listenForExtension(onOpen);   // the extension's port, so tests can close it too
  return server;
}

// When the app closes: remove instance.json if it's ours.
function forgetInstance() {
  try { if (JSON.parse(fs.readFileSync(INSTANCE, 'utf8')).pid === process.pid) fs.unlinkSync(INSTANCE); } catch {}
}

// The Chrome extension talks to the open app here (a fixed port on this PC only).
// Only requests from our own extension are accepted (its IDs: setup.js). Web pages and other
// extensions can't fake that Origin, so they can't make the app open pages.
const EXT_PORT = CHANNEL.port;   // 47810; the Beta 47811
const ALLOWED_ORIGINS = new Set(require('./setup.js').allowedIds().map(id => 'chrome-extension://' + id));
// Which of our extensions last talked to the app (normal or Web Store copy), so the app can open its pages.
let lastExtension = null;
const extensionOrigin = () => lastExtension;
function listenForExtension(onOpen) {
  const server = http.createServer((req, res) => {
    const origin = String(req.headers.origin || '');
    if (!ALLOWED_ORIGINS.has(origin)) { res.writeHead(403); return res.end(); }
    lastExtension = origin;
    const cors = { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Headers': 'Content-Type' };
    if (req.method === 'OPTIONS') { res.writeHead(204, cors); return res.end(); }
    if (req.method === 'GET' && req.url === '/ping') { res.writeHead(200, cors); return res.end('framecast'); }
    if (req.method !== 'POST' || req.url !== '/open') { res.writeHead(404, cors); return res.end(); }
    let data = '';
    req.on('data', c => { data += c; if (data.length > 1e5) req.destroy(); });
    req.on('end', () => {
      let msg = null;
      try { msg = cleanRequest(JSON.parse(data)); } catch {}
      if (!msg) { res.writeHead(400, cors); return res.end('bad request'); }
      res.writeHead(200, cors); res.end('ok');
      log('from extension:', msg.kind, msg.url, msg.ref ? '#' + msg.ref : '', msg.mode ? 'as ' + msg.mode : '', msg.tune ? '(to adjust)' : '');
      onOpen(msg);
    });
  });
  server.on('error', e => log('extension port', EXT_PORT, 'unavailable:', e.message));
  server.listen(EXT_PORT, '127.0.0.1');
  return server;
}

module.exports = { handOver, listen, listenForExtension, extensionOrigin, forgetInstance, EXT_PORT };
