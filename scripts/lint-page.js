// Checks the page script (page/*.js) the way the app uses it: all parts joined into one script.
// Run by `npm run lint`. Problems are reported by part and line, e.g. page/formats.js:42.
const fs = require('fs');
const path = require('path');
const { Linter } = require('eslint');
const js = require('@eslint/js');
const globals = require('globals');
const pageScript = require('../page');

const parts = []; // where each part starts in the joined script
let line = 1;
for (const f of pageScript.FILES) {
  parts.push({ f, line });
  line += fs.readFileSync(path.join(__dirname, '..', 'page', f), 'utf8').split('\n').length - 1;
}
const where = n => {
  const p = parts.filter(x => x.line <= n).pop();
  return `page/${p.f}:${n - p.line + 1}`;
};

const messages = new Linter().verify(pageScript(), [
  js.configs.recommended,
  {
    languageOptions: { ecmaVersion: 2023, sourceType: 'script', globals: globals.browser },
    rules: {
      'no-unused-vars': ['warn', { args: 'none', caughtErrors: 'none' }],
      'no-empty': ['error', { allowEmptyCatch: true }],
    },
  },
]);
for (const m of messages)
  console.log(`${where(m.line)}  ${m.severity === 2 ? 'error' : 'warning'}  ${m.message}  (${m.ruleId})`);
const errors = messages.filter(m => m.severity === 2).length;
console.log(`page script: ${errors} error(s), ${messages.length - errors} warning(s)`);
process.exit(errors ? 1 : 0);
