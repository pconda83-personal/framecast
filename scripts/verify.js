// Checks everything with one command, and says in plain words which improvements still work:
//   npm run verify                          the code
//   npm run verify -- "dist/Framecast Beta" the code, and that built copy (what people really get)
//
// Runs the code checks and every test once (three parts together, then the few that need a quiet PC),
// and the button-to-VR test against the built copy. Needs no headset, never starts Steam or SteamVR, and leaves your Chrome alone.
// Each improvement below names the tests that prove it: one that failed, was skipped or no longer exists counts
// as not proven. Made an improvement? Write a test that fails without it, and add it here.
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

if (Number(process.versions.node.split('.')[0]) < 22) {
  console.log(`Framecast needs Node.js 22.12 or newer; this is ${process.version}. Get it from nodejs.org.`);
  process.exit(1);
}

const ROOT = path.join(__dirname, '..');
const IMPROVEMENTS = [
  [
    'PRIVATE means only you: never sent, listed, recommended or named in a report',
    [
      'PRIVATE: a like on a private',
      'PRIVATE: made private after',
      'PRIVATE: a like still waiting',
      'PRIVATE: likes shared by an older',
      "PRIVATE: nobody's 18+",
      "PRIVATE: another person's",
      'a report never names a private site',
      'PRIVATE: no job in this public',
      'PRIVATE: a new key',
    ],
  ],
  [
    'MODERATION: adult sites and titles are never shared or listed, people can report, and no code or report names one',
    [
      'MODERATION: adult sites',
      'MODERATION: nothing Framecast recommends',
      'MODERATION: the code names',
      'MODERATION: a blocked title',
      'MODERATION: Report',
      'MODERATION: a report that',
      'MODERATION: the daily report',
      'MODERATION: the counter',
    ],
  ],
  [
    'Two browsers, one headset: the one you cast from keeps the picture, from the Framecast Browser and from your own Chrome',
    [
      'CLASH: workflow 1',
      'CLASH: workflow 2',
      'CLASH: going back and forth',
      'CLASH: nothing in the way',
      'CLASH: SteamVR drops the picture',
      'CLASH: the picture counts',
    ],
  ],
  [
    'Release rules: tried in a headset, downloads that exist, and a counter whose database is ready',
    [
      'RELEASE: a Beta',
      'RELEASE: the homepage',
      'RELEASE: a database',
      'COUNTER: signs in',
      'with nothing named, it runs',
    ],
  ],
  [
    'Chrome Web Store: the store extension can reach the app, and says what it does with your data',
    [
      'Framecast answers the store extension',
      'the short description fits',
      'the welcome page says what the button reads',
    ],
  ],
  ['Google Chrome only: the app, the extension, the homepage and the README', ['CHROME ONLY:']],
  ['A very long word from a website does not freeze a report', ['a very long word from a website']],
  [
    'The homepage address is framecastvr.com everywhere',
    [
      'the homepage gives framecastvr.com',
      'Download button opens framecastvr.com',
      'Download button opens the Beta on framecastvr.com',
      'the old homepage address is nowhere',
    ],
  ],
  [
    'Report of your tries: each site, how it went and why',
    ['each press is one try', 'each way a try can fail', 'cast again on the same page'],
  ],
  [
    'The store extension never sends people to GitHub, and its Report button works',
    [
      'STORE: nothing in the Chrome extension',
      'STORE: Report this problem asks',
      'STORE: Report this problem opens an email',
    ],
  ],
  [
    'Report a problem is an email to support: no GitHub account needed',
    [
      'EMAIL: Report a problem',
      'EMAIL: a long report',
      'EMAIL: with no error',
      'EMAIL: Copy message',
      'EMAIL: the app, the panel',
    ],
  ],
  [
    'The website says Framecast is coming soon, downloads the Beta, shows Framecast Go beside it, and says what cannot play',
    [
      'downloads: Framecast itself is coming soon',
      'the homepage says that protected sites do not play',
      'the install page names the Beta',
      'downloads: every other Download button',
      'the homepage asks for both apps',
      'Framecast itself asks for Framecast Go',
    ],
  ],
  [
    'Framecast and the Beta side by side: nothing shared, and both buttons work in one Chrome',
    [
      'versions: only Framecast',
      'versions: Framecast is offered',
      'versions: both buttons',
      "versions: the Beta's button",
    ],
  ],
  [
    'YouTube plays past its one-minute stop: a video picked in Framecast opens in your own Chrome and starts VR by itself',
    [
      'YOUTUBE: only the page of one video',
      'YOUTUBE: opened, or clicked while browsing',
      'YOUTUBE: a video picked in Framecast opens here',
      'YOUTUBE: on a site you have not allowed',
      'YOUTUBE: a video that must stay',
      'YOUTUBE: the app presses Cast in VR once',
      'YOUTUBE: picked in Framecast, VR starts',
    ],
  ],
  [
    'Quality steps down only when that helps: a slow PC screen is not a slow PC',
    ['best quality: steps down when the PC drops video frames'],
  ],
  [
    'A video far too heavy for the headset steps down too, and never because the headset is off your head',
    ['best quality: 10 frames a second on your head'],
  ],
  [
    'The first seconds of VR no longer lower the quality, and it climbs back once the video plays smoothly',
    ['SHARED: best quality: the first seconds of VR'],
  ],
  [
    'Ads are cast, and Skip is pressed for you as soon as YouTube offers it, also from your own Chrome',
    [
      'the ad plays in VR, and Skip is pressed',
      'Skip ad in your own Chrome is a real press',
      'the app presses YouTube',
      'ads: VR says an ad is skipped',
      'ads: pressing Skip yourself',
      'ads: nothing in VR jumps past an ad',
      'ads: when Skip may not be pressed at all',
    ],
  ],
  [
    'Settings → Skip ads: on unless you turn it off; off, VR waits for the ad and then starts by itself',
    [
      'Skip ads: on unless you turn it off',
      'ads: Skip ads off: Cast in VR waits',
      'ads: Skip ads on: Cast in VR does not wait',
      'ads: Skip ads off: an ad during the video',
      'ads: the card in VR says how long is left',
      'ads: the extension keeps your press',
      'ads: the app keeps your press',
    ],
  ],
  [
    'No dark player: the right video is cast, VR switches if it goes away, or says what to do',
    ['YouTube with a short ad playing', 'the video being cast goes away', 'the video dies and nothing else can play'],
  ],
  [
    'First press on a page without the player starts VR too (no reload)',
    [
      'player not in the page yet: the first press starts VR',
      'the player goes in without a reload',
      'that page reloads',
    ],
  ],
  [
    'Extension updated: the player is back on your sites by itself',
    ['the extension updated: the player is back', 'an extension update puts the player back'],
  ],
  [
    'Adult videos can not be liked or shared, and one found out later is un-liked by itself',
    ['ADULT: ', 'MODERATION: likes are shared from checked sites only'],
  ],
  [
    'Likes and reports are hard to fake, and no internet address is kept',
    ['FAKES: ', 'PRIVATE: no internet address is kept'],
  ],
  ['Update now: checked, all or nothing, and the extension follows', ['UPDATE: ']],
  [
    'The address box opens web addresses only, and only real YouTube links count as YouTube',
    ['the address box opens web addresses only', 'whose name only ends in youtube.com'],
  ],
  ['A website can not read your history, favourites, likes or private list', ['PRIVACY: ']],
  ['Installing: three steps for each app, on one page', ['INSTALL: ']],
  ['The video starts in front of you, wherever SteamVR thinks forward is', ['facing you: ']],
  ['Sound from the first second, also when the site starts its videos muted', ['SOUND: ']],
  ['Says Loading until your press can start VR', ['Cast in VR says Loading']],
  [
    'The right format by itself: from the picture, never from an ad, and easy to change',
    [
      'format guess from the picture',
      'format from the picture: halves',
      'YouTube says the format',
      'a YouTube ad is flat',
      "YouTube's 3D 360° video",
      'while you pick a format both eyes',
    ],
  ],
  [
    'The video plays by itself in VR, once loaded',
    ['once VR is steady the video plays by itself', 'video still loading: it waits', 'calm start: '],
  ],
  ['ONE CLICK: with VR ready, the Framecast button alone starts VR', ['one press of the Framecast button starts VR']],
  [
    'Headset turned on: SteamVR and Chrome are made ready by themselves, and a stuck SteamVR is started again',
    [
      'STUCK: SteamVR does not find',
      'STUCK: SteamVR is left alone',
      'STUCK: whether a headset',
      'the headset connects: SteamVR starts',
      'you close SteamVR: it stays closed',
      'you start SteamVR yourself',
      'whether the headset is connected',
    ],
  ],
  ['A long session: Framecast still knows the headset is connected', ['the headset connected hours ago']],
  [
    'The panel asks for your click only once the headset is ready',
    ['no click is asked for until Chrome sees the headset'],
  ],
  [
    "A headset your browser can't see: it offers to restart the browser",
    ['the panel offers to restart the browser', 'makeLinkCheck: broken only once'],
  ],
  [
    'Chrome opened before SteamVR: reconnected by itself, tabs stay open',
    ['Chrome gets a new VR helper', 'Chrome opened before SteamVR', 'reconnecting your Chrome to VR'],
  ],
  [
    'Framecast knows its app is open ("Open Framecast first" bug)',
    ['before VR, the extension sees that the app is open'],
  ],
  [
    'Steam closed: Framecast starts it before SteamVR',
    [
      'Steam is started first, and SteamVR only once',
      'SteamVR already running but Steam closed',
      'After a crash Windows still names the old Steam',
    ],
  ],
  [
    'Sound but no picture, or VR that crawls: it says so, and the log says how the picture is stored',
    ['sound but no picture', 'picture format', 'VR that crawls'],
  ],
  [
    'Framecast Go: a stick for the format, words about sign-in that fit, and YouTube frames opened on YouTube',
    ['controls in Framecast Go', 'in Framecast Go a page that wants', '3D Cinema Online and AirPano go to YouTube'],
  ],
  ['Steam closed: the panel says so', ['the panel says Steam is the problem']],
  ["Pressing Cast in VR early doesn't stop the waiting", ['pressed while waiting for the headset']],
  [
    'The right bumper: controllers with tips, plain, hidden; ☰ does nothing',
    ['HANDS: ', 'the helper buttons (X, Y, bumpers', 'one controls table', 'Frame default bindings'],
  ],
  [
    'New site: one question, and no passthrough until you press it (it made the start flicker)',
    [
      'ONE question, for plain VR',
      'NO PASSTHROUGH until you press it',
      'NO MENU SWITCH after VR starts',
      'passthrough blocked in Chrome: plain VR',
      'player not in the page yet: the first press starts VR',
    ],
  ],
  [
    'Passthrough: none (how every video starts), partial or full; the first switch fades instead of flickering',
    [
      'PASSTHROUGH: partial is not for 360',
      'PASSTHROUGH: partial shows your room',
      'PASSTHROUGH: every video starts with none',
      'PASSTHROUGH: the first press fades',
      'PASSTHROUGH: SteamVR ending that VR',
      'PASSTHROUGH on the headset itself',
      "ROOM COLOUR: SteamVR's setting is touched",
      'ROOM COLOUR: your own setting',
      'ROOM COLOUR: two browsers',
      'ROOM COLOUR: no when',
      "ROOM COLOUR: SteamVR's setting is read",
      'for green, in the Computer Browser',
      'for green, in the Framecast Browser',
      'ROOM COLOUR: both browsers',
    ],
  ],
  [
    'Every button a page can press exists in the app, and a program that fails says so',
    ['ACTIONS: every button', 'ACTIONS: everything', 'ACTIONS: an unknown', 'RUN: says'],
  ],
  [
    'Shared with Framecast Go: smooth video on the headset, one VR start per press, and broken videos reported',
    [
      'SHARED: on the headset itself',
      'SHARED: on Windows',
      'SHARED: best quality on the headset',
      'SHARED: two quick presses',
      'SHARED: a video that breaks',
      'SHARED: a video the browser fails',
      "SHARED: a video that can't be decoded",
    ],
  ],
  [
    "Valve's real controllers, in VR and on the homepage, with Valve credited",
    [
      'the controllers that come with Framecast',
      'SHARED: the real controllers come',
      'the left controller from Valve',
      'the right controller from Valve',
      "carry Valve's own licence",
      'the picture is the one render.js made',
    ],
  ],
  [
    'Busy PC: a left-over window is really closed, and no other Chrome is ever taken for it',
    ["closes the app's leftover window", 'a busy PC: Windows leaves', 'details stay blank is never'],
  ],
  ['Framecast and SteamVR open only when you ask: open Framecast, or press Cast in VR', ['ONLY WHEN YOU ASK: ']],
  [
    'Framecast closed: the button in your own Chrome still works, with no window',
    [
      'BACKGROUND: with no window',
      'BACKGROUND: a cast with nothing running',
      'BACKGROUND: Framecast closed',
      'BACKGROUND: the switch',
      'BACKGROUND: all day',
      'BACKGROUND: pressed with Framecast closed',
    ],
  ],
  ['The whole way: button, panel, wait, one click, VR', ['the Framecast button → the panel']],
];
const built = process.argv[2] && path.resolve(process.argv[2]);

