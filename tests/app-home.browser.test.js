// App home (app/start.html): private sites, saving, new versions, problems it noticed, links from outside.
// In a real (hidden) Chrome; skipped if it isn't installed. The pages and the pretend headset: tests/in-browser/.
const test = require('node:test');
const assert = require('node:assert/strict');
const { chrome, skip } = require('./in-browser/page');

test('a link from outside the app waits for you to click Open', { skip }, async () => {
  const page = await chrome.browser.newPage();
  const target = 'https://example.com/watch?v=1';
  await page.goto(chrome.base + '/app/start.html?' + new URLSearchParams({ confirm: target, kind: 'page' }));
  const got = await page.evaluate(() => ({
    shown: document.getElementById('confirm').style.display !== 'none',
    site: document.getElementById('confirmsite').textContent,
    url: document.getElementById('confirmurl').textContent,
  }));
  assert.deepEqual(got, { shown: true, site: 'example.com', url: target });
  // Not a web address: no card.
  await page.goto(chrome.base + '/app/start.html?' + new URLSearchParams({ confirm: 'file:///C:/x', kind: 'page' }));
  assert.equal(await page.evaluate(() => document.getElementById('confirm').style.display), 'none');
  // Cancel goes back to the plain home page.
  await page.goto(chrome.base + '/app/start.html?' + new URLSearchParams({ confirm: target, kind: 'page' }));
  await Promise.all([page.waitForNavigation(), page.click('#confirmno')]);
  assert.equal(new URL(page.url()).search, '');
  await page.close();
});

test('the address box opens web addresses only, never code', { skip }, async () => {
  const page = await chrome.browser.newPage();
  await page.goto(chrome.base + '/app/start.html');
  await page.type('#url', 'javascript://x/%0awindow.ran=1');
  await page.click('#f .btn:not(.alt)');
  await new Promise(r => setTimeout(r, 300));
  assert.equal(await page.evaluate(() => window.ran), undefined);
  assert.match(await page.$eval('#pmsg', e => e.textContent), /web address/);
  await page.close();
});

test(
  'the home page shows a problem the app noticed, and Report it asks the app to open the form',
  { skip },
  async () => {
    const page = await chrome.browser.newPage();
    await page.evaluateOnNewDocument(() => {
      window.__calls = [];
      window.__xrvpApp = async (action, arg) => {
        window.__calls.push([action, arg]);
        return action === 'errors'
          ? [{ fp: 'abc123', where: 'page: starting VR', message: 'it broke', count: 3, last: '' }]
          : 'ok';
      };
    });
    await page.goto(chrome.base + '/app/start.html');
    await page.waitForFunction(() => document.getElementById('problem').style.display === 'block', { timeout: 20000 });
    assert.equal(await page.$eval('#problemwhat', e => e.textContent), 'page: starting VR: it broke · 3 times');
    await page.click('#report');
    await page.waitForFunction(() => window.__calls.some(c => c[0] === 'report'));
    assert.deepEqual(await page.evaluate(() => window.__calls.find(c => c[0] === 'report')), ['report', 'abc123']);
    await page.click('#dismiss');
    await page.waitForFunction(() => document.getElementById('problem').style.display === 'none');
    await page.close();
  },
);

test('no problems: no notice', { skip }, async () => {
  const page = await chrome.browser.newPage();
  await page.evaluateOnNewDocument(() => {
    window.__xrvpApp = async a => (a === 'errors' ? [] : 'ok');
  });
  await page.goto(chrome.base + '/app/start.html');
  await new Promise(r => setTimeout(r, 300));
  assert.equal(await page.$eval('#problem', e => getComputedStyle(e).display), 'none');
  await page.close();
});

