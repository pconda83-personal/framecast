// Checking links passed to the app (app/requests.js): only http/https, values cleaned up.
const test = require('node:test');
const assert = require('node:assert/strict');
const { cleanRequest, requestFromArgs, webUrl, linkFromMessage } = require('../app/requests');

const link = params => 'framecast://open?' + new URLSearchParams(params).toString();

test('a plain web address opens as a page', () => {
  assert.deepEqual(requestFromArgs(['https://example.com/watch?v=1']), {
    url: 'https://example.com/watch?v=1',
    t: 0,
    confirm: false,
    kind: 'page',
    title: '',
    page: null,
    file: null,
    found: '',
    probe: '',
    mode: null,
    tune: false,
    picked: false,
    ref: '',
  });
});

test('anything that is not http/https is refused', () => {
  for (const bad of [
    'file:///C:/Windows/win.ini',
    'javascript:alert(1)',
    'ftp://example.com/x',
    'C:\\x.mp4',
    'not a link',
  ])
    assert.equal(requestFromArgs([bad]), null, bad);
  assert.equal(requestFromArgs([link({ url: 'file:///C:/x' })]), null);
  assert.equal(webUrl('chrome://settings'), null);
});

test('a framecast:// video link keeps its time, title and page', () => {
  const r = requestFromArgs([
    link({
      url: 'https://cdn.example.com/v.mp4',
      kind: 'video',
      t: '12.5',
      title: 'Hi',
      page: 'https://example.com/p',
    }),
  ]);
  assert.deepEqual(r, {
    url: 'https://cdn.example.com/v.mp4',
    t: 12.5,
    confirm: false,
    kind: 'video',
    title: 'Hi',
    page: 'https://example.com/p',
    file: null,
    found: '',
    probe: '',
    mode: null,
    tune: false,
    picked: false,
    ref: '',
  });
});

test('links under the old name (xrplayer://) still work', () => {
  assert.equal(requestFromArgs(['xrplayer://open?url=https%3A%2F%2Fa.com%2Fv']).url, 'https://a.com/v');
  assert.equal(requestFromArgs(['xrplayer-beta://open?kind=home']).kind, 'home');
});

test('home needs no address', () => {
  assert.equal(requestFromArgs([link({ kind: 'home' })]).kind, 'home');
});

test('times are kept in range and titles are cut short', () => {
  assert.equal(cleanRequest({ url: 'https://a.com', t: '-5' }).t, 0);
  assert.equal(cleanRequest({ url: 'https://a.com', t: '9e9' }).t, 1e6);
  assert.equal(cleanRequest({ url: 'https://a.com', t: 'abc' }).t, 0);
  assert.equal(cleanRequest({ url: 'https://a.com', title: 'x'.repeat(1000) }).title.length, 300);
});

test('a page address that is not a web address is dropped', () => {
  assert.equal(cleanRequest({ url: 'https://a.com', page: 'javascript:alert(1)' }).page, null);
  assert.equal(
    cleanRequest({ url: 'https://a.com', file: 'file:///C:/x.mp4' }).file,
    null,
    'the video file must be a web address too',
  );
  assert.equal(
    cleanRequest({ url: 'https://a.com', probe: 'canvas 90% <script>\n' }).probe,
    'canvas 90% script',
    'the probe is plain words only',
  );
});

test('unknown kinds become "page"; confirm is kept as true/false', () => {
  const r = cleanRequest({ url: 'https://a.com', kind: 'exe', confirm: 'yes' });
  assert.equal(r.kind, 'page');
  assert.equal(r.confirm, true);
});

test('the first usable argument wins', () => {
  assert.equal(requestFromArgs(['', '--flag', 'https://b.org/p']).url, 'https://b.org/p');
  assert.equal(requestFromArgs([]), null);
});

test('a format picked in the extension is kept only if it is a real one', () => {
  assert.equal(cleanRequest({ url: 'https://a.com', mode: '180sbs' }).mode, '180sbs');
  assert.equal(cleanRequest({ url: 'https://a.com', mode: '<script>' }).mode, null);
});

test("the formats a request may ask for are the player's formats", () => {
  const page = /* the one list of formats */ require('fs').readFileSync(
    require('path').join(__dirname, '..', 'page', 'look.js'),
    'utf8',
  );
  const ids = [...page.matchAll(/\{ id: '([^']+)',\s+label:/g)].map(m => m[1]);
  for (const id of ids) assert.equal(cleanRequest({ url: 'https://a.com', mode: id }).mode, id, id);
  assert.equal(ids.length, 8);
});

test('the wrench asks to open the video in the app without starting VR', () => {
  assert.equal(cleanRequest({ url: 'https://a.com/v', tune: true }).tune, true);
  assert.equal(cleanRequest({ url: 'https://a.com/v', tune: 'true' }).tune, true, 'from a link or the helper');
  assert.equal(cleanRequest({ url: 'https://a.com/v' }).tune, false);
});

test('the native helper passes on everything the extension sent (format, Open in app first, your choice, ref)', () => {
  const msg = {
    kind: 'video',
    url: 'https://a.com/v.mp4',
    t: '12.5',
    title: 'Alps',
    page: 'https://a.com/watch',
    file: 'https://cdn.a.com/v.mp4',
    mode: '180sbs',
    tune: true,
    picked: true,
    ref: 'k3f9',
    extra: 'dropped',
  };
  const link = linkFromMessage(msg, 'framecast');
  assert.match(link, /^framecast:\/\/open\?/);
  assert.equal(new URL(link).searchParams.get('extra'), null, 'only known fields');
  assert.deepEqual(requestFromArgs([link]), {
    url: 'https://a.com/v.mp4',
    t: 12.5,
    confirm: false,
    kind: 'video',
    title: 'Alps',
    page: 'https://a.com/watch',
    file: 'https://cdn.a.com/v.mp4',
    found: '',
    probe: '',
    mode: '180sbs',
    tune: true,
    picked: true,
    ref: 'k3f9',
  });
});

test('Cast here: only a web page, and nothing else is passed on', () => {
  assert.deepEqual(
    { ...cleanRequest({ kind: 'casthere', url: 'https://astalavr.com/v/1', file: 'https://x/v.mp4', ref: 'ab12' }) },
    { kind: 'casthere', url: 'https://astalavr.com/v/1', t: 0, title: '', page: '', ref: 'ab12' },
  );
  assert.equal(cleanRequest({ kind: 'casthere', url: 'javascript:alert(1)' }), null);
});

test('the player in the extension is the page script, with the Cast here flag first', () => {
  const dir = require('fs').mkdtempSync(require('path').join(require('os').tmpdir(), 'xrvp-player-'));
  require('../page').writeExtensionPlayer(dir);
  const made = require('fs').readFileSync(require('path').join(dir, 'player.js'), 'utf8');
  assert.match(made, /^\/\/ Made from page.*\r?\nwindow\.__xrvpCastHere = true;\n/);
  assert.ok(made.endsWith(require('../page')()), 'the whole page script follows');
  require('fs').rmSync(dir, { recursive: true, force: true });
});
