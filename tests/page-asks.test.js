// PRIVACY: what a website can get out of the app (app/page-asks.js): only what its own video needs, never your lists.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
process.env.LOCALAPPDATA = fs.mkdtempSync(path.join(os.tmpdir(), 'xrvp-asks-'));
process.env.XRVP_LOG = path.join(process.env.LOCALAPPDATA, 'test.log');
const { pageAsks, withoutLists, FOR_PAGES, ABOUT_ITSELF } = require('../app/page-asks');
const { makeAppAction } = require('../app/actions');
const { START } = require('../app/paths');

const asked = [];
const ask = pageAsks(async (action, arg) => {
  asked.push([action, arg]);
  return { sites: ['a private site'] };
});
const at = url => ({ url: () => url });
const SITE = at('https://site.example/watch/1');

test('PRIVACY: a website can not read or change your history, favourites, likes or private list', async () => {
  asked.length = 0;
  for (const action of [
    'history',
    'favs',
    'likes',
    'mysites',
    'adult',
    'errors',
    'savereport',
    'clearhistory',
    'unlock',
    'setpin',
    'thumbs',
  ])
    assert.equal(await ask(action, {}, SITE), null, action);
  assert.equal(await ask('setsetting', { name: 'sharelikes', value: true }, SITE), null);
  assert.deepEqual(asked, [], 'the app was never asked');
});

test('PRIVACY: a website can ask only about its own page, and is never answered with a list', async () => {
  asked.length = 0;
  await ask('saved', 'https://other.example/secret', SITE);
  await ask('like', { name: 'x', url: 'https://other.example/secret' }, SITE);
  assert.deepEqual(asked, [
    ['saved', SITE.url()],
    ['like', { name: 'x', url: SITE.url() }],
  ]);
  assert.equal(await ask('markadultvideo', { on: true }, SITE), 'ok');
  assert.equal(withoutLists('detected', { sites: [] }), 'ok', 'the same for your own Chrome');
});

test('PRIVACY: App home can ask for everything, and a page that only looks like it can not', async () => {
  assert.ok(await ask('history', null, at(START + '?welcome=1#history')));
  assert.equal(await ask('history', null, at('https://site.example/?' + START)), null);
  assert.equal(await ask('history', null, at(START + '.example/')), null);
});

test('every action a page may ask for is one the app has', () => {
  const act = makeAppAction({ browser: {}, exe: 'not-started', goHome: async () => {}, openPage: async () => {} });
  const missing = [...FOR_PAGES, ...Object.keys(ABOUT_ITSELF)].filter(a => !act.known.includes(a));
  assert.deepEqual(
    missing.filter(a => !['log', 'vrrestart'].includes(a)),
    [],
  );
});
