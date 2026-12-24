// The anonymous like counter and usage counts: a small Cloudflare Worker (free plan) with one D1
// database, DB (tables: schema.sql). No accounts. The app makes a random install ID (not linked to you).
//
//   POST /like   { key, url, title, install, on, adult, site }  ->  { count }   one like per install per video
//   GET  /top                                                  ->  [{ key, url, title, count, adult }]  most liked first
//   GET  /recent                                               ->  the same, most recently liked first
//   (18+ and private ones are never kept or listed: apps don't send them any more, and one from an older
//   app, tagged adult or on a well-known adult site, is dropped here.
//   ?sites=1 on either: liked sites instead of videos. Without it sites are left out, so no app,
//   old or new, lists a site with the videos.) A video whose last like is taken back is deleted.
//   POST /usage  { install, version, channel, casts, formats, problems } ->  { ok }      the app's daily note (if on)
//   GET  /stats?day=2026-12-04   (Authorization: Bearer STATS_KEY)  ->  the daily report's numbers
//
// Your internet address is only used, hashed, to limit how much one place can send in an hour, and is
// deleted after two hours. Deploy and the daily report: README.md in this folder.

const TOP_SIZE = 50; // how many videos "Most liked" and "Recently liked" list
const PER_HOUR = 60; // likes and notes per internet address per hour
const HOUR = 3600;
// D1's free plan: 100,000 rows written a day. Roughly what each thing costs, counting the indexes,
// so the report can say how close a day came (Cloudflare's dashboard has the exact number).
const FREE_ROWS_WRITTEN = 100000;
const ROWS_PER_LIKE = 8,
  ROWS_PER_NOTE = 2;
// Well-known adult sites: a like from there is dropped whatever the app said. The same list as
// app/adult-hosts.json (tests/likes-worker.test.js checks they match).
export const ADULT_HOSTS = [
  'pornhub.com',
  'xvideos.com',
  'xnxx.com',
  'xhamster.com',
  'redtube.com',
  'youporn.com',
  'spankbang.com',
  'eporner.com',
  'onlyfans.com',
  'sexlikereal.com',
  'vrporn.com',
  'povr.com',
  'vrbangers.com',
  'badoinkvr.com',
  'naughtyamericavr.com',
  'wankzvr.com',
  'czechvr.com',
  'vrconk.com',
  'realitylovers.com',
  'virtualrealporn.com',
  '18vr.com',
  'vrcosplayx.com',
  'milfvr.com',
  'vrhush.com',
  'sinsvr.com',
];
const adultSite = u => {
  try {
    const h = new URL(u).hostname.replace(/^www\./, '');
    return ADULT_HOSTS.some(a => h === a || h.endsWith('.' + a));
  } catch {
    return false;
  }
};
const FORMATS = ['flat', 'sbs3d', 'tb3d', '180sbs', '180mono', '360mono', '360tb', '360sbs']; // extension/look.js

const json = (body, status = 200, cache = status === 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': cache ? 'public, max-age=300' : 'no-store' },
  });
// Problem counts (app/usage.js): 'kind' or 'kind.fix', only these names.
const PROBLEM_KEY =
  /^(broken|novideo|signin|age|robot|drm|blocked|lostlink|lostlinkapp|steamvroff|steamvrmissing|noheadset|stalelink|sitevr|other)(\.(reload|chrome|mine|plain|pick|here|back|report|bigscreen|framecast|restart|solved))?$/;
// Adds counts to sum, keeping only allowed names, each at most 1000.
const addCounts = (sum, counts, ok) => {
  for (const [k, v] of Object.entries(counts || {})) {
    const n = Math.min(1000, Math.max(0, v | 0));
    if (n && ok(k)) sum[k] = (sum[k] || 0) + n;
  }
  return sum;
};
const text = (s, max) => String(s || '').slice(0, max);
const isWeb = u => /^https?:\/\//i.test(u || '');
const isInstall = id => /^[\w-]{16,64}$/.test(id || '');
const today = () => new Date().toISOString().slice(0, 10);
const busy = () => json({ error: 'the counter is busy, try later' }, 503, false); // the app keeps it and retries

// A one-way, salted hash of the internet address, so it is never stored as it is.
async function hashed(ip, salt) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(salt + ip));
  return [...new Uint8Array(bytes)]
    .slice(0, 12)
    .map(b => b.toString(16).padStart(2, '0'))
    .join('');
}
// true if this internet address has sent too much this hour.
async function tooMany(req, env) {
  const who = await hashed(req.headers.get('CF-Connecting-IP') || '', env.SALT || 'framecast');
  const row = await env.DB.prepare(
    'INSERT INTO limits (who, hour, sent) VALUES (?, ?, 1) ON CONFLICT (who, hour) DO UPDATE SET sent = sent + 1 RETURNING sent',
  )
    .bind(who, Math.floor(Date.now() / 1000 / HOUR))
    .first();
  return row.sent > PER_HOUR;
}

