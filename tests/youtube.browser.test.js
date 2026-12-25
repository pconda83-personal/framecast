// A YouTube video picked in the Framecast Browser plays in your Computer Browser (app/youtube.js), because
// YouTube stops it after about a minute in a browser a program runs. In a real, hidden Chrome; every page
// is made here, so nothing is asked of YouTube.
const test = require('node:test');
const assert = require('node:assert/strict');
const { findBrowser } = require('../app/paths');
const { isYouTubeVideo, makeHandOver } = require('../app/youtube');
const exe = findBrowser();
const skip = exe ? false : 'needs Chrome (or Edge)';

const WATCH = 'https://www.youtube.com/watch?v=aaaaaaaaaaa';

test('YOUTUBE: only the page of one video goes to your Chrome', () => {
  for (const url of [
    WATCH,
    'https://m.youtube.com/watch?v=aaaaaaaaaaa&t=20s',
    'https://youtu.be/aaaaaaaaaaa',
    'https://www.youtube.com/shorts/aaaaaaaaaaa',
    'https://www.youtube.com/live/aaaaaaaaaaa',
  ])
    assert.equal(isYouTubeVideo(url), true, url);
  for (const url of [
    'https://www.youtube.com/',
    'https://www.youtube.com/watch',
    'https://www.youtube.com/@channel/videos',
    'https://www.youtube.com/results?search_query=vr',
    'https://youtube.com.example.com/watch?v=aaaaaaaaaaa',
    'https://example.com/?u=' + WATCH,
    'file:///C:/watch?v=1',
    '',
  ])
    assert.equal(isYouTubeVideo(url), false, url);
});

test(
  'YOUTUBE: opened, or clicked while browsing YouTube, a video goes to your Chrome; one that must stay here stays',
  { skip },
  async () => {
    const browser = await require('puppeteer-core').launch({ executablePath: exe, headless: true });
    try {
      const page = await browser.newPage();
      await page.setRequestInterception(true);
      page.on('request', r => r.respond({ status: 200, contentType: 'text/html', body: '<title>stand-in</title>' }));
      const sent = [];
      let extension = true;
      const handOver = makeHandOver({ hasExtension: () => extension, send: url => sent.push(url) });
      handOver.watch(page);
      const taken = async () => {
        await new Promise(r => setTimeout(r, 300));
        return sent.splice(0);
      };

      await page.goto('https://www.youtube.com/@channel/videos');
      await page.goto('https://example.com/watch?v=aaaaaaaaaaa');
      assert.deepEqual(await taken(), [], 'browsing YouTube, and other sites, stay in Framecast');

      await page.goto(WATCH);
      assert.deepEqual(await taken(), [WATCH], 'a typed address');

      await page.goto('https://www.youtube.com/');
      await page.evaluate(() => history.pushState({}, '', '/watch?v=bbbbbbbbbbb')); // how YouTube opens a video you click
      assert.deepEqual(await taken(), ['https://www.youtube.com/watch?v=bbbbbbbbbbb'], 'a click while browsing');

      assert.equal(handOver.check(WATCH + '1'), true, 'a tile');
      assert.equal(handOver.check(WATCH + '1'), true, 'the same one again at once');
      assert.equal((await taken()).length, 1, 'opens once');

      handOver.stay(true); // sent here from your Chrome, or already playing here
      await page.goto(WATCH + '2');
      assert.deepEqual(await taken(), [], 'stays');
      handOver.stay(false);

      extension = false; // your Chrome has no Framecast button: it couldn't cast there
      await page.goto(WATCH + '3');
      assert.deepEqual(await taken(), [], 'without the extension it plays here');
    } finally {
      await browser.close();
    }
  },
);
