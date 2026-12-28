// "Update available": the app asks GitHub Releases whether there is a newer version for this
// channel (docs/RELEASING.md). The normal app looks at normal releases; the Beta also at newer Betas.
// It asks when the app starts (app/browser.js) and when the home page opens. App home shows the notice,
// and so does the extension's card (it reads the last answer through /ping: known()).
// It only shows a notice: nothing is downloaded or installed until you press Update (app/self-update.js).
// At most one check every 12 hours, and it can be turned off on the home page. Copies run from source (dev) and GitHub Checks builds (integ) don't check: use git there.
const fs = require('fs');
const path = require('path');
const { CHANNEL, CHANNEL_LABEL, DATA, ROOT } = require('./paths');
const { CHANNELS } = require('./channel');
const { log } = require('./log');

const FILE = path.join(DATA, 'update-check.json'); // last answer, when it was asked, skipped version, on/off
const EVERY = 12 * 3600 * 1000;
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const REPO = String(pkg.homepage || '').replace(/\/$/, ''); // https://github.com/<owner>/<repo>
const API = REPO.replace('https://github.com/', 'https://api.github.com/repos/') + '/releases?per_page=30';

// Versions: 1.2.0, 1.2.0-beta.3 (a Beta comes before its release). null if it isn't one.
function parse(v) {
  const m = /^v?(\d+)\.(\d+)\.(\d+)(?:-(beta)\.(\d+))?$/.exec(String(v || '').trim());
  return m ? { nums: [+m[1], +m[2], +m[3]], stage: m[4] || 'production', n: +(m[5] || 0) } : null;
}
function newer(a, b) {
  // is version a newer than b?
  const x = parse(a),
    y = parse(b);
  if (!x || !y) return false;
  for (let i = 0; i < 3; i++) if (x.nums[i] !== y.nums[i]) return x.nums[i] > y.nums[i];
  const order = ['beta', 'production']; // 1.2.0 is newer than 1.2.0-beta.5
  return x.stage === y.stage ? x.n > y.n : order.indexOf(x.stage) > order.indexOf(y.stage);
}

// From GitHub's list of releases: the newest one this channel should offer, or null.
// The normal app: published normal releases only. The Beta: Betas and normal releases.
const OFFERS = { production: ['production'], beta: ['beta', 'production'] };
function pick(releases, channelId, current) {
  let best = null;
  for (const r of releases || []) {
    if (!r || r.draft || !parse(r.tag_name)) continue;
    if (!(OFFERS[channelId] || OFFERS.production).includes(parse(r.tag_name).stage)) continue;
    if (!newer(r.tag_name, current)) continue;
    if (!best || newer(r.tag_name, best.tag_name)) best = r;
  }
  if (!best) return null;
  const version = best.tag_name.replace(/^v/, '');
  return {
    version,
    url: best.html_url,
    beta: parse(version).stage === 'beta',
    published: best.published_at || '',
    file: appFile(best, version, channelId),
  };
}
// The release's ZIP for this channel, for the Update button: { url, size, sha256 }. null: only the release page is
// offered (a Beta hearing of the normal app, which is another app, or a file GitHub gives no fingerprint for).
function appFile(release, version, channelId) {
  const name = `${(CHANNELS[channelId] || CHANNELS.production).name.replace(' ', '-')}-${version}-windows.zip`;
  const a = (release.assets || []).find(x => x.name === name);
  const sha256 = /^sha256:([0-9a-f]{64})$/.exec(a?.digest || '')?.[1];
  if (!sha256 || !(a.size > 0) || !String(a.browser_download_url).startsWith(REPO + '/releases/download/')) return null;
  return { url: a.browser_download_url, size: a.size, sha256 };
}

const load = () => {
  try {
    return JSON.parse(fs.readFileSync(FILE, 'utf8'));
  } catch {
    return {};
  }
};
const save = s => {
  try {
    fs.mkdirSync(DATA, { recursive: true });
    fs.writeFileSync(FILE, JSON.stringify(s, null, 2));
  } catch {}
};

// What the home page shows. Asks GitHub only when the last answer is older than 12 hours.
// getReleases: for tests; normally GitHub's public API (no account, no token; GitHub sees a request
// from this PC's internet address, like visiting the page).
async function status({ now = Date.now(), getReleases = fetchReleases } = {}) {
  const s = load();
  const base = {
    current: pkg.version,
    channel: CHANNEL_LABEL,
    enabled: s.enabled !== false,
    problem: s.problem || '',
  };
  if (CHANNEL_LABEL === 'dev' || CHANNEL_LABEL === 'integ') return { ...base, checks: false };
  if (!base.enabled) return { ...base, checks: true };
  if (!s.checkedAt || now - s.checkedAt > EVERY || s.forVersion !== pkg.version) {
    try {
      s.latest = pick(await getReleases(), CHANNEL.id, pkg.version);
      s.checkedAt = now;
      s.forVersion = pkg.version;
      save(s);
      log('update check:', s.latest ? 'version ' + s.latest.version + ' available' : 'up to date');
    } catch (e) {
      log('update check failed:', e.message);
    }
  }
  return { ...base, checks: true, latest: offered(s) };
}
// The newer version to offer from a saved answer, or null (not newer than this copy, or skipped).
const offered = s =>
  s.latest && newer(s.latest.version, pkg.version) && s.latest.version !== s.skipped ? s.latest : null;
// The last answer, without asking GitHub: what the extension's card shows (/ping, app/instance.js).
const known = () => {
  const s = load();
  return s.enabled === false ? null : offered(s);
};

async function fetchReleases() {
  const res = await fetch(API, {
    headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'framecast-update-check' },
    signal: AbortSignal.timeout(6000),
  });
  if (!res.ok) throw new Error('GitHub answered ' + res.status);
  return res.json();
}

const skip = version => {
  const s = load();
  s.skipped = String(version || '');
  save(s);
};
const setEnabled = on => {
  const s = load();
  s.enabled = !!on;
  save(s);
};
// Why the last update didn't go in ('' when it did): the home page says so (app/self-update.js finish).
const setProblem = why => {
  const s = load();
  s.problem = String(why || '');
  save(s);
};

module.exports = { status, known, skip, setEnabled, setProblem, pick, newer, parse, FILE, API };
