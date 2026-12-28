// A video playing in VR: how it starts, and what happens when it, the site or SteamVR stops it.
// In a real (hidden) Chrome; skipped if it isn't installed. The pages and the pretend headset: tests/in-browser/.
const test = require('node:test');
const assert = require('node:assert/strict');
const { chrome, skip, startVR, press, peek, seekTo, calls, settle } = require('./in-browser/vr');

test('steady start: once VR is steady the video plays by itself, with no menu over it', { skip }, async () => {
  const page = await startVR({ play: false });
  await page.waitForFunction(
    () => {
      const v = document.querySelector('video');
      return !v.paused && v.currentTime > 0;
    },
    { timeout: 20000 },
  );
  assert.match(
    await page.evaluate(() => window.__logs.find(l => /VR steady after/.test(l))),
    /VR steady after \d+ ms: playing/,
  );
  assert.equal((await peek(page)).menu, false, 'nothing in front of the video');
  await page.close();
});

test(
  'steady start, video still loading: it waits until enough has loaded, then plays by itself (starting early stuttered)',
  { skip },
  async () => {
    const page = await startVR({ play: false, loading: true });
    await settle(400);
    assert.equal((await peek(page)).paused, true, 'still loading: not started');
    await page.evaluate(() => {
      const v = document.querySelector('video');
      delete v.readyState;
      v.dispatchEvent(new Event('canplaythrough'));
    });
    await page.waitForFunction(() => !document.querySelector('video').paused, { timeout: 20000 });
    await page.close();
  },
);

// The test page's video starts muted, as on many sites (founder, headset, 2026-12-27: no sound until the stick was pushed).
test(
  'SOUND: a site that starts its video muted: it has sound from the first second, and only once you cast it',
  { skip },
  async () => {
    const page = await startVR({ cubeMap: true }); // with a pretend YouTube player
    const sound = () =>
      page.evaluate(() => {
        const v = document.querySelector('video');
        return [!v.muted && v.volume > 0, v.paused];
      });
    assert.deepEqual(await sound(), [true, false]);
    assert.ok(await page.evaluate(() => window.__logs.some(l => /sound: it was muted/.test(l))), 'logged');

    // Cast again: before = what the page is like then. Answers once the video plays.
    const castAgain = async before => {
      await page.evaluate(async () => {
        await window.__session.end();
        window.__logs.length = 0;
      });
      await settle(200);
      await page.evaluate(before);
      await page.evaluate(() => {
        window.__vrDone = window.__xrvp.enterVR(document.querySelector('video'), 'flat');
      });
      await page.waitForFunction(
        () => window.__logs.some(l => /VR steady after/.test(l)) && !document.querySelector('video').paused,
        { timeout: 30000 },
      );
    };
    await castAgain(() => {
      document.querySelector('video').volume = 0;
      document.querySelector('#movie_player').unMute = () => (window.__unmuted = true);
    });
    assert.deepEqual(await sound(), [true, false], 'volume at 0');
    assert.equal(await page.evaluate(() => window.__unmuted), true, "YouTube's own switch too");

    await castAgain(() => {
      document.querySelector('video').muted = true;
      sessionStorage.setItem('xrvpResume', '1');
    });
    assert.deepEqual(await sound(), [false, false], 'VR restarted by itself: as you left it');

    await castAgain(() => {
      const v = document.querySelector('video'),
        play = v.play.bind(v);
      v.play = async () => {
        if (!v.muted) throw new DOMException('not without a click', 'NotAllowedError');
        return play();
      };
    });
    assert.deepEqual(await sound(), [false, false], 'Chrome refuses sound: it plays without, rather than not at all');
    assert.match((await peek(page)).flash || '', /Sound is off: push the right stick up/);
    await page.close();
  },
);

