// Every button on App home (app/start.html), clicked in a hidden Chrome. A pretend app records what each
// button asks it to do (window.__xrvpApp), so the test checks the right action is called. A last check
// fails if a button is added to App home without a line here, so every new button gets a test.
// (That each action is written to launcher.log is checked in tests/actions-log.test.js.)
// Skipped if Chrome isn't installed.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');
const { findBrowser } = require('../app/paths');

const exe = findBrowser();
let puppeteer = null;
try {
  puppeteer = require('puppeteer-core');
} catch {}
const skip = !exe || !puppeteer ? 'needs Google Chrome and npm install' : false;
if (skip && process.env.CI) throw new Error('App home button tests: ' + skip);

const START = path.join(__dirname, '..', 'app', 'start.html');
const HOME = pathToFileURL(START).href;
let browser;
test.before(async () => {
  if (!skip) browser = await puppeteer.launch({ executablePath: exe, headless: true, args: ['--no-first-run'] });
});
test.after(async () => {
  if (browser) await browser.close();
});

// The pretend app: records every call, and answers like the real one (app/actions.js) so the page
// shows everything: a newer version, an error to report, adult sites on with a PIN (or off: adultOff).
function pretendApp({
  adultOff = false,
  history = [],
  straight = false,
  mostliked = [],
  unlocked = false,
  privateonly = false,
  likes = [],
  favs = [],
  sites = [],
  videos = [],
  mysites = [],
} = {}) {
  window.calls = [];
  const answers = {
    settings: { straight, privateonly },
    adult: adultOff ? { on: false, hasPin: false, sites, videos } : { on: true, unlocked, hasPin: true, sites, videos }, // marks are kept while off, as in the app
    update: {
      current: '1.1.0',
      channel: 'beta',
      checks: true,
      enabled: true,
      latest: { version: '1.2.0', url: 'https://github.com/o/r/releases/tag/v1.2.0', beta: false },
    },
    errors: [{ fp: 'f1', where: 'page', message: 'something broke', count: 1, last: '' }],
    extsetup: 'C:\\Framecast\\extension',
    copyreport: 'ok',
    favs,
    history,
    likes,
    mostliked,
    mysites,
    recentliked: [],
    thumbs: {},
  };
  window.__xrvpApp = async (action, arg) => {
    window.calls.push([action, arg === undefined ? null : arg]);
    if (action === 'setsetting') return (answers.settings = { ...answers.settings, [arg.name]: arg.value }); // kept, as the app does
    if (action === 'like') {
      // like / take back, like the app's library does
      const i = answers.likes.findIndex(l => l.url === arg.url);
      i < 0 ? answers.likes.push(arg) : answers.likes.splice(i, 1);
      return { on: i < 0 };
    }
    return action in answers ? answers[action] : 'ok';
  };
  window.__xrvpClipboard = async () => 'https://example.com/watch?v=1';
}
async function openHome(query = '', options = {}) {
  const page = await browser.newPage();
  page.on('pageerror', e => {
    throw e;
  });
  await page.evaluateOnNewDocument(pretendApp, options);
  await page.goto(HOME + query);
  await page.waitForFunction(() => window.calls.some(c => c[0] === 'errors')); // the page has asked for everything
  await new Promise(r => setTimeout(r, 300));
  return page;
}
const callsAfter = async (page, click) => {
  const before = await page.evaluate(() => window.calls.length);
  await click();
  await new Promise(r => setTimeout(r, 150));
  return page.evaluate(n => window.calls.slice(n), before);
};
const clickId = (page, id) => page.evaluate(i => document.getElementById(i).click(), id);
const clickDialog = (page, label) =>
  page.evaluate(l => [...document.querySelectorAll('#dlgacts button')].find(b => b.textContent === l).click(), label);

