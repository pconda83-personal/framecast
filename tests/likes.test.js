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

let answer = 503; // what the pretend counter answers
const got = []; // the likes it counted
const asked = []; // the lists it was asked for (addresses)
let listAnswer = []; // what it answers for a list
global.fetch = async (url, opts) => {
  if (answer === 'offline') throw new Error('no internet');
  const sending = opts && opts.method === 'POST';
  if (!sending) asked.push(url);
  if (answer === 200 && sending) got.push(JSON.parse(opts.body));
  return { ok: answer === 200, status: answer, json: async () => (sending ? {} : structuredClone(listAnswer)) }; // a new list each time, like a real answer
};
const likes = require('../app/likes');
const waiting = () => {
  try {
    return Object.keys(JSON.parse(fs.readFileSync(likes.PENDING, 'utf8')));
  } catch {
    return [];
  }
};
const logText = () => fs.readFileSync(process.env.XRVP_LOG, 'utf8');

test("a like the counter can't take waits, and is sent with the next one", async () => {
  await likes.send({ name: 'Alps', url: 'https://youtu.be/abcdefghijk' }, true);
  assert.equal(waiting().length, 1, 'kept on this PC');
  assert.match(logText(), /like not counted yet \(counter answered 503\): will try again later/);

  answer = 'offline';
  await likes.send({ name: 'Reef', url: 'https://youtu.be/bbbbbbbbbbb' }, true);
  assert.equal(waiting().length, 2, 'both wait');
  assert.match(logText(), /like not sent \(no internet\)/);

  answer = 200;
  await likes.send({ name: 'Dunes', url: 'https://youtu.be/ccccccccccc' }, true);
  assert.deepEqual(
    got.map(l => l.title),
    ['Alps', 'Reef', 'Dunes'],
    'the waiting ones first, then the new one',
  );
  assert.equal(waiting().length, 0, 'nothing left waiting');
  assert.match(logText(), /sent a like that was waiting/);
});

test('only the newest choice for a video waits (like, then un-like = un-like)', async () => {
  answer = 503;
  await likes.send({ name: 'Alps', url: 'https://youtu.be/abcdefghijk' }, true);
  await likes.send({ name: 'Alps', url: 'https://youtu.be/abcdefghijk' }, false);
  assert.equal(waiting().length, 1);
  answer = 200;
  got.length = 0;
  await likes.mostLiked(); // reading the lists is also a moment to retry
  await new Promise(r => setTimeout(r, 50));
  assert.deepEqual(
    got.map(l => l.on),
    [false],
  );
});

// Everything the counter was sent, in any request.
const sentText = () => JSON.stringify(got) + JSON.stringify(asked);

test('PRIVATE: a like on a private video or site, or an adult site, never reaches the counter', async () => {
  const library = require('../app/library');
  answer = 200;
  got.length = 0;
  asked.length = 0;
  const like = async (name, url) => {
    const on = library.toggle('likes', { name, url });
    await likes.send({ name, url }, on);
  };
  await like('Reef', 'https://youtu.be/ddddddddddd');
  await like('Adult', 'https://www.blocked.example/scenes/1');
  library.markAdult({ name: 'My site', url: 'https://my-adult.example/home' });
  await like('Marked', 'https://my-adult.example/v/2');
  library.markAdultVideo({ name: 'One video', url: 'https://youtu.be/jjjjjjjjjjj' });
  await like('One video', 'https://youtu.be/jjjjjjjjjjj');
  await like('Marked', 'https://my-adult.example/v/2'); // un-liked: not even that is sent
  await likes.takeBackPrivate(); // nothing to take back, so nothing is asked
  assert.deepEqual(
    got.map(l => l.title),
    ['Reef'],
  );
  assert.doesNotMatch(sentText(), /blocked\.example|my-adult|jjjjjjjjjjj/);
  assert.equal('adult' in got[0], false, 'and the counter is not told what is 18+');
  assert.equal(library.has('likes', 'https://youtu.be/jjjjjjjjjjj'), true, 'the like is kept on this PC');
});

test('PRIVATE: made private after you shared it: the like is taken back, once, and again later if offline', async () => {
  const library = require('../app/library');
  const v = { name: 'Later private', url: 'https://youtu.be/kkkkkkkkkkk' };
  answer = 200;
  library.toggle('likes', v);
  await likes.send(v, true);
  got.length = 0;
  library.markAdultVideo(v);
  answer = 'offline';
  await likes.takeBackPrivate();
  assert.deepEqual(got, []);
  answer = 200;
  await likes.takeBackPrivate();
  await likes.takeBackPrivate();
  assert.deepEqual(
    got.map(l => [l.key, l.on]),
    [['youtube:kkkkkkkkkkk', false]],
  );
  assert.equal(library.has('likes', v.url), true, 'still liked on this PC');
});