test('calm start: a quiet line instead of the menu, and the video comes up from black', { skip }, async () => {
  await (await startVR()).close(); // the first video ever shows the menu, with what the buttons do
  const page = await startVR({ room: false, play: false, loading: true, watch: true });
  await page.waitForFunction(() => window.__seen.some(s => s.toast === 'Loading your video…'), { timeout: 10000 });
  await page.evaluate(() => {
    const v = document.querySelector('video');
    delete v.readyState;
    v.dispatchEvent(new Event('canplaythrough'));
  });
  await page.waitForFunction(() => !document.querySelector('video').paused, { timeout: 20000 });
  const seen = await page.evaluate(() => window.__seen);
  assert.ok(!seen.some(s => s.menu), 'the menu never came up');
  assert.ok(
    seen.some(s => s.toast === 'Starting your video…'),
    'it says what is happening',
  );
  // The picture fades in, which starts just after the video does.
  await page.waitForFunction(() => window.__seen.some(s => s.dark > 0 && s.dark < 1), { timeout: 10000 });
  // Nothing is left over the video.
  await page.waitForFunction(() => window.__seen.at(-1).toast === null && window.__seen.at(-1).dark === 0, {
    timeout: 10000,
  });
  await page.close();
});

test(
  'facing you: the video starts where you look, also after you centre the view in SteamVR or press Reset',
  { skip },
  async () => {
    const page = await startVR({ room: false, lookBehind: true });
    await page.waitForFunction(() => !document.querySelector('video').paused, { timeout: 20000 });
    const turns = await page.evaluate(() => window.__turns);
    assert.equal(turns.length, 2, 'as VR starts, and again as the video shows');
    for (const { position, orientation } of turns.slice(0, 1)) {
      assert.ok(Math.abs(orientation.y) > 0.99, 'half a turn: you look the other way than SteamVR');
      assert.deepEqual([position.x, position.y, position.z], [2, 0, 1], 'and where you stand');
    }
    const again = what => page.waitForFunction(n => window.__turns.length === n, { timeout: 5000 }, what);
    await page.evaluate(() => window.__front.dispatchEvent(new Event('reset')));
    await again(3);
    await press(page, 'reset');
    await again(4);
    await page.close();
  },
);

test('VR started again on its own (SteamVR took it, Room / Passthrough): the video plays on', { skip }, async () => {
  const page = await startVR();
  await page.evaluate(() => window.__session.dispatchEvent(new Event('end'))); // SteamVR ends it
  await settle(100);
  await page.evaluate(() => {
    window.__logs.length = 0;
    window.__vrDone = window.__xrvp.enterVR(document.querySelector('video'), 'flat');
  }); // as the app does (vrrestart)
  await page.waitForFunction(() => window.__logs.some(l => /VR steady after/.test(l)), { timeout: 30000 });
  assert.ok(await page.evaluate(() => window.__logs.some(l => /VR steady after \d+ ms: playing on/.test(l))));
  assert.equal((await peek(page)).paused, false);
  await page.close();
});

test(
  "recovery: the site's player dying opens the page again at the same moment (saying so first); at most once every 5 minutes",
  { skip },
  async () => {
    const page = await startVR();
    await seekTo(page, 12); // waits until it's there (a slow machine took a while)
    await settle(1500);
    await page.evaluate(() => {
      const v = document.querySelector('video');
      v.removeAttribute('src');
      v.load();
    }); // the player empties
    await page.waitForFunction(() => window.__calls.some(c => c[0] === 'reopen'), { timeout: 20000 });
    const [[, arg]] = await calls(page, 'reopen');
    assert.equal(arg.url, chrome.base + '/watch');
    assert.ok(arg.t >= 11 && arg.t <= 14, 'the moment it stopped, t = ' + arg.t);
    assert.equal(arg.mode, 'flat');
    // Restarts each a minute apart (YouTube in the app's Chrome) go on; failing within 20 s of the last
    // restart, twice in a row, stops. Another video counts on its own.
    const answers = await page.evaluate(() => {
      const may = (t, v = '/a') => window.__xrvp.mayRecover(t, v);
      return [
        may(1000),
        may(61000),
        may(121000),
        may(181000), // every minute: always
        may(190000),
        may(199000), // two quick failures: the second is refused
        may(200000, '/b'),
      ]; // a different video
    });
    assert.deepEqual(answers, [true, true, true, true, true, false, true]);
    assert.ok(await page.evaluate(() => window.__logs.some(l => /opening it again/.test(l))));
    // Opening it again restarts VR, so: once, then not again for 5 minutes.
    const reopens = await page.evaluate(() => {
      const may = t => window.__xrvp.mayRecover(t, '/c', 'reopen');
      return [may(1000), may(61000), may(299000), may(302000)];
    });
    assert.deepEqual(reopens, [true, false, false, true]);
    await page.close();
  },
);

