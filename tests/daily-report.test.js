// The daily report (scripts/daily-report.js): readable numbers, and the alert near 300 likes a day.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { report, alert, LIKES_ALERT } = require('../scripts/daily-report');
const { newKey, signIn } = require('../scripts/counter');

const day = (over = {}) => ({
  day: '2026-12-04',
  likes: 12,
  unlikes: 1,
  totalLikes: 40,
  videosLiked: 9,
  activeInstalls: 5,
  newInstalls: 2,
  casts: 17,
  formats: { flat: 3, '180sbs': 14 },
  versions: { '1.1.0': 5 },
  channels: { beta: 5 },
  top: [{ title: 'Alps [8K]', url: 'https://youtu.be/x', count: 4 }], // an older counter still sends these
  moderation: { newReports: 2, waiting: 3, blocked: 1, reported: 0 },
  week: [
    { day: '2026-12-03', likes: 8, installs: 4 },
    { day: '2026-12-04', likes: 12, installs: 5 },
  ],
  freePlan: { rowsWritten: 104, limit: 100000, percent: 0 },
  ...over,
});

test('MODERATION: the daily report never names a video or a site, only numbers', () => {
  assert.doesNotMatch(report(day()), /Alps|youtu|https?:|Most liked/);
  assert.match(
    report(day()),
    /\| Moderation \| 2 new reports · 3 waiting for your decision · hidden: 1 blocked, 0 by reports \|/,
  );
});

test('the report shows likes, installs and formats', () => {
  const r = report(day());
  assert.match(r, /\| Likes \| 12 \(un-likes 1\) \|/);
  assert.match(r, /\| Active installs \| 5 \(new 2\) \|/);
  assert.match(r, /180sbs 14 · flat 3/, 'biggest first');
  assert.match(r, /12-03 8\/4 · 12-04 12\/5/);
});

test('the alert: from 240 likes a day (80% of 300), or 80% of the free writes; none on a normal day', () => {
  assert.equal(LIKES_ALERT, 240);
  assert.equal(alert(day()), null);
  assert.match(alert(day({ likes: 240 })), /240 likes.*close to 300/);
  assert.match(alert(day({ freePlan: { rowsWritten: 85000, limit: 100000, percent: 85 } })), /85%/);
});

test('FAKES: the alert when likes or reports jump far above a usual day', () => {
  const usual = { likes: 6, reports: 0.3 };
  assert.equal(alert(day({ usual })), null, 'an ordinary day');
  assert.equal(alert(day({ likes: 30, usual })), null, '5 times as many, not more');
  const likes = alert(day({ likes: 31, usual }));
  assert.match(likes, /\*\*31 likes\*\*.*a usual day has 6/);
  assert.doesNotMatch(likes, /Paid plan/, 'nothing to do with the limit');
  assert.match(alert(day({ moderation: { newReports: 5, blocked: 0, reported: 1 }, usual })), /\*\*5 reports\*\*/);
});

test('problems: most common first, with how often VR then started and the fixes pressed', () => {
  const r = report(day({ problems: { robot: 2, drm: 5, 'drm.solved': 1, 'drm.bigscreen': 3 } }));
  assert.match(r, /\| Problems \| drm 5: solved 1 \(20%\) · bigscreen 3<br>robot 2: solved 0 \(0%\) \|/);
  assert.match(report(day()), /\| Problems \| none \|/, 'older counters send none');
});

test('PRIVATE: no job in this public repository posts how much Framecast is used', () => {
  const folder = path.join(__dirname, '..', '.github', 'workflows');
  for (const file of fs.readdirSync(folder))
    assert.doesNotMatch(fs.readFileSync(path.join(folder, file), 'utf8'), /STATS_KEY|daily-report\.js/, file);
});

test('PRIVATE: a new key for the daily report goes to the counter and the private repository, never on a command line', () => {
  const started = [];
  newKey((program, args, input) => started.push({ line: args.join(' '), input }));
  const [github, counter, firstReport] = started;
  assert.match(github.input, /^[0-9a-f]{64}$/);
  assert.equal(counter.input, github.input, 'both hold the same key');
  assert.match(github.line, /secret set STATS_KEY --repo \S+\/framecast-go-private$/);
  assert.match(counter.line, /secret put STATS_KEY$/);
  assert.match(firstReport.line, /workflow run daily-report\.yml --repo \S+\/framecast-go-private$/);
  for (const { line } of started) assert.ok(!line.includes(github.input));
});

test('COUNTER: signs in to Cloudflare first when nobody is, and changes nothing without it', () => {
  let signedIn = false,
    logins = 0;
  const wrangler = () => {
    if (!signedIn) throw new Error('{"loggedIn":false}');
    return '{"loggedIn":true}';
  };
  assert.throws(() => signIn(wrangler, () => logins++), /nothing was changed/, 'the page was closed');
  signIn(wrangler, () => {
    logins++;
    signedIn = true;
  });
  assert.equal(logins, 2);
  signIn(wrangler, () => logins++);
  assert.equal(logins, 2, 'signed in already: no page opens');
});
