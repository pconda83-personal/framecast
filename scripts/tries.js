// What happened each time you pressed the Framecast button: the site, how it went, and why not.
//   node scripts/tries.js "dist/Framecast Beta/launcher.log" [since, e.g. 2026-12-24T06:00]
// Read from the app's own log, on this PC. Nothing is sent anywhere. (Site names only, as in the log.)
const fs = require('fs');

function tries(text, since = '') {
  const all = [],
    byRef = new Map(); // byRef: the latest try on each page
  for (const line of text.split(/\r?\n/)) {
    const time = (/^\[([^\]]+)\]/.exec(line) || [])[1];
    if (!time || time < since) continue;
    const pressed = /from extension: casthere (\S+) #(\w+)/.exec(line);
    if (pressed) {
      const t = { time, site: pressed[1], ref: pressed[2], lines: [] };
      all.push(t);
      byRef.set(t.ref, t);
      continue;
    }
    const ref = (/^\[[^\]]+\] #(\w+)/.exec(line) || [])[1];
    if (!byRef.has(ref)) continue;
    const words = line.slice(line.indexOf('#' + ref) + ref.length + 2).replace('[cast here] ', '');
    // Cast in VR pressed again on the same page, after VR had opened: a try of its own.
    let t = byRef.get(ref);
    if (/^chosen video|^Cast in VR clicked/.test(words) && t.lines.some(l => /^VR session started/.test(l.words))) {
      t = { time, site: t.site, ref, lines: [], again: true };
      all.push(t);
      byRef.set(ref, t);
    }
    t.lines.push({ time, words });
  }
  return all.map(({ time, site, ref, lines }) => {
    const find = re => lines.find(l => re.test(l.words)),
      last = re => lines.filter(l => re.test(l.words)).at(-1);
    const vr = find(/^VR session started/),
      own = find(/starting VR from your press/),
      click = find(/^a click is needed: /);
    const plays = vr && lines.find(l => l.time >= vr.time && /^video playing/.test(l.words));
    const failed = last(/^enter VR failed: |^could not |^the video did not start by itself: /),
      stopped = last(/^site player stopped/),
      steps = last(/^steps shown: /),
      waits = last(/^before your click: /);
    const problem = (vr && stopped) || failed || steps || waits || click;
    let result,
      why = problem ? problem.words : '';
    if (plays) {
      result = own ? 'played, one press' : 'played, after a click';
      why = own ? '' : click ? click.words : why;
    } else if (vr) result = 'VR opened, video did not play';
    else if (find(/^no video found/)) result = 'no video found';
    else if (problem) result = 'VR did not start';
    else result = 'nothing happened after the press';
    return {
      time,
      site,
      ref,
      result,
      why,
      seconds: plays ? Math.round((new Date(plays.time) - new Date(time)) / 1000) : null,
    };
  });
}

if (require.main === module) {
  const list = tries(fs.readFileSync(process.argv[2] || 'launcher.log', 'utf8'), process.argv[3]);
  for (const t of list)
    console.log(
      `${new Date(t.time).toLocaleTimeString()}  ${t.site}  ${t.result}${t.seconds === null ? '' : ` (${t.seconds} s)`}${t.why ? '  | ' + t.why : ''}`,
    );
  const ok = list.filter(t => t.result === 'played, one press').length;
  console.log(
    `\n${list.length} tries: ${ok} with one press, ${list.filter(t => t.result === 'played, after a click').length} after a click, ${list.filter(t => t.seconds === null).length} did not play`,
  );
}
module.exports = { tries };
