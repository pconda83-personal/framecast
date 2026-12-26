// What keeps a video playing well in VR: the best quality it can show smoothly, the VR log, and ads.
// In a real (hidden) Chrome; skipped if it isn't installed. The pages and the pretend headset: tests/in-browser/.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { chrome, skip, pageScript, open } = require('./in-browser/page');

test(
  "the VR log: timing each second, visibility, asking SteamVR's log when still covered, and a summary at the end",
  { skip },
  async () => {
    const page = await open('/blank');
    const out = await page.evaluate(async () => {
      const lines = [],
        asked = [],
        problems = [];
      window.__xrvpLog = m => lines.push(m);
      window.__xrvpApp = async a => {
        asked.push(a);
        return a === 'vrcheck' ? 'Chrome lost the VR view right after starting' : 'ok';
      };
      // A pretend VR session and video: only what page/vr-log.js reads.
      const session = Object.assign(new EventTarget(), {
        visibilityState: 'visible',
        environmentBlendMode: 'alpha-blend',
      });
      const video = document.createElement('video');
      const vrlog = window.__xrvp.makeVRLog(session, video, { onProblem: p => problems.push(p) });
      for (let t = 0; t <= 1100; t += 11) vrlog.frame(t); // just over a second at 90 Hz
      vrlog.frame(1150); // one late frame (50 ms gap)
      vrlog.videoFrame();
      session.visibilityState = 'visible-blurred';
      session.dispatchEvent(new Event('visibilitychange'));
      await new Promise(r => setTimeout(r, 3300)); // still covered 3 s later
      vrlog.end();
      session.dispatchEvent(new Event('visibilitychange')); // after the end: not written
      return { lines, asked, problems };
    });
    const all = out.lines.join('\n');
    assert.match(out.lines[0], /^VR session started; visibility visible blend alpha-blend video 0x0$/);
    assert.match(all, /timing 1s: frames 9\d, late 0/);
    assert.match(all, /VR visibility -> visible-blurred at \d/);
    assert.match(all, /SteamVR log says: Chrome lost the VR view/);
    assert.deepEqual(out.problems, ['Chrome lost the VR view right after starting']);
    assert.match(
      all,
      /VR session ended after [\d.]+ s: frames 10\d video frames 1 covered [3-9]\.\d s, problem: Chrome lost/,
    );
    assert.deepEqual(out.asked, ['vrheld', 'vrcheck', 'vrended']);
    assert.equal(out.lines.filter(l => /visibility ->/.test(l)).length, 1);
    await page.close();
  },
);

test('CLASH: SteamVR drops the picture while Chrome says visible: noticed within 2 s, once', { skip }, async () => {
  const page = await open('/blank');
  const out = await page.evaluate(async () => {
    let dropped = 0,
      held = 0;
    window.__xrvpLog = () => {};
    const run = async answer => {
      window.__xrvpApp = async a => (a === 'vrheld' ? answer : 'ok');
      const session = Object.assign(new EventTarget(), { visibilityState: 'visible', environmentBlendMode: 'opaque' });
      return window.__xrvp.makeVRLog(session, document.createElement('video'), {
        onDropped: () => (answer.dropped ? dropped++ : held++),
      });
    };
    const bad = await run({ dropped: true });
    await new Promise(r => setTimeout(r, 2000));
    const soon = dropped;
    const good = await run({ dropped: false });
    await new Promise(r => setTimeout(r, 4300));
    bad.end();
    good.end();
    return { soon, dropped, held };
  });
  assert.deepEqual(out, { soon: 1, dropped: 1, held: 0 });
  await page.close();
});

test('the VR log: covered only for a moment is not a problem, and SteamVR is not asked', { skip }, async () => {
  const page = await open('/blank');
  const out = await page.evaluate(async () => {
    const lines = [],
      asked = [];
    window.__xrvpLog = m => lines.push(m);
    window.__xrvpApp = async a => {
      asked.push(a);
      return '';
    };
    const session = Object.assign(new EventTarget(), { visibilityState: 'visible' });
    const vrlog = window.__xrvp.makeVRLog(session, document.createElement('video'));
    session.visibilityState = 'visible-blurred';
    session.dispatchEvent(new Event('visibilitychange'));
    await new Promise(r => setTimeout(r, 500));
    session.visibilityState = 'visible';
    session.dispatchEvent(new Event('visibilitychange'));
    await new Promise(r => setTimeout(r, 3000));
    vrlog.end();
    return { lines, asked };
  });
  assert.match(out.lines.join('\n'), /VR visibility -> visible at [\d.]+ s \(covered 0\.\d s\)/);
  assert.ok(!out.asked.includes('vrcheck'), 'not asked why');
  assert.equal(out.asked.at(-1), 'vrended');
  await page.close();
});

