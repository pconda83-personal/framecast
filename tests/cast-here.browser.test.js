// Cast here: casting from a tab of your own Chrome (the Computer Browser): waiting for SteamVR and your click.
// In a real (hidden) Chrome; skipped if it isn't installed. The pages and the pretend headset: tests/in-browser/.
const test = require('node:test');
const assert = require('node:assert/strict');
const { chrome, skip, pageScript, stepsShown } = require('./in-browser/page');

test(
  'Cast here, no fresh press (the page just reloaded): the panel shows, SteamVR starts then; one click on the video casts (Go straight to VR: a countdown, then any click)',
  { skip },
  async () => {
    for (const straight of [true, false]) {
      const page = await chrome.browser.newPage();
      await page.evaluateOnNewDocument(straight => {
        window.__xrvpCastHere = true;
        window.__vr = 0;
        window.__asked = [];
        // 6 s: longer than Chrome counts the test's own call as a click (5 s)
        window.__xrvpApp = async (action, arg) => {
          if (action === 'ready') return 'ok'; // the extension: app open, up to date
          window.__asked.push(action + (arg === 'early' ? ':early' : ''));
          return action === 'settings' ? { straight, countdown: 6 } : null;
        };
        Object.defineProperty(navigator, 'xr', {
          value: {
            isSessionSupported: async () => true,
            requestSession: async mode => {
              window.__vr += !navigator.userActivation.isActive ? 100 : mode === 'immersive-vr' ? 1 : 0;
              throw new DOMException('stop here', 'NotSupportedError');
            },
          },
        }); // 100: Chrome would refuse (no recent click)
      }, straight);
      await page.evaluateOnNewDocument(pageScript);
      await page.setViewport({ width: 1600, height: 900 }); // room beside the 1280×720 video to click
      await page.goto(chrome.base + '/video');
      await page.waitForFunction(() => document.querySelector('[data-xrvp]'), { timeout: 20000 });
      await new Promise(r => setTimeout(r, 1000));
      const shown = () => page.evaluate(() => document.querySelector('[data-xrvp]').style.display !== 'none');
      const panel = q =>
        page.evaluate(q => {
          const el = document.querySelector('[data-xrvp]').shadowRoot.querySelector(q);
          return el.style.display === '' ? el.textContent : null;
        }, q);
      assert.equal(await shown(), false, 'not shown until you press the button');
      // What the extension does, without your press still counting (evaluate counts as a click for 5 s).
      await new Promise(r => setTimeout(r, 5500));
      const cdp = await page.createCDPSession();
      await cdp.send('Runtime.evaluate', { expression: 'void window.__xrvp.show()', userGesture: false });
      assert.equal(await shown(), true);
      assert.ok(
        await page.evaluate(() => window.__asked.includes('startsteamvr:early')),
        'SteamVR is started at once, ready by your click',
      );
      const counted = await page
        .waitForFunction(
          () => document.querySelector('[data-xrvp]').shadowRoot.querySelector('.countdown').style.display === '',
          { timeout: 10000 },
        )
        .then(
          () => true,
          () => false,
        );
      assert.equal(counted, straight, straight ? 'the countdown runs' : 'setting off: no countdown');
      await new Promise(r => setTimeout(r, 6500));
      assert.equal(await page.evaluate(() => window.__vr), 0, 'no click on the page yet: VR is not asked for');
      assert.match(
        await panel('.msg'),
        straight ? /Click anywhere on the page to start VR/ : /Click the video to watch it in VR/,
      );
      await page.mouse.click(1400, 800); // your click on the page, beside the video (the panel is top right)
      await new Promise(r => setTimeout(r, 400));
      assert.equal(
        await page.evaluate(() => window.__vr),
        straight ? 1 : 0,
        straight ? 'any click starts VR' : 'a click beside the video stays yours',
      );
      if (!straight) {
        await page.mouse.click(200, 100); // your click on the video
        await new Promise(r => setTimeout(r, 400));
        assert.equal(await page.evaluate(() => window.__vr), 1, 'a click on the video starts VR');
        await page.mouse.click(200, 100);
        await new Promise(r => setTimeout(r, 400));
        assert.equal(
          await page.evaluate(() => window.__vr),
          1,
          "only once: a later click on the video is the site's again",
        );
      }
      await page.close();
    }
  },
);

