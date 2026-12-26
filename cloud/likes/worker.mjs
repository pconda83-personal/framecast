// The anonymous like counter and usage counts: a small Cloudflare Worker (free plan) with one D1
// database, DB (tables: schema.sql). No accounts. The app makes a random install ID (not linked to you).
//
//   POST /like   { key, url, title, install, on, adult, site }  ->  { count }   one like per install per video
//   GET  /top                                                  ->  [{ key, url, title, count, adult }]  most liked first
//   GET  /recent                                               ->  the same, most recently liked first
//   (Blocked ones are never kept or listed (blocked.mjs, and see moderation below), whatever an app sends.
//   ?sites=1 on either: liked sites instead of videos. Without it sites are left out, so no app,
//   old or new, lists a site with the videos.) A video whose last like is taken back is deleted.
//   POST /report { key, install }                              ->  { ok }      one report per install per video
//   POST /usage  { install, version, channel, casts, formats, problems } ->  { ok }      the app's daily note (if on)
//   GET  /stats?day=2026-12-04   (Authorization: Bearer STATS_KEY)  ->  the daily report's numbers
//
// Your internet address is never stored, only used to limit how much one place can send in a day (limits.mjs).
// Deploy and the daily report: README.md in this folder.

import keys from '../../app/video-key.js'; // the app's own: one key per video
import { canBeShared } from './blocked.mjs';
import { NEW_LIKES_PER_VIDEO, PER_DAY, forgetOldDays, marksOf, now, overLimit, today } from './limits.mjs';
import { REPORTS_TO_HIDE, REPORT_COUNTS } from './reports.mjs';

const TOP_SIZE = 50; // how many videos "Most liked" and "Recently liked" list
// D1's free plan: 100,000 rows written a day. Roughly what each thing costs, counting the indexes,
// so the report can say how close a day came (Cloudflare's dashboard has the exact number).
const FREE_ROWS_WRITTEN = 100000;
const ROWS_PER_LIKE = 10,
  ROWS_PER_NOTE = 2;
// Moderation (docs/MODERATION.md). A video is kept off every list when, in this order: the owner decided so by hand
// (decisions: scripts/counter.js), its site, address or title is on the blocked list, or enough people reported it (reports.mjs).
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
const keyOf = url => text(keys.videoKey(url), 200);
const isInstall = id => /^[\w-]{16,64}$/.test(id || '');
const busy = () => json({ error: 'the counter is busy, try later' }, 503, false); // the app keeps it and retries
const tooMany = () => json({ error: 'too many today, try later' }, 429, false); // the same