// Each button: what to do, and what the app should be asked. (calls: [action, arg] in order)
const BUTTONS = {
  updatepage: { calls: [['openupdate', null]] },
  updatego: { first: ['installupdate', null] },
  updateskip: {
    calls: [
      ['update', null],
      ['skipupdate', '1.2.0'],
    ],
  },
  report: { calls: [['report', 'f1']] },
  copyreport: { calls: [['copyreport', 'f1']] },
  savereport: { calls: [['savereport', null]] },
  savefullreport: { calls: [['savereport', null]] },
  dismiss: { calls: [['dismiss', 'f1']] },
  reportproblem: { calls: [['report', null]] },
  troubleshoot: {
    calls: [['openinchrome', 'https://github.com/pconda83-personal/framecast/blob/main/docs/TROUBLESHOOTING.md']],
  }, // the guide, in your Chrome
  donate: { calls: [['openinchrome', 'https://github.com/sponsors/pconda83-personal']] },
  contactask: { calls: [['contact', null]] }, // both write an email to support (extension/report.html)
  contactbug: { calls: [['report', null]] },
  extsetup: { calls: [['extsetup', null]] },
  clearhistory: { first: ['clearhistory', null] },
  straighton: { first: ['setsetting', { name: 'straight', value: true }] },
  straightoff: { first: ['setsetting', { name: 'straight', value: false }] },
  usageon: { first: ['setsetting', { name: 'usage', value: true }] },
  usageoff: { first: ['setsetting', { name: 'usage', value: false }] },
  likeson: { first: ['setsetting', { name: 'sharelikes', value: true }] },
  likesoff: { first: ['setsetting', { name: 'sharelikes', value: false }] },
  skipoff: { first: ['setsetting', { name: 'skipads', value: false }] },
  skipon: { first: ['setsetting', { name: 'skipads', value: true }] },
  backgroundon: { first: ['setsetting', { name: 'background', value: true }] },
  backgroundoff: { first: ['setsetting', { name: 'background', value: false }] },
  logon: { first: ['setsetting', { name: 'errorlog', value: true }] },
  logoff: { first: ['setsetting', { name: 'errorlog', value: false }] },
  openlogs: { first: ['openlogs', null] },
  adultoff: { first: ['setadult', { on: false }] },
  // No app call: these change the page itself (checked by what they show)
  extopen: { shows: () => !document.getElementById('extsteps').hidden },
  exthide: { shows: () => document.getElementById('ext').hidden && localStorage.getItem('xrvp-hide-ext') === '1' },
  navonly: { first: ['setsetting', { name: 'privateonly', value: true }] }, // Only private, in the left menu: remembered
  paste: { shows: () => document.getElementById('url').value === 'https://example.com/watch?v=1' },
  // With a dialog first: Cancel asks nothing; the confirm button asks the app
  adulton: {
    dialog: 'I am 18 or older, turn on',
    pin: '1234',
    first: ['setadult', { on: true, agreed: true, pin: '1234' }],
    options: { adultOff: true },
  },
  navprivate: {
    dialog: 'I am 18 or older, turn on',
    pin: '1234',
    first: ['setadult', { on: true, agreed: true, pin: '1234' }],
    options: { adultOff: true },
  }, // Show private = Settings → On
  setpin: { dialog: 'Save PIN', pin: '1234', first: ['setpin', '1234'] },
  // Only on a link from outside (?confirm=…): checked in their own test below
  confirmok: { own: true },
  confirmno: { own: true },
  addsite: { own: true }, // its own test below
};

test('every App home button asks the app for the right thing', { skip }, async t => {
  for (const [id, want] of Object.entries(BUTTONS)) {
    if (want.own || want.navigates) continue;
    await t.test(id, async () => {
      const page = await openHome('', want.options);
      const calls = await callsAfter(page, async () => {
        await clickId(page, id);
        if (want.dialog) {
          if (want.pin) await page.type('#dlgbody input', want.pin);
          await clickDialog(page, want.dialog);
        }
      });
      if (want.calls) assert.deepEqual(calls, want.calls);
      if (want.first) assert.deepEqual(calls[0], want.first);
      if (want.shows) assert.equal(await page.evaluate(want.shows), true);
      await page.close();
    });
  }
});

// Wait until the page's address passes ok (a slow build machine can take a while to navigate).
async function urlWhen(page, ok, ms = 20000) {
  for (const end = Date.now() + ms; Date.now() < end && !ok(page.url());) await new Promise(r => setTimeout(r, 100));
  return page.url();
}

test('Paste puts the copied link in the box; Cast opens it', { skip }, async () => {
  const page = await openHome();
  await clickId(page, 'paste');
  assert.ok(page.url().startsWith('file:'), 'Paste alone opens nothing');
  await page.evaluate(() => document.querySelector('#f .btn:not(.alt)').click());
  assert.equal(await urlWhen(page, u => u.startsWith('http')), 'https://example.com/watch?v=1');
  await page.close();
});