// Likes or un-likes one video for one install; returns the video's count. The steps that change
// something run as one batch: all of them are saved, or none (then the app sends it again later).
async function like(req, env) {
  const b = await req.json().catch(() => null);
  if (!b || !text(b.key, 200) || !isWeb(b.url) || !isInstall(b.install)) return json({ error: 'bad request' }, 400);
  const db = env.DB,
    key = text(b.key, 200),
    on = !!b.on;
  if (on && (b.adult === true || adultSite(b.url))) return json({ count: 0 }, 200, false); // never kept; 200, so an older app doesn't send it again
  const site = b.site === true ? 1 : 0; // a site, not a video: once said, it stays a site
  try {
    if (await tooMany(req, env)) return json({ error: 'too many likes, try later' }, 429);
    const liked = !!(await db
      .prepare('SELECT 1 FROM likes WHERE key = ? AND install = ?')
      .bind(key, b.install)
      .first());
    const steps = [];
    if (on && !liked)
      steps.push(
        db
          .prepare(
            'INSERT INTO videos (key, url, title, site) VALUES (?, ?, ?, ?) ON CONFLICT (key) DO UPDATE SET url = excluded.url, title = excluded.title, site = MAX(site, excluded.site)',
          )
          .bind(key, text(b.url, 2000), text(b.title, 200), site),
      );
    if (on !== liked)
      steps.push(
        on
          ? db.prepare('INSERT OR IGNORE INTO likes (key, install) VALUES (?, ?)').bind(key, b.install)
          : db.prepare('DELETE FROM likes WHERE key = ? AND install = ?').bind(key, b.install),
        db
          .prepare(
            `UPDATE videos SET count = (SELECT COUNT(*) FROM likes WHERE key = ?1)${on ? ', liked_at = ?2' : ''} WHERE key = ?1`,
          )
          .bind(...(on ? [key, Math.floor(Date.now() / 1000)] : [key])),
        db
          .prepare(
            'INSERT INTO like_days (day, likes, unlikes) VALUES (?, ?, ?) ON CONFLICT (day) DO UPDATE SET likes = likes + excluded.likes, unlikes = unlikes + excluded.unlikes',
          )
          .bind(today(), on ? 1 : 0, on ? 0 : 1),
      );
    if (!on) steps.push(db.prepare('DELETE FROM videos WHERE key = ? AND count = 0').bind(key)); // no likes left: forget it
    steps.push(db.prepare('SELECT count FROM videos WHERE key = ?').bind(key));
    const results = await db.batch(steps);
    return json({ count: (results.at(-1).results[0] || {}).count || 0 }, 200, false);
  } catch {
    return busy();
  }
}

// The app's anonymous daily note: versions, and how many videos it started in VR, in which formats.
// Never what was watched. Sent again the same day (rare), the counts add up.
async function usage(req, env) {
  const b = await req.json().catch(() => null);
  if (!b || !isInstall(b.install)) return json({ error: 'bad request' }, 400);
  const casts = Math.min(1000, Math.max(0, b.casts | 0));
  const formats = addCounts({}, b.formats, f => FORMATS.includes(f));
  const problems = addCounts({}, b.problems, k => PROBLEM_KEY.test(k));
  const db = env.DB,
    day = today();
  try {
    if (await tooMany(req, env)) return json({ error: 'too many, try later' }, 429);
    const old = await db
      .prepare('SELECT casts, formats, problems FROM usage_days WHERE day = ? AND install = ?')
      .bind(day, b.install)
      .first();
    if (old) {
      addCounts(formats, JSON.parse(old.formats), () => true);
      addCounts(problems, JSON.parse(old.problems), () => true);
    }
    await db
      .prepare(
        'INSERT OR REPLACE INTO usage_days (day, install, version, channel, casts, formats, problems) VALUES (?, ?, ?, ?, ?, ?, ?)',
      )
      .bind(
        day,
        b.install,
        text(b.version, 30),
        b.channel === 'beta' ? 'beta' : 'production',
        casts + (old ? old.casts : 0),
        JSON.stringify(formats),
        JSON.stringify(problems),
      )
      .run();
    return json({ ok: true }, 200, false);
  } catch {
    return busy();
  }
}

