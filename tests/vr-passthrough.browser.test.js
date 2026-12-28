// Passthrough: none, partial and full, with and without restarting VR. And what Cast here checks before VR.
// In a real (hidden) Chrome; skipped if it isn't installed. The pages and the pretend headset: tests/in-browser/.
const test = require('node:test');
const assert = require('node:assert/strict');
const { chrome, skip, pageScript, fakeXR, startVR, press, peek, calls, settle } = require('./in-browser/vr');
const { waitOnTimer } = require('./in-browser/chrome');

test(
  'VR starts plain (no room showing through at the start); Passthrough restarts it see-through, with Passthrough on',
  { skip },
  async () => {
    const page = await startVR({ room: false });
    assert.deepEqual(await page.evaluate(() => window.__sessions), ['immersive-vr'], 'plain VR at the start');
    const t = (await peek(page)).t;
    await press(page, 'pass:full');
    await press(page, 'pass:full'); // pressed twice: one restart
    await page.waitForFunction(() => window.__sessions.length === 2 && window.__xrvp.vrActive(), { timeout: 20000 });
    assert.deepEqual(await page.evaluate(() => window.__sessions), ['immersive-vr', 'immersive-ar']);
    await page.waitForFunction(() => window.__xrvp.vrActive().peek().see === true, { timeout: 20000 });
    assert.ok((await peek(page)).t >= t - 0.5, 'the video carries on from where it was');
    await page.close();
  },
);

test(
  'Cast here: NO PASSTHROUGH until you press it: VR starts plain, even with the room left on in an older version; then VR starts again see-through',
  { skip },
  async () => {
    const page = await startVR({ castHere: true, room: false, roomSaved: true, arAllowed: true });
    const sessions = () => page.evaluate(() => window.__sessions.join());
    await settle(500);
    assert.equal(await sessions(), 'immersive-vr', 'plain at the start');
    // The bumper: Chrome never saw a click, so VR stays on and says how.
    await page.evaluate(() => {
      Object.defineProperty(navigator, 'userActivation', { configurable: true, value: { isActive: false } });
      window.__xrvp.onButton('fullpassthrough', true);
    });
    await settle(300);
    assert.equal(await sessions(), 'immersive-vr', 'VR is not ended for the bumper');
    assert.match((await peek(page)).flash, /pull the trigger, then choose it in More/);
    // The menu's button, pressed with the trigger: a click.
    await page.evaluate(() => {
      Object.defineProperty(navigator, 'userActivation', { configurable: true, value: { isActive: true } });
      window.__xrvp.vrActive().press('pass:full');
    });
    await page.waitForFunction(() => window.__sessions.length === 2 && window.__xrvp.vrActive(), { timeout: 20000 });
    assert.equal(await sessions(), 'immersive-vr,immersive-ar');
    await page.waitForFunction(() => window.__xrvp.vrActive().peek().see === true, { timeout: 20000 });
    // On now, so the bumper switches at once.
    await page.evaluate(() => window.__xrvp.onButton('fullpassthrough', true));
    await settle(300);
    assert.equal((await peek(page)).see, false, 'the video is back at once');
    assert.equal(await sessions(), 'immersive-vr,immersive-ar', 'no other restart');
    await page.close();
  },
);

test(
  'Cast here: NO MENU SWITCH after VR starts, except once, for the desktop shown while Chrome asks about passthrough',
  { skip },
  async () => {
    const page = await startVR({ castHere: true, room: false, arAllowed: true });
    // Chrome's question stays open for a while before you choose Allow.
    const slowAnswer = () =>
      page.evaluate(() => {
        const real = navigator.xr.requestSession;
        navigator.xr.requestSession = async mode => {
          if (mode === 'immersive-ar') await new Promise(r => setTimeout(r, 1200));
          return real(mode);
        };
        Object.defineProperty(navigator, 'userActivation', { configurable: true, value: { isActive: true } });
      });
    const count = async name => (await calls(page, name)).length;
    await settle(500);
    assert.equal(await count('hidedash'), 1, 'a normal start: closed once, before VR');
    assert.equal(await count('backtotab'), 0, 'a normal start never opens the desktop');
    await slowAnswer();
    await page.evaluate(() => window.__xrvp.vrActive().press('pass:full'));
    await page.waitForFunction(() => window.__sessions.length === 2 && window.__xrvp.vrActive(), { timeout: 20000 });
    await settle(300);
    assert.equal(await count('backtotab'), 1, 'the question is on the computer screen: the headset shows it');
    assert.equal(await count('hidedash'), 3, 'once before this start, once to put the desktop away');
    // Allowed now: the next time there is no question, so no desktop, however slow the start.
    await page.evaluate(() => window.__session.end());
    await page.waitForFunction(() => !window.__xrvp.vrActive(), { timeout: 20000 });
    await page.evaluate(() => {
      sessionStorage.setItem('xrvpSeeNow', '1');
      window.__xrvp.enterVR(document.querySelector('video'), 'flat'); // resolves only when VR ends
    });
    await page.waitForFunction(() => window.__sessions.length === 3 && window.__xrvp.vrActive(), { timeout: 20000 });
    await settle(300);
    assert.equal(await count('backtotab'), 1, 'allowed: no desktop');
    assert.equal(await count('hidedash'), 4, 'only the one before VR');
    await page.close();
  },
);

