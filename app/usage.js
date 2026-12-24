// "Help improve Framecast" (App home > Settings, on unless turned off): once a day, an anonymous note to
// the counter (cloud/likes, POST /usage) with this install's random ID, the app version, Normal or Beta,
// how many videos were started in VR in which formats, and which problems came up (by kind: which fix
// was pressed, and whether VR started soon after). Never what was watched (PRIVACY.md, Usage counts).
// The counts wait on this PC (usage.json) until a note gets through.
const fs = require('fs');
const path = require('path');
const library = require('./library');
const { CHANNEL, DATA } = require('./paths');
const { log } = require('./log');

const URL_ = 'https://framecast-likes.pconda83.workers.dev/usage';
const FILE = path.join(DATA, 'usage.json');
const VERSION = require('../package.json').version;
const load = () => {
  try {
    return JSON.parse(fs.readFileSync(FILE, 'utf8'));
  } catch {
    return { casts: 0, formats: {}, problems: {} };
  }
};
const save = u => {
  try {
    fs.mkdirSync(DATA, { recursive: true });
    fs.writeFileSync(FILE, JSON.stringify(u));
  } catch {}
};
const day = () => new Date().toISOString().slice(0, 10); // UTC, like the counter

// The problems counted, by kind: the panel's cards (page/steps.js), then Cast in VR's errors. Only these names.
const PROBLEMS = [
  'broken',
  'novideo',
  'signin',
  'age',
  'robot',
  'drm',
  'blocked',
  'lostlink',
  'lostlinkapp',
  'steamvroff',
  'steamvrmissing',
  'noheadset',
  'stalelink',
  'sitevr',
  'other',
];
// The fixes pressed (page/steps.js), and what the app did by itself (framecast: reopened in the Framecast
// Browser; restart: restarted a browser). solved: VR started within 10 minutes of the problem.
const FIXES = [
  'reload',
  'chrome',
  'mine',
  'plain',
  'pick',
  'here',
  'back',
  'report',
  'bigscreen',
  'framecast',
  'restart',
];
const SOLVED_MS = 10 * 60000;
const add = (u, k) => {
  u.problems = { ...u.problems, [k]: ((u.problems || {})[k] || 0) + 1 };
};

// A problem showed (kind), or a fix for it was pressed (kind and fix). As 'drm', 'drm.bigscreen'.
function problem(kind, fix, now = Date.now()) {
  if (!library.settings().usage || !PROBLEMS.includes(kind) || (fix && !FIXES.includes(fix))) return;
  const u = load();
  add(u, fix ? kind + '.' + fix : kind);
  if (!fix) u.lastProblem = { kind, at: now }; // kept on this PC only, to count it solved
  save(u);
}

// A video started in VR, in this format (an id from page/look.js, like '180sbs').
function counted(format, now = Date.now()) {
  if (!library.settings().usage) return;
  const u = load();
  u.casts = (u.casts || 0) + 1;
  if (u.lastProblem && now - u.lastProblem.at < SOLVED_MS) add(u, u.lastProblem.kind + '.solved');
  delete u.lastProblem;
  const f = String(format || '').slice(0, 20);
  if (f) u.formats = { ...u.formats, [f]: ((u.formats || {})[f] || 0) + 1 };
  save(u);
}

// Sends today's note if it hasn't gone yet; on success the counts start again from zero.
async function sendDaily({ now = day(), post = fetch } = {}) {
  if (!library.settings().usage) return 'off';
  const u = load();
  if (u.sent === now) return 'already sent';
  try {
    const r = await post(URL_, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(5000),
      body: JSON.stringify({
        install: library.installId(),
        version: VERSION,
        channel: CHANNEL.id,
        casts: u.casts || 0,
        formats: u.formats || {},
        problems: u.problems || {},
      }),
    });
    if (!r.ok && r.status !== 400) throw new Error('counter answered ' + r.status);
    save({ casts: 0, formats: {}, problems: {}, sent: now, lastProblem: u.lastProblem });
    log('usage counts sent (' + (u.casts || 0) + ' videos in VR)');
    return 'sent';
  } catch (e) {
    log('usage counts not sent (' + e.message + '): will try again later');
    return 'later';
  }
}

// When the app starts, then every hour while it runs (the day may change).
function start() {
  sendDaily().catch(() => {});
  setInterval(() => sendDaily().catch(() => {}), 3600 * 1000).unref();
}

module.exports = { counted, problem, sendDaily, start, FILE, PROBLEMS, FIXES };