test('PRIVATE: a like still waiting to be sent is dropped when you make it private', async () => {
  const library = require('../app/library');
  const v = { name: 'Waiting', url: 'https://youtu.be/lllllllllll' };
  answer = 503;
  library.toggle('likes', v);
  await likes.send(v, true);
  assert.ok(waiting().includes('youtube:lllllllllll'));
  library.markAdultVideo(v);
  answer = 200;
  got.length = 0;
  await likes.takeBackPrivate();
  await likes.send({ name: 'Next', url: 'https://youtu.be/mmmmmmmmmmm' }, true);
  assert.deepEqual(
    got.map(l => l.title),
    ['Next'],
  );
  assert.deepEqual(waiting(), []);
});

test('PRIVATE: likes shared by an older Framecast are taken back too, but not ones it never sent', async () => {
  const library = require('../app/library');
  const old = { name: 'Old', url: 'https://youtu.be/nnnnnnnnnnn' };
  library.toggle('likes', old);
  library.markAdultVideo(old);
  library.setSetting({ name: 'sharelikes', value: false });
  fs.rmSync(likes.SHARED, { force: true }); // as after an update, with Share my likes off: nothing had been sent
  answer = 200;
  got.length = 0;
  await likes.takeBackPrivate();
  assert.deepEqual(got, []);
  library.setSetting({ name: 'sharelikes', value: true });
  fs.rmSync(likes.SHARED, { force: true }); // and with it on
  await likes.takeBackPrivate();
  assert.ok(got.some(l => l.key === 'youtube:nnnnnnnnnnn' && l.on === false));
  assert.ok(got.every(l => l.on === false));
});

test("PRIVATE: nobody's 18+ videos are listed, even while Show private is on, and they are never asked for", async () => {
  const library = require('../app/library');
  answer = 200;
  asked.length = 0;
  listAnswer = [
    { key: 'a', url: 'https://youtu.be/eeeeeeeeeee', title: 'Beach', count: 3, adult: false },
    { key: 'b', url: 'https://unknown.example/v/1', title: 'X', count: 9, adult: true }, // an older counter's tag
    { key: 'c', url: 'https://blocked.example/view?v=1', title: 'Y', count: 2 },
  ];
  assert.ok(library.setAdult({ on: true, agreed: true, pin: '1234' }).on);
  assert.deepEqual(
    (await likes.recentlyLiked()).map(v => v.title),
    ['Beach'],
  );
  assert.ok(asked.length > 0 && asked.every(u => !u.includes('adult')));
  library.setAdult({ on: false });
});

test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

test('your own like shows in Most liked and Recently liked at once, not after the next read', async () => {
  answer = 200;
  await likes.mostLiked();
  await likes.recentlyLiked(); // read once (by the tests above): the next read is an hour away
  const titles = async read => (await read()).map(v => v.title);
  await likes.send({ name: 'Mine', url: 'https://youtu.be/ggggggggggg' }, true);
  const ml = await likes.mostLiked();
  assert.ok(
    ml.some(v => v.title === 'Mine' && v.count === 1),
    'Most liked: there at once',
  );
  assert.equal((await titles(likes.recentlyLiked))[0], 'Mine', 'Recently liked: first');
  await likes.send({ name: 'Mine', url: 'https://youtu.be/ggggggggggg' }, false);
  assert.ok(!(await titles(likes.mostLiked)).includes('Mine'), 'taken back: gone');
});

test('liking something already in the lists changes its count in place of the right entry', async () => {
  answer = 200;
  await likes.send({ name: 'Two', url: 'https://youtu.be/hhhhhhhhhhh' }, true);
  await likes.send({ name: 'Three', url: 'https://youtu.be/iiiiiiiiiii' }, true);
  await likes.send({ name: 'Two', url: 'https://youtu.be/hhhhhhhhhhh' }, true); // another like on Two: 2
  const top = (await likes.mostLiked()).map(v => [v.title, v.count]).filter(([t]) => ['Two', 'Three'].includes(t));
  assert.deepEqual(
    top,
    [
      ['Two', 2],
      ['Three', 1],
    ],
    'Two once, with 2; Three kept',
  );
  const before = (await likes.recentlyLiked()).map(v => v.title);
  await likes.send({ name: 'Two', url: 'https://youtu.be/hhhhhhhhhhh' }, false); // taken back: 1, same place
  assert.deepEqual(
    (await likes.recentlyLiked()).map(v => v.title),
    before,
    'an un-like does not move it',
  );
});

test('a like for an address on your own network is never sent', async () => {
  answer = 200;
  got.length = 0;
  for (const url of ['http://nas.local/', 'http://192.168.1.20:8200/', 'http://localhost:3000/v', 'http://mybox/'])
    await likes.send({ name: 'Mine', url }, true);
  assert.deepEqual(got, []);
});

