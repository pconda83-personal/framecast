// docs/ARCHITECTURE.md is how a new developer finds their way: it must name every source file, and no file that is gone.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'),
  path = require('path');
const ROOT = path.join(__dirname, '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'docs/ARCHITECTURE.md'), 'utf8');
const MADE_BY_THE_BUILD = ['player.js'];

test('architecture page: names every file of the app, the player and the extension', () => {
  const missing = ['app', 'page', 'extension'].flatMap(folder =>
    fs
      .readdirSync(path.join(ROOT, folder))
      .filter(f => f.endsWith('.js') && !MADE_BY_THE_BUILD.includes(f) && !new RegExp(`(?<![\\w-])${f}`).test(PAGE))
      .map(f => `${folder}/${f}`),
  );
  assert.deepEqual(missing, [], 'add these to "Where things are"');
});

test('architecture page: every file it names is there', () => {
  const named = [...PAGE.matchAll(/\b(?:app|page|extension|scripts|tests|docs)\/[\w-]+\.(?:js|html|ps1|md)\b/g)].map(
    m => m[0],
  );
  const gone = [...new Set(named)].filter(f => !fs.existsSync(path.join(ROOT, f)) && f !== 'extension/player.js');
  assert.ok(named.length > 40);
  assert.deepEqual(gone, []);
});
