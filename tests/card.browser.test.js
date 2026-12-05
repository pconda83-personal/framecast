// The extension's card (extension/card.js) in a real (hidden) Chrome: every button and what it asks
// background.js to do. A pretend chrome.runtime answers the card's questions and records them.
// Skipped if Chrome isn't installed.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const http = require('http');
const { findBrowser } = require('../app/paths');

const exe = findBrowser();
let puppeteer = null;
try { puppeteer = require('puppeteer-core'); } catch {}
const skip = !exe || !puppeteer ? 'needs Chrome (or Edge) and npm install' : false;
if (skip && process.env.CI) throw new Error('Card tests: ' + skip);

const LOOK = path.join(__dirname, '..', 'extension', 'look.js');   // background.js puts it in first
const CARD = path.join(__dirname, '..', 'extension', 'card.js');
let browser, server, base;
test.before(async () => {
  if (skip) return;
  server = http.createServer((req, res) => {   // a page, and the card's look (card.css), as the extension serves it
    if (req.url === '/card.css') { res.writeHead(200, { 'Content-Type': 'text/css' }); return res.end(require('fs').readFileSync(path.join(__dirname, '..', 'extension', 'card.css'))); }
    // /strict: a site with strict security rules (like a bank's): no inline styles, no fonts from elsewhere.
    // 'unsafe-inline' scripts and 'self' styles stand in for the extension, which Chrome lets past these rules.
    const csp = req.url === '/strict' ? { 'Content-Security-Policy': "default-src 'none'; script-src 'unsafe-inline'; style-src 'self'" } : {};
    res.writeHead(200, { 'Content-Type': 'text/html', ...csp }); res.end('<title>A page</title><body></body>');
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  base = 'http://127.0.0.1:' + server.address().port;
  browser = await puppeteer.launch({ executablePath: exe, headless: true, args: ['--no-first-run'] });
});
test.after(async () => { if (browser) await browser.close(); if (server) server.close(); });

// Opens a page and clicks the extension: `find` is background.js's answer to the card's first question;
// `stored` is what chrome.storage.local already holds (the remembered Cast choice).
async function openCard(find, stored = {}, at = '/watch') {
  const page = await browser.newPage();
  page.on('pageerror', e => { throw e; });
  page.logs = [];   // the card's console lines
  page.on('console', m => page.logs.push(m.text()));
  await page.goto(base + at);
  await page.evaluate((answer, stored) => {
    window.framecastRef = 'k3f9';   // background.js sets this click's reference
    window.sent = [];   // every message the card sends, in order
    window.stored = stored;
    window.chrome = { storage: { local: { get: async keys => Object.fromEntries([keys].flat().map(k => [k, window.stored[k]])), set: async o => Object.assign(window.stored, o) } }, runtime: { getURL: p => '/' + p, sendMessage: async m => {
      window.sent.push(m);
      if (answer === 'no answer') throw new Error('Extension context invalidated.');   // as after an update
      return m.type === 'find' ? answer : null;
    } } };
  }, find, stored);
  await page.addScriptTag({ path: LOOK });
  await page.addScriptTag({ path: CARD });
  await page.waitForFunction(() => document.querySelector('[data-framecast-card]'));
  return page;
}
// Inside the card (it lives in a shadow root).
const inCard = (page, fn, ...args) => page.evaluate((src, ...a) => {
  const root = document.querySelector('[data-framecast-card]')?.shadowRoot;
  return root ? new Function('root', '...a', src)(root, ...a) : null;
}, `return (${fn})(root, ...a)`, ...args);
const click = (page, id) => inCard(page, (root, i) => root.getElementById(i).click(), id);
const text = (page, id) => inCard(page, (root, i) => root.getElementById(i).textContent.trim(), id);
const visible = (page, id) => inCard(page, (root, i) => !root.getElementById(i).hidden, id);
// What the card asked background.js to do, without the click's reference (checked once, below).
const sent = page => page.evaluate(() => window.sent.filter(m => m.type !== 'find').map(({ ref, ...m }) => m));
const isOpen = page => page.evaluate(() => !!document.querySelector('[data-framecast-card]'));
const wait = ms => new Promise(r => setTimeout(r, ms));

const VR180 = { video: { title: 'Alps VR180', mode: '180sbs', by: 'picture' } };

test('a video: the format and why, and Cast counts down', { skip }, async () => {
  const page = await openCard(VR180);
  await page.waitForFunction(() => document.querySelector('[data-framecast-card]').shadowRoot.getElementById('found').hidden === false);
  assert.equal(await text(page, 'fmt'), '180° 3D');
  assert.match(await text(page, 'why'), /halves match/);
  assert.match(await text(page, 'castlabel'), /^Cast in [34]$/);
  await page.close();
});

test('the countdown casts by itself after 4 seconds, in the format shown', { skip }, async () => {
  const page = await openCard(VR180);
  await wait(4600);
  assert.deepEqual(await sent(page), [{ type: 'send', mode: '180sbs', picked: false, tune: false }]);
  await wait(1000);
  assert.equal(await isOpen(page), false, 'the card goes once it has cast');
  await page.close();
});

test('Cast casts straight away', { skip }, async () => {
  const page = await openCard(VR180);
  await page.waitForFunction(() => !document.querySelector('[data-framecast-card]').shadowRoot.getElementById('found').hidden);
  await click(page, 'send');
  assert.deepEqual(await sent(page), [{ type: 'send', mode: '180sbs', picked: false, tune: false }]);
  await page.close();
});

test('Change format → Open in app first: Cast opens the website in the app, and it is remembered', { skip }, async () => {
  let page = await openCard(VR180);
  await page.waitForFunction(() => !document.querySelector('[data-framecast-card]').shadowRoot.getElementById('found').hidden);
  await click(page, 'change');
  await click(page, 'way-app');
  assert.equal(await text(page, 'castlabel'), 'Open in app');
  assert.equal(await page.evaluate(() => window.stored.castWay), 'app');
  assert.ok(page.logs.some(l => l === '[Framecast] #k3f9 Cast choice: Open in app first (remembered)'), 'logged');
  await click(page, 'send');
  assert.deepEqual(await sent(page), [{ type: 'send', mode: '180sbs', picked: false, tune: true }]);
  await page.close();

  page = await openCard(VR180, { castWay: 'app' });   // next time: the countdown opens it in the app
  await page.waitForFunction(() => !document.querySelector('[data-framecast-card]').shadowRoot.getElementById('found').hidden);
  assert.match(await text(page, 'castlabel'), /^Open in app in [34]$/);
  await page.close();
});

test('a newer app is out: the card says so, with a link to get it', { skip }, async () => {
  const url = 'https://github.com/o/r/releases/tag/v1.2.0';
  const page = await openCard({ ...VR180, update: { version: '1.2.0', url } }, { seenCountdown: true });
  await page.waitForFunction(() => !document.querySelector('[data-framecast-card]').shadowRoot.getElementById('update').hidden);
  assert.equal(await text(page, 'update'), '⬆ Framecast 1.2.0 is out · Get it');
  assert.equal(await inCard(page, root => root.getElementById('update').href), url);
  await page.close();
});

test('the first time, a tip says it casts by itself; never again after', { skip }, async () => {
  let page = await openCard(VR180);
  await page.waitForFunction(() => !document.querySelector('[data-framecast-card]').shadowRoot.getElementById('found').hidden);
  assert.equal(await visible(page, 'tip'), true);
  assert.equal(await page.evaluate(() => window.stored.seenCountdown), true, 'remembered');
  assert.ok(page.logs.some(l => l.includes('#k3f9 first countdown: showing the tip')), 'logged');
  await page.close();
  page = await openCard(VR180, { seenCountdown: true });
  await page.waitForFunction(() => !document.querySelector('[data-framecast-card]').shadowRoot.getElementById('found').hidden);
  assert.equal(await visible(page, 'tip'), false);
  await page.close();
});

test('pointing at the card stops the countdown', { skip }, async () => {
  const page = await openCard(VR180);
  await page.waitForFunction(() => !document.querySelector('[data-framecast-card]').shadowRoot.getElementById('found').hidden);
  await inCard(page, root => root.querySelector('.card').dispatchEvent(new MouseEvent('mouseenter')));
  assert.equal(await text(page, 'castlabel'), 'Cast');
  await wait(4600);
  assert.deepEqual(await sent(page), [], 'nothing was sent');
  await page.close();
});

test('Change format: pick one, and Cast sends your choice', { skip }, async () => {
  const page = await openCard(VR180);
  await page.waitForFunction(() => !document.querySelector('[data-framecast-card]').shadowRoot.getElementById('found').hidden);
  await click(page, 'change');
  assert.equal(await visible(page, 'picks'), true);
  await inCard(page, root => [...root.querySelectorAll('#picks button')].find(b => b.textContent.endsWith('360° 2D')).click());   // after its picture's "360"
  assert.equal(await text(page, 'fmt'), '360° 2D');
  assert.match(await text(page, 'why'), /Your choice/);
  await click(page, 'send');
  assert.deepEqual(await sent(page), [{ type: 'send', mode: '360mono', picked: true, tune: false }]);
  await page.close();
});

test('the home button opens App home', { skip }, async () => {
  const page = await openCard(VR180);
  await click(page, 'home');
  assert.deepEqual(await sent(page), [{ type: 'home' }]);
  assert.deepEqual(await page.evaluate(() => window.sent.map(m => m.ref)), ['k3f9', 'k3f9'], 'every message carries the click\'s reference (logs)');
  await page.close();
});

test('no video: the page opens in the app', { skip }, async () => {
  const page = await openCard({ video: null });
  await page.waitForFunction(() => window.sent.length > 1);
  assert.deepEqual(await sent(page), [{ type: 'send', picked: false, tune: true }]);
  await page.close();
});

test('something to do on the page: the card says what, and Got it closes it', { skip }, async () => {
  const page = await openCard({ notice: 'signin' });
  await page.waitForFunction(() => !document.querySelector('[data-framecast-card]').shadowRoot.getElementById('notice').hidden);
  assert.match(await text(page, 'noticetitle'), /sign in/);
  await click(page, 'gotit');
  await wait(50);
  assert.equal(await isOpen(page), false);
  assert.deepEqual(await sent(page), [], 'nothing sent');
  await page.close();
});

test('Esc, a click elsewhere, or the button again closes the card', { skip }, async () => {
  let page = await openCard(VR180);
  await page.keyboard.press('Escape'); await wait(50);
  assert.equal(await isOpen(page), false, 'Esc');
  await page.close();

  page = await openCard(VR180);
  await page.mouse.click(20, 400); await wait(50);
  assert.equal(await isOpen(page), false, 'click elsewhere');
  await page.close();

  page = await openCard(VR180);
  await page.addScriptTag({ path: CARD });   // the extension button again
  assert.equal(await isOpen(page), false, 'button again');
  await page.close();
});

test('no answer from the extension: the card says so instead of spinning', { skip }, async () => {
  const page = await openCard('no answer');
  await page.waitForFunction(() => !document.querySelector('[data-framecast-card]').shadowRoot.getElementById('notice').hidden);
  assert.match(await text(page, 'noticetext'), /Reload this page/);
  assert.equal(await visible(page, 'busy'), false, 'no spinner');
  await page.close();
});

test('on a site with strict security rules the card still has its full look', { skip }, async () => {
  const page = await openCard(VR180, {}, '/strict');
  await page.waitForFunction(() => !document.querySelector('[data-framecast-card]').shadowRoot.getElementById('found').hidden);
  const look = await inCard(page, root => {
    const s = id => getComputedStyle(root.getElementById(id));
    return { found: s('found').display, fmt: s('fmt').fontSize, radius: getComputedStyle(root.querySelector('.card')).borderRadius };
  });
  assert.deepEqual(look, { found: 'flex', fmt: '20px', radius: '20px' });
  await page.close();
});

test('the card shows only once its look has loaded, as rounded see-through glass', { skip }, async () => {
  const page = await openCard(VR180);
  await page.waitForFunction(() => getComputedStyle(document.querySelector('[data-framecast-card]')).visibility === 'visible');
  const look = await inCard(page, root => { const c = getComputedStyle(root.querySelector('.card')); return { radius: c.borderRadius, see: c.backgroundColor }; });
  assert.deepEqual(look, { radius: '20px', see: 'rgba(22, 24, 32, 0.74)' });
  await page.close();
});
