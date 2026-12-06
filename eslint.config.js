// Code checks (npm run lint): catches mistakes like misspelt names and unused variables.
// The page script (page/*.js) is checked as one joined script by scripts/lint-page.js,
// because its parts only make sense together.
const js = require('@eslint/js');
const globals = require('globals');

const rules = {
  'no-unused-vars': ['warn', { args: 'none', caughtErrors: 'none' }],
  'no-empty': ['error', { allowEmptyCatch: true }],
};

module.exports = [
  { ignores: ['node_modules/**', 'dist/**', 'design/**', 'page/**'] },
  js.configs.recommended,
  { files: ['**/*.js'], languageOptions: { ecmaVersion: 2023, sourceType: 'commonjs', globals: globals.node }, rules },
  { files: ['extension/**/*.js'], languageOptions: { sourceType: 'script', globals: { ...globals.browser, ...globals.webextensions } } },
  { files: ['extension/background.js', 'extension/launch.js', 'extension/welcome.js'], languageOptions: { globals: { CHANNEL: 'readonly' } } },
  { files: ['extension/background.js'], languageOptions: { globals: { importScripts: 'readonly', lookAtFrame: 'readonly', layoutFrom: 'readonly', modeFrom: 'readonly' } } },   // look.js
  { files: ['extension/card.js'], languageOptions: { globals: { FORMATS: 'readonly', formatPicture: 'readonly' } } },   // look.js, put in the page first
  // Node files that hand functions to Chrome to run in a page (puppeteer's page.evaluate).
  { files: ['app/browser.js', 'app/actions.js', 'app/buttons.js', 'scripts/make-store-images.js', 'scripts/headset-check.js', 'scripts/playback-test/*.js', 'scripts/site-check/*.js', 'scripts/site-controllers/render.js', 'tests/*.browser.test.js', 'tests/e2e.test.js'], languageOptions: { globals: { ...globals.node, ...globals.browser } } },
  { files: ['tests/e2e.test.js'], languageOptions: { globals: globals.webextensions } },   // code it runs in the extension
  { files: ['app/vr-videos.js', 'app/video-key.js'], languageOptions: { sourceType: 'script', globals: { ...globals.browser, module: 'writable' } } },
  // The like counter runs on Cloudflare (cloud/likes), not in Node.
  { files: ['cloud/**/*.mjs'], languageOptions: { sourceType: 'module', globals: globals.serviceworker } },
];