test('Cast here, passthrough blocked in Chrome: plain VR comes back, and says how to allow it', { skip }, async () => {
  const page = await startVR({ castHere: true, room: false });
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'userActivation', { configurable: true, value: { isActive: true } });
    window.__xrvp.vrActive().press('pass:partial');
  });
  await page.waitForFunction(() => window.__sessions.length === 3 && window.__xrvp.vrActive(), { timeout: 20000 });
  assert.equal(await page.evaluate(() => window.__sessions.join()), 'immersive-vr,immersive-ar,immersive-vr');
  await page.evaluate(() => window.__xrvp.onButton('fullpassthrough', true));
  await settle(300);
  assert.equal(
    (await peek(page)).flash,
    'Passthrough is blocked here. After VR, click the icon left of the address: Augmented reality, Allow',
  );
  await page.close();
});

test(
  'PASSTHROUGH: partial is not for 360° video (it fills the view): the menu says so, and the left bumper goes from none to full',
  { skip },
  async () => {
    const page = await startVR({ mode: '360mono', room: false });
    await page.evaluate(() => window.__xrvp.vrActive().press('pass:partial'));
    await settle(400);
    let s = await peek(page);
    assert.equal(s.pass, 'none');
    assert.equal(await page.evaluate(() => window.__sessions.join()), 'immersive-vr', 'VR not restarted for it');
    assert.equal(s.flash, 'Partial passthrough: not with 360° video, it fills the view');
    await page.evaluate(() => window.__xrvp.onButton('fullpassthrough', true));
    await page.waitForFunction(() => window.__sessions.length === 2 && window.__xrvp.vrActive(), { timeout: 20000 });
    await settle(100);
    assert.equal((await peek(page)).pass, 'full');
    await page.evaluate(() => window.__xrvp.onButton('fullpassthrough', true));
    await settle(100);
    assert.equal((await peek(page)).pass, 'none');
    await page.close();
  },
);

test(
  'PASSTHROUGH: partial shows your room around a 2D and a 180° video, full hides the video; changing to 360° ends partial',
  { skip },
  async () => {
    for (const mode of ['flat', '180sbs']) {
      const page = await startVR({ mode }); // see-through already
      await press(page, 'pass:partial');
      await settle(100);
      assert.equal((await peek(page)).pass, 'partial', mode);
      if (mode === '180sbs') {
        await press(page, 'fmt:360mono');
        await settle(200);
        assert.equal((await peek(page)).pass, 'none', '360° fills the view');
      }
      await page.close();
    }
  },
);

test(
  'PASSTHROUGH: every video starts with none: the next one on the page too, but not the same one after an ad',
  { skip },
  async () => {
    const page = await startVR();
    await press(page, 'pass:partial');
    const loaded = () => page.evaluate(() => document.querySelector('video').dispatchEvent(new Event('loadeddata')));
    await loaded();
    await settle(100);
    assert.equal((await peek(page)).pass, 'partial', 'the same video: as you chose');
    await page.evaluate(() => history.pushState(null, '', location.pathname + '?v=next'));
    await loaded();
    await settle(100);
    assert.equal((await peek(page)).pass, 'none', 'the next video');
    await page.close();
  },
);

