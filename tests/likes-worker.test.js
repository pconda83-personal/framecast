// The like counter and usage counts (cloud/likes/worker.mjs), run for real: Cloudflare's own local
// Workers runtime (Miniflare) with a real local D1 database made from cloud/likes/schema.sql.
// Skipped unless the counter's tools are installed (cd cloud/likes && npm install --no-save wrangler);
// they aren't part of the app, so GitHub's Checks skip this file.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { videoKey } = require('../app/video-key');
const { REPORTS_TO_HIDE, REPORT_COUNTS } = require('../cloud/likes/reports.mjs');
const { decide, review } = require('../scripts/counter');

const DIR = path.join(__dirname, '..', 'cloud', 'likes');
let Miniflare = null;
try {
  ({ Miniflare } = require(path.join(DIR, 'node_modules', 'miniflare')));
} catch {}
const skip = Miniflare ? false : "needs the counter's tools: cd cloud/likes && npm install --no-save wrangler";

// Every statement of an .sql file.
async function run(db, sql) {
  for (const s of sql.replace(/--.*$/gm, '').split(';')) if (s.trim()) await db.prepare(s).run();
}
// The worker as one file, put together by the same tool that puts it online (wrangler uses esbuild).
const built = () =>
  require(path.join(DIR, 'node_modules', 'esbuild')).buildSync({
    entryPoints: [path.join(DIR, 'worker.mjs')],
    bundle: true,
    format: 'esm',
    write: false,
  }).outputFiles[0].text;
// A fresh counter with an empty database.
async function counter() {
  const mf = new Miniflare({
    modules: true,
    script: built(),
    compatibilityDate: '2026-05-01', // what the local runtime supports; the counter needs nothing newer
    d1Databases: ['DB'],
    bindings: { SALT: 's', STATS_KEY: 'secret' },
  });
  const db = await mf.getD1Database('DB');
  await run(db, fs.readFileSync(path.join(DIR, 'schema.sql'), 'utf8'));
  const call = async (p, body, headers = {}) => {
    const r = await mf.dispatchFetch(
      'https://likes.example' + p,
      body ? { method: 'POST', body: JSON.stringify(body), headers } : { headers },
    );
    return { status: r.status, body: await r.json() };
  };
  return { mf, db, call };
}
const keyOf = name => videoKey('https://deovr.com/' + name);
const v = (install, on = true, name = 'one') => ({
  key: keyOf(name),
  url: 'https://deovr.com/' + name,
  title: name,
  install,
  on,
});
const from = address => ({ 'CF-Connecting-IP': address });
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
      [['one', 1]],
    );
    assert.deepEqual(
      (await call('/recent')).body.map(t => t.title),
      ['one'],
    );
  } finally {
    await mf.dispose();
  }
});

test('bad requests are refused, and one network can only send so many a day', { skip }, async () => {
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
        [keyOf('one')],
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
          [keyOf('one')],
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
    const keys = l => l.map(x => x.title);
    assert.deepEqual(keys((await call('/top')).body), ['one'], 'videos only, for old apps too');
    assert.deepEqual(keys((await call('/recent')).body), ['one']);
    assert.deepEqual(
      (await call('/top?sites=1')).body.map(x => [x.title, x.count]),
      [['example.com', 2]],
    );
    assert.deepEqual(keys((await call('/recent?sites=1&adult=1')).body), ['example.com']);
  } finally {
    await mf.dispose();
  }
});

const titles = l => l.body.map(v => v.title).sort();

const stats = async call => (await call('/stats?day=' + day(), null, { Authorization: 'Bearer secret' })).body;
const report = (call, n, address, name = 'one') => call('/report', { key: keyOf(name), install: id(n) }, from(address));

