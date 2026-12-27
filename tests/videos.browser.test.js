// Finding the video on the page: previews, ads, players that draw it themselves, a site’s own VR button.
// In a real (hidden) Chrome; skipped if it isn't installed. The pages and the pretend headset: tests/in-browser/.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { chrome, skip, pageScript, open, waitPanel } = require('./in-browser/page');

test(
  'a video file played directly says in the log whether the site let it play (site name only)',
  { skip },
  async () => {
    for (const [file, want] of [
      ['/clip.webm', /^video file from 127\.0\.0\.1: plays \(\d+x\d+\)$/],
      ['/no-such.webm', /^video file from 127\.0\.0\.1: refused/],
    ]) {
      const page = await chrome.browser.newPage();
      await page.evaluateOnNewDocument(() => {
        window.logged = [];
        window.__xrvpLog = m => window.logged.push(m);
      });
      await page.goto(chrome.base + '/app/start.html?' + new URLSearchParams({ video: chrome.base + file }));
      await page.waitForFunction(() => window.logged.some(m => m.startsWith('video file from')), { timeout: 20000 });
      const line = await page.evaluate(() => window.logged.find(m => m.startsWith('video file from')));
      assert.match(line, want, file);
      assert.doesNotMatch(line, /clip|no-such/, 'never the full address');
      await page.close();
    }
  },
);

test(
  'Cast here: in a tab of the Computer Browser, the player catches a video the site draws on a canvas, and talks to the app through the extension',
  { skip },
  async () => {
    const page = await chrome.browser.newPage();
    page.on('pageerror', e => {
      throw e;
    });
    // The extension's player.js as the build makes it, and a stand-in for relay.js that answers like the app.
    const dir = fs.mkdtempSync(path.join(require('os').tmpdir(), 'xrvp-player-'));
    require('../page').writeExtensionPlayer(dir);
    await page.evaluateOnNewDocument(() => {
      window.asked = [];
      addEventListener('message', e => {
        const d = e.data;
        if (!d || d.source !== 'framecast-player') return;
        window.asked.push(d.action);
        postMessage(
          { source: 'framecast-relay', id: d.id, result: d.action === 'settings' ? { minclip: 0 } : null },
          location.origin,
        );
      });
    });
    await page.evaluateOnNewDocument(fs.readFileSync(path.join(dir, 'player.js'), 'utf8'));
    fs.rmSync(dir, { recursive: true, force: true });
    await page.goto(chrome.base + '/canvasplayer');
    await page.waitForSelector('[data-xrvp]');
    assert.equal(await page.$('[data-xrvp-bar]'), null, 'no browser bar: the Computer Browser has its own');
    await page.click('#p'); // you press the site's play button
    await page.waitForFunction(
      () => {
        const v = window.__xrvp.pickVideo();
        return v && !v.isConnected && v.currentTime > 0.5;
      },
      { timeout: 20000 },
    );
    await page.waitForFunction(
      () => {
        const go = document.querySelector('[data-xrvp]').shadowRoot.querySelector('.go');
        return go && !go.disabled && /Cast in VR/.test(go.textContent);
      },
      { timeout: 20000 },
    );
    // The player reaches the app through the extension: here its first questions arrived.
    assert.ok(
      (await page.evaluate(() => window.asked)).includes('settings'),
      'the player asked the app (through relay.js)',
    );
    assert.equal(await page.evaluate(() => window.__xrvpApp('controllermodel', 'left')), null, 'an answer comes back');
    await page.close();
  },
);

test(
  'a site VR button: one on the video or its control bar counts, or one that says Play in VR; a link to a video titled VR180 does not',
  { skip },
  async () => {
    for (const [path, want] of [
      ['/vrlink', false],
      ['/vrbutton', true],
      ['/vrbar', true],
      ['/vrtext', true],
    ]) {
      const page = await chrome.browser.newPage();
      await page.evaluateOnNewDocument(() => {
        window.__xrvpNoPanel = true;
        window.__xrvpApp = async () => 'ok';
      });
      await page.evaluateOnNewDocument(pageScript);
      await page.goto(chrome.base + path);
      assert.equal(await page.evaluate(() => !!window.__xrvp.findSiteVRButton()), want, path);
      await page.close();
    }
  },
);

test(
  'short clips and small previews are never the main video; Skip short clips sets how short (0-60 s)',
  { skip },
  async () => {
    let page = await open('/preview');
    await page.waitForFunction(() => document.querySelector('video').readyState >= 1);
    assert.equal(await page.evaluate(() => window.__xrvp.pickVideo()), null, 'shown 300 px wide: a preview');
    await page.close();
    page = await open('/video'); // the test clip is 62 s long, shown 1280 px wide
    await page.waitForFunction(() => document.querySelector('video').readyState >= 1);
    const picked = min =>
      page.evaluate(m => {
        window.__xrvpMinClip = m;
        return !!window.__xrvp.pickVideo();
      }, min);
    assert.equal(await picked(30), true, '62 s is longer than 30 s');
    assert.equal(await picked(60), true);
    assert.equal(await picked(70), false, 'shorter than the setting: skipped');
    assert.equal(await picked(0), true, 'Off');
    // Explore POV draws the picture itself, from a video it keeps as a dot on the page.
    const dot = facts =>
      page.evaluate(f => {
        const v = document.querySelector('video');
        v.style.cssText = 'width: 2px; height: 2px;';
        for (const [name, value] of Object.entries(f)) Object.defineProperty(v, name, { value, configurable: true });
        return !!window.__xrvp.pickVideo();
      }, facts);
    assert.equal(await dot({ videoHeight: 4320, muted: false }), true, 'its large picture says it is the real one');
    assert.equal(await dot({ videoHeight: 4320, muted: true }), false);
    assert.equal(await dot({ videoHeight: 360, muted: false }), false, 'a small one is still a preview');
    await page.close();
  },
);

