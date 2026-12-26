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
try {
  ({ Miniflare } = require(path.join(DIR, 'node_modules', 'miniflare')));
} catch {}
const skip = Miniflare ? false : "needs the counter's tools: cd cloud/likes && npm install --no-save wrangler";

// A fresh counter with an empty database.
async function counter() {
  const mf = new Miniflare({
    modules: true,
    scriptPath: path.join(DIR, 'worker.mjs'),
    compatibilityDate: '2026-05-01', // what the local runtime supports; the counter needs nothing newer
    d1Databases: ['DB'],
    bindings: { SALT: 's', STATS_KEY: 'secret' },
  });
  const db = await mf.getD1Database('DB');
  for (const sql of fs
    .readFileSync(path.join(DIR, 'schema.sql'), 'utf8')
    .replace(/--.*$/gm, '')
    .split(';')
    .map(s => s.trim())
    .filter(Boolean))
    await db.prepare(sql).run();
  const call = async (p, body, headers = {}) => {
    const r = await mf.dispatchFetch(
      'https://likes.example' + p,
      body ? { method: 'POST', body: JSON.stringify(body), headers } : { headers },
    );
    return { status: r.status, body: await r.json() };
  };
  return { mf, db, call };
}
const v = (install, on = true, key = 'youtube:abcdefghijk') => ({
  key,
  url: 'https://deovr.com/' + key,
  title: key,
  install,
  on,
});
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
    await call('/like', v(id(1), false, 'two')); // its only like taken back: off both lists
    assert.deepEqual(
      (await call('/top')).body.map(t => [t.title, t.count]),
      [['youtube:abcdefghijk', 1]],
    );
    assert.deepEqual(
      (await call('/recent')).body.map(t => t.title),
      ['youtube:abcdefghijk'],
    );
  } finally {
    await mf.dispose();
  }
});

test('bad requests are refused, and one internet address can only send so many an hour', { skip }, async () => {
  const { mf, call } = await counter();
  try {
    assert.equal((await call('/like', { ...v(id(1)), url: 'javascript:x' })).status, 400);
    assert.equal((await call('/like', v('short'))).status, 400, 'install ID too short');
    let last;
    for (let i = 0; i < 61; i++) last = await call('/like', v(id(i)));
    assert.equal(last.status, 429);
  } finally {
    await mf.dispose();
  }
});

test('the daily note adds up, and the report counts likes, installs, casts and formats', { skip }, async () => {
  const { mf, call } = await counter();
  try {
    await call('/like', v(id(1)));
    await call('/like', v(id(2)));
    await call('/like', v(id(2), false));
    assert.equal(
      (
        await call('/usage', {
          install: id(1),
          version: '1.2.0',
          channel: 'beta',
          casts: 2,
          formats: { flat: 1, '180sbs': 1, nonsense: 5 },
          problems: { drm: 2, 'drm.bigscreen': 1, 'https://www.youtube.com': 3, 'drm.nonsense': 1 },
        })
      ).status,
      200,
    );
    await call('/usage', {
      install: id(1),
      version: '1.2.0',
      channel: 'beta',
      casts: 1,
      formats: { flat: 1 },
      problems: { drm: 1 },
    }); // sent again the same day
    await call('/usage', { install: id(2), version: '1.1.0', channel: 'production', casts: 0, formats: {} });
    assert.equal((await call('/usage', { install: 'x' })).status, 400);

    assert.equal((await call('/stats?day=' + day())).status, 401, 'the report needs the secret');
    const s = (await call('/stats?day=' + day(), null, { Authorization: 'Bearer secret' })).body;
    assert.equal(s.likes, 2);
    assert.equal(s.unlikes, 1);
    assert.equal(s.totalLikes, 1);
    assert.equal(s.activeInstalls, 2);
    assert.equal(s.newInstalls, 2);
    assert.equal(s.casts, 3);
    assert.deepEqual(s.formats, { flat: 2, '180sbs': 1 }, 'only known formats are kept');
    assert.deepEqual(s.problems, { drm: 3, 'drm.bigscreen': 1 }, 'only known problem names are kept, added up');
    assert.deepEqual(s.versions, { '1.2.0': 1, '1.1.0': 1 });
    assert.deepEqual(s.channels, { beta: 1, production: 1 });
    assert.deepEqual(
      s.week.map(w => [w.likes, w.installs]),
      [[2, 2]],
    );
    assert.equal(s.freePlan.limit, 100000);
  } finally {
    await mf.dispose();
  }
});

test(
  "the database stops (the free plan's daily limit): 503, so the app keeps the like and sends it later",
  { skip },
  async () => {
    const { mf, db, call } = await counter();
    try {
      await db.prepare('DROP TABLE likes').run(); // stands in for D1 refusing writes
      assert.equal((await call('/like', v(id(1)))).status, 503);
    } finally {
      await mf.dispose();
    }
  },
);