test('a link from outside: Cast goes there, Cancel stays home', { skip }, async () => {
  let page = await openHome('?confirm=' + encodeURIComponent('https://example.com/v') + '&kind=page');
  assert.equal(
    await page.$eval('#confirmok', b => b.textContent),
    'Cast',
    'it plays in VR straight away, so it says Cast',
  );
  await clickId(page, 'confirmok');
  assert.equal(await urlWhen(page, u => u.startsWith('http')), 'https://example.com/v');
  await page.close();
  page = await openHome('?confirm=' + encodeURIComponent('https://example.com/v') + '&kind=page');
  await clickId(page, 'confirmno');
  assert.equal(new URL(await urlWhen(page, u => !u.includes('?'))).search, '', 'back to plain App home');
  await page.close();
});

test('every button on App home has a line in this test', () => {
  const ids = [...fs.readFileSync(START, 'utf8').matchAll(/<button[^>]*\bid="([^"]+)"/g)].map(m => m[1]);
  const missing = ids.filter(id => !(id in BUTTONS));
  assert.deepEqual(missing, [], 'add these buttons to BUTTONS above');
});

test(
  'a video tile has Like (👍) beside the heart, the same Like as in VR; a site tile has one too',
  { skip },
  async () => {
    const page = await openHome('', {
      history: [{ name: 'Beach 360', url: 'https://www.youtube.com/watch?v=ioVU8ZIrVl4' }],
    });
    const video = await page.evaluate(() => !!document.querySelector('#homecont .likebtn'));
    const site = await page.evaluate(() => !!document.querySelector('#homesites .likebtn'));
    assert.ok(video, 'Continue watching: the video has 👍');
    assert.equal(site, true, 'Sites: 👍 too (shared with everyone; the heart is only yours)');
    const calls = await callsAfter(page, () =>
      page.evaluate(() => document.querySelector('#homecont .likebtn').click()),
    );
    assert.deepEqual(calls[0], ['like', { name: 'Beach 360', url: 'https://www.youtube.com/watch?v=ioVU8ZIrVl4' }]);
    assert.ok(!calls.some(c => c[0] === 'play'), 'liking does not open the video');
    await page.close();
  },
);

test('Like and the heart fill in when on, so you can see what you liked or saved', { skip }, async () => {
  const beach = { name: 'Beach 360', url: 'https://www.youtube.com/watch?v=ioVU8ZIrVl4' };
  const page = await openHome('', { history: [beach], favs: [beach] });
  const look = () =>
    page.evaluate(() => {
      const filled = b => b.querySelector('path').getAttribute('fill') !== 'none';
      return {
        like: filled(document.querySelector('#homecont .likebtn')),
        fav: filled(document.querySelector('#homecont .heart:not(.likebtn)')),
      };
    });
  assert.deepEqual(await look(), { like: false, fav: true }, 'saved: a filled heart; not liked: an outlined thumb');
  await page.evaluate(() => document.querySelector('#homecont .likebtn').click());
  await page.waitForFunction(() => document.querySelector('#homecont .likebtn.on'));
  assert.deepEqual(await look(), { like: true, fav: true }, 'liked: the thumb fills in');
  await page.close();
});

test('App home uses the same Like and heart shapes as the VR player', () => {
  const home = fs.readFileSync(START, 'utf8'),
    vr = fs.readFileSync(path.join(__dirname, '..', 'page', 'vr-menu.js'), 'utf8');
  for (const name of ['like', 'likeon', 'fav']) {
    const shape = src => (src.match(new RegExp(`[\\s{]${name}: '([^']+)'`)) || [])[1];
    assert.ok(shape(home), `App home has ${name}`);
    assert.equal(shape(home), shape(vr), `${name} is the same shape in both`);
  }
});

test('with Go straight to VR on, Cast starts the video in VR: no Cast in VR to press', { skip }, async () => {
  const page = await openHome('', { straight: true });
  await clickId(page, 'paste');
  const calls = await callsAfter(page, () => page.evaluate(() => document.querySelector('#f .btn:not(.alt)').click()));
  assert.deepEqual(
    calls.find(c => c[0] === 'play'),
    ['play', 'https://example.com/watch?v=1'],
  );
  assert.ok(page.url().startsWith('file:'), 'the app opens it, not this page');
  await page.close();
});