// YouTube, 2026-12-23: with an ad playing, a second, muted video was cast instead of the player's. It was empty a
// second later: 47 s of a dark player in the headset. (Likely cause: the ad was skipped as a short clip.)
test('YouTube with a short ad playing: its own player is the video, not a hidden muted clip', { skip }, async () => {
  const page = await open('/twovideos?v=abcdefghijk');
  await page.waitForFunction(() => [...document.querySelectorAll('video')].every(v => v.readyState >= 1), {
    timeout: 20000,
  });
  const picked = () =>
    page.evaluate(() => {
      const v = window.__xrvp.pickVideo();
      return v ? v.id : null;
    });
  await page.evaluate(() => {
    window.__xrvpMinClip = 60;
    Object.defineProperty(document.getElementById('main'), 'duration', { value: 15, configurable: true });
  }); // the ad: 15 s
  assert.equal(await picked(), 'main');
  // Another site, the same moment: wait for the real video rather than cast something you can't see.
  await page.evaluate(() => {
    document.getElementById('movie_player').id = 'other';
  });
  assert.equal(await picked(), null, 'a hidden muted clip is never cast while a real player shows');
  await page.evaluate(() => {
    delete document.getElementById('main').duration;
  }); // the ad is over
  assert.equal(await picked(), 'main');
  await page.close();
});

test(
  'while VR waits to start by itself, the page presses the site’s play button so the video loads',
  { skip },
  async () => {
    const page = await open('/clicktoplay', { panel: true });
    const loaded = await page.evaluate(async () => {
      for (let i = 0; i < 48; i++) {
        // up to 12 s, asked every 250 ms as the app does
        window.__xrvp.autoReady && window.__xrvp.autoReady();
        const v = document.querySelector('video');
        if (v && v.readyState >= 2) return true;
        await new Promise(r => setTimeout(r, 250));
      }
      return false;
    });
    assert.equal(loaded, true, 'the play button was pressed and the video loaded');
    await page.close();
  },
);

test(
  'taking over a site’s player: a video drawn off the page is found, and its VR button is not pointed out',
  { skip },
  async () => {
    const page = await open('/drawn', { panel: true });
    await waitPanel(page, () =>
      /Cast in VR/.test(document.querySelector('[data-xrvp]')?.shadowRoot?.querySelector('.go')?.textContent || ''),
    );
    const got = await page.evaluate(() => {
      const v = window.__xrvp.pickVideo();
      return {
        found: !!v,
        onPage: v && v.isConnected,
        go: document.querySelector('[data-xrvp]').shadowRoot.querySelector('.go').disabled,
      };
    });
    assert.deepEqual(got, { found: true, onPage: false, go: false });
    await page.close();
  },
);

// 3D Cinema Online plays its videos in a YouTube frame, out of the player's reach (headset, 2026-12-26).
test('taking over a site’s player: 3D Cinema Online and AirPano go to YouTube by themselves', { skip }, async () => {
  const frame =
    '<iframe src="https://www.youtube.com/embed/9xiHPKzYSgo" allow="autoplay" width="900" height="500"></iframe>';
  for (const [address, goes] of [
    ['https://www.3dstreaming.org/?v=9xiHPKzYSgo', true],
    ['https://www.airpano.com/360video/somewhere/', true],
    ['https://www.example.com/', false],
  ]) {
    const page = await chrome.browser.newPage();
    await page.evaluateOnNewDocument(pageScript);
    await page.setRequestInterception(true);
    const asked = [];
    page.on('request', r => {
      const main = r.isNavigationRequest() && r.frame() === page.mainFrame();
      if (main) asked.push(r.url());
      return main && r.url() === address ? r.respond({ contentType: 'text/html', body: frame }) : r.abort();
    });
    await page.goto(address);
    for (let i = 0; i < 40 && asked.length < 2; i++) await new Promise(r => setTimeout(r, 100));
    assert.deepEqual(asked.slice(1), goes ? ['https://www.youtube.com/watch?v=9xiHPKzYSgo'] : [], address);
    await page.close();
  }
});

test('taking over a site’s player: a YouTube player in the page opens on YouTube itself', { skip }, async () => {
  const page = await open('/ytembed', { panel: true });
  await waitPanel(page, () =>
    /embedded/.test(document.querySelector('[data-xrvp]')?.shadowRoot?.querySelector('.go')?.textContent || ''),
  );
  const [asked] = await Promise.all([
    page
      .waitForRequest(r => r.isNavigationRequest() && r.frame() === page.mainFrame(), { timeout: 5000 })
      .catch(() => null),
    page.evaluate(() => document.querySelector('[data-xrvp]').shadowRoot.querySelector('.go').click()),
  ]);
  assert.equal(asked && asked.url(), 'https://www.youtube.com/watch?v=9xiHPKzYSgo');
  await page.close();
});