test(
  'MODERATION: reports from three networks on one day hide a video from every list; one place alone cannot do it',
  { skip },
  async () => {
    const { mf, db, call } = await counter();
    try {
      await call('/like', v(id(1)));
      await call('/like', v(id(1), true, 'fine'));
      for (const [n, address] of ['9.9.9.9', '9.9.9.9', '9.9.9.8'].entries()) await report(call, 20 + n, address);
      await report(call, 20, '8.8.8.8'); // the same install, elsewhere
      for (const [n, end] of ['1::1', '2::7', 'ffff:a:b:c:d'].entries())
        await report(call, 40 + n, '2001:db8:5:' + end); // one home connection, three addresses
      assert.equal(titles(await call('/top')).length, 2, 'many installs and addresses, two networks: still listed');
      assert.deepEqual((await stats(call)).moderation, { newReports: 2, waiting: 1, blocked: 0, reported: 0 });
      await report(call, 31, '7.7.7.7');
      for (const p of ['/top', '/recent'])
        assert.deepEqual(titles(await call(p)), ['fine'], 'a third network: hidden from ' + p);
      assert.deepEqual((await stats(call)).moderation, { newReports: 3, waiting: 1, blocked: 0, reported: 1 });
      assert.equal((await call('/report', { key: '', install: id(1) })).status, 400);

      await db.prepare("UPDATE reports SET day = '2026-12-0' || (1 + rowid % 3)").run();
      assert.equal(titles(await call('/top')).length, 2, 'three different days could be one patient person');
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
    const url = 'https://deovr.com/video/1';
    try {
      await call('/like', { key: 'deovr.com/video/1', url, title: 'Fine', install: id(1), on: true });
      await db.prepare(decide(url, 'blocked')).run();
      assert.deepEqual(titles(await call('/top')), []);
      await db.prepare(decide(url, 'ok')).run();
      for (const n of [1, 2, 3, 4])
        await db.prepare("INSERT INTO reports VALUES ('deovr.com/video/1', ?1, '2026-12-24', ?1)").bind(id(n)).run();
      assert.deepEqual(titles(await call('/top')), ['Fine'], 'allowed by hand: reports no longer hide it');
      await db
        .prepare(
          "INSERT INTO videos (key, url, title, count, liked_at) VALUES ('old', 'https://deovr.com/o', 'A blockedtestword film', 9, 1)",
        )
        .run();
      for (const p of ['/top', '/recent'])
        assert.deepEqual(titles(await call(p)), ['Fine'], 'kept from before the rule: ' + p);
    } finally {
      await mf.dispose();
    }
  },
);

test(
  'FAKES: a hidden video is first in the owner’s list, and once allowed no report hides it again',
  { skip },
  async () => {
    const { mf, db, call } = await counter();
    const ownersList = async () =>
      review(
        (
          await db
            .prepare(
              `SELECT v.title, v.url, d.status, COALESCE(r.reports, 0) AS reports, COALESCE(r.networks, 0) AS networks FROM videos v
              LEFT JOIN decisions d ON d.key = v.key LEFT JOIN (${REPORT_COUNTS}) r ON r.key = v.key`,
            )
            .all()
        ).results,
        REPORTS_TO_HIDE,
      );
    try {
      for (const name of ['decided', 'one', 'fine']) await call('/like', v(id(1), true, name));
      await db.prepare(decide('https://deovr.com/decided', 'blocked')).run();
      for (const n of [1, 2, 3]) await report(call, n, n + '.1.1.1');
      const [first, second, ...rest] = await ownersList();
      assert.match(first, /^3 reports {2}HIDDEN by reports: allow or block it {2}one/);
      assert.match(second, /you blocked it {2}decided/);
      assert.deepEqual(rest, []);

      await db.prepare(decide('https://deovr.com/one', 'ok')).run();
      for (const n of [4, 5, 6, 7]) await report(call, n, n + '.1.1.1');
      assert.deepEqual(titles(await call('/top')), ['fine', 'one']);
      assert.equal((await stats(call)).moderation.waiting, 0);
    } finally {
      await mf.dispose();
    }
  },
);

test('FAKES: one network cannot push a video up with many installs, or report everything', { skip }, async () => {
  const { mf, call } = await counter();
  try {
    let last;
    for (let i = 0; i < 20; i++) last = await call('/like', v(id(i)), from('5.5.5.' + i));
    assert.deepEqual(last, { status: 200, body: { count: 3 } }, 'answered, so the app does not hold back other likes');
    assert.equal((await call('/like', v(id(50)), from('6.6.6.6'))).body.count, 4, 'another network still counts');
    assert.equal((await call('/like', v(id(0), false), from('5.5.5.1'))).body.count, 3, 'and so does taking one back');

    for (let i = 0; i < 6; i++) await call('/like', v(id(60), true, 'v' + i), from('4.4.4.4'));
    const answers = [];
    for (let i = 0; i < 6; i++) answers.push((await report(call, 60, '3.3.3.3', 'v' + i)).status);
    assert.deepEqual(answers, [200, 200, 200, 200, 200, 429], 'the sixth waits for tomorrow: the app sends it again');
  } finally {
    await mf.dispose();
  }
});

test('FAKES: a like cannot rename a listed video, or list one under another key', { skip }, async () => {
  const { mf, call } = await counter();
  try {
    await call('/like', v(id(1)));
    await call('/like', { ...v(id(2)), title: 'Something rude', url: 'https://deovr.com/one?t=5' });
    assert.deepEqual(
      (await call('/top')).body.map(x => [x.title, x.url, x.count]),
      [['one', 'https://deovr.com/one', 2]],
    );
    assert.equal((await call('/like', { ...v(id(3)), key: 'made-up' })).status, 400);
  } finally {
    await mf.dispose();
  }
});

test(
  'PRIVATE: no internet address is kept, and the day’s key and counts are deleted when it is over',
  { skip },
  async () => {
    const { mf, db, call } = await counter();
    const rows = async table => (await db.prepare('SELECT * FROM ' + table).all()).results;
    try {
      await call('/like', v(id(1)), from('5.6.7.8'));
      await report(call, 2, '5.6.7.8');
      const tables = await Promise.all(['videos', 'likes', 'limits', 'reports', 'day_keys'].map(rows));
      assert.doesNotMatch(JSON.stringify(tables), /5\.6\.7/);
      const marks = new Set([...tables[2].map(l => l.who), tables[3][0].network]);
      assert.equal(marks.size, 4, 'a like, a video liked, a report, a video reported: nothing ties them together');

      const worker = await mf.getWorker();
      await worker.scheduled({ cron: '17 * * * *' });
      assert.equal((await rows('day_keys')).length, 1, 'today still counts');
      await db.batch([
        db.prepare("UPDATE day_keys SET day = '2026-12-01'"),
        db.prepare('UPDATE limits SET hour = hour - 24'),
      ]);
      await worker.scheduled({ cron: '17 * * * *' });
      assert.deepEqual([await rows('day_keys'), await rows('limits')], [[], []]);
      await report(call, 3, '5.6.7.8');
      const [before, after] = await rows('reports');
      assert.notEqual(before.network, after.network, 'a new key: the same network can no longer be recognised');
    } finally {
      await mf.dispose();
    }
  },
);

test('FAKES: the report gets what a usual day brings, to show a jump', { skip }, async () => {
  const { mf, db, call } = await counter();
  try {
    const ago = n => new Date(Date.now() - n * 86400000).toISOString().slice(0, 10);
    for (const [n, likes] of [
      [0, 90],
      [1, 10],
      [7, 4],
      [8, 500],
    ])
      await db.prepare('INSERT INTO like_days (day, likes) VALUES (?, ?)').bind(ago(n), likes).run();
    for (const [n, day] of [ago(0), ago(2), ago(9)].entries())
      await db.prepare("INSERT INTO reports VALUES ('x', ?1, ?2, ?1)").bind(id(n), day).run();
    assert.deepEqual((await stats(call)).usual, { likes: 2, reports: 1 / 7 }, 'the 7 days before, not the day itself');
  } finally {
    await mf.dispose();
  }
});

test(
  'RELEASE: the live database moves over with what reports hid still hidden, and is refused before that',
  { skip },
  async () => {
    const { mf, db, call } = await counter();
    const { columns, missing } = require('../scripts/counter');
    const read = f => fs.readFileSync(path.join(DIR, f), 'utf8');
    try {
      await db.prepare('DROP TABLE reports').run();
      await db
        .prepare(
          'CREATE TABLE reports (key TEXT NOT NULL, install TEXT NOT NULL, day TEXT NOT NULL, PRIMARY KEY (key, install))',
        )
        .run();
      for (const name of ['one', 'two']) await call('/like', v(id(1), true, name));
      for (const [name, n] of [
        ['one', 1],
        ['one', 2],
        ['one', 3],
        ['two', 1],
      ])
        await db
          .prepare('INSERT INTO reports VALUES (?, ?, ?)')
          .bind(keyOf(name), id(n), '2026-12-2' + n)
          .run();
      const live = (await db.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'reports'").all())
        .results[0].sql;
      const wanted = columns(read('schema.sql'));
      assert.deepEqual(missing({ reports: wanted.reports }, columns(live + ';')), ['reports.network']);
      assert.ok(wanted.day_keys, 'and a missing table is found too');
      await run(db, read('migrate-networks.sql'));
      assert.deepEqual(titles(await call('/top')), ['two']);
    } finally {
      await mf.dispose();
    }
  },
);
