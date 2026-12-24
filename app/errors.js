// Error reports (docs/ERROR-TRIAGE.md). Every failure is kept on this PC as one line of
// %LOCALAPPDATA%\Framecast\errors.jsonl, private details removed. Nothing is sent anywhere:
// the home page offers "Report it", which opens a pre-filled GitHub issue in your own Chrome
// showing exactly what would be sent, and you choose whether to press Submit.
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { CHANNEL_LABEL, DATA, ROOT } = require('./paths');
const { siteOnly } = require('./log');

const FILE = path.join(DATA, 'errors.jsonl');        // one error per line, newest last
const STATE = path.join(DATA, 'errors-state.json');  // which kinds you already reported or dismissed
const MAX = 200;                                     // keep the newest 200
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const REPO = String(pkg.homepage || '').replace(/\/$/, '');   // https://github.com/<owner>/<repo>
const context = { app: pkg.version, channel: CHANNEL_LABEL, node: process.version, chrome: '', windows: os.release() };

// What the app knows later (Chrome's version, once it has started).
const setContext = more => Object.assign(context, more);

// Private details out: web addresses become site names (log.js); your Windows user folder and
// name become <user>, also inside file:/// addresses; long texts are cut.
function scrub(text, max = 4000) {
  let s = siteOnly(String(text || ''));
  const home = os.homedir();
  let user = ''; try { user = os.userInfo().username; } catch {}
  const variants = new Set([home, home.replace(/\\/g, '/'), encodeURI(home.replace(/\\/g, '/'))]);
  for (const v of variants) if (v) s = s.replace(new RegExp(reEscape(v), 'gi'), '<user-folder>');
  if (user && user.length > 2) for (const u of new Set([user, encodeURIComponent(user)])) s = s.replace(new RegExp(reEscape(u), 'gi'), '<user>');
  return s.length > max ? s.slice(0, max) + '…' : s;
}
const reEscape = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Repeats of the same problem get the same fingerprint: where + the message without its numbers +
// the first line of code it came from (file name and line, not the folder).
function fingerprint(where, message, stack) {
  const frame = (String(stack || '').split('\n').find(l => /^\s*at /.test(l)) || '').replace(/^.*[\\/]/, '').replace(/\)$/, '');
  const msg = String(message || '').replace(/\d+/g, '#');
  return crypto.createHash('sha256').update(`${where}|${msg}|${frame}`).digest('hex').slice(0, 10);
}

// Keep one failure. where: which part (launcher, setup, page, VR session, native helper…).
function record(where, err) {
  try {
    if (require('./library').settings().errorlog === false) return null;   // Settings → Error log is off
    const e = err instanceof Error ? err : { message: (err && err.message) || String(err), stack: err && err.stack, name: err && err.name };
    const entry = {
      time: new Date().toISOString(), where: scrub(where, 80), name: scrub(e.name || 'Error', 80),
      message: scrub(e.message, 500), stack: scrub(e.stack, 3000), ...context,
    };
    entry.fp = fingerprint(entry.where, entry.message, entry.stack);
    fs.mkdirSync(DATA, { recursive: true });
    fs.appendFileSync(FILE, JSON.stringify(entry) + '\n');
    const lines = fs.readFileSync(FILE, 'utf8').split('\n').filter(Boolean);
    if (lines.length > MAX) fs.writeFileSync(FILE, lines.slice(-MAX).join('\n') + '\n');
    return entry;
  } catch { return null; }   // never let error reporting cause an error
}

function all() {
  try { return fs.readFileSync(FILE, 'utf8').split('\n').filter(Boolean).map(l => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean); }
  catch { return []; }
}
const handled = () => { try { return new Set(JSON.parse(fs.readFileSync(STATE, 'utf8')).handled || []); } catch { return new Set(); } };

// The errors grouped by kind, newest first.
function groups() {
  const by = new Map();
  for (const e of all()) {
    const g = by.get(e.fp) || { fp: e.fp, where: e.where, name: e.name, message: e.message, count: 0, first: e.time, versions: new Set(), channels: new Set() };
    g.count++; g.last = e.time; g.latest = e;
    g.versions.add(e.app); g.channels.add(e.channel);
    by.set(e.fp, g);
  }
  const done = handled();
  return [...by.values()].map(g => ({ ...g, versions: [...g.versions], channels: [...g.channels], handled: done.has(g.fp) }))
    .sort((a, b) => (a.last < b.last ? 1 : -1));
}
// The ones you haven't reported or dismissed yet (the home page's notice).
const pending = () => groups().filter(g => !g.handled);

function markHandled(fp) {
  const done = handled(); done.add(fp);
  try { fs.mkdirSync(DATA, { recursive: true }); fs.writeFileSync(STATE, JSON.stringify({ handled: [...done].slice(-500) })); } catch {}
}

// The sites you keep private (and well-known adult ones) are never named in a report. Done when the report is
// made, so a site you made private after the error counts too.
function hidePrivate(text) {
  const hosts = [...require('./library').adult().sites.map(s => s.host), ...require('./adult-hosts.json').hosts];
  return hosts.reduce((t, h) => t.replace(new RegExp('(?:[\\w-]+\\.)*' + reEscape(h) + '\\b', 'gi'), '<private site>'), String(text));
}

// The report, as it appears in the GitHub issue (people see all of it before they submit).
function reportText(g) {
  const e = g.latest;
  return hidePrivate([
    `Fingerprint: ${g.fp}`,
    `Where: ${g.where}`,
    `Error: ${g.name}: ${g.message}`,
    `Seen: ${g.count} time(s), first ${g.first}, last ${g.last}`,
    `App: ${g.versions.join(', ')} (${g.channels.join(', ')}), Node ${e.node}, Chrome ${e.chrome || 'unknown'}, Windows ${e.windows}`,
    '',
    'Stack:',
    e.stack || '(none)',
  ].join('\n'));
}

// A new GitHub issue, filled in (GitHub issue forms take their fields from the address).
// Kept under ~7,000 characters: longer addresses can fail, so the stack is cut first.
function issueUrl(g) {
  const base = `${REPO}/issues/new?`;
  const params = text => new URLSearchParams({ template: 'error-report.yml', title: `Error: ${g ? hidePrivate(`${g.where}: ${g.message}`).slice(0, 120) : ''}`, report: text });
  if (!g) return base + new URLSearchParams({ template: 'error-report.yml' });
  let text = reportText(g);
  while (text.length > 200 && (base + params(text)).length > 7000) text = text.slice(0, Math.floor(text.length * 0.8)) + '\n…(cut; use Copy report for all of it)';
  return base + params(text);
}

module.exports = { record, groups, pending, markHandled, reportText, issueUrl, scrub, fingerprint, setContext, FILE, REPO };