test(
  'the VR log: SteamVR handing the view back later on is reported (onBack); early on it is not',
  { skip },
  async () => {
    const page = await open('/blank');
    const backs = await page.evaluate(async () => {
      window.__xrvpLog = () => {};
      window.__xrvpApp = async () => '';
      const real = performance.now.bind(performance);
      let skew = 0;
      performance.now = () => real() + skew; // pretend time passes
      const cover = async session => {
        session.visibilityState = 'visible-blurred';
        session.dispatchEvent(new Event('visibilitychange'));
        await new Promise(r => setTimeout(r, 50));
        session.visibilityState = 'visible';
        session.dispatchEvent(new Event('visibilitychange'));
      };
      let n = 0;
      const session = Object.assign(new EventTarget(), { visibilityState: 'visible' });
      const vrlog = window.__xrvp.makeVRLog(session, document.createElement('video'), { onBack: () => n++ });
      await cover(session); // in the first 15 s: SteamVR switching over at the start
      const early = n;
      skew = 16000;
      await cover(session); // later: SteamVR's passthrough on ⧉, then back
      vrlog.end();
      performance.now = real;
      return { early, later: n };
    });
    assert.deepEqual(backs, { early: 0, later: 1 });
    await page.close();
  },
);

test('ads: the page asks the app to press Skip only once YouTube shows the Skip button', { skip }, async () => {
  const page = await open('/ytad');
  const asked = await page.evaluate(async () => {
    const calls = [];
    window.__xrvpApp = async (a, arg) => {
      calls.push([a, arg]);
      return 'skipped';
    };
    await new Promise(r => setTimeout(r, 1200)); // hidden: nothing asked
    const before = calls.length;
    document.querySelector('.ytp-skip-ad-button').style.display = '';
    await new Promise(r => setTimeout(r, 1200)); // shown: asked once (then waits 1.5 s)
    return { before, calls };
  });
  assert.equal(asked.before, 0);
  assert.equal(asked.calls.filter(c => c[0] === 'skipad').length, 1);
  assert.equal(asked.calls[0][1], chrome.base + '/ytad');
  await page.close();
});

test("ads: the app presses YouTube's Skip with a real click, and does nothing without one", { skip }, async () => {
  process.env.XRVP_LOG = path.join(require('os').tmpdir(), 'xrvp-ads-test.log'); // not the app's own log
  const { makeAppAction } = require('../app/actions');
  const act = makeAppAction({
    browser: chrome.browser,
    exe: 'not-started',
    goHome: async () => {},
    openPage: async () => {},
  });
  const page = await chrome.browser.newPage(); // no page script: only the app clicks
  await page.goto(chrome.base + '/ytad');
  assert.equal(await act('skipad', chrome.base + '/ytad'), 'no button'); // hidden: nothing to press
  await page.evaluate(() => {
    document.querySelector('.ytp-skip-ad-button').style.display = '';
  });
  assert.equal(await act('skipad', chrome.base + '/ytad'), 'skipped');
  assert.equal(await page.evaluate(() => window.skipped), 'real');
  // A press that doesn't make the ad go away is reported as such, not as skipped.
  await page.evaluate(() => {
    const b = document.querySelector('.ytp-skip-ad-button');
    b.onclick = null;
    b.style.display = '';
  });
  assert.equal(await act('skipad', chrome.base + '/ytad'), 'not skipped');
  assert.equal(await act('skipad', chrome.base + '/blank'), 'no button'); // a page that isn't open
  await page.close();
});

test('ads: the app keeps your press while VR waits for an ad, on YouTube only', { skip }, async () => {
  const { makeAppAction } = require('../app/actions');
  const act = makeAppAction({ browser: chrome.browser });
  const page = await chrome.browser.newPage();
  await page.setRequestInterception(true);
  page.on('request', r => r.respond({ contentType: 'text/html', body: 'video' }));
  const cdp = await page.createCDPSession();
  const pressed = async () =>
    (await cdp.send('Runtime.evaluate', { expression: 'navigator.userActivation.isActive', userGesture: false })).result
      .value;
  await page.goto('https://youtube.com.example.com/watch');
  assert.equal(await act('keeppress', null, page), null);
  assert.equal(await pressed(), false);
  await page.goto('https://www.youtube.com/watch?v=x');
  assert.equal(await act('keeppress', null, page), 'kept');
  assert.equal(await pressed(), true);
  await page.close();
});