test(
  'the video being cast goes away and the page has another: VR switches to that one by itself and plays it',
  { skip },
  async () => {
    const page = await startVR();
    await page.evaluate(() => {
      const ghost = document.querySelector('video'),
        main = document.createElement('video');
      Object.assign(main, { id: 'main', src: '/v.webm', muted: true, loop: true });
      main.style.cssText = 'width:800px;height:450px';
      ghost.after(main);
      window.__ghost = ghost;
    });
    await page.waitForFunction(() => document.getElementById('main').readyState >= 2);
    await page.evaluate(() => {
      const g = window.__ghost;
      g.style.cssText = 'width:0;height:0';
      g.removeAttribute('src');
      g.load();
    });
    await page.waitForFunction(
      () => {
        const a = window.__xrvp.vrActive();
        return a && a.video.id === 'main' && !a.video.paused && a.video.currentTime > 0.3;
      },
      { timeout: 20000 },
    );
    assert.equal((await calls(page, 'reopen')).length, 0, 'no restart of VR');
    await page.evaluate(() => {
      window.__xrvp.vrActive().press('play');
    });
    assert.equal(
      await page.evaluate(() => document.getElementById('main').paused),
      true,
      'the buttons work on the new video',
    );
    await page.close();
  },
);

test(
  'Cast here, the video dies and nothing else can play: a message says so in the headset and stays, never a silent dark player',
  { skip },
  async () => {
    const page = await startVR({ castHere: true });
    await page.evaluate(() => {
      const v = document.querySelector('video');
      v.removeAttribute('src');
      v.load();
    });
    await page.waitForFunction(() => /press Framecast again/.test(window.__xrvp.vrActive().peek().notice || ''), {
      timeout: 20000,
    });
    await settle(7000); // longer than the menu stays by itself
    const p = await peek(page);
    assert.equal(p.menu, true, 'still showing');
    assert.equal((await calls(page, 'reopen')).length, 0, "your own Chrome can't be reopened by the app: not asked");
    await page.close();
  },
);

test(
  'ads: VR says an ad is skipped for you; when Skip cannot be pressed, that your video comes after it',
  { skip },
  async () => {
    const page = await startVR({ castHere: true });
    await page.evaluate(() => {
      document.body.insertAdjacentHTML('beforeend', '<div id="movie_player" class="ad-showing"></div>');
    });
    const said = words =>
      page.waitForFunction(w => window.__xrvp.vrActive().peek().flash === w, { timeout: 20000 }, words);
    await said('Ad: skipped for you when it can be');
    // Nothing presses it: every try is answered with null.
    await page.evaluate(() => {
      document.body.insertAdjacentHTML('beforeend', '<button class="ytp-skip-ad-button">Skip</button>');
    });
    await said('Ad: your video starts after it');
    assert.equal((await calls(page, 'skipadhere')).length, 3, 'three tries, then it leaves the ad alone');
    await page.close();
  },
);