test(
  'Cast here, SteamVR still starting at your click: the panel says so, and your next click on the video tries again',
  { skip },
  async () => {
    const page = await chrome.browser.newPage();
    await page.evaluateOnNewDocument(() => {
      window.__xrvpCastHere = true;
      window.__tries = 0;
      window.__xrvpApp = async action => {
        if (action === 'ready') return 'ok';
        if (action === 'startsteamvr') {
          window.__tries++;
          return 'starting';
        }
        return action === 'settings' ? { straight: false } : null;
      };
      Object.defineProperty(navigator, 'xr', { value: { isSessionSupported: async () => false } }); // no headset yet
    });
    await page.evaluateOnNewDocument(pageScript);
    await page.setViewport({ width: 1600, height: 900 });
    await page.goto(chrome.base + '/video');
    await page.waitForFunction(() => document.querySelector('[data-xrvp]'), { timeout: 20000 });
    await page.evaluate(() => {
      window.__xrvp.show();
    });
    const msg = () =>
      page.evaluate(() => document.querySelector('[data-xrvp]').shadowRoot.querySelector('.msg').textContent);
    await page.waitForFunction(
      () => /Click the video/.test(document.querySelector('[data-xrvp]').shadowRoot.querySelector('.msg').textContent),
      { timeout: 20000 },
    );
    const early = await page.evaluate(() => window.__tries); // the button's early start
    await page.mouse.click(200, 100);
    await page.waitForFunction(
      () =>
        /SteamVR is starting/.test(document.querySelector('[data-xrvp]').shadowRoot.querySelector('.msg').textContent),
      { timeout: 20000 },
    );
    assert.match(await msg(), /click the video to watch it in VR/);
    await page.mouse.click(200, 100); // once SteamVR shows: click again
    await page.waitForFunction(n => window.__tries > n + 1, { timeout: 20000 }, early);
    await page.close();
  },
);

test(
  'Cast here, SteamVR off when you press the button: no click is asked for until Chrome sees the headset',
  { skip },
  async () => {
    const page = await chrome.browser.newPage();
    await page.evaluateOnNewDocument(() => {
      window.__xrvpCastHere = true;
      window.__vr = 0;
      window.__sees = false;
      window.__status = { steamvr: 'off', headset: '' };
      window.__xrvpApp = async action =>
        action === 'ready'
          ? 'ok'
          : action === 'vrstatus'
            ? window.__status
            : action === 'settings'
              ? { straight: false }
              : null;
      Object.defineProperty(navigator, 'xr', {
        value: {
          isSessionSupported: async () => window.__sees,
          requestSession: async mode => {
            if (mode === 'immersive-vr') window.__vr++;
            throw new DOMException('stop here', 'NotSupportedError');
          },
        },
      });
    });
    await page.evaluateOnNewDocument(pageScript);
    await page.setViewport({ width: 1600, height: 900 });
    await page.goto(chrome.base + '/video');
    await page.waitForFunction(() => document.querySelector('[data-xrvp]'), { timeout: 20000 });
    await page.evaluate(() => {
      window.__xrvp.show();
    });
    const says = words =>
      page.waitForFunction(
        w => document.querySelector('[data-xrvp]').shadowRoot.querySelector('.msg').textContent.includes(w),
        { timeout: 20000 },
        words,
      );
    await says('Starting SteamVR');
    await page.mouse.click(200, 100); // too early: the site's click, no failed start
    await page.evaluate(() => {
      window.__status = { steamvr: 'on', headset: 'off' };
    });
    await says('Turn on your headset');
    await page.evaluate(() => {
      window.__status = { steamvr: 'on', headset: 'on' };
    });
    await says('Getting VR ready');
    assert.equal(await page.evaluate(() => window.__vr), 0, 'VR not tried before the headset is seen');
    await page.evaluate(() => {
      window.__sees = true;
    });
    await says('Click the video to watch it in VR');
    await page.mouse.click(200, 100);
    await page.waitForFunction(() => window.__vr === 1, { timeout: 20000 }); // the first click after that starts VR
    await page.close();
  },
);

test('Cast here, Steam closed: the panel says Steam is the problem, not the headset', { skip }, async () => {
  const page = await chrome.browser.newPage();
  await page.evaluateOnNewDocument(() => {
    window.__xrvpCastHere = true;
    window.__status = { steamvr: 'on', headset: 'off', steam: 'off' };
    window.__xrvpApp = async action =>
      action === 'ready'
        ? 'ok'
        : action === 'vrstatus'
          ? window.__status
          : action === 'settings'
            ? { straight: false }
            : null;
    Object.defineProperty(navigator, 'xr', { value: { isSessionSupported: async () => false } });
  });
  await page.evaluateOnNewDocument(pageScript);
  await page.goto(chrome.base + '/video');
  await page.waitForFunction(() => document.querySelector('[data-xrvp]'), { timeout: 20000 });
  await page.evaluate(() => {
    window.__xrvp.show();
  });
  const says = words =>
    page.waitForFunction(
      w => document.querySelector('[data-xrvp]').shadowRoot.querySelector('.msg').textContent.includes(w),
      { timeout: 20000 },
      words,
    );
  await says('Steam is closed');
  await page.evaluate(() => {
    window.__status = { steamvr: 'off', headset: '', steam: 'signin' };
  });
  await says('sign in');
  await page.evaluate(() => {
    window.__status = { steamvr: 'on', headset: 'off', steam: 'on' };
  });
  await says('Turn on your headset');
  await page.close();
});