test('ads: the page and the app look for the same Skip button names', () => {
  const page = fs.readFileSync(path.join(__dirname, '..', 'page', 'ads.js'), 'utf8');
  assert.ok(page.includes(`const SKIP_AD = '${require('../app/actions').SKIP_AD}';`));
});

test(
  "best quality: YouTube's player is asked for its highest quality, once, and again when the video plays",
  { skip },
  async () => {
    const page = await open('/blank');
    const out = await page.evaluate(() => {
      const X = window.__xrvp,
        asked = [];
      const result = { noPlayer: X.bestQuality() };
      // A pretend YouTube player with the functions its settings menu uses.
      let current = 'hd720';
      const p = Object.assign(document.createElement('div'), {
        id: 'movie_player',
        getAvailableQualityLevels: () => ['hd2160', 'hd1440', 'hd1080', 'hd720', 'auto'],
        getPlaybackQuality: () => current,
        setPlaybackQualityRange: (lo, hi) => {
          asked.push([lo, hi]);
          current = hi;
        },
      });
      document.body.append(p);
      result.first = X.bestQuality();
      result.again = X.bestQuality(); // already the best: nothing to do
      current = 'hd720'; // the next video starts lower
      const video = document.createElement('video'),
        done = new AbortController();
      X.keepBestQuality(video, done.signal); // asks at once
      current = 'hd720'; // YouTube chose again (after an ad)
      video.dispatchEvent(new Event('playing')); // asks again
      done.abort();
      current = 'hd720';
      video.dispatchEvent(new Event('playing')); // after the session: not asked
      return { ...result, asked };
    });
    assert.equal(out.noPlayer, '');
    assert.equal(out.first, 'hd2160');
    assert.equal(out.again, '');
    assert.deepEqual(out.asked, [
      ['hd2160', 'hd2160'],
      ['hd2160', 'hd2160'],
      ['hd2160', 'hd2160'],
    ]); // first, at VR start, after the ad
    await page.close();
  },
);

// A pretend YouTube player for the next tests: an 8K video, starting at 720p.
function fakeYouTube8K() {
  const asked = [];
  let current = 'hd720';
  document.body.append(
    Object.assign(document.createElement('div'), {
      id: 'movie_player',
      getAvailableQualityLevels: () => ['highres', 'hd2160', 'hd1440', 'hd1080', 'hd720', 'large', 'auto'],
      getPlaybackQuality: () => current,
      setPlaybackQualityRange: (lo, hi) => {
        asked.push(hi);
        current = hi;
      },
    }),
  );
  return asked;
}

test('best quality: the highest the video has, 8K included (a slow PC steps it down)', { skip }, async () => {
  const page = await open('/blank');
  const asked = await page.evaluate(
    fakeYouTube8K.toString() + '; const a = fakeYouTube8K(); window.__xrvp.bestQuality(); a',
  );
  assert.deepEqual(asked, ['highres']);
  await page.close();
});

test('SHARED: best quality on the headset itself starts at 4K, not 8K', { skip }, async () => {
  const page = await chrome.browser.newPage();
  await page.setUserAgent('Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/157.0.0.0');
  await page.evaluateOnNewDocument(pageScript);
  await page.goto(chrome.base + '/blank');
  const asked = await page.evaluate(
    fakeYouTube8K.toString() + '; const a = fakeYouTube8K(); window.__xrvp.bestQuality(); a',
  );
  assert.deepEqual(asked, ['hd2160']);
  await page.close();
});

