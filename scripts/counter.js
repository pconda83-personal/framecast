// The owner's tool for the like counter (cloud/likes), from this PC. It uses your Cloudflare sign-in, and opens Cloudflare's
// page to sign in when there is none:
//   node scripts/counter.js list             the videos people reported and blocked ones; those waiting for you come first
//   node scripts/counter.js block <link>     keep this video off every list
//   node scripts/counter.js allow <link>     list it (again), whatever the reports or the blocked list say, for good
//   node scripts/counter.js undo <link>      forget what you decided about it
//   node scripts/counter.js check            does the live database have every table and column the counter needs?
//   node scripts/counter.js deploy           add new tables, check, and only then put the counter online
//   node scripts/counter.js new-key          a new key for the private daily report, given to the counter and to GitHub, never shown
// Needs wrangler once, in cloud/likes: npm install --no-save --prefix . wrangler
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { spawnSync } = require('child_process');
const { videoKey } = require('../app/video-key');
const { isBlocked } = require('../app/blocked');

const DIR = path.join(__dirname, '..', 'cloud', 'likes');
// The private repository whose daily job reads the counter's numbers (its .github/workflows/daily-report.yml).
const REPORTS_REPO = 'pconda83-personal/framecast-go-private';
const quote = s => `'${String(s).replace(/'/g, "''")}'`;

// Runs a program and gives back what it printed. A secret goes in as `input`, so it is never part of a command line.
function run(program, args, input) {
  const r = spawnSync(program, args, { cwd: DIR, encoding: 'utf8', windowsHide: true, input });
  if (r.status !== 0) throw new Error((r.stderr || r.stdout || `${program} did not start`).slice(-1500));
  return r.stdout;
}
const WRANGLER = path.join(DIR, 'node_modules', 'wrangler', 'bin', 'wrangler.js');
const wrangler = (...args) => run(process.execPath, [WRANGLER, ...args]);

// Signs in to Cloudflare first when nobody is: its page opens, you press Allow. One program's sign-in can be invisible to
// another: one made inside the Claude app isn't seen by your own PowerShell (26 December 2026).
const openLogin = () => spawnSync(process.execPath, [WRANGLER, 'login'], { cwd: DIR, stdio: 'inherit' });
function signIn(start = run, login = openLogin) {
  const signedIn = () => {
    try {
      return JSON.parse(start(process.execPath, [WRANGLER, 'whoami', '--json'])).loggedIn;
    } catch {
      return false; // wrangler fails when nobody is signed in
    }
  };
  if (signedIn()) return;
  console.log(
    'Sign in to Cloudflare: press Allow on the page that opens in your browser. Then this carries on by itself.',
  );
  login();
  if (!signedIn()) throw new Error('Not signed in to Cloudflare, so nothing was changed. Run this again to retry.');
}

const query = sql =>
  JSON.parse(wrangler('d1', 'execute', 'framecast', '--remote', '--json', '--command', sql))[0].results;

// The tables and columns in a schema: { videos: ['key', 'url', ...] }. For both schema.sql and what a live database answers.
function columns(sql) {
  const tables = {};
  const text = sql.replace(/--.*$/gm, '');
  for (const [, name, body] of text.matchAll(/CREATE TABLE (?:IF NOT EXISTS )?(\w+)\s*\(([^]*?)\)\s*(?:;|$)/g))
    tables[name] = body
      .replace(/\([^)]*\)/g, '')
      .split(',')
      .map(c => c.trim().split(/\s+/)[0])
      .filter(c => c && c !== 'PRIMARY');
  return tables;
}
// What the live database lacks: ['usage_days.problems']. Without it the counter answers errors (the daily report did, December 2026).
function missing(wanted, live) {
  return Object.entries(wanted).flatMap(([table, cols]) =>
    live[table] ? cols.filter(c => !live[table].includes(c)).map(c => table + '.' + c) : [table],
  );
}
function check() {
  const live = query("SELECT sql FROM sqlite_master WHERE type = 'table' AND name NOT LIKE '_cf%'");
  const wanted = columns(fs.readFileSync(path.join(DIR, 'schema.sql'), 'utf8'));
  return missing(wanted, columns(live.map(t => t.sql + ';').join('\n')));
}

