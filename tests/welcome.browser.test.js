// The extension's welcome page (extension/welcome.html) in a real (hidden) Chrome: step 1 offers the
// download while the app isn't running, and turns to "✓ running" once it is. The app's /ping is
// answered (or refused) by the test, so no app is needed. Skipped if Chrome isn't installed.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { pathToFileURL } = require('url');
const { findBrowser } = require('../app/paths');

const exe = findBrowser();
let puppeteer = null;
try {
  puppeteer = require('puppeteer-core');
} catch {}
const skip = !exe || !puppeteer ? 'needs Google Chrome and npm install' : false;
if (skip && process.env.CI) throw new Error('Welcome page tests: ' + skip);

const WELCOME = pathToFileURL(path.join(__dirname, '..', 'extension', 'welcome.html')).href;
let browser;
test.before(async () => {
  if (!skip) browser = await puppeteer.launch({ executablePath: exe, headless: true, args: ['--no-first-run'] });
});
test.after(async () => {
  if (browser)
    await browser.close().catch(e => {
      if (e.code !== 'EPERM') throw e;
    });
}); // a busy PC: Windows may keep its temporary folder a moment longer

test('step 1: Download until the app runs, then "running"; each change logged once', { skip }, async () => {
  const page = await browser.newPage();
  const logs = [];
  page.on('console', m => logs.push(m.text()));
  let appRunning = false; // what the pretend app's /ping does
  await page.setRequestInterception(true);
  page.on('request', r => {
    if (!r.url().endsWith('/ping')) return r.continue();
    if (!appRunning) return r.abort('connectionrefused');
    r.respond({
      status: 200,
      headers: { 'Access-Control-Allow-Origin': '*' },
      contentType: 'application/json',
      body: '{"app":"framecast","protocol":1}',
    });
  });
  const shown = () =>
    page.evaluate(() => ({
      download: !document.getElementById('getapp').hidden,
      running: !document.getElementById('appok').hidden,
    }));

  await page.goto(WELCOME);
  await new Promise(r => setTimeout(r, 300));
  assert.deepEqual(await shown(), { download: true, running: false });

  appRunning = true; // you start the app: the next check (every 3 s) sees it
  await page.waitForFunction(() => !document.getElementById('appok').hidden, { timeout: 30000 }); // two checks; the build machine can be slow
  assert.deepEqual(await shown(), { download: false, running: true });
  assert.deepEqual(
    logs.filter(l => l.startsWith('[Framecast] welcome page')),
    [
      '[Framecast] welcome page: the app isn’t running yet (showing Download)',
      '[Framecast] welcome page: the app is running',
    ],
  );
  await page.close();
});

test(
  'step 1: installed but not open: says so and offers Start (not Download); Start asks the helper',
  { skip },
  async () => {
    const page = await browser.newPage();
    await page.evaluateOnNewDocument(() => {
      window.__sent = [];
      // The helper the app set up on this PC (Chrome's native messaging): it answers the check.
      window.chrome = {
        runtime: {
          sendNativeMessage: async (host, msg) => {
            window.__sent.push([host, msg]);
            return { ok: true, installed: !!msg.check };
          },
        },
      };
    });
    await page.setRequestInterception(true);
    page.on('request', r => (r.url().endsWith('/ping') ? r.abort('connectionrefused') : r.continue())); // not running
    await page.goto(WELCOME);
    await page.waitForFunction(() => !document.getElementById('appclosed').hidden, { timeout: 20000 });
    assert.equal(await page.evaluate(() => document.getElementById('getapp').hidden), true, 'no Download');
    await page.evaluate(() => document.getElementById('startapp').click());
    const sent = await page.evaluate(() => window.__sent);
    assert.deepEqual(
      sent.map(([, m]) => m),
      [{ check: true }, {}],
      'checked once, then started',
    );
    await page.close();
  },
);

test(
  'CHROME ONLY: in another browser the welcome page says to use Google Chrome, and shows no steps',
  { skip },
  async () => {
    const seen = async brand => {
      const page = await browser.newPage();
      if (brand)
        await page.evaluateOnNewDocument(b => {
          Object.defineProperty(navigator, 'userAgentData', {
            value: { brands: [{ brand: 'Chromium' }, { brand: b }] },
          });
        }, brand);
      await page.goto(WELCOME);
      const r = await page.evaluate(() => ({
        told: document.getElementById('otherbrowser').getBoundingClientRect().height > 0,
        steps: [...document.querySelectorAll('.step')].filter(s => s.getBoundingClientRect().height > 0).length,
      }));
      await page.close();
      return r;
    };
    assert.deepEqual(await seen('Microsoft Edge'), { told: true, steps: 0 });
    const chrome = await seen(); // this real Google Chrome, as it names itself
    assert.equal(chrome.told, false);
    assert.ok(chrome.steps >= 4);
  },
);

test('the welcome page says what the button reads and where it goes, with the privacy policy', { skip }, async () => {
  const page = await browser.newPage();
  await page.setRequestInterception(true);
  page.on('request', r => (r.url().endsWith('/ping') ? r.abort('connectionrefused') : r.continue()));
  await page.goto(WELCOME);
  const { text, link, seen } = await page.evaluate(() => {
    const p = document.getElementById('yourdata');
    return { text: p.textContent, link: p.querySelector('a').href, seen: p.getBoundingClientRect().height > 0 };
  });
  assert.ok(seen);
  for (const words of [
    'address, title and video',
    'Framecast app on this PC',
    'like counter',
    'private videos are never sent',
    'usage count',
  ])
    assert.ok(text.includes(words), words);
  assert.equal(link, 'https://framecastvr.com/privacy.html');
  await page.close();
});

test('step 3: Allow on all sites asks Chrome for every site once, then says it is allowed', { skip }, async () => {
  const page = await browser.newPage();
  await page.evaluateOnNewDocument(() => {
    window.__asked = [];
    let granted = false;
    window.chrome = {
      permissions: {
        contains: async p => granted && p.origins.join() === 'https://*/*,http://*/*',
        request: async p => {
          window.__asked.push(p.origins);
          granted = true;
          return true;
        },
      },
    };
  });
  await page.setRequestInterception(true);
  page.on('request', r => (r.url().endsWith('/ping') ? r.abort('connectionrefused') : r.continue()));
  await page.goto(WELCOME + '#allsites');
  const shown = () =>
    page.evaluate(() => ({
      button: !document.getElementById('allowall').hidden,
      ok: !document.getElementById('allok').hidden,
    }));
  await new Promise(r => setTimeout(r, 300));
  assert.deepEqual(await shown(), { button: true, ok: false });
  await page.evaluate(() => document.getElementById('allowall').click());
  await page.waitForFunction(() => !document.getElementById('allok').hidden, { timeout: 20000 });
  assert.deepEqual(await shown(), { button: false, ok: true });
  assert.deepEqual(await page.evaluate(() => window.__asked), [['https://*/*', 'http://*/*']]);
  await page.close();
});