test(
  'best quality: when the headset falls behind for 3 s it steps down one quality at a time, never below 720p',
  { skip },
  async () => {
    const page = await open('/blank');
    const out = await page.evaluate(
      fakeYouTube8K.toString() +
        `; (() => {
    const asked = fakeYouTube8K(), video = document.createElement('video'), done = new AbortController(), said = [];
    Object.defineProperty(video, 'paused', { value: false });
    Object.defineProperty(video, 'videoWidth', { value: 3840 });
    Object.defineProperty(video, 'readyState', { value: 4 });   // not waiting for the internet
    const q = window.__xrvp.keepBestQuality(video, done.signal, { onStepDown: t => said.push(t) });   // asks for 8K
    const slow = { frames: 60, late: 30 }, smooth = { frames: 90, late: 0 };
    let now = 0;
    const seconds = (s, n) => { for (let i = 0; i < n; i++) q.second(s, now += 1000); };
    seconds(slow, 5);                                             // VR is still starting: doesn't count
    seconds(slow, 2); seconds(smooth, 1); seconds(slow, 2);       // never 3 slow in a row: stays
    seconds({ frames: 8, late: 4 }, 10);                          // headset asleep: not the video's fault
    const steady = asked.slice();
    seconds(slow, 3);                                             // 3 in a row: one step down
    seconds(slow, 3);                                             // still settling (6 s): no change
    const afterOne = asked.slice();
    for (let i = 0; i < 10; i++) seconds(slow, 9);                // keeps falling behind
    done.abort();
    return { steady, afterOne, all: asked, said, saved: sessionStorage.getItem('xrvpQualityCap') };
  })()`,
    );
    assert.deepEqual(out.steady, ['highres'], 'a slow second here and there changes nothing');
    assert.deepEqual(out.afterOne, ['highres', 'hd2160']);
    assert.deepEqual(
      out.all,
      ['highres', 'hd2160', 'hd1440', 'hd1080', 'hd720'],
      'one step at a time, and no lower than 720p',
    );
    assert.equal(out.said[0], 'Lowered to 4K: VR was falling behind', 'says why in VR');
    assert.equal(out.saved, 'hd720', 'kept for this tab');
    await page.close();
  },
);

test(
  'best quality: 10 frames a second on your head steps it down (8K on the Steam Frame); on a table it stays',
  { skip },
  async () => {
    const page = await open('/blank');
    const out = await page.evaluate(
      fakeYouTube8K.toString() +
        `; (() => {
    // Ten seconds at 10 frames a second, through the real VR log. sway: how far the head moves, in metres.
    const run = sway => {
      sessionStorage.clear(); document.getElementById('movie_player')?.remove();
      const asked = fakeYouTube8K(), video = document.createElement('video'), done = new AbortController();
      Object.defineProperty(video, 'paused', { value: false });
      Object.defineProperty(video, 'videoWidth', { value: 3840 });
      Object.defineProperty(video, 'readyState', { value: 4 });
      const session = Object.assign(new EventTarget(), { visibilityState: 'visible', environmentBlendMode: 'opaque' });
      const quality = window.__xrvp.keepBestQuality(video, done.signal);
      let t = 0;
      const vrlog = window.__xrvp.makeVRLog(session, video, { onSecond: s => quality.second(s, t) });
      for (; t <= 10000; t += 100) vrlog.frame(t, { x: Math.sin(t / 300) * sway, y: 1.6, z: 0 });
      vrlog.end(); done.abort();
      return asked;
    };
    return { worn: run(0.004), table: run(0.0001) };
  })()`,
    );
    assert.deepEqual(out.worn, ['highres', 'hd2160']);
    assert.deepEqual(out.table, ['highres']);
    await page.close();
  },
);

// A pretend video for the step-down checks: playing, with Chrome's frame counts and readyState set by the test.
function fakePlayingVideo() {
  const video = document.createElement('video'),
    counts = { total: 0, dropped: 0 };
  Object.defineProperty(video, 'paused', { value: false });
  Object.defineProperty(video, 'videoWidth', { value: 3840 });
  let ready = 4;
  Object.defineProperty(video, 'readyState', { get: () => ready });
  video.getVideoPlaybackQuality = () => ({ totalVideoFrames: counts.total, droppedVideoFrames: counts.dropped });
  return {
    video,
    counts,
    setReady: r => {
      ready = r;
    },
  };
}