test(
  'Cast here, Cast in VR pressed while waiting for the headset: it keeps waiting, and still says when to click',
  { skip },
  async () => {
    const page = await chrome.browser.newPage();
    await page.evaluateOnNewDocument(() => {
      window.__xrvpCastHere = true;
      window.__vr = 0;
      window.__sees = false;
      window.__xrvpApp = async action =>
        action === 'ready'
          ? 'ok'
          : action === 'vrstatus'
            ? { steamvr: 'on', headset: 'off', steam: 'on' }
            : action === 'startsteamvr'
              ? 'noheadset'
              : action === 'settings'
                ? { straight: false }
                : null;
      Object.defineProperty(navigator, 'xr', {
        value: {
          isSessionSupported: async () => window.__sees,
          requestSession: async mode => {
            if (mode === 'immersive-vr') window.__vr++;
            throw new DOMException('stop here', 'NotSupportedError');
          },
        },
      });
    });
    await page.evaluateOnNewDocument(pageScript);
    await page.setViewport({ width: 1600, height: 900 });
    await page.goto(chrome.base + '/video');
    await page.waitForFunction(() => document.querySelector('[data-xrvp]'), { timeout: 20000 });
    await page.evaluate(() => {
      window.__xrvp.show();
    });
    const says = words =>
      page.waitForFunction(
        w => document.querySelector('[data-xrvp]').shadowRoot.querySelector('.msg').textContent.includes(w),
        { timeout: 20000 },
        words,
      );
    await says('Turn on your headset');
    await page.evaluate(() =>
      [...document.querySelector('[data-xrvp]').shadowRoot.querySelectorAll('button')]
        .find(b => /Cast in VR/.test(b.textContent))
        .click(),
    );
    await new Promise(r => setTimeout(r, 5000)); // longer than a failed try takes (4 s)
    await says('This says when to click');
    await page.evaluate(() => {
      window.__sees = true;
    });
    await says('Click the video to watch it in VR');
    await page.mouse.click(200, 100);
    await page.waitForFunction(() => window.__vr === 1, { timeout: 20000 });
    await page.close();
  },
);

test(
  'Cast here, Chrome opened before SteamVR: it is reconnected once, by itself, and then you are asked for the click',
  { skip },
  async () => {
    const page = await chrome.browser.newPage();
    await page.evaluateOnNewDocument(() => {
      window.__xrvpCastHere = true;
      window.__sees = false;
      window.__reconnects = 0;
      window.__xrvpApp = async action => {
        if (action === 'reconnectvr') {
          window.__reconnects++;
          setTimeout(() => {
            window.__sees = true;
          }, 2500);
          return 'ok';
        }
        return action === 'ready'
          ? 'ok'
          : action === 'vrstatus'
            ? { steamvr: 'on', headset: 'on', steam: 'on' }
            : action === 'settings'
              ? { straight: false }
              : null;
      };
      Object.defineProperty(navigator, 'xr', { value: { isSessionSupported: async () => window.__sees } });
    });
    await page.evaluateOnNewDocument(pageScript);
    await page.goto(chrome.base + '/video');
    await page.waitForFunction(() => document.querySelector('[data-xrvp]'), { timeout: 20000 });
    await page.evaluate(() => {
      window.__xrvp.show();
    });
    const says = words =>
      page.waitForFunction(
        w => document.querySelector('[data-xrvp]').shadowRoot.querySelector('.msg').textContent.includes(w),
        { timeout: 20000 },
        words,
      );
    await says('Connecting your browser to VR');
    await says('Click the video to watch it in VR');
    assert.equal(await page.evaluate(() => window.__reconnects), 1);
    await page.close();
  },
);