test('the home page offers a newer version, its release page, and to skip it', { skip }, async () => {
  const page = await chrome.browser.newPage();
  await page.evaluateOnNewDocument(() => {
    window.__calls = [];
    window.__xrvpApp = async (action, arg) => {
      window.__calls.push([action, arg]);
      if (action === 'update')
        return {
          current: '1.0.0',
          channel: 'production',
          enabled: true,
          checks: true,
          latest: { version: '1.2.0', beta: false, url: 'https://github.com/o/r/releases/tag/v1.2.0' },
        };
      return action === 'errors' ? [] : 'ok';
    };
  });
  await page.goto(chrome.base + '/app/start.html');
  await page.waitForFunction(() => document.getElementById('update').style.display === 'block', { timeout: 20000 });
  assert.equal(await page.$eval('#updatewhat', e => e.textContent), '⬆ Update available: 1.2.0 (you have 1.0.0)');
  assert.match(await page.$eval('#version', e => e.textContent), /^Version 1\.0\.0 \(production\) · Update check on/);
  assert.equal(await page.$eval('#updatego', e => e.style.display), 'none', 'no checked file: only its page');
  await page.click('#updatepage');
  await page.click('#updateskip');
  await page.waitForFunction(() => document.getElementById('update').style.display === 'none');
  const calls = await page.evaluate(() => window.__calls.map(c => c.join(':')));
  assert.ok(calls.includes('openupdate:'), calls.join(' '));
  assert.ok(calls.includes('skipupdate:1.2.0'), calls.join(' '));
  await page.close();
});

test('UPDATE: Update now shows how far it is, says why if it fails, and can be pressed again', { skip }, async () => {
  const page = await chrome.browser.newPage();
  await page.evaluateOnNewDocument(() => {
    window.__xrvpApp = async action => {
      if (action === 'update')
        return {
          ...{ current: '1.0.0', channel: 'beta', enabled: true, checks: true, problem: 'EBUSY' },
          latest: { version: '1.2.0-beta.1', beta: true, url: 'u', file: { url: 'f', size: 1, sha256: 'x' } },
        };
      if (action === 'updateprogress') return { step: 'download', percent: 42 };
      if (action === 'installupdate') return new Promise(r => (window.__answer = r));
      return action === 'errors' ? [] : 'ok';
    };
  });
  await page.goto(chrome.base + '/app/start.html');
  const says = text =>
    page.waitForFunction(t => document.getElementById('updatesay').textContent.includes(t), { timeout: 20000 }, text);
  await says('The last update didn’t go in, so you still have the old version (EBUSY)');
  const disabled = () => page.$eval('#updatego', e => e.disabled);
  await page.click('#updatego');
  await says('42%');
  assert.equal(await disabled(), true, 'one press is enough');
  await page.evaluate(() => window.__answer('GitHub answered 503'));
  await says('nothing was changed: GitHub answered 503');
  assert.equal(await disabled(), false);
  await page.click('#updatego');
  await page.evaluate(() => window.__answer('restarting'));
  await says('closes now and opens again');
  await page.close();
});

// A pretend app for the adult tests: one marked site and one favourite on it.
// pin: the PIN that is set ('' = none yet: the first time). Mirrors app/library.js setAdult.
function adultApp(pin) {
  let on = false;
  const sites = [{ name: 'adult.example', url: 'https://adult.example/', host: 'adult.example', how: 'marked' }];
  const state = () => ({ on, unlocked: on, agreed: !!pin, hasPin: !!pin, sites });
  window.__xrvpApp = async (action, arg) => {
    if (action === 'adult') return state();
    if (action === 'setadult') {
      if (!arg.on) on = false;
      else if (!pin) {
        if (arg.agreed && /^\d{4}$/.test(arg.pin)) {
          pin = arg.pin;
          on = true;
        }
      } else on = arg.pin === pin;
      return state();
    }
    if (action === 'favs') return [{ name: 'Adult fav', url: 'https://adult.example/v/1' }];
    return action === 'errors' ? [] : 'ok';
  };
}

const adultShown = page =>
  page.evaluate(() => ({
    group: !!document.querySelector('#adultsites .tile'),
    fav: document.querySelectorAll('#favlist .tile').length,
    home: [...document.querySelectorAll('#home .tile')].some(t => t.href.includes('adult.example')),
  }));

