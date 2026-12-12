// The like counter and usage counts (cloud/likes/worker.mjs), run for real: Cloudflare's own local
// Workers runtime (Miniflare) with a real local D1 database made from cloud/likes/schema.sql.
// Skipped unless the counter's tools are installed (cd cloud/likes && npm install --no-save wrangler);
// they aren't part of the app, so GitHub's Checks skip this file.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const DIR = path.join(__dirname, '..', 'cloud', 'likes');
let Miniflare = null;
try { ({ Miniflare } = require(path.join(DIR, 'node_modules', 'miniflare'))); } catch {}
const skip = Miniflare ? false : 'needs the counter\'s tools: cd cloud/likes && npm install --no-save wrangler';

// A fresh counter with an empty database.
async function counter() {
  const mf = new Miniflare({ modules: true, scriptPath: path.join(DIR, 'worker.mjs'), compatibilityDate: '2026-05-01',   // what the local runtime supports; the counter needs nothing newer
    d1Databases: ['DB'], bindings: { SALT: 's', STATS_KEY: 'secret' } });
  const db = await mf.getD1Database('DB');
  for (const sql of fs.readFileSync(path.join(DIR, 'schema.sql'), 'utf8').replace(/--.*$/gm, '').split(';').map(s => s.trim()).filter(Boolean))
    await db.prepare(sql).run();
  const call = async (p, body, headers = {}) => {
    const r = await mf.dispatchFetch('https://likes.example' + p, body ? { method: 'POST', body: JSON.stringify(body), headers } : { headers });
    return { status: r.status, body: await r.json() };
  };
  return { mf, db, call };
}
const v = (install, on = true, key = 'youtube:abcdefghijk') => ({ key, url: 'https://a.com/' + key, title: key, install, on });
const id = n => 'install-' + String(n).padStart(12, '0');
const day = () => new Date().toISOString().slice(0, 10);

test('one like per install per video; un-liking takes it back; Most liked and Recently liked', { skip }, async () => {
  const { mf, call } = await counter();
  try {
    assert.equal((await call('/like', v(id(1)))).body.count, 1);
    assert.equal((await call('/like', v(id(1)))).body.count, 1, 'same install again: still 1');
    assert.equal((await call('/like', v(id(2)))).body.count, 2);
    assert.equal((await call('/like', v(id(2), false))).body.count, 1);
    await call('/like', v(id(1), true, 'two'));
    await call('/like', v(id(1), false, 'two'));   // its only like taken back: off both lists
    assert.deepEqual((await call('/top')).body.map(t => [t.title, t.count]), [['youtube:abcdefghijk', 1]]);
    assert.deepEqual((await call('/recent')).body.map(t => t.title), ['youtube:abcdefghijk']);
  } finally { await mf.dispose(); }
});

test('bad requests are refused, and one internet address can only send so many an hour', { skip }, async () => {
  const { mf, call } = await counter();
  try {
    assert.equal((await call('/like', { ...v(id(1)), url: 'javascript:x' })).status, 400);
    assert.equal((await call('/like', v('short'))).status, 400, 'install ID too short');
    let last;
    for (let i = 0; i < 61; i++) last = await call('/like', v(id(i)));
    assert.equal(last.status, 429);
  } finally { await mf.dispose(); }
});

