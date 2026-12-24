// Which version of the app this copy is: the normal app ("production") or the Beta ("staging", for testers).
// Each build has a channel.json in the app folder saying which (scripts/build-release.js writes it); a copy
// run from source has none and is the normal app. Everything that would clash if both were on one PC
// comes from here, so the Beta and the normal app can be installed side by side:
// name, data folder, the extension's port, the extension helper's name, the link type, the
// Installed apps entry and the extensions allowed to talk to it.
// XRVP_CHANNEL=beta overrides channel.json (for tests). XRVP_PORT: another extension port, so the
// end-to-end test's app doesn't clash with a Framecast already running on this PC.
const fs = require('fs');
const path = require('path');

// `old`: the names from before the app was called Framecast (XR Video Player). A copy installed under
// those names is moved over on the first start (app/migrate.js), and the old helper and link keep
// working for a few versions so an old extension can still start the new app (docs/RENAME.md).
const CHANNELS = {
  // The Alpha: the newest changes, for people who like trying them first. A pre-release on GitHub, never in the
  // store. What works here becomes the next Beta (docs/RELEASING.md).
  alpha: {
    id: 'alpha', name: 'Framecast Alpha', data: 'Framecast-Alpha', port: 47812,
    host: 'com.framecast.launcher.alpha', scheme: 'framecast-alpha', appsKey: 'Framecast-Alpha',
    old: { name: 'XR Video Player Alpha', data: 'XRVideoPlayer-Alpha', host: 'com.xrvideoplayer.launcher.alpha', scheme: 'xrplayer-alpha', appsKey: 'XRVideoPlayer-Alpha' },   // never existed: only so every channel has the same fields
    storeIds: [],
    extensionKey: 'MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAjl4ySvk4w/ym6pU60sN61VvbsEMqD67D6QzD9Z8EOS7wlj6XP0qVrZqh/UmfP8by+CthaQrPKX7LyAggUZi7tD1ew7Ow0/xNh9oB6aPkbU+xZDZ4AUU4XPDyoza2GJ/fh065iKXsCVCNQLPTFZWmjSACSfUtCvj+DL2kQU/NRtN3aetBQ3jak48VG8yPgU8Kp1PbyDpSzWJCv0q7UQnNM64M793UMJQcStid2k8AoIAlJnIhBgyF0+6VYylQG/J3s7g5FFjzCwY1Q6toqUXnU6UnhM9yYMXr+Yg/cfaFOEv/bWKFyNQMCf2IYMPOSrwtBz8ogKlKCO83SEOFRhDI2QIDAQAB',   // its ID: kcibhlamgeeegdbjpeilmffdcchkdbln
  },
  production: {
    id: 'production', name: 'Framecast', data: 'Framecast', port: 47810,
    host: 'com.framecast.launcher', scheme: 'framecast', appsKey: 'Framecast',
    old: { name: 'XR Video Player', data: 'XRVideoPlayer', host: 'com.xrvideoplayer.launcher', scheme: 'xrplayer', appsKey: 'XRVideoPlayer' },
    // The store item's ID (the store gives it its own). Add it once the listing is published;
    // apps set themselves up again on their next start.
    storeIds: [],
  },
  beta: {
    id: 'beta', name: 'Framecast Beta', data: 'Framecast-Beta', port: 47811,
    host: 'com.framecast.launcher.beta', scheme: 'framecast-beta', appsKey: 'Framecast-Beta',
    old: { name: 'XR Video Player Beta', data: 'XRVideoPlayer-Beta', host: 'com.xrvideoplayer.launcher.beta', scheme: 'xrplayer-beta', appsKey: 'XRVideoPlayer-Beta' },
    storeIds: ['jfamkeoogddiliiiopfoeceiojgjdcfl'],   // the "Framecast (Beta)" item in the Chrome Web Store
    // The Beta extension's own public key, so its unpacked copy has a fixed ID of its own
    // (lfmfgbjhpeajhaikhgeeandapfjnhmmc) and doesn't clash with the normal extension.
    extensionKey: 'MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAqzI248FHI5WHqO3LlJbxK7u4DCBHX5BpkjQbTIsHe1UJR/IDgEpTgXEf1Fj/buH/jVGTJ6EajM2X1xvG9W4a+lnu7SolAGOYQMuZTvbh5eGw9kVRU2Pjr8Ka7bE/OUCmKs9pWvEf6dG7e6OzI/7vTOCEb+CycmVqULrwnxLAeL0BZ4495AHpLS1iNJ77VqNLJqmMABaW7MzXnQ0tZLdmC8gvKzxruWI2wgEG6P7MP3Ts2P9Nr3QvLvYDSPcuLJ6nFFIrsyHuazgwLntpg8zr87zJVticI5vgXrPOOm9gpCIU99BcMsbFnqkDbT1pCffHwR11hhyXW+8pAkLaPJhHYQIDAQAB',
  },
};

const readFile = root => { try { return JSON.parse(fs.readFileSync(path.join(root, 'channel.json'), 'utf8')); } catch { return null; } };
function readChannel(root = path.join(__dirname, '..')) {
  const id = process.env.XRVP_CHANNEL || (readFile(root) || {}).channel;
  const channel = CHANNELS[id] || CHANNELS.production;
  return process.env.XRVP_PORT ? { ...channel, port: +process.env.XRVP_PORT } : channel;
}
// For error reports, where this copy came from: dev (run from source), integ (a GitHub Checks build),
// beta or production (a release).
function channelLabel(root = path.join(__dirname, '..')) {
  const file = readFile(root);
  if (!file && !process.env.XRVP_CHANNEL) return 'dev';
  if (file && file.build === 'integ') return 'integ';
  return readChannel(root).id;
}

module.exports = { CHANNEL: readChannel(), CHANNEL_LABEL: channelLabel(), CHANNELS, readChannel, channelLabel };