test(
  'with Go straight to VR on, a site opens as a page (panel, no auto VR); a video still plays in VR',
  { skip },
  async () => {
    const page = await openHome('', { straight: true });
    await page.evaluate(() => document.addEventListener('click', e => e.preventDefault())); // stay on this page
    const site = await callsAfter(page, () => page.evaluate(() => document.querySelector('#vrsites .tile').click()));
    assert.ok(!site.some(c => c[0] === 'play'), 'a site is not played: ' + JSON.stringify(site));
    const video = await callsAfter(page, () => page.evaluate(() => document.querySelector('#vrrec .tile').click()));
    assert.ok(
      video.some(c => c[0] === 'play'),
      'a video goes straight to VR',
    );
    await page.close();
  },
);

test('Most liked sites: a liked site is listed under Sites, never with the videos', { skip }, async () => {
  const mostliked = [
    { title: 'Beach', url: 'https://www.youtube.com/watch?v=ioVU8ZIrVl4', count: 3, adult: false },
    { title: 'Some VR site', url: 'https://somevr.example/', count: 5, adult: false },
  ];
  const page = await openHome('', { mostliked });
  const got = await page.evaluate(() => ({
    top: [...document.querySelectorAll('#vrtop b')].map(b => b.textContent),
    sites: [...document.querySelectorAll('#vrsites .group')].map(g => g.textContent),
    first: [...document.querySelector('#vrsites .grid').querySelectorAll('b')].map(b => b.textContent),
  }));
  assert.deepEqual(got.top, ['Beach'], 'Top likes: videos only');
  assert.equal(got.sites[0], 'Most liked sites');
  assert.deepEqual(got.first, ['Some VR site']);
  await page.close();
});

test('Add a site: it goes in My sites at the top of Sites; Remove takes it off', { skip }, async () => {
  let page = await openHome();
  await page.evaluate(() => document.getElementById('addsite').click());
  assert.equal(await page.evaluate(() => document.getElementById('dlgtitle').textContent), 'Add a site');
  await page.type('.addsite input:nth-child(1)', 'My channel');
  await page.type('.addsite input:nth-child(2)', 'example.com/vr');
  const calls = await callsAfter(page, () =>
    page.evaluate(() => [...document.querySelectorAll('#dlgacts button')].find(b => b.textContent === 'Add').click()),
  );
  assert.deepEqual(
    calls[0],
    ['mysite', { name: 'My channel', url: 'https://example.com/vr' }],
    'https:// is added for you',
  );
  await page.close();
  page = await openHome('', { mysites: [{ name: 'My channel', url: 'https://example.com/vr' }] });
  assert.equal(await page.evaluate(() => document.querySelector('#mysites .group').textContent), 'My sites');
  const rm = await callsAfter(page, () => page.evaluate(() => document.querySelector('#mysites .mark').click()));
  assert.deepEqual(rm[0], ['mysite', { name: 'My channel', url: 'https://example.com/vr', on: false }]);
  await page.close();
});

test('a site has the lock too: it asks, then the site goes to Private sites, never on Home', { skip }, async () => {
  // Off: the lock on a Sites tile asks first, then tells the app.
  let page = await openHome();
  const first = await page.evaluate(() => {
    const t = document.querySelector('#vrsites .tile');
    return { name: t.querySelector('b').textContent, url: t.href, lock: !!t.querySelector('.privbtn') };
  });
  assert.ok(first.lock, 'Sites: the lock beside Like and the heart');
  await page.evaluate(() => document.querySelector('#vrsites .tile .privbtn').click());
  assert.match(await page.evaluate(() => document.getElementById('dlgtitle').textContent), /^Make .+ private\?$/);
  const calls = await callsAfter(page, () =>
    page.evaluate(() =>
      [...document.querySelectorAll('#dlgacts button')].find(b => b.textContent === 'Make private').click(),
    ),
  );
  assert.equal(calls[0][0], 'markadult');
  assert.equal(
    await page.evaluate(() => !!document.querySelector('#adultsites .group')),
    false,
    'Show private off: no Private sites section',
  );
  await page.close();
  // On, with that site private: in Private sites (lock filled, press to undo), and not on Home.
  const host = new URL(first.url).hostname.replace(/^www\./, '');
  page = await openHome('', { unlocked: true, sites: [{ host, how: 'marked', name: first.name, url: first.url }] });
  const got = await page.evaluate(
    h => ({
      group: document.querySelector('#adultsites .group').textContent,
      inPrivate: [...document.querySelectorAll('#adultsites .tile')].map(t => t.href),
      onHome: [...document.querySelectorAll('#home .tile')].some(
        t => new URL(t.href).hostname.replace(/^www\./, '') === h,
      ),
    }),
    host,
  );
  assert.equal(got.group, '🔒 Private sites');
  assert.ok(got.inPrivate.includes(first.url), 'the site (and every page of it) is in Private sites');
  assert.equal(got.onHome, false, 'Home never shows a private site');
  const undo = await callsAfter(page, () =>
    page.evaluate(() => document.querySelector('#adultsites .tile .privbtn.on').click()),
  );
  assert.deepEqual(undo[0], ['unmarkadult', host]);
  await page.close();
});