test(
  'Cast here, headset connected but Chrome never sees it: the panel offers to restart the browser; missing SteamVR says so',
  { skip },
  async () => {
    for (const [status, words, restart] of [
      [{ steamvr: 'on', headset: 'on' }, 'your browser can’t see it', true],
      [{ steamvr: 'missing', headset: '' }, 'isn’t installed', false],
    ]) {
      const page = await chrome.browser.newPage();
      await page.evaluateOnNewDocument(status => {
        window.__xrvpCastHere = true;
        window.__xrvpApp = async action =>
          action === 'ready'
            ? 'ok'
            : action === 'vrstatus'
              ? status
              : action === 'settings'
                ? { straight: false }
                : null;
        Object.defineProperty(navigator, 'xr', { value: { isSessionSupported: async () => false } });
      }, status);
      await page.evaluateOnNewDocument(pageScript);
      await page.setViewport({ width: 1600, height: 900 });
      await page.goto(chrome.base + '/video');
      await page.waitForFunction(() => document.querySelector('[data-xrvp]'), { timeout: 20000 });
      await page.evaluate(() => {
        window.__xrvp.show();
      });
      await page.waitForFunction(
        w => document.querySelector('[data-xrvp]').shadowRoot.querySelector('.msg').textContent.includes(w),
        { timeout: 25000 },
        words,
      );
      await new Promise(r => setTimeout(r, 300));
      assert.equal(
        await page.evaluate(
          () => document.querySelector('[data-xrvp]').shadowRoot.querySelector('.restart').style.display !== 'none',
        ),
        restart,
      );
      await page.close();
    }
  },
);

test(
  "Cast here, first VR on a site: the panel says to choose Allow in Chrome's question, and how to undo Block; once VR started there, neither",
  { skip },
  async () => {
    const page = await chrome.browser.newPage();
    await page.evaluateOnNewDocument(() => {
      window.__xrvpCastHere = true;
      window.__said = [];
      window.__xrvpApp = async action =>
        action === 'ready' ? 'ok' : action === 'settings' ? { straight: false } : null;
      const msg = () => document.querySelector('[data-xrvp]').shadowRoot.querySelector('.msg').textContent;
      // Chrome's question shows now (open 1.5 s, the panel refreshing meanwhile): note what the panel says
      // as it closes. The fake session then stops the start.
      Object.defineProperty(navigator, 'xr', {
        value: {
          isSessionSupported: async mode => mode !== 'immersive-ar', // a headset without passthrough
          requestSession: async () => {
            await new Promise(r => setTimeout(r, 1500));
            window.__said.push(msg());
            if ([1, 4].includes(window.__said.length)) throw new DOMException('stop here', 'NotSupportedError');
            return {};
          },
        },
      });
    });
    await page.evaluateOnNewDocument(pageScript);
    await page.setViewport({ width: 1600, height: 900 }); // wide: the test video isn't "only a small video" (that message would cover these)
    await page.goto(chrome.base + '/video');
    await page.waitForFunction(() => document.querySelector('[data-xrvp]'), { timeout: 20000 });
    await page.evaluate(() => {
      localStorage.removeItem('xrvpPlainAllowed');
    }); // other tests start VR on this site too
    await new Promise(r => setTimeout(r, 5500)); // no fresh press (evaluate counts as a click for 5 s): the panel asks for one
    await (
      await page.createCDPSession()
    ).send('Runtime.evaluate', { expression: 'void window.__xrvp.show()', userGesture: false });
    await page.waitForFunction(
      () => /Click the video/.test(document.querySelector('[data-xrvp]').shadowRoot.querySelector('.msg').textContent),
      { timeout: 20000 },
    ); // ready, as you see it
    const press = async n => {
      await page.waitForFunction(
        () => !document.querySelector('[data-xrvp]').shadowRoot.querySelector('.go').disabled,
        { timeout: 20000 },
      );
      await page.evaluate(() => document.querySelector('[data-xrvp]').shadowRoot.querySelector('.go').click());
      await page.waitForFunction(k => window.__said.length >= k, { timeout: 20000 }, n);
    };
    const shown = () =>
      page.evaluate(() => {
        const r = document.querySelector('[data-xrvp]').shadowRoot;
        return {
          msg: r.querySelector('.msg').textContent,
          restart: r.querySelector('.restart').style.display !== 'none',
        };
      });
    await press(1); // VR didn't start (Block, or no VR): still asked next time
    await page.waitForFunction(
      () =>
        /Chrome didn’t start VR/.test(
          document.querySelector('[data-xrvp]').shadowRoot.querySelector('.msg').textContent,
        ),
      { timeout: 20000 },
    );
    assert.match((await shown()).msg, /chose Block.*set Virtual reality and Augmented reality to Allow/);
    assert.ok((await shown()).restart, 'Restart your browser is there too');
    assert.equal(await page.evaluate(() => localStorage.getItem('xrvpPlainAllowed')), null);
    await press(2); // VR started this time
    await page.waitForFunction(() => localStorage.getItem('xrvpPlainAllowed') === '1', { timeout: 20000 });
    await press(3);
    const said = await page.evaluate(() => window.__said);
    assert.deepEqual(said.slice(0, 2), [
      'Chrome asks once for this site: choose Allow.',
      'Chrome asks once for this site: choose Allow.',
    ]);
    assert.doesNotMatch(said[2], /choose Allow/, 'VR started here once: no hint');
    await press(4); // VR started here before, so not a Block: the lost-link message
    await page.waitForFunction(
      () =>
        /doesn’t see the headset/.test(
          document.querySelector('[data-xrvp]').shadowRoot.querySelector('.msg').textContent,
        ),
      { timeout: 20000 },
    );
    await page.close();
  },
);

