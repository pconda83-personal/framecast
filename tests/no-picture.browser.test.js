// A video with sound but no picture this browser can show, how its picture is stored, and VR that crawls.
// In a real (hidden) Chrome; skipped if it isn't installed. The pages and the pretend headset: tests/in-browser/.
const test = require('node:test');
const assert = require('node:assert/strict');
const { chrome, skip, pageScript } = require('./in-browser/page');
const { fakeXR } = require('./in-browser/vr');

const HEADSET = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/157.0.0.0 Safari/537.36';

// The page with Framecast's panel and a pretend headset. alone: as in Framecast Go.
async function openVideo(address, { alone = false } = {}) {
  const page = await chrome.browser.newPage();
  if (alone) await page.setUserAgent(HEADSET);
  await page.evaluateOnNewDocument(fakeXR);
  await page.evaluateOnNewDocument(
    `window.__xrvpNoPanel = false; ${alone ? 'window.__xrvpAlone = window.__xrvpCastHere = true;' : ''} ${pageScript}`,
  );
  await page.goto(chrome.base + address);
  await page.waitForFunction(() => document.querySelector('video').readyState >= 2, { polling: 50 });
  await page.evaluate(() => document.querySelector('video').play());
  return page;
}

for (const alone of [false, true])
  test(
    `sound but no picture: VR doesn't start into the dark, and the panel says why, in ${alone ? 'Framecast Go' : 'Framecast'}`,
    { skip },
    async () => {
      const page = await openVideo('/soundonly', { alone });
      const video = await page.$eval('video', v => ({ wide: v.videoWidth, playing: !v.paused }));
      assert.deepEqual(video, { wide: 0, playing: true }, 'the test video plays with no picture');
      const shadow = `document.querySelector('[data-xrvp]').shadowRoot`;
      await page.waitForFunction(`!${shadow}.querySelector('.go').disabled`, { polling: 50, timeout: 10000 });
      await page.evaluate(`${shadow}.querySelector('.go').click()`);
      const logged = words =>
        page.waitForFunction(w => window.__logs.some(l => l.includes(w)), { polling: 50, timeout: 10000 }, words);
      await logged('not starting VR: sound, but no picture');
      const steps = `${shadow}.querySelector('.steps').textContent`;
      await page.waitForFunction(`/sound, but no picture/.test(${steps})`, { polling: 50, timeout: 10000 });
      if (alone) assert.doesNotMatch(await page.evaluate(steps), /Computer Browser/);
      assert.deepEqual(await page.evaluate(() => window.__sessions), [], 'VR never started');
      await logged('picture stored as MPEG-4 (mp4v), one file');
      await page.close();
    },
  );

test('picture format: a stream is known by what the site tells the browser, refusals included', { skip }, async () => {
  const page = await openVideo('/video', { alone: true });
  const got = await page.evaluate(async () => {
    const source = new MediaSource(),
      video = document.createElement('video');
    video.src = URL.createObjectURL(source);
    await new Promise(done => source.addEventListener('sourceopen', done));
    MediaSource.isTypeSupported('video/mp4; codecs="mp4v.20.9"');
    source.addSourceBuffer('video/webm; codecs="vp9"');
    return window.__xrvp.pictureFormat({ currentSrc: video.src });
  });
  assert.equal(got, "VP9 (vp9), a stream; this browser can't show MPEG-4 (mp4v.20.9)");
  await page.close();
});

test('VR that crawls, or goes on with no picture, says so in VR once, and logs it', { skip }, async () => {
  const page = await openVideo('/video');
  // Seconds as page/vr-log.js counts them, for a pretend session.
  const said = (seconds, picture = 1920) =>
    page.evaluate(
      async (seconds, picture) => {
        const said = [],
          video = { videoWidth: picture, paused: false, readyState: 4, HAVE_CURRENT_DATA: 2, currentSrc: 'blob:x' };
        const trouble = window.__xrvp.makeTrouble({
          video,
          session: { visibilityState: 'visible' },
          flash: words => said.push(words),
        });
        for (const [frames, worn] of seconds) trouble.second({ frames, worn });
        await new Promise(r => setTimeout(r, 50));
        return said;
      },
      seconds,
      picture,
    );
  const crawling = Array.from({ length: 20 }, (_, i) => [2, i % 3 === 0]);
  const slow = await said(crawling);
  assert.equal(slow.length, 1, 'once');
  assert.match(slow[0], /very slow/);
  assert.deepEqual(await said(crawling.map(([n]) => [n, false])), [], 'nobody wears the headset');
  assert.deepEqual(await said(Array(20).fill([72, true])), [], 'smooth');
  assert.deepEqual(await said(Array(4).fill([2, true])), [], 'a slow start');
  const dark = await said(Array(20).fill([72, true]), 0);
  assert.equal(dark.length, 1);
  assert.match(dark[0], /Sound only/);
  assert.ok(await page.evaluate(() => window.__logs.some(l => /VR crawls: \d+ canvases, \d+ frames/.test(l))));
  await page.close();
});
