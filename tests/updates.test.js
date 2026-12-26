// "Update available" (app/updates.js): which GitHub release each channel offers, the 12-hour limit,
// Skip this version, and turning it off. Runs as the Beta in a temporary data folder.
const os = require('os');
const fs = require('fs');
const path = require('path');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'xrvp-upd-'));
process.env.LOCALAPPDATA = tmp;
process.env.XRVP_LOG = path.join(tmp, 'test.log');
process.env.XRVP_CHANNEL = 'beta';

const test = require('node:test');
const assert = require('node:assert/strict');
const updates = require('../app/updates');
const { newer, pick } = updates;
const current = require('../package.json').version;

const rel = (tag, more) => ({
  tag_name: tag,
  html_url: 'https://github.com/o/r/releases/tag/' + tag,
  draft: false,
  prerelease: /beta/.test(tag),
  ...more,
});

test('versions compare the way people expect', () => {
  assert.equal(newer('1.2.0', '1.1.9'), true);
  assert.equal(newer('1.10.0', '1.9.0'), true);
  assert.equal(newer('1.2.0', '1.2.0-beta.5'), true, 'a release is newer than its betas');
  assert.equal(newer('1.2.0-beta.2', '1.2.0-beta.1'), true);
  assert.equal(newer('1.2.0-beta.10', '1.2.0-beta.9'), true);
  assert.equal(newer('1.2.0-beta.1', '1.1.0'), true);
  assert.equal(newer('1.2.0-beta.1', '1.2.0'), false);
  assert.equal(newer('1.2.0', '1.2.0'), false);
  assert.equal(newer('nonsense', '1.0.0'), false);
});

test('the normal app is offered normal releases only; the Beta also newer Betas', () => {
  const list = [
    rel('v1.3.0-beta.1'),
    rel('v1.2.0'),
    rel('v1.1.0'),
    rel('v9.0.0', { draft: true }),
    rel('not-a-version'),
  ];
  assert.equal(pick(list, 'production', '1.1.0').version, '1.2.0');
  assert.equal(pick(list, 'production', '1.2.0'), null);
  assert.equal(pick(list, 'beta', '1.2.0').version, '1.3.0-beta.1');
  assert.equal(pick(list, 'beta', '1.2.0').beta, true);
  assert.equal(pick([rel('v1.3.0-beta.1'), rel('v1.3.0')], 'beta', '1.3.0-beta.1').version, '1.3.0');
  assert.equal(pick(list, 'beta', '1.3.0-beta.1'), null);
});

test('a Beta after a release has the next number: Beta users hear of it, and never of the older release', () => {
  const list = [rel('v1.4.0-beta.1'), rel('v1.3.0'), rel('v1.3.0-beta.8')];
  assert.equal(pick(list, 'beta', '1.3.0-beta.8').version, '1.4.0-beta.1');
  assert.equal(pick(list, 'beta', '1.4.0-beta.1'), null);
  assert.equal(pick(list, 'production', '1.3.0'), null);
  const workflow = fs.readFileSync(path.join(__dirname, '..', '.github', 'workflows', 'release.yml'), 'utf8');
  assert.match(workflow, /is out already/, 'the release stops when the number is used');
});

test('asks GitHub at most every 12 hours; Skip and Off are remembered', async () => {
  let asked = 0;
  const getReleases = async () => {
    asked++;
    return [rel('v99.0.0')];
  };
  const t0 = Date.parse('2026-12-01T00:00:00Z');
  let s = await updates.status({ now: t0, getReleases });
  assert.equal(s.channel, 'beta');
  assert.equal(s.current, current);
  assert.equal(s.latest.version, '99.0.0');
  assert.equal(updates.known().version, '99.0.0', "the extension's card sees it too (/ping), without asking GitHub");
  await updates.status({ now: t0 + 3600e3, getReleases });
  assert.equal(asked, 1, 'cached for 12 hours');
  await updates.status({ now: t0 + 13 * 3600e3, getReleases });
  assert.equal(asked, 2, 'asks again after 12 hours');

  updates.skip('99.0.0');
  s = await updates.status({ now: t0 + 13 * 3600e3, getReleases });
  assert.equal(s.latest, null, 'skipped');
  assert.equal(updates.known(), null, 'skipped for the card too');

  updates.setEnabled(false);
  s = await updates.status({ now: t0 + 99 * 3600e3, getReleases });
  assert.equal(s.enabled, false);
  assert.equal(asked, 2, 'off: GitHub is not asked');
  updates.setEnabled(true);
});

test('GitHub unreachable: no notice, no error', async () => {
  fs.rmSync(updates.FILE, { force: true });
  const s = await updates.status({
    getReleases: async () => {
      throw new Error('offline');
    },
  });
  assert.equal(s.latest, null);
  assert.equal(s.checks, true);
});

test('a Beta release holds only Beta files; the normal app waits elsewhere until it is released', () => {
  const steps = fs.readFileSync(path.join(__dirname, '..', '.github', 'workflows', 'release.yml'), 'utf8');
  const [beforeUpload, upload] = steps.split('gh release create "$TAG" dist/*.zip --prerelease');
  assert.ok(upload, 'the Beta is published from dist/');
  assert.match(beforeUpload, /mv "dist\/Framecast-\$BASE-windows\.zip" dist\/Framecast-extension-\*[^\n]* waiting\//);
  assert.match(upload, /gh run download "\$RUN" --name waiting --dir promote/, 'and is found again on the day');
});

test('the workflows name every action by its exact commit, so a changed one can not slip in', () => {
  const folder = path.join(__dirname, '..', '.github', 'workflows');
  const used = fs
    .readdirSync(folder)
    .flatMap(f => fs.readFileSync(path.join(folder, f), 'utf8').match(/uses: .+/g) || []);
  assert.ok(used.length > 5);
  assert.deepEqual(
    used.filter(line => !/@[0-9a-f]{40}\b/.test(line)),
    [],
  );
});

test('asks the public API of this repository', () => {
  assert.match(updates.API, /^https:\/\/api\.github\.com\/repos\/[^/]+\/[^/]+\/releases\?per_page=30$/);
});

test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