test(
  'best quality: steps down when the PC drops video frames, or the video keeps waiting for the internet; says why',
  { skip },
  async () => {
    const page = await open('/blank');
    const out = await page.evaluate(
      fakeYouTube8K.toString() +
        fakePlayingVideo.toString() +
        `; (() => {
    const smooth = { frames: 90, late: 0 }, run = (setup) => {
      sessionStorage.clear(); document.getElementById('movie_player')?.remove();
      const asked = fakeYouTube8K(), f = fakePlayingVideo(), done = new AbortController(), said = [];
      const q = window.__xrvp.keepBestQuality(f.video, done.signal, { onStepDown: t => said.push(t) });
      for (let s = 1; s <= 5; s++) q.second(smooth, s * 1000);   // the first seconds, which don't count
      setup(f, s => q.second(smooth, (s + 5) * 1000));
      done.abort();
      return { asked, said };
    };
    const video = run((f, at) => { for (let s = 1; s <= 3; s++) { f.counts.total += 30; f.counts.dropped += 10; at(s); } });
    const internet = run((f, at) => { f.setReady(2); for (let s = 1; s <= 5; s++) at(s); });
    const fine = run((f, at) => { f.setReady(2); for (let s = 1; s <= 4; s++) at(s); f.setReady(4); at(5); f.setReady(2); for (let s = 6; s <= 9; s++) at(s); });
    const perSecond = (total, dropped) => run((f, at) => {
      for (let s = 1; s <= 30; s++) { f.counts.total += total; f.counts.dropped += dropped; at(s); }
    }).asked;
    return { video, internet, fine, slowScreen: perSecond(60, 11), slowPC: perSecond(60, 30) };
  })()`,
    );
    assert.deepEqual(out.video.asked, ['highres', 'hd2160'], 'the headset kept up, but the video dropped frames');
    assert.deepEqual(out.video.said, ['Lowered to 4K: video was stuttering']);
    assert.deepEqual(out.internet.asked, ['highres', 'hd2160']);
    assert.deepEqual(out.internet.said, ['Lowered to 4K: internet too slow']);
    assert.deepEqual(out.fine.asked, ['highres'], 'a short wait now and then changes nothing');
    assert.deepEqual(out.slowScreen, ['highres'], 'a 60-a-second video on a 50 Hz screen keeps its quality');
    assert.equal(out.slowPC[1], 'hd2160', 'half of its frames lost: a lower quality helps');
    await page.close();
  },
);

test(
  'SHARED: best quality: the first seconds of VR lower nothing, and after a smooth while it goes back up, twice at most',
  { skip },
  async () => {
    const page = await open('/blank');
    const out = await page.evaluate(
      fakeYouTube8K.toString() +
        `; (() => {
    const asked = fakeYouTube8K(), video = document.createElement('video'), done = new AbortController();
    let width = 0;
    Object.defineProperty(video, 'paused', { value: false });
    Object.defineProperty(video, 'videoWidth', { get: () => width });
    Object.defineProperty(video, 'readyState', { value: 4 });
    const q = window.__xrvp.keepBestQuality(video, done.signal);
    const slow = { frames: 60, late: 30 }, smooth = { frames: 90, late: 0 };
    let now = 0;
    const seconds = (s, n) => { for (let i = 0; i < n; i++) q.second(s, now += 1000); return asked.join(' '); };
    const loading = seconds(slow, 20);       // no picture yet: nothing to judge
    width = 3840;
    const start = seconds(slow, 5);          // a rough start, as in the founder's logs
    const later = seconds(smooth, 60);       // then smooth: nothing was lowered
    const hiccup = seconds(slow, 3);         // a real one: down at once
    seconds(smooth, 5 + 29);                 // settling, then not long enough yet
    const notYet = asked.join(' ');
    const back = seconds(smooth, 1);
    seconds(smooth, 5); seconds(slow, 3);    // too much again: down for good
    const forGood = seconds(smooth, 300);
    video.dispatchEvent(new Event('loadeddata'));
    const next = seconds(slow, 5);           // the next video's first seconds don't count either
    done.abort();
    return { loading, start, later, hiccup, notYet, back, forGood, next };
  })()`,
    );
    const once = 'highres hd2160',
      twice = 'highres hd2160 highres hd2160';
    assert.deepEqual(out, {
      loading: 'highres',
      start: 'highres',
      later: 'highres',
      hiccup: once,
      notYet: once,
      back: 'highres hd2160 highres',
      forGood: twice,
      next: twice,
    });
    await page.close();
  },
);

test(
  'best quality: a quality stepped down to is where the next VR start begins (no 8K stutter again)',
  { skip },
  async () => {
    const page = await open('/blank');
    const asked = await page.evaluate(
      fakeYouTube8K.toString() +
        `; (() => {
    sessionStorage.setItem('xrvpQualityCap', 'hd1440');
    const a = fakeYouTube8K(), done = new AbortController();
    window.__xrvp.keepBestQuality(document.createElement('video'), done.signal);
    done.abort();
    return a;
  })()`,
    );
    assert.deepEqual(asked, ['hd1440']);
    await page.close();
  },
);