test(
  'the lock on a channel hides that channel only; a private site you added keeps Remove; a known adult site you add is private',
  { skip },
  async () => {
    const channel = { name: 'My channel', url: 'https://www.youtube.com/@somechannel' },
      adult = { name: 'Adult', url: 'https://www.blocked.example/' };
    let page = await openHome('', { mysites: [channel] });
    await page.evaluate(() => document.querySelector('#mysites .tile .privbtn').click());
    assert.equal(
      await page.evaluate(() => document.getElementById('dlgtitle').textContent),
      'Make this site private?',
      'not "Make youtube.com private?"',
    );
    const calls = await callsAfter(page, () =>
      page.evaluate(() =>
        [...document.querySelectorAll('#dlgacts button')].find(b => b.textContent === 'Make private').click(),
      ),
    );
    assert.deepEqual(calls[0], ['markadultvideo', channel], 'its own address, not all of YouTube');
    await page.close();
    page = await openHome('', {
      mysites: [channel, adult],
      videos: ['youtube.com/@somechannel'],
      unlocked: true,
    });
    const got = await page.evaluate(() => ({
      mine: [...document.querySelectorAll('#mysites b')].map(b => b.textContent),
      priv: [...document.querySelectorAll('#adultsites .tile')].map(t => [
        t.querySelector('b').textContent,
        !!t.querySelector('.mark'),
      ]),
    }));
    assert.deepEqual(got.mine, [], 'both are private');
    assert.deepEqual(
      got.priv.sort(),
      [
        ['Adult', true],
        ['My channel', true],
      ],
      'in Private sites, each with Remove',
    );
    await page.close();
  },
);

test(
  'Recommended and Top likes are separate: our picks always, viewers’ likes only when there are some',
  { skip },
  async () => {
    const shelves = page =>
      page.evaluate(() => ({
        nav: [...document.querySelectorAll('nav [data-view]')].map(b => b.textContent.trim()),
        rec: document.querySelectorAll('#homerec .tile').length,
        recPage: document.querySelectorAll('#vrrec .tile').length,
        topHidden: document.getElementById('topshelf').hidden,
        top: [...document.querySelectorAll('#vrtop b')].map(b => b.textContent),
        empty: document.querySelector('#vrtop .muted')?.textContent || '',
      }));
    let page = await openHome('', { mostliked: [] });
    let got = await shelves(page);
    assert.deepEqual(got.nav.slice(0, 4), ['Home', 'Sites', 'Recommended', 'Top likes']);
    assert.equal(got.rec, 3, 'home: 3 recommended');
    assert.ok(got.recPage > 3, 'Recommended page: all of them');
    assert.equal(got.topHidden, true, 'no likes yet: no Top likes shelf on Home');
    assert.match(got.empty, /No likes yet/);
    await page.close();
    page = await openHome('', {
      mostliked: [{ title: 'Beach', url: 'https://www.youtube.com/watch?v=ioVU8ZIrVl4', count: 3, adult: false }],
    });
    got = await shelves(page);
    assert.equal(got.topHidden, false);
    assert.deepEqual(got.top, ['Beach'], 'Top likes: only what viewers liked, not our picks');
    await page.close();
  },
);

