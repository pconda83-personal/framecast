// Checking links passed to the app (app/requests.js): only http/https, values cleaned up.
const test = require('node:test');
const assert = require('node:assert/strict');
const { cleanRequest, requestFromArgs, webUrl } = require('../app/requests');

const link = params => 'framecast://open?' + new URLSearchParams(params).toString();

test('a plain web address opens as a page', () => {
  assert.deepEqual(requestFromArgs(['https://example.com/watch?v=1']),
    { url: 'https://example.com/watch?v=1', t: 0, confirm: false, kind: 'page', title: '', page: null });
});

test('anything that is not http/https is refused', () => {
  for (const bad of ['file:///C:/Windows/win.ini', 'javascript:alert(1)', 'ftp://example.com/x', 'C:\\x.mp4', 'not a link'])
    assert.equal(requestFromArgs([bad]), null, bad);
  assert.equal(requestFromArgs([link({ url: 'file:///C:/x' })]), null);
  assert.equal(webUrl('chrome://settings'), null);
});

test('a framecast:// video link keeps its time, title and page', () => {
  const r = requestFromArgs([link({ url: 'https://cdn.example.com/v.mp4', kind: 'video', t: '12.5', title: 'Hi', page: 'https://example.com/p' })]);
  assert.deepEqual(r, { url: 'https://cdn.example.com/v.mp4', t: 12.5, confirm: false, kind: 'video', title: 'Hi', page: 'https://example.com/p' });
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