test(
  'Cast here, your Chrome open across a SteamVR restart: the panel restarts it first (if you say yes), else carries on',
  { skip },
  async () => {
    for (const [stale, yes] of [
      [true, true],
      [true, false],
      [false, false],
    ]) {
      const page = await chrome.browser.newPage();
      await page.evaluateOnNewDocument(
        (stale, yes) => {
          window.__xrvpCastHere = true;
          window.__asked = [];
          Object.defineProperty(navigator, 'xr', { value: { isSessionSupported: async () => false } }); // its link is broken: it sees no headset
          window.__xrvpApp = async (action, arg) => {
            window.__asked.push([action, arg === undefined ? null : arg]);
            if (action === 'stalechrome') return stale;
            if (action === 'restartbrowser') return yes ? 'ok' : null; // null: you said no
            return action === 'settings' ? { straight: false } : null;
          };
        },
        stale,
        yes,
      );
      await page.evaluateOnNewDocument(pageScript);
      await page.setViewport({ width: 1600, height: 900 });
      await page.goto(chrome.base + '/video');
      await page.waitForFunction(() => document.querySelector('[data-xrvp]'), { timeout: 20000 });
      await page.evaluate(() => {
        window.__xrvp.show();
      });
      if (stale && yes)
        await page.waitForFunction(() => window.__asked.some(([a]) => a === 'restartbrowser'), { timeout: 20000 });
      else
        await page.waitForFunction(
          () =>
            /Click the video/.test(document.querySelector('[data-xrvp]').shadowRoot.querySelector('.msg').textContent),
          { timeout: 20000 },
        );
      await new Promise(r => setTimeout(r, 300));
      const asked = (await page.evaluate(() => window.__asked)).filter(
        ([a]) => !['vrstatus', 'font', 'settings', 'saved', 'isadult', 'thumb', 'fromchrome', 'log'].includes(a),
      );
      const names = asked.map(([a, g]) => (a === 'problem' ? 'problem:' + g.kind : g ? a + ':' + g : a));
      // presscast: was this video picked in Framecast? Then the app presses Cast in VR (app/youtube.js).
      if (names.at(-1).startsWith('presscast:xrvp-cast-')) names[names.length - 1] = 'presscast';
      if (!stale) assert.deepEqual(names, ['stalechrome', 'startsteamvr:early', 'presscast']);
      else if (yes) {
        assert.deepEqual(
          names,
          ['stalechrome', 'problem:stalelink', 'restartbrowser:stalelink'],
          'restarted before SteamVR is started',
        );
        assert.equal(
          await page.evaluate(() => sessionStorage.getItem('xrvpShowFor')),
          await page.evaluate(() => location.href),
          'the panel shows again once your tabs are back',
        );
      } else {
        assert.deepEqual(names, [
          'stalechrome',
          'problem:stalelink',
          'restartbrowser:stalelink',
          'startsteamvr:early',
          'presscast',
        ]);
        assert.equal(await page.evaluate(() => sessionStorage.getItem('xrvpShowFor')), null);
      }
      await page.close();
    }
  },
);