// Likes or un-likes one video for one install; returns the video's count. The steps that change
// something run as one batch: all of them are saved, or none (then the app sends it again later).
// More new likes for one video than a network may give are answered, but not counted: asked to wait, an app would hold back
// its other likes too. A video's address and title come from its first like: a later one can't change what everyone sees.
async function like(req, env) {
  const b = await req.json().catch(() => null);
  if (!b || !text(b.key, 200) || !isWeb(b.url) || !isInstall(b.install)) return json({ error: 'bad request' }, 400);
  const db = env.DB,
    key = text(b.key, 200),
    on = !!b.on;
  if (on && (b.adult === true || !canBeShared(b))) return json({ count: 0 }, 200, false); // never kept; 200, so an older app doesn't send it again
  if (on && key !== keyOf(b.url)) return json({ error: 'bad request' }, 400); // else one video could be listed under many keys, past the owner's block
  const site = b.site === true ? 1 : 0; // a site, not a video: once said, it stays a site
  try {
    const mark = await marksOf(req, env),
      kind = on ? 'like' : 'unlike';
    if (await overLimit(env, await mark(kind), PER_DAY[kind])) return tooMany();
    const liked = !!(await db
      .prepare('SELECT 1 FROM likes WHERE key = ? AND install = ?')
      .bind(key, b.install)
      .first());
    const counts = on !== liked && !(on && (await overLimit(env, await mark('like:' + key), NEW_LIKES_PER_VIDEO)));
    const steps = [];
    if (counts && on)
      steps.push(
        db
          .prepare(
            'INSERT INTO videos (key, url, title, site) VALUES (?, ?, ?, ?) ON CONFLICT (key) DO UPDATE SET site = MAX(site, excluded.site)',
          )
          .bind(key, text(b.url, 2000), text(b.title, 200), site),
      );
    if (counts)
      steps.push(
        on
          ? db.prepare('INSERT OR IGNORE INTO likes (key, install) VALUES (?, ?)').bind(key, b.install)
          : db.prepare('DELETE FROM likes WHERE key = ? AND install = ?').bind(key, b.install),
        db
          .prepare(
            `UPDATE videos SET count = (SELECT COUNT(*) FROM likes WHERE key = ?1)${on ? ', liked_at = ?2' : ''} WHERE key = ?1`,
          )
          .bind(...(on ? [key, now()] : [key])),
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

// What moderation says about each video in rows ([{ key, url, title }]): 'blocked' (by hand or by the list), 'reported'
// (by enough people) or '' (fine). A decision by hand wins, both ways: 'ok' keeps a video people report by mistake.
async function judge(env, rows) {
  const [decisions, reports] = await env.DB.batch([
    env.DB.prepare('SELECT key, status FROM decisions'),
    env.DB.prepare(REPORT_COUNTS),
  ]);
  const decided = new Map(decisions.results.map(d => [d.key, d.status])),
    networks = new Map(reports.results.map(r => [r.key, r.networks]));
  return rows.map(v => {
    if (decided.has(v.key)) return decided.get(v.key) === 'blocked' ? 'blocked' : '';
    if (!canBeShared(v)) return 'blocked'; // adult, or from a site that isn't checked
    return (networks.get(v.key) || 0) >= REPORTS_TO_HIDE ? 'reported' : '';
  });
}

// One report on a video in the lists: one per install, and one a day per network, so many installs in one place count as one.
// Answers ok either way.
async function report(req, env) {
  const b = await req.json().catch(() => null);
  const key = b && text(b.key, 200);
  if (!key || !isInstall(b.install)) return json({ error: 'bad request' }, 400);
  try {
    const mark = await marksOf(req, env),
      network = await mark('report:' + key);
    if (await overLimit(env, await mark('report'), PER_DAY.report)) return tooMany();
    await env.DB.prepare(
      `INSERT OR IGNORE INTO reports (key, install, day, network) SELECT key, ?2, ?3, ?4 FROM videos
        WHERE key = ?1 AND count > 0 AND NOT EXISTS (SELECT 1 FROM reports WHERE key = ?1 AND network = ?4)`,
    )
      .bind(key, b.install, today(), network)
      .run();
    return json({ ok: true }, 200, false);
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
    const mark = await marksOf(req, env);
    if (await overLimit(env, await mark('note'), PER_DAY.note)) return tooMany();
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
  // How moderation stands: only numbers, because the daily report is public. Which videos: scripts/counter.js list.
  const liked = await all('SELECT key, url, title FROM videos WHERE count > 0'),
    verdicts = await judge(env, liked);
  const newReports = (await one('SELECT COUNT(*) AS n FROM reports WHERE day = ?', day)).n;
  const { waiting } = await one(
    'SELECT COUNT(*) AS waiting FROM videos WHERE count > 0 AND key IN (SELECT key FROM reports) AND key NOT IN (SELECT key FROM decisions)',
  );
  // What a day usually brings (the week before it), so the report can say when likes or reports jump.
  const usual = await one(
    `SELECT (SELECT COALESCE(SUM(likes), 0) FROM like_days WHERE day >= date(?1, '-7 days') AND day < ?1) / 7.0 AS likes,
      (SELECT COUNT(*) FROM reports WHERE day >= date(?1, '-7 days') AND day < ?1) / 7.0 AS reports`,
    day,
  );
  const rowsWritten = (likeDay.likes + likeDay.unlikes) * ROWS_PER_LIKE + notes.length * ROWS_PER_NOTE;
  return json(
    {
      day,
      likes: likeDay.likes,
      unlikes: likeDay.unlikes,
      totalLikes: (await one('SELECT COALESCE(SUM(count), 0) AS n FROM videos')).n,
      videosLiked: (await one('SELECT COUNT(*) AS n FROM videos WHERE count > 0')).n,
      moderation: {
        newReports,
        waiting, // reported, and the owner hasn't decided yet
        blocked: verdicts.filter(v => v === 'blocked').length,
        reported: verdicts.filter(v => v === 'reported').length,
      },
      usual,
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

// A list: videos, or only sites (sites), without what moderation keeps off. adult = 0: leaves out ones tagged by older apps.
async function list(env, order, sites) {
  try {
    const { results } = await env.DB.prepare(
      `SELECT key, url, title, count FROM videos WHERE count > 0 AND adult = 0 AND site = ${sites ? 1 : 0}${order === 'recent' ? ' AND liked_at IS NOT NULL ORDER BY liked_at DESC' : ' ORDER BY count DESC'} LIMIT ?`,
    )
      .bind(TOP_SIZE * 4) // more than needed: some may be kept off
      .all();
    const verdicts = await judge(env, results);
    return json(results.filter((v, i) => !verdicts[i]).slice(0, TOP_SIZE));
  } catch {
    return busy();
  }
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url),
      p = url.pathname;
    if (req.method === 'POST' && p === '/like') return like(req, env);
    if (req.method === 'POST' && p === '/report') return report(req, env);
    if (req.method === 'POST' && p === '/usage') return usage(req, env);
    const sites = url.searchParams.get('sites') === '1';
    if (req.method === 'GET' && p === '/top') return list(env, 'top', sites);
    if (req.method === 'GET' && p === '/recent') return list(env, 'recent', sites);
    if (req.method === 'GET' && p === '/stats') return stats(req, env, url);
    return json({ error: 'not found' }, 404);
  },
  // Every hour (wrangler.toml).
  scheduled: (event, env) => forgetOldDays(env),
};
