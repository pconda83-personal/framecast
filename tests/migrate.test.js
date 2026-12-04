// Moving over from the old name (app/migrate.js): the old data folder moves once, and never over a new one.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'framecast-migrate-'));
process.env.LOCALAPPDATA = tmp;
const { moveOldData } = require('../app/migrate');

test('the old folder moves over once, with its files', () => {
  fs.mkdirSync(path.join(tmp, 'XRVideoPlayer'));
  fs.writeFileSync(path.join(tmp, 'XRVideoPlayer', 'favourites.json'), '[1]');
  assert.equal(moveOldData({ cleanUp: false }), 'moved');
  assert.equal(fs.readFileSync(path.join(tmp, 'Framecast', 'favourites.json'), 'utf8'), '[1]');
  assert.equal(moveOldData({ cleanUp: false }), 'none');
});

test('an existing new folder is never overwritten', () => {
  fs.mkdirSync(path.join(tmp, 'XRVideoPlayer'));
  assert.equal(moveOldData({ cleanUp: false }), 'none');
  assert.ok(fs.existsSync(path.join(tmp, 'XRVideoPlayer')));
});