test(
  'Show private: private videos sit with the others in the tabs, with a Private badge, never on Home; off, they are hidden',
  { skip },
  async () => {
    const mostliked = [{ title: 'Beach', url: 'https://www.youtube.com/watch?v=ioVU8ZIrVl4', count: 3 }];
    const mine = {
      likes: [{ name: 'Grown-up', url: 'https://blocked.example/v/1' }],
      sites: [{ host: 'blocked.example', how: 'marked', name: 'VR', url: 'https://blocked.example/' }],
    }; // you liked it, and it's private
    const look = page =>
      page.evaluate(() => ({
        top: [...document.querySelectorAll('#vrtop b')].map(b => b.textContent),
        badges: [...document.querySelectorAll('#vrtop .badge18')].map(
          b => b.closest('.tile').querySelector('b').textContent,
        ),
        top3: [...document.querySelectorAll('#hometop b')].map(b => b.textContent),
        note: !document.getElementById('privnote').hidden,
        nav: document.getElementById('navprivate').getAttribute('aria-checked'),
        only: !document.getElementById('navonly').hidden,
      }));
    let page = await openHome('', { mostliked, ...mine, unlocked: true });
    let got = await look(page);
    assert.deepEqual(got.top, ['Beach', 'Grown-up'], 'on: your own private like, on the same page as the others');
    assert.deepEqual(got.badges, ['Grown-up'], 'with the badge');
    assert.deepEqual(got.top3, ['Beach'], 'never on Home');
    assert.equal(got.note, true, 'Home says where private videos are');
    assert.deepEqual([got.nav, got.only], ['true', true], 'the menu switch is on, with Only private under it');
    await page.close();
    page = await openHome('', { mostliked, ...mine, unlocked: false });
    got = await look(page);
    assert.deepEqual(got.top, ['Beach'], 'off: hidden');
    assert.equal(got.note, false);
    assert.deepEqual([got.nav, got.only], ['false', false]);
    await page.close();
  },
);

test(
  'Only private (left menu): every list shows only private videos; Show private off asks nothing',
  { skip },
  async () => {
    const beach = { name: 'Beach', url: 'https://www.youtube.com/watch?v=ioVU8ZIrVl4' },
      grown = { name: 'Grown-up', url: 'https://blocked.example/v/1' };
    const opts = {
      history: [beach, grown],
      sites: [{ host: 'blocked.example', how: 'marked', name: 'VR', url: 'https://blocked.example/' }],
      mostliked: [{ title: 'Beach', url: beach.url, count: 3 }],
      likes: [grown],
    };
    const get = page =>
      page.evaluate(() => {
        const n = sel => [...document.querySelectorAll(sel + ' b')].map(b => b.textContent);
        const groups = sel => [...document.querySelectorAll(sel + ' .group')].map(g => g.textContent);
        return {
          history: n('#histlist').sort(),
          top: n('#vrtop'),
          cont: n('#homecont').sort(),
          histGroups: groups('#histlist'),
          topGroups: groups('#vrtop'),
          rec: [...document.querySelectorAll('#vrrec .group')].map(g => g.textContent),
        };
      });
    let page = await openHome('', { ...opts, unlocked: true });
    let got = await get(page);
    assert.deepEqual(got.history, ['Beach', 'Grown-up'], 'everything');
    assert.deepEqual(got.histGroups, ['Public', '🔒 Private'], 'History: public and private apart');
    assert.deepEqual(
      got.topGroups,
      ['Most liked', '🔒 Private · your likes'],
      'Top likes: private ones are only your own',
    );
    assert.deepEqual(got.cont, ['Beach'], 'Home: never private');
    assert.ok(got.rec.length > 0 && !got.rec.some(g => /private/i.test(g)), 'Recommended: nothing private');
    await page.evaluate(() => document.getElementById('navonly').click());
    got = await get(page);
    assert.deepEqual(got.history, ['Grown-up'], 'Only private: History');
    assert.deepEqual(got.histGroups, ['🔒 Private'], 'only the private section');
    assert.deepEqual(got.top, ['Grown-up'], 'Top likes');
    assert.deepEqual(got.cont, ['Beach'], 'Home stays public, even with Only private');
    assert.deepEqual(got.rec, [], 'Recommended has nothing private to show');
    await page.close();

    // Remembered: after a restart it filters again as soon as Show private is on, and not before.
    page = await openHome('', { ...opts, unlocked: true, privateonly: true });
    got = await get(page);
    assert.deepEqual(got.history, ['Grown-up'], 'Only private remembered');
    assert.equal(await page.evaluate(() => document.getElementById('navonly').getAttribute('aria-checked')), 'true');
    await page.close();
    page = await openHome('', { ...opts, unlocked: false, privateonly: true });
    assert.deepEqual((await get(page)).history, ['Beach'], 'Show private off: public only, whatever Only private says');
    await page.close();

    page = await openHome('', { ...opts, adultOff: true });
    got = await get(page);
    assert.deepEqual(got.history, ['Beach']);
    assert.deepEqual(got.histGroups, [], 'Show private off: one list, no titles');
    // Show private in the menu is the same as Settings → Private videos → On: it asks for the PIN.
    await page.evaluate(() => document.getElementById('navprivate').click());
    assert.match(await page.evaluate(() => document.getElementById('dlgtitle').textContent), /PIN|private/i);
    await page.close();
  },
);

