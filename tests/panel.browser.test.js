// The Cast in VR panel and the browser bar on a page: what they show, and what each button does.
// In a real (hidden) Chrome; skipped if it isn't installed. The pages and the pretend headset: tests/in-browser/.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { chrome, skip, pageScript, open, waitPanel, stepsShown } = require('./in-browser/page');

test('Cast in VR says Loading, and can not be pressed, until the video and VR are ready', { skip }, async () => {
  const page = await chrome.browser.newPage();
  await page.evaluateOnNewDocument(() => {
    window.__xrvpCastHere = true;
    const vrReady = new Promise(r => (window.__vrReady = () => r(true)));
    window.__xrvpApp = async () => null;
    Object.defineProperty(navigator, 'xr', {
      value: { isSessionSupported: () => vrReady }, // slow, as in the headset
    });
  });
  await page.evaluateOnNewDocument(pageScript);
  await page.goto(chrome.base + '/video');
  const cdp = await page.createCDPSession(); // evaluate counts as a click, which would start VR
  const ask = async expression =>
    (await cdp.send('Runtime.evaluate', { expression, userGesture: false, returnByValue: true })).result.value;
  const panel = `document.querySelector('[data-xrvp]').shadowRoot`;
  for (let i = 0; i < 80 && !(await ask(`!!document.querySelector('[data-xrvp]')`)); i++)
    await new Promise(r => setTimeout(r, 100));
  await ask('void window.__xrvp.show()');
  await new Promise(r => setTimeout(r, 1500)); // the panel has looked at the page again meanwhile
  assert.equal(await ask(`${panel}.querySelector('.go').textContent`), 'Loading the video…');
  assert.equal(await ask(`${panel}.querySelector('.go').disabled`), true);
  await ask('window.__vrReady()');
  for (
    let i = 0;
    i < 40 && !(await ask(`/Ready! Click the video/.test(${panel}.querySelector('.msg').textContent)`));
    i++
  ) {
    await ask('window.__vrReady()');
    await new Promise(r => setTimeout(r, 100));
  }
  assert.match(await ask(`${panel}.querySelector('.msg').textContent`), /Ready! Click the video/);
  assert.equal(await ask(`${panel}.querySelector('.go').textContent`), '▶ Cast in VR');
  assert.equal(await ask(`${panel}.querySelector('.go').disabled`), false);
  await page.close();
});

test('ADULT: a YouTube video with an age limit is reported to the app once, others are not', { skip }, async () => {
  const page = await chrome.browser.newPage();
  await page.evaluateOnNewDocument(pageScript);
  await page.goto(chrome.base + '/blank');
  const told = await page.evaluate(async () => {
    const said = [];
    window.__xrvpApp = async (action, arg) => {
      if (action === 'detected') said.push([arg.url, arg.video]);
      return null;
    };
    const player = Object.assign(document.createElement('div'), { id: 'movie_player' });
    document.body.append(player);
    for (const [id, safe] of [
      ['aaaaaaaaaaa', true],
      ['bbbbbbbbbbb', false],
    ]) {
      player.getPlayerResponse = () => ({
        videoDetails: { videoId: id },
        microformat: { playerMicroformatRenderer: { isFamilySafe: safe } },
      });
      await new Promise(r => setTimeout(r, 2300));
    }
    return said;
  });
  assert.deepEqual(told, [['https://www.youtube.com/watch?v=bbbbbbbbbbb', true]]);
  await page.close();
});

// The panel lives in a shadow root; its main button says what it will do.
const panelButton = page =>
  page.evaluate(() => {
    const root = document.querySelector('[data-xrvp]')?.shadowRoot;
    return root
      ? {
          go: root.querySelector('.go:not(.inchrome)').textContent,
          inChrome: root.querySelector('.inchrome').style.display !== 'none',
        }
      : null;
  });

// Problems are shown after a short wait (a robot check: 5 s, as many pass by themselves).
const waitSteps = page =>
  page
    .waitForFunction(
      () => document.querySelector('[data-xrvp]')?.shadowRoot?.querySelector('.steps')?.style.display === '',
      { timeout: 20000 },
    )
    .catch(() => {});

