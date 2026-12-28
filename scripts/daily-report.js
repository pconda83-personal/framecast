// The daily report: turns the counter's numbers (cloud/likes, GET /stats) into a short Markdown report,
// and says whether to raise the limit alert. Numbers only: it never names a video or a site.
// The private repository framecast-go-private runs it every morning and keeps the report there: how much Framecast is used isn't public.
//   node scripts/daily-report.js stats.json   ->  writes report.md, and alert.md when an alert is due
const fs = require('fs');

// Alert when likes reach this many a day (80% of the 300 a day at which to think about Cloudflare's
// $5 plan), or when a day used this share of D1's free daily writes.
const LIKES_ALERT = 240;
const WRITES_ALERT = 80; // percent
// Alert when a day brings this many likes or reports and over 5 times what a usual day of the week before did: perhaps faked.
const JUMP = { likes: 30, reports: 5 };
const jumped = (what, n, usual) => n >= JUMP[what] && n > 5 * usual;

const row = (k, v) => `| ${k} | ${v} |`;
const list = obj =>
  Object.entries(obj || {})
    .sort((a, b) => b[1] - a[1])
    .map(([k, n]) => `${k} ${n}`)
    .join(' · ') || 'none';

// Problems (app/usage.js), most common first: how often each showed, how often VR then started, and
// the fixes pressed. As "drm 5: solved 1 (20%) · bigscreen 3".
function problemList(p) {
  const kinds = Object.keys(p || {})
    .filter(k => !k.includes('.'))
    .sort((a, b) => p[b] - p[a]);
  return (
    kinds
      .map(k => {
        const solved = p[k + '.solved'] || 0;
        const fixes = Object.entries(p)
          .filter(([f]) => f.startsWith(k + '.') && f !== k + '.solved')
          .map(([f, n]) => `${f.slice(k.length + 1)} ${n}`);
        return (
          `${k} ${p[k]}: solved ${solved} (${Math.round((solved / p[k]) * 100)}%)` +
          (fixes.length ? ' · ' + fixes.join(' · ') : '')
        );
      })
      .join('<br>') || 'none'
  );
}

function report(s) {
  const lines = [
    `## ${s.day}`,
    '',
    '| | |',
    '|---|---|',
    row('Likes', `${s.likes} (un-likes ${s.unlikes})`),
    row('Total likes', `${s.totalLikes} on ${s.videosLiked} videos`),
    row('Active installs', `${s.activeInstalls} (new ${s.newInstalls})`),
    row('Videos started in VR', s.casts),
    row('Formats', list(s.formats)),
    row('Problems', problemList(s.problems)),
    ...(s.moderation
      ? [
          row(
            'Moderation',
            `${s.moderation.newReports} new reports · ${s.moderation.waiting ?? '?'} waiting for your decision · hidden: ${s.moderation.blocked} blocked, ${s.moderation.reported} by reports`,
          ),
        ]
      : []),
    row('Versions', list(s.versions)),
    row('Normal / Beta', list(s.channels)),
    row(
      'Free plan used',
      `${s.freePlan.percent}% of D1's daily writes (about ${s.freePlan.rowsWritten} of ${s.freePlan.limit})`,
    ),
  ];
  if (s.week && s.week.length > 1)
    lines.push(
      '',
      '**Last 7 days** (likes / active installs): ' +
        s.week.map(w => `${w.day.slice(5)} ${w.likes}/${w.installs}`).join(' · '),
    );
  return lines.join('\n');
}

// The plan's limit: when to think about paying for more.
function limitAlert(s) {
  const why = [];
  if (s.likes >= LIKES_ALERT) why.push(`**${s.likes} likes** on ${s.day}: close to 300 a day.`);
  if (s.freePlan.percent >= WRITES_ALERT)
    why.push(`The counter used **${s.freePlan.percent}%** of D1's free daily writes on ${s.day}.`);
  if (!why.length) return [];
  return [
    ...why,
    '',
    "Time to look at Cloudflare's Workers Paid plan ($5 a month): Cloudflare dashboard → Workers & Pages → Plans. " +
      'Until then nothing is lost: when the free limit is reached, the app keeps likes and sends them the next day.',
  ];
}

// Likes or reports that jump (docs/MODERATION.md, Against fakes).
function jumpAlert(s) {
  if (!s.usual) return []; // an older counter
  const today = { likes: s.likes, reports: s.moderation.newReports };
  const why = Object.keys(JUMP)
    .filter(what => jumped(what, today[what], s.usual[what]))
    .map(what => `**${today[what]} ${what}** on ${s.day}; a usual day has ${Math.round(s.usual[what])}.`);
  if (!why.length) return [];
  return [
    ...why,
    '',
    'Perhaps good news, perhaps fakes. Look at Most liked, and at `node scripts/counter.js list` (docs/MODERATION.md).',
  ];
}

function alert(s) {
  const parts = [limitAlert(s), jumpAlert(s)].filter(lines => lines.length);
  return parts.length ? parts.map(lines => lines.join('\n')).join('\n\n') : null;
}

if (require.main === module) {
  const s = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
  fs.writeFileSync('report.md', report(s));
  const a = alert(s);
  if (a) fs.writeFileSync('alert.md', a);
  console.log(report(s) + (a ? '\n\nALERT:\n' + a : ''));
}

module.exports = { report, alert, problemList, LIKES_ALERT };
