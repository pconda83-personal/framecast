// The report of your tries (scripts/tries.js): each press of the Framecast button, the site, and how it went,
// read from launcher.log. The lines are real ones (Steam Frame, 2026-12-23) or as the player writes them.
const test = require('node:test');
const assert = require('node:assert/strict');
const { tries } = require('../scripts/tries');
const at = (s, ref, words) => `[2026-12-24T06:18:${String(s).padStart(2, '0')}.000Z] #${ref} ${words}`;
const press = (s, ref, site) =>
  `[2026-12-24T06:18:${String(s).padStart(2, '0')}.000Z] from extension: casthere ${site} #${ref}  `;

test('each press is one try: the site, whether one press was enough, and how long it took', () => {
  const [a, b] = tries(
    [
      press(1, 'aaaa', 'www.youtube.com'),
      at(1, 'aaaa', '[cast here] Framecast button: starting VR from your press'),
      at(3, 'aaaa', '[cast here] VR session started; visibility visible'),
      at(4, 'aaaa', '[cast here] video playing 3840x2160 at 1.0 s'),
      press(10, 'bbbb', 'vimeo.com'),
      at(11, 'bbbb', '[cast here] a click is needed: the page has just loaded'),
      at(15, 'bbbb', '[cast here] VR session started; visibility visible'),
      at(17, 'bbbb', '[cast here] video playing 1920x1080 at 1.0 s'),
    ].join('\n'),
  );
  assert.deepEqual([a.site, a.result, a.seconds], ['www.youtube.com', 'played, one press', 3]);
  assert.deepEqual([b.site, b.result], ['vimeo.com', 'played, after a click']);
  assert.match(b.why, /just loaded/);
});

test('each way a try can fail is told apart, with the reason', () => {
  const one = (...lines) =>
    tries([press(1, 'cccc', 'site.com'), ...lines.map((l, i) => at(2 + i, 'cccc', '[cast here] ' + l))].join('\n'))[0];
  assert.deepEqual([one('no video found on this page').result], ['no video found']);
  const failed = one('enter VR failed: SecurityError the video is from another site');
  assert.equal(failed.result, 'VR did not start');
  assert.match(failed.why, /another site/);
  assert.equal(one('steps shown: drm').result, 'VR did not start');
  assert.match(one('steps shown: drm').why, /drm/);
  const still = one('VR session started; visibility visible', 'the video did not start by itself: NotAllowedError');
  assert.equal(still.result, 'VR opened, video did not play');
  assert.match(still.why, /NotAllowedError/);
  assert.equal(one('before your click: SteamVR is on. Turn on your headset').result, 'VR did not start');
  assert.equal(one().result, 'nothing happened after the press', 'the player never answered');
});

test('cast again on the same page: two tries, and an empty first one is not counted as played (2026-12-23)', () => {
  const [a, b, ...more] = tries(
    [
      press(1, 'dddd', 'www.youtube.com'),
      at(1, 'dddd', '[cast here] Framecast button: starting VR from your press'),
      at(1, 'dddd', '[cast here] Cast in VR clicked; mode 180sbs video 854x480'),
      at(2, 'dddd', '[cast here] VR session started; visibility visible'),
      at(5, 'dddd', '[cast here] site player stopped at 0.0 s: the video stopped loading'),
      at(40, 'dddd', '[cast here] VR session ended after 47.0 s: frames 4163 video frames 0'),
      at(50, 'dddd', '[cast here] Cast in VR clicked; mode flat video 1280x720'),
      at(51, 'dddd', '[cast here] VR session started; visibility visible'),
      at(52, 'dddd', '[cast here] video playing 1280x720 at 0.7 s'),
    ].join('\n'),
  );
  assert.equal(more.length, 0);
  assert.equal(a.result, 'VR opened, video did not play');
  assert.match(a.why, /stopped loading/);
  assert.deepEqual([b.result, b.seconds], ['played, after a click', 2]);
});
