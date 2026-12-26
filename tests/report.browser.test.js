// Report a problem is by email, no GitHub account: the real app action, then the page it opens (extension/report.html) in a
// hidden Chrome. No email app or Gmail is opened: the test reads each button's link and stops the click.
const os = require('os');
const fs = require('fs');
const path = require('path');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'xrvp-report-'));
process.env.LOCALAPPDATA = tmp;
process.env.XRVP_LOG = path.join(tmp, 'test.log');

const test = require('node:test');
const assert = require('node:assert/strict');
const childProcess = require('child_process');
const opened = [],
  realSpawn = childProcess.spawn;
childProcess.spawn = (exe, args) => {
  opened.push([exe, args]);
  return { unref() {} };
}; // your Chrome is not started
const { makeAppAction } = require('../app/actions');
childProcess.spawn = realSpawn;
const errors = require('../app/errors');
const { findBrowser } = require('../app/paths');

const exe = findBrowser();
let puppeteer = null,
  browser;
try {
  puppeteer = require('puppeteer-core');
} catch {}
const skip = !exe || !puppeteer ? 'needs Chrome (or Edge) and npm install' : false;
if (skip && process.env.CI) throw new Error('Report page tests: ' + skip);
test.before(async () => {
  if (!skip) browser = await puppeteer.launch({ executablePath: exe, headless: true, args: ['--no-first-run'] });
});
test.after(async () => {
  if (browser)
    await browser.close().catch(e => {
      if (e.code !== 'EPERM') throw e;
    });
  fs.rmSync(tmp, { recursive: true, force: true });
});

const act = makeAppAction({
  browser: { pages: async () => [] },
  exe: 'your-chrome',
  goHome: async () => {},
  openPage: async () => {},
});
const MAIL = 'support@framecastvr.com';

async function openReport(url) {
  const page = await browser.newPage();
  await page.goto(url);
  await page.evaluate(() => addEventListener('click', e => e.preventDefault())); // read the link, open nothing
  return page;
}
const link = async (page, id) => {
  await page.click('#' + id);
  return page.$eval('#' + id, a => a.href);
};
const text = page => page.$eval('#message', t => t.value);

test('EMAIL: Report a problem opens a filled-in email to support, never GitHub', { skip }, async () => {
  const e = new Error('it broke');
  e.stack = 'Error: it broke\n    at f (C:\\x\\app\\browser.js:1:1)';
  const saved = errors.record('page', e);
  assert.equal(await act('report'), 'ok');
  const [chrome, [url]] = opened.pop();
  assert.equal(chrome, 'your-chrome');
  assert.ok(url.startsWith('file:///') && !url.includes('github.com'), url.slice(0, 80));
  assert.equal(errors.pending().length, 0, 'the notice goes away once reported');
  const page = await openReport(url);
  assert.match(await text(page), new RegExp('^What happened:[^]*Headset:[^]*Fingerprint: ' + saved.fp));
  assert.ok(!page.url().includes('#'), 'the message does not stay in the address bar');
  await page.evaluate(() => {
    const m = document.getElementById('message');
    m.value = 'My words & "more" + 100%\n' + m.value;
  });
  const gmail = new URL(await link(page, 'gmail'));
  assert.equal(gmail.origin, 'https://mail.google.com');
  assert.equal(gmail.searchParams.get('to'), MAIL);
  assert.equal(gmail.searchParams.get('su'), 'Framecast problem: page: it broke');
  assert.equal(gmail.searchParams.get('body'), await text(page), 'your own changes are in it');
  const mail = new URL(await link(page, 'mailapp'));
  assert.equal(mail.protocol + mail.pathname, 'mailto:' + MAIL);
  assert.ok(mail.searchParams.get('body').startsWith('My words & "more" + 100%\r\nWhat happened:'));
  await page.close();
});

test('EMAIL: a long report is cut to a length that opens, your own words stay, and it says so', { skip }, async () => {
  const e = new Error('boom');
  e.stack = 'Error: boom\n' + '    at f (C:\\x\\app\\browser.js:1:1)\n'.repeat(300);
  errors.record('launcher', e);
  const page = await openReport(errors.supportUrl(errors.groups()[0]));
  await page.evaluate(() => {
    const m = document.getElementById('message');
    m.value = 'My words 🎬 é\n' + 'and more 🎬 '.repeat(300) + m.value;
  });
  for (const [id, max] of [
    ['gmail', 7000],
    ['mailapp', 1900],
  ]) {
    const href = await link(page, id);
    assert.ok(href.length <= max, id + ' ' + href.length);
    const body = new URL(href).searchParams.get('body');
    assert.ok(body.startsWith('My words 🎬 é') && body.endsWith('(cut to fit)'), id);
  }
  assert.match(await page.$eval('#said', p => p.textContent), /cut to fit/);
  await page.close();
});

test('FULL REPORT: saves one file with both logs, shows it, and the email says to attach it', { skip }, async () => {
  const downloads = path.join(tmp, 'Downloads');
  fs.mkdirSync(downloads, { recursive: true });
  const home = os.homedir;
  os.homedir = () => tmp;
  childProcess.spawn = () => ({ unref() {} });
  const name = await act('savereport');
  os.homedir = home;
  childProcess.spawn = realSpawn;
  assert.match(fs.readFileSync(path.join(downloads, name), 'utf8'), /Framecast's log[^]*SteamVR's log/);
  const shown = opened.splice(0);
  assert.deepEqual(shown[1], ['explorer.exe', ['/select,', path.join(downloads, name)]]);
  const page = await openReport(shown[0][1][0]);
  assert.ok((await page.$eval('#attach', p => p.innerText)).includes(name));
  await page.close();
});

test('EMAIL: with no error, and for a question, the email still says which version', { skip }, async () => {
  const none = await openReport(errors.supportUrl(null));
  assert.match(await text(none), /^What happened:[^]*App: \d+\.\d+/);
  await act('contact');
  const page = await openReport(opened.pop()[1][0]);
  assert.equal(await page.$eval('h1', h => h.textContent), 'Ask or suggest');
  assert.match(await text(page), /^Your question or idea:[^]*App: \d+\.\d+/);
  assert.doesNotMatch(await text(page), /Fingerprint/);
  for (const p of [none, page]) await p.close();
});

test('EMAIL: Copy message copies it, or selects it when Chrome refuses', { skip }, async () => {
  const page = await openReport(errors.supportUrl(null));
  const said = async write => {
    await page.evaluate(w => {
      window.copied = null;
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: {
          writeText: async t => {
            if (!w) throw new Error('no');
            window.copied = t;
          },
        },
      });
    }, write);
    await page.click('#copy');
    await new Promise(r => setTimeout(r, 100));
    return page.$eval('#said', p => p.textContent);
  };
  assert.match(await said(true), /^Copied/);
  assert.equal(await page.evaluate(() => window.copied), await text(page));
  assert.match(await said(false), /^Press Ctrl\+C/);
  assert.ok(
    await page.evaluate(() => {
      const m = document.getElementById('message');
      return m.selectionEnd - m.selectionStart === m.value.length;
    }),
  );
  await page.close();
});

test('EMAIL: the app, the panel and the help never send people to GitHub to report', () => {
  for (const f of [
    'app/start.html',
    'extension/report.html',
    'extension/report.js',
    'extension/background.js',
    'app/errors.js',
    'app/actions.js',
    'page/steps.js',
    'docs/TROUBLESHOOTING.md',
  ])
    assert.doesNotMatch(
      fs.readFileSync(path.join(__dirname, '..', f), 'utf8'),
      /GitHub (issue|account)|issues\/new|discussions\/new/,
      f,
    );
});