test(
  "PRIVATE: another person's private video is never shown or recommended, even with Show private on",
  { skip },
  async () => {
    const page = await openHome('', {
      unlocked: true,
      mostliked: [
        { title: 'Beach', url: 'https://www.youtube.com/watch?v=ioVU8ZIrVl4', count: 3 },
        { title: 'Someone else’s', url: 'https://blocked.example/v/2', count: 9 },
      ],
    });
    assert.ok(!(await page.evaluate(() => document.body.textContent)).includes('Someone else’s'));
    await page.close();
  },
);

test(
  'Private: a video you make private leaves every list until private videos are on; then Not private undoes it',
  { skip },
  async () => {
    const beach = { name: 'Beach', url: 'https://www.youtube.com/watch?v=ioVU8ZIrVl4' },
      alps = { name: 'Alps', url: 'https://www.youtube.com/watch?v=abcdefghijk' };
    const history = () =>
      page.evaluate(() => [...document.querySelectorAll('#histlist b')].map(b => b.textContent).sort());
    // Off: the Private button on a tile asks first, then tells the app.
    let page = await openHome('', { history: [beach, alps] });
    assert.deepEqual(await history(), ['Alps', 'Beach']);
    await page.evaluate(() =>
      [...document.querySelectorAll('#histlist .tile')]
        .find(t => t.textContent.includes('Beach'))
        .querySelector('.privbtn')
        .click(),
    );
    assert.equal(
      await page.evaluate(() => document.getElementById('dlgtitle').textContent),
      'Make this video private?',
    );
    const calls = await callsAfter(page, () =>
      page.evaluate(() =>
        [...document.querySelectorAll('#dlgacts button')].find(b => b.textContent === 'Make private').click(),
      ),
    );
    assert.deepEqual(calls[0], ['markadultvideo', { name: 'Beach', url: beach.url }]);
    await page.close();
    // A private video (the app says so) is hidden while private videos are off...
    page = await openHome('', { history: [beach, alps], videos: ['youtube:ioVU8ZIrVl4'], unlocked: false });
    assert.deepEqual(await history(), ['Alps']);
    await page.close();
    // ...and with them on it is in Private only, with Not private to undo it.
    page = await openHome('', { history: [beach, alps], videos: ['youtube:ioVU8ZIrVl4'], unlocked: true });
    await page.evaluate(() => document.getElementById('navonly').click());
    assert.deepEqual(await history(), ['Beach']);
    const undo = await callsAfter(page, () =>
      page.evaluate(() => document.querySelector('#histlist .tile .privbtn.on').click()),
    );
    assert.deepEqual(undo[0], ['markadultvideo', { name: 'Beach', url: beach.url, on: false }]);
    await page.close();
  },
);

test(
  'MODERATION: Report shows on videos other people shared, not on your own, and asks before it reports',
  { skip },
  async () => {
    const theirs = { title: 'Theirs', url: 'https://www.youtube.com/watch?v=ioVU8ZIrVl4', count: 3 },
      mine = { title: 'Mine', url: 'https://www.youtube.com/watch?v=abcdefghijk', count: 1 };
    const page = await openHome('', { mostliked: [theirs, mine], likes: [{ name: mine.title, url: mine.url }] });
    const reports = await page.evaluate(() =>
      [...document.querySelectorAll('#vrtop .tile')].map(t => [
        t.querySelector('b').textContent,
        !!t.querySelector('.reportbtn'),
      ]),
    );
    assert.deepEqual(reports, [
      ['Theirs', true],
      ['Mine', false],
    ]);
    await page.evaluate(() => document.querySelector('#vrtop .reportbtn').click());
    const calls = await callsAfter(page, () => clickDialog(page, 'Report'));
    assert.deepEqual(calls[0], ['reportvideo', { name: theirs.title, url: theirs.url }]);
    await page.close();
  },
);