test(
  'PASSTHROUGH: the first press fades to black, then restarts VR; it still restarts when no frames come',
  { skip },
  async () => {
    const page = await startVR({ room: false });
    await page.evaluate(() => {
      window.__blacks = [];
      const gl = WebGL2RenderingContext.prototype,
        real = gl.uniform4fv;
      gl.uniform4fv = function (l, c) {
        if (c.length === 4 && !c[0] && !c[1] && !c[2] && c[3] > 0) window.__blacks.push(c[3]);
        return real.call(this, l, c);
      };
      window.__xrvp.vrActive().press('pass:partial');
    });
    await page.waitForFunction(() => window.__sessions.length === 2 && window.__xrvp.vrActive(), { timeout: 20000 });
    const blacks = await page.evaluate(() => window.__blacks);
    assert.ok(blacks.length > 1 && blacks.at(-1) === 1, 'gets darker, to all black: ' + blacks);
    assert.deepEqual(
      blacks,
      [...blacks].sort((a, b) => a - b),
    );
    await page.waitForFunction(() => window.__xrvp.vrActive().peek().pass === 'partial', { timeout: 20000 });
    await page.close();
    const stuck = await startVR({ room: false });
    await stuck.evaluate(() => {
      window.__session.requestAnimationFrame = () => 0;
      window.__xrvp.vrActive().press('pass:full');
    });
    await stuck.waitForFunction(() => window.__sessions.length === 2, { timeout: 5000 });
    await stuck.close();
  },
);

for (const castHere of [true, false])
  test(
    `ROOM COLOUR: passthrough switches with no VR restart when SteamVR shows your room for green, in the ${castHere ? 'Computer' : 'Framecast'} Browser`,
    { skip },
    async () => {
      const page = await chrome.browser.newPage();
      await page.evaluateOnNewDocument(fakeXR);
      await page.evaluateOnNewDocument(castHere => {
        window.__xrvpCastHere = castHere;
        window.__answers = { roomcolour: true };
        Object.defineProperty(navigator, 'userActivation', { configurable: true, value: { isActive: false } });
        const gl = WebGL2RenderingContext.prototype,
          real = gl.clearColor;
        gl.clearColor = function (...c) {
          window.__background = c.join();
          return real.apply(this, c);
        };
      }, castHere);
      await page.evaluateOnNewDocument(pageScript);
      await page.goto(chrome.base + '/watch');
      await page.waitForFunction(() => document.querySelector('video').readyState >= 2);
      await page.evaluate(() => void window.__xrvp.enterVR(document.querySelector('video'), 'flat'));
      await page.waitForFunction(() => window.__logs.some(l => /VR steady after/.test(l)), { timeout: 30000 });
      const wants = async () => (await calls(page, 'roomcolour')).map(c => c[1].want);
      const next = async pass => {
        await page.evaluate(() => window.__xrvp.onButton('fullpassthrough', true));
        await page.waitForFunction(p => window.__xrvp.vrActive().peek().pass === p, { timeout: 20000 }, pass);
        await settle(100);
        return page.evaluate(() => window.__background);
      };
      await settle(100);
      assert.equal(await page.evaluate(() => window.__background), '0,0,0,1', 'black around the video at first');
      assert.deepEqual(await wants(), [], 'nothing touches the picture until passthrough is chosen');
      // Pressed twice before the room is there: one press. The video stays as it is meanwhile.
      await page.evaluate(() => {
        window.__xrvp.onButton('fullpassthrough', true);
        window.__xrvp.onButton('fullpassthrough', true);
      });
      assert.equal(await page.evaluate(() => window.__background), '0,0,0,1', 'not before the camera is on');
      await page.waitForFunction(() => window.__xrvp.vrActive().peek().pass === 'partial', { timeout: 20000 });
      await settle(100);
      assert.equal(await page.evaluate(() => window.__background), '0,1,0,1');
      assert.equal(await next('full'), '0,1,0,1');
      assert.deepEqual(await wants(), ['room'], 'asked once');
      assert.equal(await next('none'), '0,0,0,1');
      assert.equal(await page.evaluate(() => window.__sessions.join()), 'immersive-vr', 'VR never restarted');
      assert.deepEqual(await wants(), ['room', 'off'], 'put back at None');
      const version = (await calls(page, 'roomcolour'))[0][1].chrome;
      assert.ok(version > 100, "Chrome's version: " + version);
      // SteamVR doesn't confirm it: the way it was before, a restart (a click is needed for that in your Chrome).
      await page.evaluate(() => {
        window.__answers.roomcolour = false;
        Object.defineProperty(navigator, 'userActivation', { configurable: true, value: { isActive: true } });
        window.__xrvp.vrActive().press('pass:full');
      });
      await page.waitForFunction(() => window.__sessions.join() === 'immersive-vr,immersive-ar', { timeout: 20000 });
      await page.close();
    },
  );