test('ads: Skip ads off: an ad during the video plays in VR, and Skip is not pressed', { skip }, async () => {
  const page = await startVR({ castHere: true, answers: { settings: { skipads: false } } });
  await page.evaluate(() =>
    document.body.insertAdjacentHTML(
      'beforeend',
      '<div id="movie_player" class="ad-showing"></div><button class="ytp-skip-ad-button">Skip</button>',
    ),
  );
  await page.waitForFunction(() => window.__xrvp.vrActive().peek().flash === 'Ad: your video starts after it', {
    timeout: 20000,
  });
  await settle(2000);
  assert.equal((await calls(page, 'skipadhere')).length, 0);
  await page.close();
});

test(
  'ads: when Skip may not be pressed at all (Framecast Go, not allowed), VR shows the ad but no Skip ad',
  { skip },
  async () => {
    const page = await startVR({ castHere: true, answers: { settings: { skipads: false, mayskip: false } } });
    await page.evaluate(() =>
      document.body.insertAdjacentHTML(
        'beforeend',
        '<div id="movie_player" class="ad-showing"></div><button class="ytp-skip-ad-button">Skip</button>',
      ),
    );
    await page.waitForFunction(() => window.__xrvp.vrActive().peek().ad, { timeout: 20000 });
    await settle(500);
    assert.equal(await page.evaluate(() => window.__xrvp.vrActive().peek().ad.skip), false);
    await page.close();
  },
);

for (const castHere of [true, false])
  test(
    `ads: the card in VR says how long is left; the trigger on Skip ad presses YouTube's Skip (${castHere ? 'your own Chrome' : 'Framecast Browser'})`,
    { skip },
    async () => {
      const page = await startVR({ castHere, answers: { settings: { skipads: false } } });
      const ask = castHere ? 'skipadhere' : 'skipad';
      const ad = () => page.evaluate(() => window.__xrvp.vrActive().peek().ad);
      assert.equal(await ad(), null, 'no ad: no card');
      await page.evaluate(() => {
        window.__session.inputSources.push({ handedness: 'right', targetRaySpace: { hand: true } });
        document.body.insertAdjacentHTML('beforeend', '<div id="movie_player" class="ad-showing"></div>');
      });
      await page.waitForFunction(() => window.__xrvp.vrActive().peek().ad, { timeout: 20000 });
      assert.match((await ad()).words, /^Ad · \d+ s left$/);
      const trigger = at =>
        page.evaluate(at => {
          window.__handAt = at;
          return new Promise(done =>
            setTimeout(() => {
              const e = Object.assign(new Event('select'), { inputSource: window.__session.inputSources[0] });
              window.__session.dispatchEvent(e);
              done(window.__xrvp.vrActive().peek().menu);
            }, 300),
          );
        }, at);
      const CARD = [0.5, -0.16, -0.4]; // the pretend head is at height 0
      await press(page, 'hide');
      assert.equal(await trigger(CARD), true, 'no Skip yet: the trigger opens the menu, as always');
      assert.equal((await calls(page, ask)).length, 0);
      await press(page, 'hide');
      await page.evaluate(() =>
        document.body.insertAdjacentHTML('beforeend', '<button class="ytp-skip-ad-button">Skip</button>'),
      );
      await page.waitForFunction(() => window.__xrvp.vrActive().peek().ad.skip, { timeout: 20000 });
      assert.equal(await trigger([-0.5, -0.16, -0.4]), true, 'beside it: the menu');
      assert.equal((await calls(page, ask)).length, 0);
      await press(page, 'hide');
      assert.equal(await trigger(CARD), false, 'on it: no menu');
      assert.equal((await calls(page, ask)).length, 1, 'YouTube’s Skip, once');
      await page.evaluate(() => (document.querySelector('.ad-showing').className = ''));
      await page.waitForFunction(() => !window.__xrvp.vrActive().peek().ad, { timeout: 20000 });
      await page.close();
    },
  );

