// Help improve Framecast (app/usage.js): videos started in VR are counted on this PC, and sent once a
// day as an anonymous note; nothing is counted or sent when the setting is off. A temporary data
// folder and a pretend counter, so nothing is sent anywhere.
const os = require('os');
const fs = require('fs');
const path = require('path');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'xrvp-usage-'));
process.env.LOCALAPPDATA = tmp;
process.env.XRVP_LOG = path.join(tmp, 'test.log');

const test = require('node:test');
const assert = require('node:assert/strict');
const library = require('../app/library');
const usage = require('../app/usage');

const sent = [];
let answer = 200;
const post = async (url, opts) => { if (answer === 'offline') throw new Error('no internet'); sent.push(JSON.parse(opts.body)); return { ok: answer === 200, status: answer }; };

test('on by default: counts videos started in VR by format, sends them once a day, then starts again', async () => {
  assert.equal(library.settings().usage, true, 'on unless turned off');
  usage.counted('flat'); usage.counted('flat'); usage.counted('180sbs');
  answer = 'offline';
  assert.equal(await usage.sendDaily({ now: '2026-12-04', post }), 'later', 'no internet: kept for later');
  answer = 200;
  assert.equal(await usage.sendDaily({ now: '2026-12-04', post }), 'sent');
  const note = sent.at(-1);
  assert.deepEqual({ casts: note.casts, formats: note.formats }, { casts: 3, formats: { flat: 2, '180sbs': 1 } });
  assert.equal(note.install, library.installId());
  assert.deepEqual(Object.keys(note).sort(), ['casts', 'channel', 'formats', 'install', 'version'], 'nothing else: no links, titles or sites');
  assert.equal(await usage.sendDaily({ now: '2026-12-04', post }), 'already sent', 'once a day');
  usage.counted('360mono');
  await usage.sendDaily({ now: '2026-12-05', post });
  assert.deepEqual(sent.at(-1).formats, { '360mono': 1 }, 'the next day starts from zero');
  assert.match(fs.readFileSync(process.env.XRVP_LOG, 'utf8'), /usage counts sent \(3 videos in VR\)/);
});

test('off: nothing is counted or sent', async () => {
  library.setSetting({ name: 'usage', value: false });
  const before = sent.length;
  usage.counted('flat');
  assert.equal(await usage.sendDaily({ now: '2026-12-09', post }), 'off');
  assert.equal(sent.length, before);
  library.setSetting({ name: 'usage', value: true });
});

test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