// The daily report's numbers for one day (default: yesterday, UTC). Only with the secret STATS_KEY.
async function stats(req, env, url) {
  if (!env.STATS_KEY || req.headers.get('Authorization') !== 'Bearer ' + env.STATS_KEY)
    return json({ error: 'not allowed' }, 401);
  const day = /^\d{4}-\d{2}-\d{2}$/.test(url.searchParams.get('day') || '')
    ? url.searchParams.get('day')
    : new Date(Date.now() - 86400000).toISOString().slice(0, 10);
  const db = env.DB,
    one = (sql, ...a) =>
      db
        .prepare(sql)
        .bind(...a)
        .first(),
    all = async (sql, ...a) =>
      (
        await db
          .prepare(sql)
          .bind(...a)
          .all()
      ).results;
  const likeDay = (await one('SELECT likes, unlikes FROM like_days WHERE day = ?', day)) || { likes: 0, unlikes: 0 };
  const notes = await all('SELECT version, channel, casts, formats, problems FROM usage_days WHERE day = ?', day);
  const tally = (rows, f) =>
    rows.reduce((t, r) => {
      const k = f(r) || '?';
      t[k] = (t[k] || 0) + 1;
      return t;
    }, {});
  const formats = {},
    problems = {};
  for (const r of notes) {
    addCounts(formats, JSON.parse(r.formats), () => true);
    addCounts(problems, JSON.parse(r.problems), () => true);
  }
  const rowsWritten = (likeDay.likes + likeDay.unlikes) * ROWS_PER_LIKE + notes.length * ROWS_PER_NOTE;
  return json(
    {
      day,
      likes: likeDay.likes,
      unlikes: likeDay.unlikes,
      totalLikes: (await one('SELECT COALESCE(SUM(count), 0) AS n FROM videos')).n,
      videosLiked: (await one('SELECT COUNT(*) AS n FROM videos WHERE count > 0')).n,
      top: await all('SELECT title, url, count FROM videos WHERE count > 0 AND adult = 0 ORDER BY count DESC LIMIT 10'),
      activeInstalls: notes.length,
      newInstalls: (
        await one(
          'SELECT COUNT(*) AS n FROM usage_days u WHERE day = ?1 AND NOT EXISTS (SELECT 1 FROM usage_days p WHERE p.install = u.install AND p.day < ?1)',
          day,
        )
      ).n,
      casts: notes.reduce((n, r) => n + r.casts, 0),
      formats,
      problems,
      versions: tally(notes, r => r.version),
      channels: tally(notes, r => r.channel),
      week: await all(
        `SELECT d.day, COALESCE(l.likes, 0) AS likes, COUNT(u.install) AS installs FROM
      (SELECT DISTINCT day FROM like_days WHERE day > date(?1, '-7 days') AND day <= ?1 UNION SELECT DISTINCT day FROM usage_days WHERE day > date(?1, '-7 days') AND day <= ?1) d
      LEFT JOIN like_days l ON l.day = d.day LEFT JOIN usage_days u ON u.day = d.day GROUP BY d.day ORDER BY d.day`,
        day,
      ),
      freePlan: { rowsWritten, limit: FREE_ROWS_WRITTEN, percent: Math.round((rowsWritten / FREE_ROWS_WRITTEN) * 100) },
    },
    200,
    false,
  );
}

// A list: videos, or only sites (sites). adult = 0: leaves out 18+ ones kept from before they were dropped.
const list = (env, order, sites) =>
  env.DB.prepare(
    `SELECT key, url, title, count FROM videos WHERE count > 0 AND adult = 0 AND site = ${sites ? 1 : 0}${order === 'recent' ? ' AND liked_at IS NOT NULL ORDER BY liked_at DESC' : ' ORDER BY count DESC'} LIMIT ?`,
  )
    .bind(TOP_SIZE)
    .all()
    .then(r => json(r.results))
    .catch(busy);

export default {
  async fetch(req, env) {
    const url = new URL(req.url),
      p = url.pathname;
    if (req.method === 'POST' && p === '/like') return like(req, env);
    if (req.method === 'POST' && p === '/usage') return usage(req, env);
    const sites = url.searchParams.get('sites') === '1';
    if (req.method === 'GET' && p === '/top') return list(env, 'top', sites);
    if (req.method === 'GET' && p === '/recent') return list(env, 'recent', sites);
    if (req.method === 'GET' && p === '/stats') return stats(req, env, url);
    return json({ error: 'not found' }, 404);
  },
  // Every hour (wrangler.toml): forget the hourly counts per internet address after two hours.
  async scheduled(event, env) {
    await env.DB.prepare('DELETE FROM limits WHERE hour < ?')
      .bind(Math.floor(Date.now() / 1000 / HOUR) - 2)
      .run();
  },
};