test(
  'Cast here: the ad plays in VR, and Skip is pressed through the app once YouTube offers it; never outside VR',
  { skip },
  async () => {
    const page = await startVR({ castHere: true });
    await page.waitForFunction(() => !document.querySelector('video').paused, { timeout: 20000 }); // the ad itself plays
    assert.equal((await calls(page, 'skipadhere')).length, 0, 'no Skip button yet: nothing pressed');
    const offer = () =>
      page.evaluate(() => {
        const b = document.createElement('button');
        b.className = 'ytp-skip-ad-button extra';
        b.textContent = 'Skip';
        document.body.append(b);
      });
    await page.evaluate(() => {
      const app = window.__xrvpApp;
      window.__xrvpApp = async (a, arg) => {
        const r = await app(a, arg);
        if (a !== 'skipadhere') return r;
        document.querySelector('.ytp-skip-ad-button').remove();
        return 'pressed';
      };
    });
    await offer();
    await page.waitForFunction(() => window.__calls.some(c => c[0] === 'skipadhere'), { timeout: 20000 });
    await settle(2500);
    assert.deepEqual(
      await calls(page, 'skipadhere'),
      [['skipadhere', 'ytp-skip-ad-button extra']],
      'once, naming only that button',
    );
    assert.ok(await page.evaluate(() => !!window.__xrvp.vrActive()), 'VR goes on');
    await page.evaluate(() => window.__session.end());
    await offer();
    await settle(2500);
    assert.equal((await calls(page, 'skipadhere')).length, 1, 'not in VR: your Chrome is left alone');
    await page.close();
  },
);

test(
  'recovery on YouTube: the player is loaded again inside VR (no restart), and the video plays on',
  { skip },
  async () => {
    const page = await startVR();
    // YouTube's player: loadVideoById loads the video again into the same <video>.
    await page.evaluate(() => {
      history.replaceState(null, '', '/watch?v=abcdefghijk');
      const p = Object.assign(document.createElement('div'), { id: 'movie_player' });
      p.loadVideoById = ({ startSeconds }) => {
        window.__loaded = startSeconds;
        const v = document.querySelector('video');
        v.src = '/v.webm';
        v.currentTime = startSeconds;
        v.play();
      };
      document.body.append(p);
    });
    await seekTo(page, 12);
    await page.evaluate(() => document.querySelector('video').play());
    await settle(1500);
    await page.evaluate(() => {
      const v = document.querySelector('video');
      v.removeAttribute('src');
      v.load();
    }); // the player empties
    await page.waitForFunction(() => window.__logs.some(l => /reloaded it in VR/.test(l)), { timeout: 20000 });
    const t = await page.evaluate(() => window.__loaded);
    assert.ok(t >= 11 && t <= 14, 'loaded again at the moment it stopped, t = ' + t);
    assert.equal((await calls(page, 'reopen')).length, 0, 'VR was not restarted');
    assert.equal(await page.evaluate(() => window.__session.ended), false);
    assert.equal((await peek(page)).paused, false, 'it plays on');
    await page.close();
  },
);

test('SHARED: two quick presses ask for VR once', { skip }, async () => {
  const page = await startVR({ room: false });
  await page.evaluate(() => window.__session.end());
  await page.waitForFunction(() => !window.__xrvp.vrActive());
  const asked = await page.evaluate(async () => {
    window.__sessions = [];
    const v = document.querySelector('video'),
      real = navigator.xr.requestSession;
    navigator.xr.requestSession = async (...a) => {
      await new Promise(r => setTimeout(r, 500));
      return real(...a);
    }; // the headset takes seconds
    window.__xrvp.enterVR(v, 'flat').catch(() => {});
    window.__xrvp.enterVR(v, 'flat').catch(() => {}); // not awaited: they finish when VR ends
    await new Promise(r => setTimeout(r, 1500));
    return window.__sessions.length;
  });
  assert.equal(asked, 1);
  await page.close();
});

