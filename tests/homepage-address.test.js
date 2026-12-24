// The homepage lives at framecastvr.com. The old github.io address only redirects there, so nothing that
// people, search engines or link previews see should still give it out.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const ROOT = path.join(__dirname, '..');
const HOME = 'https://framecastvr.com/';
const OLD = 'pconda83-personal.github.io';
const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8');

test('the homepage gives framecastvr.com to search engines and link previews', () => {
  const html = read('site', 'index.html');
  const one = re => {
    const m = html.match(re);
    assert.ok(m, String(re));
    return m[1];
  };
  assert.equal(one(/<link rel="canonical" href="([^"]+)"/), HOME);
  assert.equal(one(/<meta property="og:url" content="([^"]+)"/), HOME);
  const image = one(/<meta property="og:image" content="([^"]+)"/);
  assert.ok(image.startsWith(HOME), image);
  assert.ok(fs.existsSync(path.join(ROOT, 'site', image.slice(HOME.length))), 'the preview picture is in site/');
});

// Runs the real launch.js on a stand-in page and presses its Download button.
function downloadPage(channelName) {
  const opened = [],
    els = {};
  const el = id =>
    (els[id] ||= {
      addEventListener(type, fn) {
        this['on' + type] = fn;
      },
    });
  const ctx = vm.createContext({
    URLSearchParams,
    location: { search: '?why=missing' },
    open: url => opened.push(url),
    CHANNEL: { name: channelName, scheme: 's' },
    document: { getElementById: el },
  });
  vm.runInContext(read('extension', 'launch.js'), ctx);
  const press = els.go.onclick;
  assert.equal(typeof press, 'function', 'the Download button does something');
  press();
  return opened;
}

test("the extension's Download button opens framecastvr.com", () => {
  assert.deepEqual(downloadPage('Framecast'), [HOME]);
});

test("the Beta's Download button opens the Beta on framecastvr.com", () => {
  assert.deepEqual(downloadPage('Framecast (Beta)'), [HOME + '#beta']);
});

test('STORE: nothing in the Chrome extension sends people to GitHub, and its homepage links exist', () => {
  const site = read('site', 'index.html');
  for (const f of fs
    .readdirSync(path.join(ROOT, 'extension'))
    .filter(n => /\.(js|html|json)$/.test(n) && n !== 'player.js')) {
    const text = read('extension', f);
    assert.doesNotMatch(text, /github\.com/i, f);
    for (const [, id] of text.matchAll(/framecastvr\.com\/#([\w-]+)/g))
      assert.ok(site.includes(`id="${id}"`), `${f}: #${id}`);
  }
});

test('the old homepage address is nowhere in what we ship', () => {
  const found = [];
  const look = p => {
    if (fs.statSync(p).isDirectory()) {
      for (const f of fs.readdirSync(p)) look(path.join(p, f));
      return;
    }
    if (/\.(js|html|json|md|ps1|css|svg|yml)$/.test(p) && fs.readFileSync(p, 'utf8').includes(OLD))
      found.push(path.relative(ROOT, p));
  };
  for (const d of ['site', 'extension', 'app', 'page', 'store', 'docs', '.github', 'README.md', 'PRIVACY.md'])
    look(path.join(ROOT, d));
  assert.deepEqual(found, []);
});
