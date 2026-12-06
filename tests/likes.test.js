// Sending likes (app/likes.js): a like that doesn't get through (no answer, or the counter full for the
// day) waits on this PC and is sent again later, so totals aren't short. Uses a temporary data folder
// and a pretend counter (fetch), so nothing is sent anywhere.
const os = require('os');
const fs = require('fs');
const path = require('path');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'xrvp-likes-'));
process.env.LOCALAPPDATA = tmp;
process.env.XRVP_LOG = path.join(tmp, 'test.log');

const test = require('node:test');
const assert = require('node:assert/strict');

let answer = 503;      // what the pretend counter answers
const got = [];        // the likes it counted
const asked = [];      // the lists it was asked for (addresses)
let listAnswer = [];   // what it answers for a list
global.fetch = async (url, opts) => {
  if (answer === 'offline') throw new Error('no internet');
  const sending = opts && opts.method === 'POST';
  if (!sending) asked.push(url);
  if (answer === 200 && sending) got.push(JSON.parse(opts.body));
  return { ok: answer === 200, status: answer, json: async () => (sending ? {} : structuredClone(listAnswer)) };   // a new list each time, like a real answer
};
const likes = require('../app/likes');
const waiting = () => { try { return Object.keys(JSON.parse(fs.readFileSync(likes.PENDING, 'utf8'))); } catch { return []; } };
const logText = () => fs.readFileSync(process.env.XRVP_LOG, 'utf8');

test('a like the counter can\'t take waits, and is sent with the next one', async () => {
  await likes.send({ name: 'Alps', url: 'https://youtu.be/abcdefghijk' }, true);
  assert.equal(waiting().length, 1, 'kept on this PC');
  assert.match(logText(), /like not counted yet \(counter answered 503\): will try again later/);

  answer = 'offline';
  await likes.send({ name: 'Reef', url: 'https://youtu.be/bbbbbbbbbbb' }, true);
  assert.equal(waiting().length, 2, 'both wait');
  assert.match(logText(), /like not sent \(no internet\)/);

  answer = 200;
  await likes.send({ name: 'Dunes', url: 'https://youtu.be/ccccccccccc' }, true);
  assert.deepEqual(got.map(l => l.title), ['Alps', 'Reef', 'Dunes'], 'the waiting ones first, then the new one');
  assert.equal(waiting().length, 0, 'nothing left waiting');
  assert.match(logText(), /sent a like that was waiting/);
});

test('only the newest choice for a video waits (like, then un-like = un-like)', async () => {
  answer = 503;
  await likes.send({ name: 'Alps', url: 'https://youtu.be/abcdefghijk' }, true);
  await likes.send({ name: 'Alps', url: 'https://youtu.be/abcdefghijk' }, false);
  assert.equal(waiting().length, 1);
  answer = 200; got.length = 0;
  await likes.mostLiked();   // reading the lists is also a moment to retry
  await new Promise(r => setTimeout(r, 50));
  assert.deepEqual(got.map(l => l.on), [false]);
});

test('a like is tagged 18+ when it is: a well-known adult site, or one you marked 18+', async () => {
  const library = require('../app/library');
  answer = 200; got.length = 0;
  await likes.send({ name: 'Reef', url: 'https://youtu.be/ddddddddddd' }, true);
  await likes.send({ name: 'Adult', url: 'https://www.sexlikereal.com/scenes/1' }, true);
  library.markAdult({ name: 'My site', url: 'https://my-adult.example/home' });
  await likes.send({ name: 'Marked', url: 'https://my-adult.example/v/2' }, true);
  assert.deepEqual(got.map(l => [l.title, l.adult]), [['Reef', false], ['Adult', true], ['Marked', true]]);
});

test('Most liked: 18+ videos only while adult sites are turned on (and only then asked for)', async () => {
  const library = require('../app/library');
  answer = 200;
  listAnswer = [{ key: 'a', url: 'https://youtu.be/eeeeeeeeeee', title: 'Beach', count: 3, adult: false },
    { key: 'b', url: 'https://vrporn.com/v/1', title: 'X', count: 9, adult: true },
    { key: 'c', url: 'https://pornhub.com/view?v=1', title: 'Y', count: 2 }];   // an older counter: no tag, known here
  const titles = l => l.map(v => v.title + (v.adult ? ' 18+' : ''));
  assert.deepEqual(titles(await likes.recentlyLiked()), ['Beach'], 'adult sites off: none');
  assert.ok(!asked.at(-1).includes('adult=1'), 'and not asked for');
  assert.ok(library.setAdult({ on: true, agreed: true, pin: '1234' }).on);
  assert.deepEqual(titles(await likes.recentlyLiked()), ['Beach', 'X 18+', 'Y 18+'], 'on: shown, tagged');
  assert.ok(asked.at(-1).endsWith('/recent?adult=1'));
  library.setAdult({ on: false });
});

test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

test('your own like shows in Most liked and Recently liked at once, not after the next read', async () => {
  answer = 200;
  await likes.mostLiked(); await likes.recentlyLiked();   // read once (by the tests above): the next read is an hour away
  const titles = async read => (await read()).map(v => v.title);
  await likes.send({ name: 'Mine', url: 'https://youtu.be/ggggggggggg' }, true);
  const ml = await likes.mostLiked();
  assert.ok(ml.some(v => v.title === 'Mine' && v.count === 1), 'Most liked: there at once');
  assert.equal((await titles(likes.recentlyLiked))[0], 'Mine', 'Recently liked: first');
  await likes.send({ name: 'Mine', url: 'https://youtu.be/ggggggggggg' }, false);
  assert.ok(!(await titles(likes.mostLiked)).includes('Mine'), 'taken back: gone');
});

test('liking something already in the lists changes its count in place of the right entry', async () => {
  answer = 200;
  await likes.send({ name: 'Two', url: 'https://youtu.be/hhhhhhhhhhh' }, true);
  await likes.send({ name: 'Three', url: 'https://youtu.be/iiiiiiiiiii' }, true);
  await likes.send({ name: 'Two', url: 'https://youtu.be/hhhhhhhhhhh' }, true);   // another like on Two: 2
  const top = (await likes.mostLiked()).map(v => [v.title, v.count]).filter(([t]) => ['Two', 'Three'].includes(t));
  assert.deepEqual(top, [['Two', 2], ['Three', 1]], 'Two once, with 2; Three kept');
  const before = (await likes.recentlyLiked()).map(v => v.title);
  await likes.send({ name: 'Two', url: 'https://youtu.be/hhhhhhhhhhh' }, false);   // taken back: 1, same place
  assert.deepEqual((await likes.recentlyLiked()).map(v => v.title), before, 'an un-like does not move it');
});

test('a like for an address on your own network is never sent', async () => {
  answer = 200; got.length = 0;
  for (const url of ['http://nas.local/', 'http://192.168.1.20:8200/', 'http://localhost:3000/v', 'http://mybox/']) await likes.send({ name: 'Mine', url }, true);
  assert.deepEqual(got, []);
});

test('a site like is sent marked as a site, and shows in Most liked sites, not with the videos', async () => {
  answer = 200; got.length = 0;
  await likes.mostLikedSites(); await likes.mostLiked();   // both lists read once
  await likes.send({ name: 'Some site', url: 'https://somesite.example/', site: true }, true);
  assert.equal(got.at(-1).site, true);
  assert.ok((await likes.mostLikedSites()).some(v => v.title === 'Some site'));
  assert.ok(!(await likes.mostLiked()).some(v => v.title === 'Some site'));
});