test(
  'Cast here, headset off at your click: the panel says to turn it on, and your next click on the video tries again',
  { skip },
  async () => {
    const page = await chrome.browser.newPage();
    await page.evaluateOnNewDocument(() => {
      window.__xrvpCastHere = true;
      window.__tries = 0;
      window.__asked = [];
      window.__xrvpApp = async (action, arg) => {
        if (action === 'ready') return 'ok';
        window.__asked.push(action);
        if (action === 'startsteamvr') {
          window.__tries++;
          return arg === 'early' ? 'running' : 'noheadset';
        }
        return action === 'settings' ? { straight: false } : null;
      };
      Object.defineProperty(navigator, 'xr', { value: { isSessionSupported: async () => false } }); // headset off
    });
    await page.evaluateOnNewDocument(pageScript);
    await page.setViewport({ width: 1600, height: 900 });
    await page.goto(chrome.base + '/video');
    await page.waitForFunction(() => document.querySelector('[data-xrvp]'), { timeout: 20000 });
    await page.evaluate(() => {
      window.__xrvp.show();
    });
    const msg = () =>
      page.evaluate(() => document.querySelector('[data-xrvp]').shadowRoot.querySelector('.msg').textContent);
    await page.waitForFunction(
      () => /Click the video/.test(document.querySelector('[data-xrvp]').shadowRoot.querySelector('.msg').textContent),
      { timeout: 20000 },
    );
    const early = await page.evaluate(() => window.__tries);
    await page.mouse.click(200, 100);
    await page.waitForFunction(
      () =>
        /Turn on your headset/.test(document.querySelector('[data-xrvp]').shadowRoot.querySelector('.msg').textContent),
      { timeout: 20000 },
    );
    assert.match(await msg(), /click the video to watch it in VR/);
    assert.equal(
      await page.evaluate(
        () => getComputedStyle(document.querySelector('[data-xrvp]').shadowRoot.querySelector('.restart')).display,
      ),
      'none',
      'no Restart my browser',
    );
    await page.mouse.click(200, 100); // headset on: click again
    await page.waitForFunction(n => window.__tries > n + 1, { timeout: 20000 }, early);
    await page.close();
  },
);

test(
  'Cast here, first cast on a site: ONE question, for plain VR; passthrough is never asked for at the start',
  { skip },
  async () => {
    const page = await chrome.browser.newPage();
    await page.evaluateOnNewDocument(() => {
      window.__xrvpCastHere = true;
      window.__asked = [];
      window.__xrvpApp = async action =>
        action === 'ready' ? 'ok' : action === 'settings' ? { straight: false } : null;
      const msg = () => document.querySelector('[data-xrvp]').shadowRoot.querySelector('.msg').textContent;
      Object.defineProperty(navigator, 'xr', {
        value: {
          isSessionSupported: async () => true,
          requestSession: async mode => {
            await new Promise(r => setTimeout(r, 300)); // Chrome's question is open: what does the panel say?
            window.__asked.push([mode, /choose Allow/.test(msg())]);
            return {}; // not a real session: the start stops here
          },
        },
      });
    });
    await page.evaluateOnNewDocument(pageScript);
    await page.setViewport({ width: 1600, height: 900 });
    await page.goto(chrome.base + '/video');
    const forget = () =>
      page.evaluate(() => {
        ['xrvpARAllowed', 'xrvpARBlocked', 'xrvpPlainAllowed'].forEach(k => localStorage.removeItem(k));
        window.__asked.length = 0;
      });
    await forget();
    await page.waitForFunction(() => document.querySelector('[data-xrvp]'), { timeout: 20000 });
    await page.evaluate(() => {
      window.__xrvp.show();
    });
    const cast = async asked => {
      await page.waitForFunction(
        () => !document.querySelector('[data-xrvp]').shadowRoot.querySelector('.go').disabled,
        { timeout: 20000 },
      );
      await page.evaluate(() => {
        delete navigator.userActivation;
        document.querySelector('[data-xrvp]').shadowRoot.querySelector('.go').click();
      });
      await page.waitForFunction(
        n =>
          window.__asked.length >= n && !document.querySelector('[data-xrvp]').shadowRoot.querySelector('.go').disabled,
        { timeout: 20000 },
        asked,
      );
      return page.evaluate(() => window.__asked.splice(0));
    };
    // show() casts by itself when the evaluate above still counts as a click: wait for that try to end.
    await new Promise(r => setTimeout(r, 1500));
    await forget();
    assert.ok(
      await page.evaluate(() => !document.querySelector('[data-xrvp]').shadowRoot.querySelector('.allowar')),
      'no separate button',
    );
    assert.deepEqual(await cast(1), [['immersive-vr', true]], 'one question, and the panel says to choose Allow');
    assert.deepEqual(await cast(1), [['immersive-vr', false]], 'next time: no hint, straight to VR');
    await page.close();
  },
);

