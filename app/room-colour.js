// Passthrough without restarting VR. SteamVR can put your room wherever a program's picture is one colour: its
// Chroma Key setting, one for each program. Framecast uses pure magenta (page/vr-session.js draws it).
//
// Restarting VR see-through, the only way a web page has, switched the headset's camera off and on and flickered
// for seconds (headset tests, 2026-12-24). With this set before VR starts, it stays on and nothing restarts.
//
//   ready   just before VR: on, but only exact magenta counts, so pink in a video stays solid
//   room    passthrough chosen: near-magenta counts too (streaming to the headset changes colours a little)
//   off     VR ended: as it was before, so other VR websites aren't affected
//
// SteamVR's own vrcmd.exe makes the change, live, in about 0.2 s. SteamVR's log says when it counts.
const { execFile } = require('child_process');
const { log } = require('./log');

const KEY_CONTENT = 2; // SteamVR's name for "show the room in this colour"
const MAGENTA = 5;
const SPREAD = 0.3; // how far from magenta still counts: SteamVR's own default
const SPREAD_OFF = 0;
const STANDARD = { chromaKeyMode: 0, chromaKeyColor: 2, chromaKeyNoiseFloor: SPREAD }; // SteamVR's defaults

// SteamVR's name for Chrome, by its version (the same for your Chrome and the Framecast Browser's).
const chromeKey = version => `system.generated.openxr.google chrome ${version}.chrome.exe`;

const type = name => (name === 'chromaKeyNoiseFloor' ? 'float' : 'int');
const toRead = key => Object.keys(STANDARD).flatMap(n => [`--settings-${type(n)}`, `${key}.${n}`]);
const toSet = (key, values) =>
  Object.entries(values).flatMap(([n, v]) => [`--set-settings-${type(n)}`, `${key}.${n}`, String(v)]);

// What it was before Framecast. Not set: SteamVR's defaults. Ours, left by a VR that never ended: the defaults too.
function valuesIn(out) {
  const values = { ...STANDARD };
  for (const [, name, v] of String(out).matchAll(/\.(chromaKey\w+)=(-?[\d.]+)/g)) if (name in values) values[name] = +v;
  const ours = values.chromaKeyMode === KEY_CONTENT && values.chromaKeyColor === MAGENTA;
  return ours ? { ...STANDARD } : values;
}

// The options are for tests. state(): what SteamVR's log says now (app/steamvr-log.js chromaKey).
function makeRoomColour({
  vrcmd = require('./steamvr').findVrcmd(),
  state = require('./steamvr-log').chromaKey,
  run = args =>
    new Promise(resolve =>
      execFile(vrcmd, args, { windowsHide: true, timeout: 3000 }, (err, out) => resolve(err ? null : String(out))),
    ),
  waitMs = 800,
} = {}) {
  let using = null; // { key, who, before } while a browser's VR uses it
  let last = Promise.resolve(); // one change at a time, in the order asked

  const actions = {
    async ready(who, version) {
      const key = chromeKey(version);
      if (!using || using.key !== key) {
        const out = await run(toRead(key));
        if (out === null) return false;
        using = { key, before: valuesIn(out) };
      }
      using.who = who;
      const values = { chromaKeyMode: KEY_CONTENT, chromaKeyColor: MAGENTA, chromaKeyNoiseFloor: SPREAD_OFF };
      return (await run(toSet(key, values))) !== null;
    },
    // True once SteamVR says it counts. Otherwise the player restarts VR see-through, as it did before.
    async room() {
      if (!using || (await run(toSet(using.key, { chromaKeyNoiseFloor: SPREAD }))) === null) return false;
      for (const end = Date.now() + waitMs; ;) {
        const s = state();
        if (s && s.mode === KEY_CONTENT && s.color === MAGENTA && s.spread > 0) return true;
        if (Date.now() >= end) return false;
        await new Promise(r => setTimeout(r, 40));
      }
    },
    async off(who) {
      if (!using || using.who !== who) return true; // the other browser has started VR since
      const { key, before } = using;
      using = null;
      return (await run(toSet(key, before))) !== null;
    },
  };

  // who: 'framecast' or 'own', the browser that casts. version: its Chrome version, from the page, so only a number.
  return (want, who, version) => {
    if (!vrcmd || !Object.hasOwn(actions, want)) return Promise.resolve(false);
    if (want === 'ready' && !(Number.isInteger(version) && version > 0 && version < 10000))
      return Promise.resolve(false);
    last = last.then(async () => {
      const ok = await actions[want](who, version);
      log('room colour:', want, ok ? 'ok' : 'failed');
      return ok;
    });
    return last;
  };
}

module.exports = { makeRoomColour, chromeKey };