// A decoding error, as on DeoVR in the headset: the video keeps readyState 1 and never plays on. again: loading it again helps.
const breakVideo = (page, again) =>
  page.evaluate(again => {
    const v = document.querySelector('video'),
      load = v.load.bind(v);
    v.pause();
    Object.defineProperty(v, 'error', { value: { code: 3, message: 'PIPELINE_ERROR_DECODE' }, configurable: true });
    Object.defineProperty(v, 'readyState', { value: 1, configurable: true });
    window.__loads = 0;
    v.load = () => {
      window.__loads++;
      if (again) {
        delete v.error;
        delete v.readyState;
      }
      load();
    };
  }, again);

test('SHARED: a video the browser fails to decode is loaded again in VR, at the same moment', { skip }, async () => {
  const page = await startVR({ castHere: true });
  await seekTo(page, 12);
  await page.evaluate(() => document.querySelector('video').play());
  await settle(1500);
  await breakVideo(page, true);
  await page.waitForFunction(() => window.__logs.some(l => /reloaded it in VR/.test(l)), { timeout: 20000 });
  assert.equal(await page.evaluate(() => window.__loads), 1);
  const t = (await peek(page)).t;
  assert.ok(t >= 10 && t < 20, 'back where it was, t = ' + t);
  await page.close();
});

test(
  "SHARED: a video that can't be decoded at all says so in the headset, never an endless wait",
  { skip },
  async () => {
    const page = await startVR({ castHere: true });
    await breakVideo(page, false);
    await page.waitForFunction(() => /The video stopped/.test(window.__xrvp.vrActive().peek().notice || ''), {
      timeout: 30000,
    });
    await page.close();
  },
);

test('SHARED: a video that breaks in VR is reported, with its kind and not its address', { skip }, async () => {
  const page = await startVR();
  const told = await page.evaluate(() => {
    const got = [];
    window.__xrvpError = (where, e) => got.push(where + ': ' + e.message);
    document.querySelector('video').dispatchEvent(new Event('error'));
    return got;
  });
  assert.equal(told.length, 1, JSON.stringify(told));
  assert.match(told[0], /^the video broke: .*one file$/);
  assert.doesNotMatch(told[0], /http|127\.0/);
  await page.close();
});

test(
  'VR ended by SteamVR (not by you or Framecast): the app is asked to start it again, up to 3 times a minute; ended by Framecast: not',
  { skip },
  async () => {
    const page = await startVR();
    await page.evaluate(() => window.__session.dispatchEvent(new Event('end'))); // SteamVR ends it (its passthrough on ⧉)
    await settle(100);
    assert.equal((await calls(page, 'vrrestart')).length, 1, 'start again');
    assert.ok(await page.evaluate(() => window.__logs.some(l => /VR ended without you leaving/.test(l))), 'logged');
    await page.close();
    const page2 = await startVR();
    await page2.evaluate(() => window.__session.end()); // Framecast ends it (Leave, an error...)
    await settle(100);
    assert.equal((await calls(page2, 'vrrestart')).length, 0);
    await page2.close();
  },
);

test(
  "SteamVR takes the view right after VR starts: VR ends, says to restart SteamVR, logs that VR didn't load",
  { skip },
  async () => {
    const page = await startVR({ room: false });
    await page.evaluate(() => {
      window.__reports = [];
      window.__xrvpError = (where, e) => window.__reports.push([where, e.message]); // the error log
      const app = window.__xrvpApp;
      window.__xrvpApp = async (a, arg) =>
        a === 'vrcheck' ? 'Chrome lost the VR view right after starting' : app(a, arg);
      window.__session.visibilityState = 'hidden'; // SteamVR covers the player...
      window.__session.dispatchEvent(new Event('visibilitychange')); // ...and 3 s later its log is read
    });
    const err = await page.evaluate(() => window.__vrDone.then(e => e && e.message));
    assert.match(err, /Restart SteamVR/);
    assert.deepEqual(await page.evaluate(() => window.__reports), [["VR didn't load", err]]);
    await page.close();
  },
);