test(
  'Cast here, no video: the steps are in your Computer Browser (Reload there), never "Open in Computer Browser"',
  { skip },
  async () => {
    const page = await chrome.browser.newPage();
    await page.evaluateOnNewDocument(u => {
      window.__xrvpCastHere = true;
      window.__xrvpShown = true;
      window.__xrvpApp = async () => null;
      if (!sessionStorage.getItem('xrvpSteps:' + u))
        sessionStorage.setItem('xrvpSteps:' + u, JSON.stringify({ tried: ['pick'], said: [], quiet: [] })); // Pick a video: done
    }, chrome.base + '/novideo');
    await page.evaluateOnNewDocument(pageScript);
    await page.goto(chrome.base + '/novideo');
    const stepsOpen = () =>
      page.waitForFunction(
        () => document.querySelector('[data-xrvp]')?.shadowRoot?.querySelector('.steps')?.style.display === '',
        { timeout: 20000 },
      );
    await stepsOpen();
    let got = await stepsShown(page);
    assert.equal(got.next, '↻ Reload');
    assert.match(got.where, /In Computer Browser/);
    await Promise.all([
      page.waitForNavigation(),
      page.evaluate(() => document.querySelector('[data-xrvp]').shadowRoot.querySelector('.sp-next').click()),
    ]);
    await stepsOpen();
    got = await stepsShown(page);
    assert.equal(got.next, '← Go back', 'next is Go back: no Open in Computer Browser, you are in it');
    await page.close();
  },
);

test(
  'Cast here, a protected video: Watch on the big screen, first in the steps and from Cast in VR (full screen, the app opens the SteamVR desktop view)',
  { skip },
  async () => {
    const page = await chrome.browser.newPage();
    await page.evaluateOnNewDocument(() => {
      window.__xrvpCastHere = true;
      window.__xrvpShown = true;
      window.asked = [];
      window.counted = [];
      Object.defineProperty(navigator, 'xr', { value: { isSessionSupported: async () => false } }); // not this PC's real headset, if one is on
      window.__xrvpApp = async (action, arg) => {
        window.asked.push(action);
        if (action === 'problem') window.counted.push(arg.kind + (arg.fix ? '.' + arg.fix : ''));
        return null;
      };
      Object.defineProperty(HTMLMediaElement.prototype, 'mediaKeys', { get: () => ({}) }); // as if DRM-protected
    });
    await page.evaluateOnNewDocument(pageScript);
    await page.goto(chrome.base + '/video');
    await page.waitForFunction(
      () => document.querySelector('[data-xrvp]')?.shadowRoot?.querySelector('.steps')?.style.display === '',
      { timeout: 20000 },
    );
    const got = await stepsShown(page);
    assert.equal(got.next, '⛶ Watch on the big screen');
    assert.match(got.where, /In Computer Browser/);
    assert.equal(
      await page.evaluate(
        () => document.querySelector('[data-xrvp]').shadowRoot.querySelector('.saverow').style.display,
      ),
      'none',
      'no Favourite, Like or Private for a protected video (it usually needs a sign-in)',
    );
    await page.evaluate(() => document.querySelector('[data-xrvp]').shadowRoot.querySelector('.sp-next').click());
    await page.waitForFunction(() => window.asked.includes('bigscreen') && document.fullscreenElement, {
      timeout: 20000,
    });
    assert.equal(
      await page.evaluate(() => document.fullscreenElement.tagName),
      'VIDEO',
      'the player (here just the video) is full screen',
    );
    assert.deepEqual(
      await page.evaluate(() => window.counted),
      ['drm', 'drm.bigscreen'],
      'counted: the card once, then the fix pressed',
    );
    // Cast in VR on a protected video does the same, and says what to do.
    await page.evaluate(() => document.exitFullscreen());
    await page.evaluate(() => {
      window.asked = [];
      const go = document.querySelector('[data-xrvp]').shadowRoot.querySelector('.go');
      go.style.display = '';
      go.disabled = false;
      go.click();
    });
    await page.waitForFunction(() => window.asked.includes('bigscreen'), { timeout: 20000 });
    assert.match(
      await page.evaluate(() => document.querySelector('[data-xrvp]').shadowRoot.textContent),
      /Put on your headset/,
    );
    assert.ok(!(await page.evaluate(() => window.asked.includes('vrstarting'))), 'VR itself is not tried');
    await page.close();
  },
);

