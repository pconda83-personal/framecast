// A real (hidden) Chrome and a small web server for the *.browser.test.js files. Not a test itself.
const test = require('node:test');
const http = require('http');
const { findBrowser } = require('../../app/paths');

const exe = findBrowser();
let puppeteer = null;
try {
  puppeteer = require('puppeteer-core');
} catch {}
const skip = !exe || !puppeteer ? 'needs Chrome (or Edge) and npm install' : false;
// On GitHub's checks a missing Chrome is a failure, not a quiet skip.
if (skip && process.env.CI) throw new Error('Browser tests: ' + skip);

// Starts both before the tests of the file that asks, and stops them after. answer(req, res) is the web server.
// Answers { browser, base: the server's address }, filled in once they run.
function startChrome(answer, args = []) {
  const chrome = { browser: null, base: '' };
  let server;
  test.before(async () => {
    if (skip) return;
    server = http.createServer(answer);
    await new Promise(r => server.listen(0, '127.0.0.1', r));
    chrome.base = 'http://127.0.0.1:' + server.address().port;
    chrome.browser = await puppeteer.launch({
      executablePath: exe,
      headless: true,
      args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-first-run', ...args],
    });
  });
  test.after(async () => {
    if (chrome.browser) await chrome.browser.close();
    if (server) server.close();
  });
  return chrome;
}

// Waits by checking on a timer: puppeteer's own way uses the page's drawing, which stops during VR (page/quiet.js)
// and may never come on a busy PC or in a tab behind another.
const waitOnTimer = page => {
  const wait = page.waitForFunction.bind(page);
  page.waitForFunction = (check, options = {}, ...args) => wait(check, { polling: 50, ...options }, ...args);
  return page;
};

module.exports = { skip, startChrome, waitOnTimer };
