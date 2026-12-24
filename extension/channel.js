// Which app this extension talks to. This is the normal app; the build writes the Beta's values here
// for "Framecast (Beta)" (scripts/build-release.js, from app/channel.js).
// oldHost: the helper's name before the rename, so this extension can still start an app that hasn't
// been updated yet (docs/history/RENAME.md).
// eslint-disable-next-line no-unused-vars
const CHANNEL = {
  name: 'Framecast',
  port: 47810,
  host: 'com.framecast.launcher',
  oldHost: 'com.xrvideoplayer.launcher',
  scheme: 'framecast',
};