// Cast in VR pressed during an ad, with Skip ads on or off. __vr: how often VR was asked for.
async function castDuringAd(skipads) {
  const page = await chrome.browser.newPage();
  await page.evaluateOnNewDocument(skipads => {
    window.__xrvpCastHere = true;
    window.__vr = 0;
    window.__asked = [];
    window.__xrvpApp = async action => {
      if (action === 'ready') return 'ok';
      window.__asked.push(action);
      return action === 'settings' ? { skipads } : null;
    };
    Object.defineProperty(navigator, 'xr', {
      value: {
        isSessionSupported: async () => true,
        requestSession: async () => {
          window.__vr++;
          throw new DOMException('stop here', 'NotSupportedError');
        },
      },
    });
  }, skipads);
  await page.evaluateOnNewDocument(pageScript);
  await page.goto(chrome.base + '/video');
  await page.waitForFunction(() => document.querySelector('[data-xrvp]'), { timeout: 20000 });
  await page.evaluate(() => {
    document.body.insertAdjacentHTML('beforeend', '<div id="movie_player" class="ad-showing"></div>');
    window.__go = document.querySelector('[data-xrvp]').shadowRoot.querySelector('.go');
    window.__xrvp.loading(false);
  });
  await page.waitForFunction(() => !window.__go.disabled, { timeout: 20000 });
  await page.evaluate(() => window.__go.click());
  return page;
}

test(
  'ads: Skip ads off: Cast in VR waits for the ad, says so, and VR starts by itself after it',
  { skip },
  async () => {
    const page = await castDuringAd(false);
    await new Promise(r => setTimeout(r, 4500));
    const now = await page.evaluate(() => ({
      vr: window.__vr,
      button: window.__go.textContent,
      off: window.__go.disabled,
      words: window.__go.getRootNode().querySelector('.msg').textContent,
      kept: window.__asked.filter(a => a === 'keeppress').length,
    }));
    assert.equal(now.vr, 0, 'not during the ad');
    assert.equal(now.button, 'Waiting for the ad…');
    assert.equal(now.off, true, 'one press is enough');
    assert.match(now.words, /VR starts by itself when it’s over/);
    assert.ok(now.kept >= 2, 'your press is kept every 2 seconds');
    // Two ads in a row, with a short gap: still waiting.
    await page.evaluate(async () => {
      const ad = document.querySelector('.ad-showing');
      ad.className = '';
      await new Promise(r => setTimeout(r, 400));
      ad.className = 'ad-showing';
    });
    await new Promise(r => setTimeout(r, 1500));
    assert.equal(await page.evaluate(() => window.__vr), 0, 'the second ad counts too');
    await page.evaluate(() => document.querySelector('.ad-showing').remove());
    await page.waitForFunction(() => window.__vr > 0, { timeout: 10000 });
    await page.close();
  },
);

test('ads: Skip ads on: Cast in VR does not wait for the ad', { skip }, async () => {
  const page = await castDuringAd(true);
  await page.waitForFunction(() => window.__vr > 0, { timeout: 10000 });
  assert.ok(await page.evaluate(() => !!document.querySelector('.ad-showing')), 'the ad is still on');
  assert.ok(!(await page.evaluate(() => window.__asked.includes('keeppress'))));
  await page.close();
});

test(
  'ads: pressing Skip yourself while the panel waits for your click skips the ad, and starts no VR',
  { skip },
  async () => {
    const page = await castDuringAd(true);
    await page.waitForFunction(() => window.__vr > 0, { timeout: 10000 });
    // From here on without puppeteer's evaluate, which counts as a press for 5 s; then the panel waits for a click.
    const cdp = await page.createCDPSession();
    const see = async expression =>
      (await cdp.send('Runtime.evaluate', { expression, userGesture: false, returnByValue: true })).result.value;
    await see(`(({ x, y }) => document.body.insertAdjacentHTML('beforeend',
    '<button class="ytp-skip-ad-button" onclick="window.skipped = true" style="position:fixed;z-index:9;width:90px;height:40px;left:' +
      (x + 20) + 'px;top:' + (y + 20) + 'px">Skip</button>'))(document.querySelector('video').getBoundingClientRect())`);
    const { x, y } = await see(
      "(r => ({ x: r.x + 45, y: r.y + 20 }))(document.querySelector('.ytp-skip-ad-button').getBoundingClientRect())",
    );
    await new Promise(r => setTimeout(r, 5500));
    await see('void window.__xrvp.show()');
    const words = () => see("window.__go.getRootNode().querySelector('.msg').textContent");
    for (let i = 0; i < 100 && !/Click the video/.test(await words()); i++) await new Promise(r => setTimeout(r, 100));
    assert.match(await words(), /Click the video/);
    const before = await see('window.__vr');
    await page.mouse.click(x, y);
    await new Promise(r => setTimeout(r, 500));
    assert.equal(await see('window.skipped'), true, 'YouTube got your press');
    assert.equal(await see('window.__vr'), before);
    await page.close();
  },
);