test(
  'PRIVATE: the counter keeps no 18+ like, and lists none, whatever an older app sends or asks',
  { skip },
  async () => {
    const { mf, db, call } = await counter();
    try {
      await call('/like', v(id(1))); // a normal video
      assert.equal(
        (await call('/like', { ...v(id(1), true, 'tagged'), adult: true })).status,
        200,
        'an older app: answered, so it does not try again',
      );
      await call('/like', {
        key: 'known',
        url: 'https://www.blocked.example/view?v=1',
        title: 'known',
        install: id(1),
        on: true,
      });
      assert.deepEqual(
        (await db.prepare('SELECT key FROM videos').all()).results.map(r => r.key),
        ['youtube:abcdefghijk'],
        'not kept',
      );
      assert.equal((await db.prepare('SELECT COUNT(*) AS n FROM likes').first()).n, 1);
      // One kept from before this rule
      await db
        .prepare(
          "INSERT INTO videos (key, url, title, count, adult, liked_at) VALUES ('old', 'https://deovr.com/old', 'old', 5, 1, 1)",
        )
        .run();
      for (const p of ['/top', '/recent', '/top?adult=1', '/recent?adult=1'])
        assert.deepEqual(
          (await call(p)).body.map(x => x.key),
          ['youtube:abcdefghijk'],
          p,
        );
      const report = (await call('/stats?day=' + day(), null, { Authorization: 'Bearer secret' })).body;
      assert.doesNotMatch(
        JSON.stringify(report),
        /https?:|"title"/,
        'and the public daily report names no video at all',
      );
    } finally {
      await mf.dispose();
    }
  },
);

test('PRIVATE: the last like taken back: the counter forgets the video, title and address too', { skip }, async () => {
  const { mf, db, call } = await counter();
  try {
    await call('/like', v(id(1)));
    await call('/like', v(id(2)));
    await call('/like', v(id(1), false));
    assert.equal((await db.prepare('SELECT COUNT(*) AS n FROM videos').first()).n, 1, 'someone still likes it');
    assert.equal((await call('/like', v(id(2), false))).body.count, 0);
    assert.equal((await db.prepare('SELECT COUNT(*) AS n FROM videos').first()).n, 0);
    assert.equal((await db.prepare('SELECT COUNT(*) AS n FROM likes').first()).n, 0);
  } finally {
    await mf.dispose();
  }
});

test('sites: a like marked site is listed only with ?sites=1, and never with the videos', { skip }, async () => {
  const { mf, call } = await counter();
  try {
    await call('/like', v(id(1))); // a video
    await call('/like', { ...v(id(1), true, 'example.com'), site: true }); // a site
    await call('/like', { ...v(id(2), true, 'example.com'), site: false }); // an app that didn't know: still a site
    const keys = l => l.map(x => x.key);
    assert.deepEqual(keys((await call('/top')).body), ['youtube:abcdefghijk'], 'videos only, for old apps too');
    assert.deepEqual(keys((await call('/recent')).body), ['youtube:abcdefghijk']);
    assert.deepEqual(
      (await call('/top?sites=1')).body.map(x => [x.key, x.count]),
      [['example.com', 2]],
    );
    assert.deepEqual(keys((await call('/recent?sites=1&adult=1')).body), ['example.com']);
  } finally {
    await mf.dispose();
  }
});

const titles = l => l.body.map(v => v.key).sort();

test(
  'MODERATION: enough people report a video: it leaves every list; one person alone cannot do it',
  { skip },
  async () => {
    const { mf, call } = await counter();
    const from = ip => ({ 'CF-Connecting-IP': ip });
    try {
      await call('/like', v(id(1)));
      await call('/like', v(id(1), true, 'fine'));
      for (let i = 0; i < 6; i++)
        await call('/report', { key: 'youtube:abcdefghijk', install: id(20 + i) }, from('9.9.9.9'));
      await call('/report', { key: 'youtube:abcdefghijk', install: id(20) }, from('9.9.9.8')); // the same install, elsewhere
      assert.deepEqual(
        titles(await call('/top')),
        ['fine', 'youtube:abcdefghijk'],
        'one address, many installs: one report',
      );
      await call('/report', { key: 'youtube:abcdefghijk', install: id(31) }, from('9.9.9.7'));
      assert.equal(titles(await call('/top')).length, 2, 'two people: still listed');
      await call('/report', { key: 'youtube:abcdefghijk', install: id(32) }, from('9.9.9.6'));
      for (const p of ['/top', '/recent'])
        assert.deepEqual(titles(await call(p)), ['fine'], 'three people: hidden from ' + p);
      assert.equal((await call('/report', { key: '', install: id(1) })).status, 400);
      const s = (await call('/stats?day=' + day(), null, { Authorization: 'Bearer secret' })).body;
      assert.deepEqual(s.moderation, { newReports: 3, blocked: 0, reported: 1 });
    } finally {
      await mf.dispose();
    }
  },
);

test(
  'MODERATION: the owner decides last, both ways, and an old like is judged again when the lists are read',
  { skip },
  async () => {
    const { mf, db, call } = await counter();
    const { decide } = require('../scripts/counter');
    const url = 'https://deovr.com/video/1';
    try {
      await call('/like', { key: 'deovr.com/video/1', url, title: 'Fine', install: id(1), on: true });
      await db.prepare(decide(url, 'blocked')).run();
      assert.deepEqual(titles(await call('/top')), []);
      await db.prepare(decide(url, 'ok')).run();
      for (const n of [1, 2, 3, 4])
        await db.prepare("INSERT INTO reports VALUES ('deovr.com/video/1', ?, '2026-12-24')").bind(id(n)).run();
      assert.deepEqual(titles(await call('/top')), ['deovr.com/video/1'], 'allowed by hand: reports no longer hide it');
      await db
        .prepare(
          "INSERT INTO videos (key, url, title, count, liked_at) VALUES ('old', 'https://deovr.com/o', 'A blockedtestword film', 9, 1)",
        )
        .run();
      for (const p of ['/top', '/recent'])
        assert.deepEqual(titles(await call(p)), ['deovr.com/video/1'], 'kept from before the rule: ' + p);
    } finally {
      await mf.dispose();
    }
  },
);
