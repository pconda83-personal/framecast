// The daily report (scripts/daily-report.js): readable numbers, and the alert near 300 likes a day.
const test = require('node:test');
const assert = require('node:assert/strict');
const { report, alert, LIKES_ALERT } = require('../scripts/daily-report');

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
  top: [{ title: 'Alps [8K]', url: 'https://youtu.be/x', count: 4 }],
  week: [
    { day: '2026-12-03', likes: 8, installs: 4 },
    { day: '2026-12-04', likes: 12, installs: 5 },
  ],
  freePlan: { rowsWritten: 104, limit: 100000, percent: 0 },
  ...over,
});

test('the report shows likes, installs, formats and Most liked', () => {
  const r = report(day());
  assert.match(r, /\| Likes \| 12 \(un-likes 1\) \|/);
  assert.match(r, /\| Active installs \| 5 \(new 2\) \|/);
  assert.match(r, /180sbs 14 · flat 3/, 'biggest first');
  assert.match(r, /1\. \[Alps 8K\]\(https:\/\/youtu\.be\/x\): 4/);
  assert.match(r, /12-03 8\/4 · 12-04 12\/5/);
});

test('the alert: from 240 likes a day (80% of 300), or 80% of the free writes; none on a normal day', () => {
  assert.equal(LIKES_ALERT, 240);
  assert.equal(alert(day()), null);
  assert.match(alert(day({ likes: 240 })), /240 likes.*close to 300/);
  assert.match(alert(day({ freePlan: { rowsWritten: 85000, limit: 100000, percent: 85 } })), /85%/);
});

test('problems: most common first, with how often VR then started and the fixes pressed', () => {
  const r = report(day({ problems: { robot: 2, drm: 5, 'drm.solved': 1, 'drm.bigscreen': 3 } }));
  assert.match(r, /\| Problems \| drm 5: solved 1 \(20%\) · bigscreen 3<br>robot 2: solved 0 \(0%\) \|/);
  assert.match(report(day()), /\| Problems \| none \|/, 'older counters send none');
});
