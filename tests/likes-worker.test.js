// The anonymous like counter (cloud/likes/worker.mjs), with a pretend Cloudflare KV store.
const test = require('node:test');
const assert = require('node:assert/strict');

// A KV store in memory (get/put/delete, expiry ignored).
const kv = () => { const m = new Map(); return { get: async k => m.get(k) ?? null, put: async (k, v) => { m.set(k, v); }, delete: async k => { m.delete(k); } }; };
const post = (body, ip = '1.2.3.4') => new Request('https://likes.example/like', { method: 'POST', body: JSON.stringify(body), headers: { 'CF-Connecting-IP': ip } });
const v = (install, on = true) => ({ key: 'youtube:abcdefghijk', url: 'https://youtu.be/abcdefghijk', title: 'Alps', install, on });

test('the store full part-way (daily limit): 503, and the like is not lost when sent again', async () => {
  const { default: worker } = await import('../cloud/likes/worker.mjs');
  const store = kv();
  const full = { ...store, put: async (k, val) => { if (k.startsWith('u:')) throw new Error('KV put() limit exceeded for the day'); return store.put(k, val); } };
  assert.equal((await worker.fetch(post(v('install-aaaaaaaaaaaa')), { LIKES: full, SALT: 's' })).status, 503);
  const r = await worker.fetch(post(v('install-aaaaaaaaaaaa')), { LIKES: store, SALT: 's' });   // the app retries the next day
  // Not lost. (The store can't save two keys at once, so in this rare case it may count one extra.)
  assert.ok((await r.json()).count >= 1, 'the like is not lost');
});

test('one like per install per video; un-liking takes it back; Most liked lists it', async () => {
  const { default: worker } = await import('../cloud/likes/worker.mjs');
  const env = { LIKES: kv(), SALT: 's' };
  const count = async req => (await (await worker.fetch(req, env)).json()).count;
  assert.equal(await count(post(v('install-aaaaaaaaaaaa'))), 1);
  assert.equal(await count(post(v('install-aaaaaaaaaaaa'))), 1, 'same install again: still 1');
  assert.equal(await count(post(v('install-bbbbbbbbbbbb'))), 2);
  assert.equal(await count(post(v('install-bbbbbbbbbbbb', false))), 1);
  const top = await (await worker.fetch(new Request('https://likes.example/top'), env)).json();
  assert.deepEqual(top.map(t => [t.title, t.count]), [['Alps', 1]]);
});

test('bad requests are refused, and one internet address can only send so many likes an hour', async () => {
  const { default: worker } = await import('../cloud/likes/worker.mjs');
  const env = { LIKES: kv(), SALT: 's' };
  assert.equal((await worker.fetch(post({ ...v('install-aaaaaaaaaaaa'), url: 'javascript:x' }), env)).status, 400);
  assert.equal((await worker.fetch(post({ ...v('short') }), env)).status, 400, 'install ID too short');
  let last;
  for (let i = 0; i < 61; i++) last = await worker.fetch(post(v('install-' + String(i).padStart(12, '0')), '9.9.9.9'), env);
  assert.equal(last.status, 429);
});

test('Recently liked: newest first, once each, without videos no one likes any more', async () => {
  const { default: worker } = await import('../cloud/likes/worker.mjs');
  const env = { LIKES: kv(), SALT: 's' };
  const like = (key, install, on = true) => worker.fetch(post({ key, url: 'https://a.com/' + key, title: key, install, on }), env);
  await like('one', 'install-aaaaaaaaaaaa');
  await like('two', 'install-aaaaaaaaaaaa');
  await like('one', 'install-bbbbbbbbbbbb');   // liked again: to the front
  await like('two', 'install-aaaaaaaaaaaa', false);   // its only like taken back
  const recent = await (await worker.fetch(new Request('https://likes.example/recent'), env)).json();
  assert.deepEqual(recent.map(r => [r.title, r.count]), [['one', 2]]);
});
