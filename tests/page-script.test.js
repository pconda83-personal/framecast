// The page script (page/*.js) is one function split across files: it must join up and parse.
const test = require('node:test');
const assert = require('node:assert/strict');
const pageScript = require('../page');

test('the parts join, in order, into one script that parses', () => {
  const { FILES } = pageScript;
  assert.equal(FILES[0], 'begin.js');
  assert.equal(FILES[FILES.length - 1], 'end.js');
  assert.doesNotThrow(() => new Function(pageScript()));
});

test('each middle part parses on its own (wrapped in a function)', () => {
  const fs = require('fs'),
    path = require('path');
  for (const f of pageScript.FILES.slice(1, -1))
    assert.doesNotThrow(() => new Function(fs.readFileSync(path.join(__dirname, '..', 'page', f), 'utf8')), f);
});