test(
  'adult sites: hidden when App home opens, no PIN asked; On asks for the PIN, then they show only under Sites',
  { skip },
  async () => {
    const page = await chrome.browser.newPage();
    await page.evaluateOnNewDocument(adultApp, '1234');
    await page.goto(chrome.base + '/app/start.html');
    await page.waitForFunction(() => !!document.getElementById('adulton'));
    await new Promise(r => setTimeout(r, 800));
    assert.equal(await page.evaluate(() => document.getElementById('dlg').open), false, 'nothing asked at the start');
    assert.deepEqual(await adultShown(page), { group: false, fav: 0, home: false });
    // On: the PIN. A wrong one keeps the dialog open; the right one shows the 18+ group and the favourite, never Home.
    await page.evaluate(() => document.getElementById('adulton').click());
    await page.waitForFunction(() => document.getElementById('dlg').open);
    await page.type('#dlgbody input', '0000');
    await page.click('#dlgacts button:last-child');
    await page.waitForFunction(() => /isn't right/.test(document.getElementById('dlgtext').textContent));
    await page.type('#dlgbody input', '1234');
    await page.click('#dlgacts button:last-child');
    await page.waitForFunction(() => !!document.querySelector('#adultsites .tile'));
    assert.deepEqual(await adultShown(page), { group: true, fav: 1, home: false });
    // Off hides them again.
    await page.evaluate(() => document.getElementById('adultoff').click());
    await page.waitForFunction(() => !document.querySelector('#adultsites .tile'));
    await page.close();
  },
);

test(
  'adult sites: the first time, On asks for the 18+ agreement and a new PIN; no PIN, no adult sites',
  { skip },
  async () => {
    const page = await chrome.browser.newPage();
    await page.evaluateOnNewDocument(adultApp, '');
    await page.goto(chrome.base + '/app/start.html');
    await page.waitForFunction(() => !!document.getElementById('adulton'));
    await page.evaluate(() => document.getElementById('adulton').click());
    await page.waitForFunction(() => document.getElementById('dlg').open);
    assert.match(await page.$eval('#dlgtext', e => e.textContent), /18 and over.*Choose a 4-digit PIN/);
    await page.click('#dlgacts button:last-child'); // no PIN typed
    await page.waitForFunction(() => /must be 4 digits/.test(document.getElementById('dlgtext').textContent));
    assert.deepEqual(await adultShown(page), { group: false, fav: 0, home: false });
    await page.type('#dlgbody input', '4321');
    await page.click('#dlgacts button:last-child');
    await page.waitForFunction(() => !!document.querySelector('#adultsites .tile'), { timeout: 20000 });
    await page.close();
  },
);

test('saving a video already saved under another link warns first; History lists newest first', { skip }, async () => {
  const page = await chrome.browser.newPage();
  await page.evaluateOnNewDocument(() => {
    window.__calls = [];
    window.__xrvpApp = async (action, arg) => {
      window.__calls.push(action);
      if (action === 'favs')
        return [{ name: 'Swiss Alps Hike: North Face Trail (8K VR180)', url: 'https://other.example/alps' }];
      if (action === 'history')
        return [
          { name: 'Old', url: 'https://a.example/1' },
          { name: 'New', url: 'https://a.example/2' },
        ];
      return action === 'errors' ? [] : 'ok';
    };
  });
  await page.goto(chrome.base + '/app/start.html');
  await page.waitForFunction(() => document.querySelectorAll('#histlist .tile').length === 2); // the default wait: the build PCs can be slow
  assert.deepEqual(await page.$$eval('#histlist .tile b', bs => bs.map(b => b.textContent)), ['New', 'Old']);
  // The same hike from YouTube: the warning, with the saved one's link; nothing saved yet.
  await page.evaluate(() =>
    [...document.querySelectorAll('#vrrec .tile')]
      .find(t => /North Face/.test(t.textContent))
      .querySelector('.heart')
      .click(),
  );
  await page.waitForFunction(() => document.getElementById('dlg').open);
  assert.equal(await page.$eval('#dlgtitle', e => e.textContent), 'Saved before');
  assert.equal(await page.$eval('#dlgbody a', a => a.href), 'https://other.example/alps');
  assert.equal(await page.evaluate(() => window.__calls.includes('fav')), false);
  await page.click('#dlgacts button:last-child'); // Save anyway
  await page.waitForFunction(() => window.__calls.includes('fav'));
  await page.close();
});