// Runs a command; answers its exit code and output.
const run = (args, env = {}) =>
  new Promise(resolve => {
    const p = spawn(process.execPath, args, { cwd: ROOT, env: { ...process.env, ...env }, windowsHide: true });
    let out = '';
    p.stdout.on('data', d => {
      out += d;
    });
    p.stderr.on('data', d => {
      out += d;
    });
    p.on('close', code => resolve({ code, out }));
  });
// The top-level results in a test run's output: [{ ok, skipped, name }].
const results = out =>
  [...out.matchAll(/^(not ok|ok) \d+ - (.*?)( # SKIP.*)?\r?$/gm)].map(m => ({
    ok: m[1] === 'ok',
    skipped: !!m[3],
    name: m[2].replace(/\\#/g, '#'),
  }));
// These start real Chrome windows or PowerShell against the clock and fail when the PC is busy: they run after the rest.
const QUIET = [
  'tests/leftover-window.test.js',
  'tests/home-buttons.browser.test.js',
  'tests/buttons.test.js',
  'tests/reconnect-vr.test.js',
];
// These open real Chrome windows and timed out beside the rest (2026-12-24, 2026-12-25): after everything else.
const LAST = ['tests/e2e.test.js', 'tests/restart-chrome.test.js', 'tests/skip-ad.test.js'];
// Only for a built copy: the real exe updates itself.
const BUILT_ONLY = 'tests/update-built.test.js';
const NODE_TEST = [
  '--test',
  '--test-reporter=tap',
  '--test-concurrency=2',
  '--test-timeout=600000',
  '--test-force-exit',
];

async function main() {
  const files = fs
    .readdirSync(path.join(ROOT, 'tests'))
    .filter(f => f.endsWith('.test.js'))
    .map(f => 'tests/' + f)
    .filter(f => !QUIET.includes(f) && !LAST.includes(f) && f !== BUILT_ONLY);
  const lint = Promise.all([run(['node_modules/eslint/bin/eslint.js', '.']), run(['scripts/lint-page.js'])]);
  const parts = await Promise.all([1, 2, 3].map(i => run([...NODE_TEST, `--test-shard=${i}/3`, ...files])));
  const quiet = await Promise.all(QUIET.map(f => run([...NODE_TEST, f])));
  // On its own: Chrome forgets a click after 5 seconds, and beside other tests the built copy once took longer than that.
  const onBuilt = file => (built ? run([...NODE_TEST, file], { XRVP_E2E_ROOT: built }) : null);
  const builtRun = await onBuilt('tests/e2e.test.js');
  const updateRun = await onBuilt(BUILT_ONLY);
  parts.push(...quiet, ...(await Promise.all(LAST.map(f => run([...NODE_TEST, f])))));
  const linted = (await lint).every(r => r.code === 0);
  const all = parts.flatMap(p => results(p.out));
  const good = (list, words) => {
    const hit = list.filter(t => t.name.includes(words));
    return hit.length > 0 && hit.every(t => t.ok && !t.skipped);
  };
  let fine = linted && all.length > 0 && parts.every(p => p.code === 0);

  console.log('\nImprovements');
  for (const [say, tests] of IMPROVEMENTS) {
    const missing = tests.filter(w => !good(all, w));
    if (missing.length) fine = false;
    console.log(
      `  ${missing.length ? 'NOT PROVEN' : 'works     '}  ${say}${missing.length ? '  [' + missing.join('; ') + ']' : ''}`,
    );
  }
  const builtParts = { 'button to VR': builtRun, 'updating itself': updateRun };
  for (const [what, r] of built ? Object.entries(builtParts) : []) {
    const list = results(r.out),
      ok = r.code === 0 && list.length > 0 && list.every(t => t.ok && !t.skipped);
    if (!ok) {
      fine = false;
      console.log(r.out.slice(-3000));
    }
    console.log(`  ${ok ? 'works     ' : 'NOT PROVEN'}  The built copy, ${what}: ${path.relative(ROOT, built)}`);
  }
  const failed = all.filter(t => !t.ok),
    skipped = all.filter(t => t.skipped);
  console.log(`\nCode checks: ${linted ? 'ok' : 'PROBLEMS (npm run lint)'}`);
  console.log(
    `Tests: ${all.length - failed.length - skipped.length} passed, ${failed.length} failed, ${skipped.length} skipped`,
  );
  for (const t of failed) console.log('  failed: ' + t.name);
  // Why: the first lines of each failure, as the test run wrote them.
  for (const p of parts)
    for (const m of p.out.matchAll(/^not ok \d+ - .*\r?\n(?: {2}.*\r?\n){1,14}/gm)) console.log('\n' + m[0].trimEnd());
  console.log('Not checked here: a real headset, real Steam and SteamVR.');
  console.log(fine ? '\nALL GOOD' : '\nNOT GOOD');
  process.exitCode = fine ? 0 : 1;
}
main();