test('the daily note adds up, and the report counts likes, installs, casts and formats', { skip }, async () => {
  const { mf, call } = await counter();
  try {
    await call('/like', v(id(1)));
    await call('/like', v(id(2)));
    await call('/like', v(id(2), false));
    assert.equal((await call('/usage', { install: id(1), version: '1.2.0', channel: 'beta', casts: 2, formats: { flat: 1, '180sbs': 1, nonsense: 5 },
      problems: { drm: 2, 'drm.bigscreen': 1, 'https://a.site': 3, 'drm.nonsense': 1 } })).status, 200);
    await call('/usage', { install: id(1), version: '1.2.0', channel: 'beta', casts: 1, formats: { flat: 1 }, problems: { drm: 1 } });   // sent again the same day
    await call('/usage', { install: id(2), version: '1.1.0', channel: 'production', casts: 0, formats: {} });
    assert.equal((await call('/usage', { install: 'x' })).status, 400);

    assert.equal((await call('/stats?day=' + day())).status, 401, 'the report needs the secret');
    const s = (await call('/stats?day=' + day(), null, { Authorization: 'Bearer secret' })).body;
    assert.equal(s.likes, 2); assert.equal(s.unlikes, 1); assert.equal(s.totalLikes, 1);
    assert.equal(s.activeInstalls, 2); assert.equal(s.newInstalls, 2);
    assert.equal(s.casts, 3);
    assert.deepEqual(s.formats, { flat: 2, '180sbs': 1 }, 'only known formats are kept');
    assert.deepEqual(s.problems, { drm: 3, 'drm.bigscreen': 1 }, 'only known problem names are kept, added up');
    assert.deepEqual(s.versions, { '1.2.0': 1, '1.1.0': 1 });
    assert.deepEqual(s.channels, { beta: 1, production: 1 });
    assert.deepEqual(s.week.map(w => [w.likes, w.installs]), [[2, 2]]);
    assert.equal(s.freePlan.limit, 100000);
  } finally { await mf.dispose(); }
});

test('the database stops (the free plan\'s daily limit): 503, so the app keeps the like and sends it later', { skip }, async () => {
  const { mf, db, call } = await counter();
  try {
    await db.prepare('DROP TABLE likes').run();   // stands in for D1 refusing writes
    assert.equal((await call('/like', v(id(1)))).status, 503);
  } finally { await mf.dispose(); }
});

test('18+: a tagged like (or one from a well-known adult site) is listed only when asked for with ?adult=1', { skip }, async () => {
  const { mf, call } = await counter();
  try {
    await call('/like', v(id(1)));                                                         // a normal video
    await call('/like', { ...v(id(1), true, 'tagged'), adult: true });                     // the app said 18+
    await call('/like', { key: 'known', url: 'https://www.pornhub.com/view?v=1', title: 'known', install: id(1), on: true });   // an older app: no tag
    await call('/like', { ...v(id(2), true, 'tagged'), adult: false });                    // another app didn't know: still 18+
    const keys = l => l.map(x => x.key + (x.adult ? ' 18+' : '')).sort();
    assert.deepEqual(keys((await call('/top')).body), ['youtube:abcdefghijk'], 'not asked: no 18+');
    assert.deepEqual(keys((await call('/recent')).body), ['youtube:abcdefghijk']);
    assert.deepEqual(keys((await call('/top?adult=1')).body), ['known 18+', 'tagged 18+', 'youtube:abcdefghijk']);
  } finally { await mf.dispose(); }
});

test('sites: a like marked site is listed only with ?sites=1, and never with the videos', { skip }, async () => {
  const { mf, call } = await counter();
  try {
    await call('/like', v(id(1)));                                              // a video
    await call('/like', { ...v(id(1), true, 'example.com'), site: true });     // a site
    await call('/like', { ...v(id(2), true, 'example.com'), site: false });    // an app that didn't know: still a site
    const keys = l => l.map(x => x.key);
    assert.deepEqual(keys((await call('/top')).body), ['youtube:abcdefghijk'], 'videos only, for old apps too');
    assert.deepEqual(keys((await call('/recent')).body), ['youtube:abcdefghijk']);
    assert.deepEqual((await call('/top?sites=1')).body.map(x => [x.key, x.count]), [['example.com', 2]]);
    assert.deepEqual(keys((await call('/recent?sites=1&adult=1')).body), ['example.com']);
  } finally { await mf.dispose(); }
});

test('the counter and the app use the same list of adult sites (app/adult-hosts.json)', async () => {
  const { ADULT_HOSTS } = await import(require('url').pathToFileURL(path.join(DIR, 'worker.mjs')).href);
  assert.deepEqual(ADULT_HOSTS, require('../app/adult-hosts.json').hosts);
});