test('Cast here, before VR: the app closed or an old extension stops VR, saying what to do', { skip }, async () => {
  const page = await chrome.browser.newPage();
  await page.evaluateOnNewDocument(fakeXR);
  await page.evaluateOnNewDocument(() => {
    window.__xrvpCastHere = true;
  });
  await page.evaluateOnNewDocument(pageScript);
  await page.goto(chrome.base + '/watch');
  await page.waitForFunction(() => document.querySelector('video').readyState >= 2);
  const tryVR = answer =>
    page.evaluate(async a => {
      window.__answers = { ready: a };
      window.__sessions.length = 0;
      try {
        await window.__xrvp.enterVR(document.querySelector('video'), 'flat');
        return 'started';
      } catch (e) {
        return e.message;
      }
    }, answer);
  assert.equal(await tryVR('noapp'), 'Open Framecast first, then press Cast in VR.');
  assert.match(await tryVR('oldextension'), /^Chrome still uses Framecast’s old folder\. In Framecast: Home/);
  assert.equal(await tryVR('reloading'), 'Framecast was updated. Reload this page, then press Cast in VR.');
  assert.equal(await tryVR(null), 'Reload this page, then press Cast in VR.');
  assert.equal(await page.evaluate(() => window.__sessions.length), 0, 'VR never started');
  await page.close();
});

test(
  'PASSTHROUGH: SteamVR ending that VR does not lose it: the next start shows your room again',
  { skip },
  async () => {
    const page = await startVR({ castHere: true, room: true, arAllowed: true });
    await page.evaluate(() => Object.getPrototypeOf(window.__session).end.call(window.__session)); // not by our own end
    await page.waitForFunction(() => window.__calls.some(([a]) => a === 'vrrestart'), { timeout: 5000 });
    assert.equal(await page.evaluate(() => sessionStorage.getItem('xrvpRoomNow')), '1');
    await page.close();
  },
);

test(
  'SHARED: PASSTHROUGH on the headset itself: every video starts with none, and the first press shows your room at once',
  { skip },
  async () => {
    const page = waitOnTimer(await chrome.browser.newPage());
    await page.setUserAgent('Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0');
    await page.evaluateOnNewDocument(fakeXR);
    await page.evaluateOnNewDocument(() => {
      window.__xrvpCastHere = true;
      window.__clicked = active =>
        Object.defineProperty(navigator, 'userActivation', { configurable: true, value: { isActive: active } });
      const gl = WebGL2RenderingContext.prototype,
        real = gl.clearColor;
      gl.clearColor = function (...c) {
        window.__background = c.join();
        return real.apply(this, c);
      };
    });
    await page.evaluateOnNewDocument(pageScript);
    const watch = async () => {
      await page.goto(chrome.base + '/watch');
      await page.waitForFunction(() => document.querySelector('video').readyState >= 2);
      await page.evaluate(() => void window.__xrvp.enterVR(document.querySelector('video'), 'flat'));
      await page.waitForFunction(() => window.__logs.some(l => /VR steady after/.test(l)), { timeout: 30000 });
      await settle(100);
    };
    const sessions = () => page.evaluate(() => window.__sessions.join());
    const passIs = want =>
      page.waitForFunction(p => window.__xrvp.vrActive()?.peek().pass === p, { timeout: 20000 }, want);

    const bumper = () => page.evaluate(() => window.__xrvp.onButton('fullpassthrough', true));
    await watch();
    assert.equal(await sessions(), 'immersive-ar');
    assert.equal((await peek(page)).pass, 'none');
    assert.equal(await page.evaluate(() => window.__background), '0,0,0,1', 'your room is hidden');
    await page.evaluate(() => window.__clicked(false)); // the bumper is no click to the browser
    await bumper();
    await passIs('partial');
    await settle(100);
    assert.equal(await page.evaluate(() => window.__background), '0,0,0,0');
    // Three stages, and with a 360° video two.
    await bumper();
    await passIs('full');
    await bumper();
    await passIs('none');
    await press(page, 'fmt:360tb');
    await bumper();
    await passIs('full');
    await bumper();
    await passIs('none');
    assert.equal(await sessions(), 'immersive-ar', 'no restart');
    assert.deepEqual(await calls(page, 'roomcolour'), [], 'only SteamVR on a PC can do that');
    assert.deepEqual(await calls(page, 'backtotab'), [], 'nothing opens over the video');

    // Not allowed there: plain VR. A press then restarts VR, and needs no trigger.
    await page.evaluateOnNewDocument(() => {
      const real = navigator.xr.requestSession;
      let refused = false;
      navigator.xr.requestSession = function (kind, ...more) {
        if (kind !== 'immersive-ar' || refused) return real.call(this, kind, ...more);
        refused = true;
        return Promise.reject(new Error('blocked'));
      };
    });
    await watch();
    assert.equal(await sessions(), 'immersive-vr');
    await page.evaluate(() => window.__clicked(false));
    await bumper();
    await passIs('partial');
    assert.equal(await sessions(), 'immersive-vr,immersive-ar');
    await page.close();
  },
);
