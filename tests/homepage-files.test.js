// Every picture, page and icon the homepage uses is in site/ (one was once removed while still shown, 2026-12-24).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const site = path.join(__dirname, '..', 'site');

test('every file the homepage uses exists', () => {
  const missing = [];
  let found = 0;
  for (const page of fs.readdirSync(site).filter(f => f.endsWith('.html'))) {
    const html = fs.readFileSync(path.join(site, page), 'utf8');
    for (const [, file] of html.matchAll(/(?:src|href|poster)="([^"#?:\s]+\.\w+)"/g)) {
      found++;
      if (!fs.existsSync(path.join(site, file))) missing.push(page + ' → ' + file);
    }
  }
  assert.ok(found > 5, 'the page\'s files were found');
  assert.deepEqual(missing, []);
});