test('a site like is sent marked as a site, and shows in Most liked sites, not with the videos', async () => {
  answer = 200;
  got.length = 0;
  await likes.mostLikedSites();
  await likes.mostLiked(); // both lists read once
  await likes.send({ name: 'Some site', url: 'https://deovr.com/', site: true }, true);
  assert.equal(got.at(-1).site, true);
  assert.ok((await likes.mostLikedSites()).some(v => v.title === 'Some site'));
  assert.ok(!(await likes.mostLiked()).some(v => v.title === 'Some site'));
});

test('MODERATION: a blocked title is never sent or listed, on any site, and it is not marked private', async () => {
  const library = require('../app/library');
  answer = 200;
  got.length = 0;
  await likes.send({ name: 'A blockedtestword film', url: 'https://youtu.be/ooooooooooo' }, true);
  await likes.send({ name: 'Fine', url: 'https://somesite.example/blockedtestword/1' }, true);
  assert.deepEqual(got, []);
  assert.deepEqual(
    library.adult().sites.filter(s => /youtu|somesite/.test(s.host)),
    [],
    'private is only what you chose',
  );
});

test('ADULT: an adult video can not be liked, by its site, its title, or because YouTube or the site says so', async () => {
  const library = require('../app/library');
  answer = 200;
  got.length = 0;
  const limited = { name: 'Age limit', url: 'https://youtu.be/qqqqqqqqqqq' };
  library.labelAdult({ url: limited.url, video: true });
  library.labelAdult({ url: 'https://labelled.example/' });
  library.unmarkAdult('labelled.example'); // your own mark is off: it still says it is adult itself
  for (const v of [
    limited,
    { name: 'A blockedtestword film', url: 'https://youtu.be/rrrrrrrrrrr' },
    { name: 'Scene', url: 'https://www.blocked.example/1' },
    { name: 'Scene', url: 'https://labelled.example/1' },
  ]) {
    assert.equal(await likes.press(v), 'adult', v.url);
    assert.equal(library.has('likes', v.url), false);
    assert.equal(library.toggle('favs', v), true, 'a favourite is only yours, so it still works');
  }
  assert.deepEqual(got, [], 'and nothing was sent');
});

test('ADULT: found out after you liked it: un-liked and taken back by itself, once the counter can be reached', async () => {
  const library = require('../app/library');
  const v = { name: 'Later adult', url: 'https://youtu.be/sssssssssss' };
  answer = 200;
  assert.equal(await likes.press(v), true);
  await new Promise(r => setTimeout(r, 50));
  got.length = 0;
  library.labelAdult({ url: v.url, video: true });
  answer = 'offline';
  await likes.takeBackPrivate();
  assert.ok(!(await likes.mostLiked()).some(l => l.title === v.name), 'not listed meanwhile');
  answer = 200;
  await likes.takeBackPrivate();
  assert.deepEqual(
    got.map(l => [l.key, l.on]),
    [['youtube:sssssssssss', false]],
  );
  assert.equal(library.has('likes', v.url), false);
});

test('ADULT: a like is shared only from sites that are checked, and only those are listed', async () => {
  const library = require('../app/library');
  answer = 200;
  got.length = 0;
  const v = { name: 'Nice view', url: 'https://nobody-checked.example/1' };
  assert.equal(await likes.press(v), true, 'the like is kept on this PC');
  await new Promise(r => setTimeout(r, 50));
  assert.deepEqual(got, []);
  assert.equal(library.has('likes', v.url), true);
});

test('MODERATION: Report hides the video for you at once, and sends only its key, once', async () => {
  answer = 200;
  await likes.send({ name: 'Bad one', url: 'https://youtu.be/ppppppppppp' }, true);
  assert.ok((await likes.mostLiked()).some(v => v.title === 'Bad one'));
  got.length = 0;
  await likes.reportVideo({ name: 'Bad one', url: 'https://youtu.be/ppppppppppp' });
  await likes.reportVideo({ name: 'Bad one', url: 'https://youtu.be/ppppppppppp' });
  assert.deepEqual(
    got.map(r => Object.keys(r).sort()),
    [['install', 'key']],
  );
  assert.equal(got[0].key, 'youtube:ppppppppppp');
  assert.ok(!(await likes.mostLiked()).some(v => v.title === 'Bad one'));
});

test('MODERATION: a report that does not get through is kept, and sent later', async () => {
  answer = 503;
  got.length = 0;
  await likes.reportVideo({ url: 'https://youtu.be/qqqqqqqqqqq' });
  assert.equal(JSON.parse(fs.readFileSync(likes.REPORTS, 'utf8'))['youtube:qqqqqqqqqqq'], false);
  answer = 200;
  await likes.reportVideo({ url: 'https://youtu.be/rrrrrrrrrrr' });
  assert.deepEqual(
    got.map(r => r.key),
    ['youtube:qqqqqqqqqqq', 'youtube:rrrrrrrrrrr'],
  );
});