function decide(link, status, day = new Date().toISOString().slice(0, 10)) {
  if (!/^https?:\/\//.test(link || '')) throw new Error('Give the link of the video, starting with https://');
  const key = quote(videoKey(link));
  return status
    ? `INSERT OR REPLACE INTO decisions (key, status, day) VALUES (${key}, ${quote(status)}, ${quote(day)})`
    : `DELETE FROM decisions WHERE key = ${key}`;
}

// The counter and the job that reads it must hold the same key. If one of the two fails, run it again: both get a newer key.
function newKey(start = run) {
  const key = crypto.randomBytes(32).toString('hex');
  start('gh', ['secret', 'set', 'STATS_KEY', '--repo', REPORTS_REPO], key);
  start(process.execPath, [WRANGLER, 'secret', 'put', 'STATS_KEY'], key);
  start('gh', ['workflow', 'run', 'daily-report.yml', '--repo', REPORTS_REPO]);
}

// What the owner sees of each liked video that was reported or blocked, the ones waiting for a decision first.
const DECIDED = { blocked: 'you blocked it', ok: 'you allowed it' };
function review(videos, reportsToHide) {
  const state = v => {
    if (v.status) return DECIDED[v.status];
    if (isBlocked(v)) return 'blocked by the list';
    if (v.networks >= reportsToHide) return 'HIDDEN by reports: allow or block it';
    return v.reports ? 'reported, still listed: allow or block it' : '';
  };
  const waits = v => v.state.endsWith('allow or block it');
  return videos
    .map(v => ({ ...v, state: state(v) }))
    .filter(v => v.state)
    .sort((a, b) => waits(b) - waits(a) || b.reports - a.reports)
    .map(v => `${v.reports} reports  ${v.state}  ${v.title}\n    ${v.url}`);
}

const COMMANDS = ['list', 'block', 'allow', 'undo', 'check', 'deploy', 'new-key'];
async function main([what, link]) {
  if (COMMANDS.includes(what)) signIn();
  if (what === 'list') {
    const { REPORTS_TO_HIDE, REPORT_COUNTS } = await import('../cloud/likes/reports.mjs');
    const videos = query(
      `SELECT v.title, v.url, d.status, COALESCE(r.reports, 0) AS reports, COALESCE(r.networks, 0) AS networks FROM videos v
        LEFT JOIN decisions d ON d.key = v.key LEFT JOIN (${REPORT_COUNTS}) r ON r.key = v.key WHERE v.count > 0`,
    );
    const shown = review(videos, REPORTS_TO_HIDE);
    return console.log(shown.join('\n') || `Nothing reported or blocked, of ${videos.length} liked videos.`);
  }
  if (what === 'block' || what === 'allow' || what === 'undo') {
    query(decide(link, { block: 'blocked', allow: 'ok', undo: null }[what]));
    return console.log('Done. The apps read the lists again within the hour.');
  }
  if (what === 'check' || what === 'deploy') {
    if (what === 'deploy') wrangler('d1', 'execute', 'framecast', '--remote', '--yes', '--file', 'schema.sql');
    const lacks = check();
    if (lacks.length) {
      console.log(
        'The live database lacks: ' + lacks.join(', ') + '. Add it first (the migrate-*.sql files in cloud/likes).',
      );
      return (process.exitCode = 1);
    }
    console.log('The live database has everything the counter needs.');
    if (what === 'deploy') console.log(wrangler('deploy'));
    return;
  }
  if (what === 'new-key') {
    newKey();
    return console.log('Done. The first private daily report arrives in about a minute.');
  }
  console.log('Use: list, block, allow, undo, check, deploy or new-key (see the top of this file)');
  process.exitCode = 1;
}
if (require.main === module)
  main(process.argv.slice(2)).catch(e => {
    console.error(e.message);
    process.exitCode = 1;
  });
module.exports = { columns, missing, decide, review, newKey, signIn };