test(
  'Cast in VR when the window lost SteamVR: the app restarts it, or (just restarted) says to reopen Framecast',
  { skip },
  async () => {
    for (const [answer, words] of [
      ['restarting', /Restarting it, then back to this video/],
      ['recent', /Close Framecast and open it again/],
    ]) {
      const page = await chrome.browser.newPage();
      page.on('pageerror', e => {
        throw e;
      });
      await page.evaluateOnNewDocument(answer => {
        window.__reports = [];
        window.__asked = [];
        window.__xrvpApp = async (action, arg) => {
          window.__asked.push([action, arg]);
          return action === 'restartwindow' ? answer : 'ok';
        };
        window.__xrvpError = (where, e) => window.__reports.push([where, e.name]); // the error log
        // Chrome's answer after SteamVR cut it off.
        Object.defineProperty(navigator, 'xr', {
          value: {
            isSessionSupported: async () => true,
            requestSession: async () => {
              throw new DOMException('The specified session configuration is not supported.', 'NotSupportedError');
            },
          },
        });
      }, answer);
      await page.evaluateOnNewDocument(pageScript);
      await page.goto(chrome.base + '/video');
      await page.waitForFunction(
        () => {
          const g = document.querySelector('[data-xrvp]')?.shadowRoot?.querySelector('.go');
          return g && !g.disabled && /VR/.test(g.textContent);
        },
        { timeout: 20000 },
      );
      await page.evaluate(() => document.querySelector('[data-xrvp]').shadowRoot.querySelector('.go').click());
      await page.waitForFunction(
        () => document.querySelector('[data-xrvp]')?.shadowRoot?.querySelector('.msg')?.dataset.err === '1',
        { timeout: 20000 },
      );
      assert.match(
        await page.evaluate(() => document.querySelector('[data-xrvp]').shadowRoot.querySelector('.msg').textContent),
        words,
      );
      const restart = (await page.evaluate(() => window.__asked)).find(([a]) => a === 'restartwindow');
      assert.equal(restart && restart[1].url, chrome.base + '/video', 'the app reopens this page');
      assert.deepEqual(await page.evaluate(() => window.__reports), [["VR didn't load", 'NotSupportedError']]);
      await page.close();
    }
  },
);

test(
  'a page that only allows HTML through a named policy (YouTube, in your own Chrome) still gets the panel',
  { skip },
  async () => {
    const page = await chrome.browser.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.evaluateOnNewDocument(pageScript); // no setBypassCSP: the page's rules stay on, as in Cast here
    await page.goto(chrome.base + '/strict');
    await page.waitForFunction(() => document.querySelector('[data-xrvp]')?.shadowRoot?.querySelector('.go'), {
      timeout: 20000,
    });
    assert.deepEqual(errors, []);
    await page.close();
  },
);

test(
  'the panel shows whether SteamVR is on and the headset connected, and nothing when the app is not open',
  { skip },
  async () => {
    const cases = [
      [{ steamvr: 'on', headset: 'on' }, 'ok', 'Headset connected'],
      [{ steamvr: 'on', headset: 'off' }, 'warn', 'SteamVR is on · headset not connected'],
      [{ steamvr: 'on', headset: '' }, 'ok', 'SteamVR is on'],
      [{ steamvr: 'off', headset: '' }, '', 'SteamVR is off · Cast in VR starts it'],
      [{ steamvr: 'missing', headset: '' }, 'warn', 'SteamVR isn’t installed'],
      [null, null, null], // the app isn't open
    ];
    for (const [answer, cls, words] of cases) {
      const page = await chrome.browser.newPage();
      await page.evaluateOnNewDocument(answer => {
        window.__xrvpApp = async action =>
          action === 'vrstatus' ? answer : action === 'settings' ? { straight: false } : null;
      }, answer);
      await page.evaluateOnNewDocument(pageScript);
      await page.goto(chrome.base + '/video');
      await page.waitForFunction(() => document.querySelector('[data-xrvp]')?.shadowRoot?.querySelector('.vrstate'), {
        timeout: 20000,
      });
      await new Promise(r => setTimeout(r, 500));
      const st = await page.evaluate(() => {
        const el = document.querySelector('[data-xrvp]').shadowRoot.querySelector('.vrstate');
        return {
          shown: el.style.display !== 'none',
          cls: el.className.replace('vrstate', '').trim(),
          words: el.textContent,
        };
      });
      if (!answer) assert.equal(st.shown, false, 'hidden');
      else assert.deepEqual(st, { shown: true, cls, words });
      await page.close();
    }
  },
);

