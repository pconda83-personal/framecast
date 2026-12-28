// The Update button with the real thing: a built copy (XRVP_E2E_ROOT) is an old version in a folder of its own; it
// gets that build's ZIP as "the new version", and the real exe checks itself, swaps the files and opens the app.
// GitHub is the only stand-in. Hidden, with its own data folder and port (XRVP_TEST): this PC's Framecast is left alone.
// Also: the extension, loaded from a folder as people do it, reads that folder again by itself (updated.html).
// scripts/verify.js runs it on the built copy; it is skipped otherwise.
/* global chrome */ // on Chrome's own extensions page
const os = require('os');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { spawn } = require('child_process');
const test = require('node:test');
const assert = require('node:assert/strict');

const BUILT = process.env.XRVP_E2E_ROOT && path.resolve(process.env.XRVP_E2E_ROOT);
const skip = BUILT ? false : 'needs a built copy: npm run verify -- "dist/Framecast Beta"';
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'xrvp-updb-'));
const readJSON = (...p) => JSON.parse(fs.readFileSync(path.join(...p), 'utf8'));
const until = async (check, what, ms = 60000) => {
  for (const end = Date.now() + ms; Date.now() < end; await new Promise(r => setTimeout(r, 250)))
    if (await check()) return;
  throw new Error('timed out waiting for: ' + what());
};

test(
  'UPDATE, built copy: the real exe replaces an old version in its folder, and Framecast opens again',
  { skip },
  async () => {
    const { version, channel } = readJSON(BUILT, 'channel.json');
    const NAME = path.basename(BUILT);
    const zip = path.join(BUILT, '..', `${NAME.replace(' ', '-')}-${version}-windows.zip`);
    const root = path.join(tmp, 'My apps', NAME); // with a space in its path, like many
    fs.cpSync(BUILT, root, { recursive: true });
    const marker = path.join(root, 'app', 'only-in-the-old-version.js');
    fs.writeFileSync(marker, '');
    const logFile = path.join(root, 'launcher.log');
    fs.writeFileSync(logFile, 'my old log\n');

    // Pressing the button, in a process of its own: it closes afterwards, as the app does.
    const sha256 = crypto.createHash('sha256').update(fs.readFileSync(zip)).digest('hex');
    const press = `
    const { install } = require(${JSON.stringify(path.join(root, 'app', 'self-update.js'))});
    const { createReadStream } = require('fs');
    const { Readable } = require('stream');
    const get = async () => new Response(Readable.toWeb(createReadStream(${JSON.stringify(zip)})));
    const file = { url: 'x', size: ${fs.statSync(zip).size}, sha256: '${sha256}' };
    install({ version: '${version}', file }, { get }).then(a => { console.log(a); process.exit(0); });`;
    const env = { ...process.env, LOCALAPPDATA: tmp, XRVP_TEST: '1', XRVP_PORT: '47897', XRVP_CHANNEL: channel };
    delete env.XRVP_LOG;
    const p = spawn(process.execPath, ['-e', press], { env, windowsHide: true });
    let said = '';
    for (const s of [p.stdout, p.stderr]) s.on('data', d => (said += d));
    await new Promise(r => p.on('close', r));
    assert.equal(said.trim(), 'restarting');

    const log = () => fs.readFileSync(logFile, 'utf8');
    await until(
      () => /opened start page/.test(log()),
      () => 'the new version to open; its log:\n' + log(),
    );
    const instance = path.join(tmp, channel === 'beta' ? 'Framecast-Beta' : 'Framecast', 'instance.json');
    const { pid } = readJSON(instance);
    try {
      assert.match(log(), /^my old log/);
      assert.match(log(), /the new version is in place/);
      assert.ok(!fs.existsSync(marker), 'the old files are gone');
      assert.equal(readJSON(root, 'channel.json').version, version);
      await until(
        () => !fs.existsSync(path.join(root, '.update')),
        () => 'the leftovers to be deleted',
        20000,
      );
    } finally {
      process.kill(pid); // its hidden Chrome closes with it
    }
  },
);

test('UPDATE, real Chrome: an extension loaded from a folder reads it again by itself', { skip }, async () => {
  const puppeteer = require('puppeteer-core');
  const { findBrowser } = require('../app/paths');
  const ext = path.join(tmp, 'extension');
  fs.cpSync(path.join(BUILT, 'extension'), ext, { recursive: true });
  const manifest = readJSON(ext, 'manifest.json');
  const release = v => fs.writeFileSync(path.join(ext, 'manifest.json'), JSON.stringify({ ...manifest, version: v }));
  release('1.0.0');
  const browser = await puppeteer.launch({
    executablePath: findBrowser(),
    headless: true,
    ignoreDefaultArgs: ['--disable-extensions'],
    // Loaded by Chrome itself, as Load unpacked does: one a test installs is switched off when it reloads.
    args: ['--no-first-run', '--load-extension=' + ext, '--disable-features=DisableLoadExtensionCommandLineSwitch'],
  });
  try {
    const page = await browser.newPage();
    await page.goto('chrome://extensions');
    await page.evaluate(() => chrome.developerPrivate.updateProfileConfiguration({ inDeveloperMode: true }));
    const found = () =>
      page.evaluate(async () => {
        const list = await chrome.developerPrivate.getExtensionsInfo();
        const e = list.find(x => /Framecast/.test(x.name));
        return e && { id: e.id, version: e.version, state: e.state };
      });
    let now;
    await until(
      async () => (now = await found()),
      () => 'Chrome to load the extension',
      20000,
    );
    assert.equal(now.version, '1.0.0');

    release('1.0.1'); // the app was updated: the same folder, new files
    const updated = await browser.newPage();
    await updated.goto(`chrome-extension://${now.id}/updated.html`).catch(() => {}); // it closes under us
    await until(
      async () => (now = await found()).version === '1.0.1' && now.state === 'ENABLED',
      () => 'the new version, switched on; now: ' + JSON.stringify(now),
      20000,
    );
  } finally {
    await browser.close();
  }
});

test.after(() => fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 500 }));