test(
  'Cast in VR with SteamVR off: the app is asked to start it, and the message says what to do',
  { skip },
  async () => {
    for (const [answer, words] of [
      ['started', /Starting SteamVR/],
      ['missing', /isn't installed/],
      ['noheadset', /Turn on your headset/],
    ]) {
      const page = await chrome.browser.newPage();
      await page.evaluateOnNewDocument(answer => {
        window.__asked = [];
        window.__xrvpApp = async action => {
          window.__asked.push(action);
          return action === 'startsteamvr' ? answer : 'ok';
        };
        Object.defineProperty(navigator, 'xr', { value: { isSessionSupported: async () => false } }); // no headset: SteamVR off
      }, answer);
      await page.evaluateOnNewDocument(pageScript);
      await page.goto(chrome.base + '/video');
      await page.waitForFunction(
        () => {
          const g = document.querySelector('[data-xrvp]')?.shadowRoot?.querySelector('.go');
          return g && !g.disabled && /VR/.test(g.textContent);
        },
        { timeout: 20000 },
      );
      await page.evaluate(() => document.querySelector('[data-xrvp]').shadowRoot.querySelector('.go').click());
      await page.waitForFunction(
        () => document.querySelector('[data-xrvp]')?.shadowRoot?.querySelector('.msg')?.dataset.err === '1',
        { timeout: 20000 },
      );
      assert.match(
        await page.evaluate(() => document.querySelector('[data-xrvp]').shadowRoot.querySelector('.msg').textContent),
        words,
      );
      assert.ok((await page.evaluate(() => window.__asked)).includes('startsteamvr'));
      // Nothing counted twice: the app counts these itself (steamvroff, steamvrmissing, noheadset)
      assert.ok(
        !(await page.evaluate(() => window.__asked)).includes('problem'),
        answer + ': not counted again as other',
      );
      // The headset is off: not a lost link, so no restart
      if (answer === 'noheadset')
        assert.doesNotMatch(
          await page.evaluate(() => document.querySelector('[data-xrvp]').shadowRoot.querySelector('.msg').textContent),
          /Restart/,
        );
      await page.close();
    }
  },
);

test(
  'the app\'s own home page gets no Cast in VR panel (and no "site VR button" from its own buttons)',
  { skip },
  async () => {
    const page = await chrome.browser.newPage();
    const lines = [];
    await page.exposeFunction('__xrvpLog', m => lines.push(m));
    await page.evaluateOnNewDocument(pageScript);
    await page.goto(require('url').pathToFileURL(path.join(__dirname, '..', 'app', 'start.html')).href);
    await new Promise(r => setTimeout(r, 1500)); // the panel would be built at once and checked each second
    assert.equal(await page.evaluate(() => !!document.querySelector('[data-xrvp]')), false);
    assert.ok(!lines.some(l => /site VR button/.test(l)), lines.join(' | '));
    await page.close();
  },
);

test('the Cast in VR panel: no video, an embedded player, a robot check', { skip }, async () => {
  let page = await open('/novideo', { panel: true });
  await waitPanel(page, () => document.querySelector('[data-xrvp]')?.shadowRoot?.querySelector('.go'));
  await waitPanel(page, () =>
    /Pick a video/.test(document.querySelector('[data-xrvp]')?.shadowRoot.querySelector('.go').textContent),
  );
  assert.deepEqual(await panelButton(page), { go: 'Pick a video to cast in VR', inChrome: false });
  await page.close();

  page = await open('/embed', { panel: true });
  await waitPanel(page, () =>
    /embedded/.test(document.querySelector('[data-xrvp]')?.shadowRoot?.querySelector('.go')?.textContent || ''),
  );
  assert.equal((await panelButton(page)).go, '▶ Open the embedded video');
  await page.close();

  // A robot check in English or another language: the steps say to go back to your own browser
  // (it often loops in Framecast's window). A sign-in page known by its password box: open it there.
  for (const [p, first] of [
    ['/robot', 'Open in Computer Browser'],
    ['/robot-es', 'Open in Computer Browser'],
    ['/robot-box', 'Open in Computer Browser'],
    ['/login', 'Open in Computer Browser'],
  ]) {
    page = await open(p, { panel: true });
    await waitSteps(page);
    const got = await stepsShown(page);
    assert.equal(got && got.next, first, p + ': ' + first + ' is the first step');
    assert.match(got.where, /STEP 1 · In Computer Browser/);
    await page.close();
  }
  page = await open('/quiet-captcha', { panel: true });
  await new Promise(r => setTimeout(r, 6500));
  {
    const got = await stepsShown(page); // on a slow machine "no video" may show by now: fine, it isn't the robot step
    assert.ok(
      !got || got.next === 'Pick a video on this page',
      'an invisible or far-down reCAPTCHA is not a robot check: ' + JSON.stringify(got),
    );
  }
  await page.close();
});

// Framecast Go said nothing on a page that wanted a sign-in (headset, 2026-12-26), and it has no Computer Browser to offer.
test('in Framecast Go a page that wants a sign-in or a check says so, with no word of a PC', { skip }, async () => {
  for (const address of ['/login', '/robot']) {
    const page = await chrome.browser.newPage();
    await page.evaluateOnNewDocument(`window.__xrvpAlone = window.__xrvpCastHere = true;${pageScript}`);
    await page.goto(chrome.base + address);
    await waitSteps(page);
    const panel = await page.evaluate(() => {
      const host = document.querySelector('[data-xrvp]');
      return { shown: host.style.display !== 'none', words: host.shadowRoot.querySelector('.steps').textContent };
    });
    assert.equal(panel.shown, true, address);
    assert.match(panel.words, /on this page/);
    assert.match(panel.words, /I’ll do it here/);
    assert.doesNotMatch(panel.words, /Computer Browser|Framecast Browser/);
    await page.close();
  }
});

test(
  'a page from your own Chrome that wants a sign-in goes back there; one opened in the app stays',
  { skip },
  async () => {
    for (const fromChrome of [true, false]) {
      const page = await chrome.browser.newPage();
      await page.evaluateOnNewDocument(c => {
        window.calls = [];
        window.__xrvpApp = async (a, arg) => {
          window.calls.push(a);
          return a === 'fromchrome' ? c : null;
        };
      }, fromChrome);
      await page.evaluateOnNewDocument(pageScript);
      await page.goto(chrome.base + '/login');
      await new Promise(r => setTimeout(r, 7000)); // the page waits 5 s first: many checks pass by themselves
      assert.equal(
        (await page.evaluate(() => window.calls)).includes('backtochrome'),
        fromChrome,
        'from Chrome: ' + fromChrome,
      );
      await page.close();
    }
  },
);

test(
  'a robot check on a page from your Chrome: the app is asked for its video file, and Open in Computer Browser sends you there',
  { skip },
  async () => {
    const page = await chrome.browser.newPage();
    await page.evaluateOnNewDocument(() => {
      window.calls = [];
      window.__xrvpApp = async (a, arg) => {
        window.calls.push([a, arg]);
        return a === 'fromchrome' ? true : null;
      };
    });
    await page.evaluateOnNewDocument(pageScript);
    await page.goto(chrome.base + '/robot');
    const t0 = Date.now();
    await waitSteps(page);
    assert.ok(Date.now() - t0 < 3000, 'a robot check shows at once, not after 5 seconds');
    await new Promise(r => setTimeout(r, 1500));
    assert.ok(
      !(await page.evaluate(() => window.calls.some(c => c[0] === 'backtochrome'))),
      'it does not go back by itself',
    );
    assert.ok(
      await page.evaluate(() => window.calls.some(c => c[0] === 'robotfile')),
      'it asks the app to play the video file your Chrome loaded',
    );
    assert.equal((await stepsShown(page)).next, 'Open in Computer Browser');
    assert.deepEqual((await stepsShown(page)).other, [], 'the one way out: no other buttons');
    await page.$eval('[data-xrvp]', h => h.shadowRoot.querySelector('.steps button').click());
    const sent = await page.evaluate(() => window.calls.find(c => c[0] === 'backtomine'));
    assert.ok(sent && /\/robot$/.test(sent[1]), 'asks the app to go back to your browser with this page');
    await page.close();
  },
);

// Every button on the Cast in VR panel (page/panel-look.js), with a pretend app recording what each asks it
// to do. A last check fails if a button is added to the panel without a line here.
const PANEL_BUTTONS = {
  inchrome: { calls: [['openinchrome', 'PAGE']] },
  restart: { calls: [['restartbrowser', 'lostlink']] }, // Cast here: shown when the browser lost SteamVR
  apphome: { calls: [['home', null]] },
  stopcast: { own: 'the countdown test' }, // Cancel on the countdown: needs a countdown running
  go: { page: '/embed', goes: 'https://player.invalid/embed/1' }, // no video of its own: opens the embedded player
  back: { goes: 'BACK' },
  fav: { calls: [['fav', { name: 'Hello', url: 'PAGE' }]] }, // Favourite
  like: { calls: [['like', { name: 'Hello', url: 'PAGE' }]] }, // Like
  x: {
    shows: root =>
      root.querySelector('.full').style.display === 'none' && root.querySelector('.mini').style.display === '',
  },
  adult18: { shows: root => root.querySelector('.adult18').classList.contains('on') }, // Private
};

test('every Cast in VR panel button does its job', { skip }, async t => {
  for (const [name, want] of Object.entries(PANEL_BUTTONS)) {
    await t.test(name, { skip: want.own && 'tested in ' + want.own }, async () => {
      const page = await chrome.browser.newPage();
      await page.evaluateOnNewDocument(() => {
        window.calls = [];
        window.__xrvpApp = async (action, arg) => {
          if (!['fromchrome', 'font', 'thumb', 'isadult', 'saved', 'settings', 'vrstatus', 'problem'].includes(action))
            window.calls.push([action, arg === undefined ? null : arg]);
          return null;
        };
      });
      await page.evaluateOnNewDocument(pageScript);
      if (want.goes === 'BACK') await page.goto(chrome.base + '/blank');
      await page.goto(chrome.base + (want.page || '/novideo'));
      await waitPanel(page, () => document.querySelector('[data-xrvp]')?.shadowRoot?.querySelector('.go'));
      if (want.page === '/embed')
        await waitPanel(page, () =>
          /embedded/.test(document.querySelector('[data-xrvp]').shadowRoot.querySelector('.go').textContent),
        );
      const at = page.url();
      const click = () =>
        page.evaluate(
          n =>
            document
              .querySelector('[data-xrvp]')
              .shadowRoot.querySelector('.' + n)
              .click(),
          name,
        );
      if (want.goes === 'BACK') {
        // back to the page before (it may come from Chrome's memory, not the network)
        await Promise.all([page.waitForNavigation({ timeout: 5000 }).catch(() => {}), click()]);
        assert.equal(page.url(), chrome.base + '/blank');
      } else if (want.goes) {
        // it navigates there (the address asked for; it needn't load)
        const to = want.goes === 'PAGE' ? at : want.goes;
        const [asked] = await Promise.all([
          page.waitForRequest(r => r.isNavigationRequest() && r.url() === to, { timeout: 20000 }).catch(() => null),
          click(),
        ]);
        assert.ok(asked, 'went to ' + to);
      } else {
        await click();
        await new Promise(r => setTimeout(r, 150));
        const sub = v => JSON.parse(JSON.stringify(v).replaceAll('"PAGE"', JSON.stringify(at))); // PAGE: this page's address, at any depth
        if (want.calls)
          assert.deepEqual(
            await page.evaluate(() => window.calls),
            want.calls.map(([a, g]) => [a, sub(g)]),
          );
        if (want.shows)
          assert.equal(await page.evaluate(`(${want.shows})(document.querySelector('[data-xrvp]').shadowRoot)`), true);
      }
      await page.close();
    });
  }
});

test(
  "the site's player broke: it reloads once by itself, then goes to the Computer Browser (once), and the steps never offer a fix twice",
  { skip },
  async () => {
    const page = await chrome.browser.newPage();
    page.on('pageerror', e => {
      throw e;
    });
    const asked = [];
    await page.exposeFunction('__note', (action, arg) => asked.push([action, arg]));
    await page.evaluateOnNewDocument(() => {
      window.__xrvpApp = async (action, arg) => {
        window.__note(action, arg);
        return null;
      };
    });
    await page.evaluateOnNewDocument(pageScript);
    const loads = []; // counted from the start: on a slow machine it reloads before goto returns
    page.on('load', () => loads.push(Date.now()));
    await page.goto(chrome.base + '/broken');
    await waitSteps(page);
    assert.equal(loads.length, 2, 'reloaded once by itself');
    let got = await stepsShown(page);
    assert.equal(got.next, '↻ Reload');
    assert.match(got.tried, /Reloaded once by itself/);
    assert.deepEqual(got.other, []); // one step at a time: no other ways listed
    // Still broken after the reload: the app opens it in your Computer Browser, which casts the site from then on
    assert.deepEqual(
      asked.filter(([a]) => a === 'backtomine'),
      [['backtomine', { url: chrome.base + '/broken', why: 'stops' }]],
    );
    assert.equal(
      await page.evaluate(() => document.querySelector('[data-xrvp]').shadowRoot.querySelector('.go').style.display),
      'none',
      'Cast in VR makes way for the steps',
    );
    // You press Reload: the next step is your Computer Browser, and Reload isn't offered again
    await Promise.all([
      page.waitForNavigation(),
      page.evaluate(() => document.querySelector('[data-xrvp]').shadowRoot.querySelector('.sp-next').click()),
    ]);
    await waitSteps(page);
    got = await stepsShown(page);
    assert.equal(got.next, 'Open in Computer Browser');
    assert.match(got.where, /STEP 2 · In Computer Browser/);
    assert.deepEqual(got.other, []);
    assert.match(got.tried, /Reloaded once by itself\s+✓ You reloaded the page/);
    assert.equal(asked.filter(([a]) => a === 'backtomine').length, 2, 'once per page load: this load asked again');
    // You hid the panel; auto VR gave up: the panel opens, and the steps stay instead of its message
    await page.evaluate(() => {
      const r = document.querySelector('[data-xrvp]').shadowRoot;
      r.querySelector('.x').click();
      window.__xrvp.needsYou('We couldn’t start this video in VR by ourselves.');
    });
    assert.deepEqual(
      await page.evaluate(() => {
        const r = document.querySelector('[data-xrvp]').shadowRoot;
        return [r.querySelector('.full').style.display, r.querySelector('.msg').style.display];
      }),
      ['', 'none'],
    );
    await page.close();
  },
);

test(
  'STORE: Report this problem asks for the email, and from your own Chrome says which problem showed',
  { skip },
  async () => {
    for (const castHere of [true, false]) {
      const page = await chrome.browser.newPage();
      await page.evaluateOnNewDocument(here => {
        if (here) window.__xrvpCastHere = true;
        window.__xrvpShown = true;
        window.asked = [];
        Object.defineProperty(navigator, 'xr', { value: { isSessionSupported: async () => false } }); // not this PC's real headset, if one is on
        window.__xrvpApp = async (action, arg) => {
          if (action === 'report') window.asked.push([action, arg === undefined ? null : arg]);
          return null;
        };
        Object.defineProperty(HTMLMediaElement.prototype, 'mediaKeys', { get: () => ({}) }); // as if DRM-protected
        sessionStorage.setItem(
          'xrvpSteps:' + location.href,
          JSON.stringify({ tried: ['bigscreen', 'chrome', 'back'], said: [], quiet: [] }),
        ); // the other steps are done
      }, castHere);
      await page.evaluateOnNewDocument(pageScript);
      await page.goto(chrome.base + '/video');
      await page.waitForFunction(
        () => document.querySelector('[data-xrvp]')?.shadowRoot?.querySelector('.steps')?.style.display === '',
        { timeout: 15000 },
      );
      assert.equal((await stepsShown(page)).next, 'Report this problem');
      await page.evaluate(() => document.querySelector('[data-xrvp]').shadowRoot.querySelector('.sp-next').click());
      assert.deepEqual(await page.evaluate(() => window.asked), [['report', castHere ? 'drm' : null]]);
      await page.close();
    }
  },
);

test('a page with no video says so after a while, with "Pick a video" first', { skip }, async () => {
  const page = await open('/novideo', { panel: true });
  await page.waitForFunction(
    () => document.querySelector('[data-xrvp]')?.shadowRoot?.querySelector('.steps')?.style.display === '',
    { timeout: 20000 },
  );
  const got = await stepsShown(page);
  assert.equal(got.next, 'Pick a video on this page');
  assert.deepEqual(got.other, []);
  // Picking one is yours to do on the page: the steps go, and the bar waits for you
  await page.evaluate(() => document.querySelector('[data-xrvp]').shadowRoot.querySelector('.sp-next').click());
  assert.equal(await stepsShown(page), null);
  await page.waitForFunction(
    () =>
      /Waiting for you/.test(document.querySelector('[data-xrvp-bar]').shadowRoot.querySelector('.chip').textContent),
    { timeout: 20000 },
  );
  await page.close();
});

test(
  'the browser bar: how far the page has got, its buttons, the address, and the two-browsers tip once',
  { skip },
  async () => {
    const page = await chrome.browser.newPage();
    page.on('pageerror', e => {
      throw e;
    });
    await page.evaluateOnNewDocument(() => {
      window.calls = [];
      window.__xrvpApp = async (a, arg) => {
        if (['home', 'setsetting'].includes(a)) window.calls.push([a, arg === undefined ? null : arg]);
        return a === 'settings' ? { browsertip: false } : null;
      };
    });
    await page.evaluateOnNewDocument(pageScript);
    await page.goto(chrome.base + '/video');
    const bar = () =>
      page.evaluate(() => {
        const r = document.querySelector('[data-xrvp-bar]').shadowRoot;
        return {
          chip: r.querySelector('.chip').textContent,
          url: r.querySelector('input').value,
          tip: r.querySelector('.tip').classList.contains('on'),
        };
      });
    await page.waitForFunction(
      () =>
        /Video ready/.test(document.querySelector('[data-xrvp-bar]')?.shadowRoot?.querySelector('.chip')?.textContent),
      { timeout: 20000 },
    );
    let got = await bar();
    assert.equal(got.url, chrome.base + '/video');
    assert.ok(got.tip, 'the tip shows the first time');
    assert.ok(
      await page.evaluate(() =>
        document.querySelector('[data-xrvp]').shadowRoot.querySelector('.go').classList.contains('ready'),
      ),
      'Cast in VR lights up',
    );
    const click = sel =>
      page.evaluate(s => document.querySelector('[data-xrvp-bar]').shadowRoot.querySelector(s).click(), sel);
    await click('.gotit');
    await click('.home');
    assert.deepEqual(await page.evaluate(() => window.calls), [
      ['setsetting', { name: 'browsertip', value: true }],
      ['home', null],
    ]);
    assert.equal((await bar()).tip, false);
    await click('.mark');
    assert.equal((await bar()).tip, true, 'the Framecast mark shows it again');
    // A typed address opens here (https added); a word that isn't an address goes nowhere
    const type = text =>
      page.evaluate(t => {
        const i = document.querySelector('[data-xrvp-bar]').shadowRoot.querySelector('input');
        i.value = t;
        i.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
      }, text);
    await type('hello');
    assert.equal(page.url(), chrome.base + '/video');
    const [asked] = await Promise.all([
      page.waitForRequest(r => r.isNavigationRequest(), { timeout: 20000 }).catch(() => null),
      type('example.invalid/watch'),
    ]);
    assert.equal(asked && asked.url(), 'https://example.invalid/watch');
    await page.close();
  },
);

test('the countdown before casting by itself: it goes ahead, or Cancel stops it', { skip }, async () => {
  const page = await open('/blank', { panel: true });
  await waitPanel(page, () => document.querySelector('[data-xrvp]')?.shadowRoot?.querySelector('.go'));
  const ahead = await page.evaluate(() => window.__xrvp.castSoon());
  assert.equal(ahead, true);
  const stopped = await page.evaluate(() => {
    const p = window.__xrvp.castSoon();
    document.querySelector('[data-xrvp]').shadowRoot.querySelector('.stopcast').click();
    return p;
  });
  assert.equal(stopped, false);
  assert.equal(
    await page.evaluate(
      () => document.querySelector('[data-xrvp]').shadowRoot.querySelector('.countdown').style.display,
    ),
    'none',
  );
  await page.close();
});

test('every button on the panel has a line in this test', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'page', 'panel-look.js'), 'utf8');
  const names = [...src.matchAll(/<button class="([^"]+)"/g)].map(m => m[1].split(' ').at(-1));
  assert.deepEqual(
    names.filter(n => !(n in PANEL_BUTTONS)),
    [],
    'add these buttons to PANEL_BUTTONS above',
  );
});
