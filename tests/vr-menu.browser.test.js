// The VR menu, the labels beside the controllers, the screen when you lie down, and subtitles.
// In a real (hidden) Chrome; skipped if it isn't installed. The pages and the pretend headset: tests/in-browser/.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { chrome, skip, pageScript, open } = require('./in-browser/page');

test('pointing at the VR menu finds the right button', { skip }, async () => {
  const page = await open('/blank');
  const got = await page.evaluate(() => {
    const { menuTarget, sheetTarget, SHEETS, MENU_W, MENU_H, hitPanel, beamMatrix } = window.__xrvp;
    const on = (x, y, W = MENU_W, H = MENU_H) => ({ u: x / W, v: 1 - y / H }); // a point on a panel, in its pixels
    const sheet = (kind, x, y) => sheetTarget(kind, on(x, y, SHEETS[kind].w, SHEETS[kind].h)).id;
    // The bottom row, left to right, through its middle (y 270)
    const row = [100, 710, 850, 990, 1300, 1604].map(x => menuTarget(on(x, 270)).id);
    const icons = [MENU_W - 186, MENU_W - 94].map(x => menuTarget(on(x, 70)).id);
    const more = [
      [80, 140],
      [440, 140],
      [600, 140],
      [600, 260],
      [1200, 140],
      [1060, 260],
      [200, 540],
      [700, 540],
    ].map(([x, y]) => sheet('more', x, y));
    const leave = [
      [200, 200],
      [600, 200],
      [400, 360],
    ].map(([x, y]) => sheet('leave', x, y));
    const picks = [
      [100, 150],
      [1100, 260],
    ].map(([x, y]) => sheet('formats', x, y));
    const bar = menuTarget(on(MENU_W / 2, 156));
    const edge = menuTarget(on(MENU_W / 2, MENU_H - 10)).id;
    // A panel 2 m ahead, 2 m wide and 1 m tall, facing you.
    const p = { c: [0, 0, -2], r: [1, 0, 0], u: [0, 1, 0], n: [0, 0, 1], w: 2, h: 1 };
    const tag = labels => SHEETS.more.items.find(b => b.id === 'labels').icon({ labels }); // Labels on controllers: its icon
    return {
      row,
      icons,
      more,
      leave,
      picks,
      bar,
      edge,
      tags: [tag(true), tag(false)],
      ahead: hitPanel(p, [0, 0, 0], [0, 0, -1]),
      upRight: hitPanel(p, [0.5, 0.25, 0], [0, 0, -1]),
      away: hitPanel(p, [0, 0, 0], [0, 0, 1]),
      beside: hitPanel(p, [3, 0, 0], [0, 0, -1]),
      // A pointer beam from a controller at 1 m up, pointing ahead 2 m: where its two ends land
      beam: (m => [
        [m[4] * -0.5 + m[12], m[5] * -0.5 + m[13], m[6] * -0.5 + m[14]],
        [m[4] * 0.5 + m[12], m[5] * 0.5 + m[13], m[6] * 0.5 + m[14]],
      ])(beamMatrix({ o: [0, 1, 0], d: [0, 0, -1], len: 2 }, [0, 1.6, 0.3])),
    };
  });
  assert.deepEqual(got.row, ['mode', 'back', 'play', 'fwd', 'more', 'leave']);
  assert.deepEqual(got.icons, ['like', 'fav']);
  assert.deepEqual(got.more, ['small', 'big', 'pass:none', 'pass:full', 'formats', 'slower', 'labels', 'adult18']); // More (Screen: under Passthrough): the settings (beside Labels: Private video)
  assert.deepEqual(got.tags, ['labels', 'labelsoff'], 'Labels on controllers: a tag, struck through when off');
  assert.deepEqual(got.leave, ['apphome', 'chrome', 'stay']); // ✕: where to go
  assert.deepEqual(got.picks, ['fmt:flat', 'fmt:360sbs']); // holding Format: every format
  assert.equal(got.bar.id, 'bar');
  assert.ok(Math.abs(got.bar.frac - 0.5) < 0.01);
  assert.equal(got.edge, 'panel');
  assert.deepEqual(got.ahead, { u: 0.5, v: 0.5, t: 2 });
  assert.deepEqual(got.upRight, { u: 0.75, v: 0.75, t: 2 });
  assert.equal(got.away, null);
  assert.equal(got.beside, null);
  assert.deepEqual(
    got.beam.map(e => e.map(n => Math.round(n * 1000) / 1000 + 0)),
    [
      [0, 1, 0],
      [0, 1, -2],
    ],
    'the beam starts at the controller and ends where it points',
  );
  await page.close();
});

test('the labels beside a controller: no two lines ever cross', { skip }, async () => {
  const page = await open('/blank');
  const crossings = await page.evaluate(() => {
    const { labelRows } = window.__xrvp;
    // Segments a-b and c-d cross when each one's ends are on opposite sides of the other.
    const side = (p, q, r) => Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]));
    const cross = ([a, b], [c, d]) => side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0;
    let seed = 7;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    let bad = 0;
    for (let t = 0; t < 200; t++) {
      // 200 random controllers, 3 to 9 buttons each
      const buttons = Array.from({ length: 3 + Math.floor(rnd() * 7) }, () => [
        rnd() * 0.08 - 0.04,
        rnd() * 0.1 - 0.05,
      ]);
      const rows = labelRows(buttons, 0.05, 0.03);
      const lines = buttons.map((b, i) => [b, [0.05, rows[i]]]);
      for (let i = 0; i < lines.length; i++)
        for (let j = i + 1; j < lines.length; j++) if (cross(lines[i], lines[j])) bad++;
      if (new Set(rows).size !== rows.length) bad++; // one label per row
    }
    return bad;
  });
  assert.equal(crossings, 0);
  await page.close();
});

test(
  'Lying down: the screen stays while you glance, and glides to where you look once you settle there',
  { skip },
  async () => {
    const page = await open('/blank');
    const got = await page.evaluate(() => {
      const { followHead } = window.__xrvp;
      const tilt = deg => {
        const a = (deg * Math.PI) / 360;
        return [Math.sin(a), 0, 0, Math.cos(a)];
      }; // looking deg up (minus: down)
      const head = deg => ({ p: [0, 0, 0], q: tilt(deg) });
      const at = r => Math.round((Math.atan2(r.q[0], r.q[3]) * 360) / Math.PI); // where the screen is, in degrees up
      const f = { p: [0, 0, 0], q: tilt(0), away: null, glide: null };
      const out = {};
      out.glance = at(followHead(f, head(30), 0)) + at(followHead(f, head(30), 5000)); // 30°: never moves
      followHead(f, head(-80), 10000); // face down, on your front
      out.waiting = at(followHead(f, head(-80), 11900));
      out.starts = at(followHead(f, head(-80), 12000));
      out.halfway = at(followHead(f, head(-80), 12250));
      out.there = at(followHead(f, head(-80), 12600));
      followHead(f, head(0), 20000);
      followHead(f, head(25), 21000); // still moving: the wait starts again
      out.moving = at(followHead(f, head(25), 22500));
      return out;
    });
    assert.equal(got.glance, 0, 'a glance (30°, however long) leaves it where it is');
    assert.equal(got.waiting, 0, 'looked away for 1.9 s: not yet');
    assert.equal(got.starts, 0, 'after 2 s it starts to glide');
    assert.ok(got.halfway < -20 && got.halfway > -60, 'half a second of gliding: on its way (' + got.halfway + '°)');
    assert.equal(got.there, -80, 'then where you look, face down');
    assert.equal(got.moving, -80, 'while your head keeps moving it waits');
    await page.close();
  },
);

test(
  'Lying down: looking straight up, the screen and the menu are overhead, facing down at you',
  { skip },
  async () => {
    const page = await open('/blank');
    const got = await page.evaluate(() => {
      const { inFront, anchored, trs } = {
        ...window.__xrvp,
        trs: (x, y, z) => new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1]),
      };
      // On your back, eyes 0.5 m up, looking at the ceiling, the top of your head toward -z.
      const head = { matrix: new Float32Array([-1, 0, 0, 0, 0, 0, -1, 0, 0, -1, 0, 0, 0, 0.5, 0, 1]) };
      const r = v => [...v].map(n => Math.round(n * 100) / 100 + 0);
      const screen = anchored({ anchor: head.matrix }, trs(0, 0, -3.5));
      return {
        lyingMenu: inFront(head, 1.2, 0.38, true),
        levelMenu: inFront(head, 1.2, 0.38, false),
        screenAt: r([screen[12], screen[13], screen[14]]),
        level: r(anchored({}, trs(0, 0, -3.5)).slice(12, 15)),
        r: null,
      };
    });
    const r = v => v.map(n => Math.round(n * 100) / 100 + 0);
    assert.deepEqual(r(got.lyingMenu.n), [0, -1, 0], 'the menu faces down at you');
    assert.deepEqual(r(got.lyingMenu.c), [0, 1.7, 0.38], '1.2 m above your eyes, a little toward your feet');
    assert.deepEqual(r(got.lyingMenu.u), [0, 0, -1], 'its top toward the top of your head');
    assert.deepEqual(r(got.levelMenu.u), [0, 1, 0], 'off: upright as before');
    assert.deepEqual(got.screenAt, [0, 4, 0], 'the screen 3.5 m overhead');
    assert.deepEqual(got.level, [0, 0, -3.5], 'off: in front, as before');
    await page.close();
  },
);

test(
  "one controls table for the labels, the page's Controls list and the helper; the bumpers: full passthrough and the menu",
  { skip },
  async () => {
    const page = await open('/blank');
    const actions = JSON.parse(
      fs.readFileSync(path.join(__dirname, '..', 'app', 'vr-input', 'actions.json'), 'utf8'),
    ).actions.map(a => a.name.split('/').pop());
    const got = await page.evaluate(names => {
      const { HELP_SECTIONS, HELPER_ACTIONS, CONTROLS, drawCallout, CALLOUT_W, CALLOUT_H } = window.__xrvp;
      const c = document.createElement('canvas');
      c.width = CALLOUT_W;
      c.height = CALLOUT_H;
      drawCallout(c.getContext('2d'), 'A', 'Play / pause', false, 'play'); // draws without failing
      return {
        bumpers: [HELPER_ACTIONS.fullpassthrough, HELPER_ACTIONS.menu],
        view: HELPER_ACTIONS.help || HELPER_ACTIONS.labels,
        titles: HELP_SECTIONS.map(s => s.title),
        rightKeys: CONTROLS.right.map(c => c.key),
        leftKeys: CONTROLS.left.map(c => c.key),
        unhandled: names.filter(n => !HELPER_ACTIONS[n]),
        parts: [
          ...new Set(
            Object.values(CONTROLS)
              .flat()
              .map(c => c.part),
          ),
        ].sort(),
        icons: Object.values(CONTROLS)
          .flat()
          .filter(c => c.icon)
          .map(c => c.key + ' ' + c.icon),
      };
    }, actions);
    assert.deepEqual(got.bumpers, ['passnext', 'menuhold'], 'left bumper: none, partial, full; right bumper: the menu');
    assert.equal(got.view, undefined, "⧉ is SteamVR's (its own passthrough): Framecast gives it no job");
    assert.deepEqual(got.titles, ['Right controller', 'Left controller']);
    assert.deepEqual(got.rightKeys, ['Y', 'B', 'X', 'A', 'Stick', 'Bumper', 'Trigger', 'Grip'], '☰ has no job');
    assert.deepEqual(got.leftKeys, ['D-pad', 'Stick', 'Bumper', 'Trigger', 'Grip']);
    assert.deepEqual(got.icons, ['Y fav', 'X like', 'A play'], "labels show the VR menu's icon for the same job");
    assert.deepEqual(got.unhandled, [], 'every helper action (app/vr-input/actions.json) has a job in the player');
    // The Steam Frame model's names for these buttons (frame_controller_*.json components).
    assert.deepEqual(got.parts, [
      'bumper',
      'button_a',
      'button_b',
      'button_grip',
      'button_x',
      'button_y',
      'dpad',
      'thumbstick',
      'trigger',
    ]);
    await page.close();
  },
);

test(
  'stick repeats: once at the push, again after 0.5 s, then every 0.3 s; skips 30 s after 2 s held',
  { skip },
  async () => {
    const page = await open('/blank');
    const got = await page.evaluate(() => {
      const { stickRepeat, skipStep } = window.__xrvp;
      let state = null;
      const fires = [];
      for (let t = 0; t <= 2600; t += 50) {
        const r = stickRepeat(1, state, t);
        state = r.state;
        if (r.fire) fires.push(t);
      }
      const step = skipStep(state, 2600),
        early = skipStep({ since: 0 }, 1000);
      const back = stickRepeat(-1, state, 2650).fire,
        letGo = stickRepeat(0, state, 2700).state;
      return { fires, step, early, back, letGo };
    });
    assert.deepEqual(got.fires, [0, 500, 800, 1100, 1400, 1700, 2000, 2300, 2600]);
    assert.equal(got.early, 10);
    assert.equal(got.step, 30);
    assert.equal(got.back, true, 'the other way fires at once');
    assert.equal(got.letGo, null);
    await page.close();
  },
);

test('Inter: the app hands its font to the page for the VR panels', { skip }, async () => {
  const page = await chrome.browser.newPage();
  const font = fs.readFileSync(path.join(__dirname, '..', 'app', 'fonts', 'InterVariable.woff2')).toString('base64');
  await page.exposeFunction('__xrvpApp', async a => (a === 'font' ? font : null));
  await page.evaluateOnNewDocument(() => {
    window.__xrvpNoPanel = true;
  });
  await page.evaluateOnNewDocument(pageScript);
  await page.goto(chrome.base + '/blank');
  const loaded = await page.evaluate(async () => {
    await window.__xrvp.loadInter();
    return [...document.fonts].some(f => f.family.replace(/"/g, '') === 'Framecast Inter' && f.status === 'loaded');
  });
  assert.equal(loaded, true);
  await page.close();
});

test(
  'subtitles: YouTube caption lines are read, its CC button is the switch, and the strip redraws only on a change',
  { skip },
  async () => {
    const page = await open('/subs');
    const out = await page.evaluate(() => {
      const X = window.__xrvp,
        video = document.querySelector('video');
      let uploads = 0;
      const r = {
        makeTex: () => ({}),
        upload: () => {
          uploads++;
        },
      }; // a pretend renderer: counts redraws
      const c = X.makeCaptions(video, r);
      const result = { text: X.captionText(video), available: c.available(), before: c.on() };
      c.toggle();
      result.after = c.on();
      result.words = c.update(1000);
      result.first = uploads;
      c.update(1300);
      result.same = uploads; // same words: no redraw
      document.querySelector('.caption-window-container, .ytp-caption-window-container').innerHTML = '';
      result.cleared = c.update(1600);
      result.gone = uploads; // words gone: one redraw (empty strip)
      return result;
    });
    assert.equal(out.text, 'Hello there\nGeneral Kenobi');
    assert.equal(out.available, true);
    assert.equal(out.before, false);
    assert.equal(out.after, true);
    assert.equal(out.words, true);
    assert.deepEqual([out.first, out.same, out.gone], [1, 1, 2]);
    assert.equal(out.cleared, false);
    await page.close();
  },
);

test("subtitles: on other sites the video's own subtitle track is the switch; none means none", { skip }, async () => {
  const page = await open('/blank');
  const out = await page.evaluate(() => {
    const X = window.__xrvp,
      r = { makeTex: () => ({}), upload: () => {} };
    const plain = document.createElement('video');
    const none = X.makeCaptions(plain, r).available();
    const video = document.createElement('video');
    const track = video.addTextTrack('subtitles', 'English', 'en');
    track.mode = 'disabled';
    const c = X.makeCaptions(video, r);
    const result = { none, available: c.available(), before: c.on() };
    c.toggle();
    result.on = c.on();
    result.mode = track.mode;
    c.toggle();
    result.off = c.on();
    return result;
  });
  assert.deepEqual(out, { none: false, available: true, before: false, on: true, mode: 'showing', off: false });
  await page.close();
});

test(
  'subtitles: on a flat screen the strip sits across the bottom of the picture, in front of it',
  { skip },
  async () => {
    const page = await open('/blank');
    const m = await page.evaluate(() => [
      ...window.__xrvp.captionMatrix(
        { kind: 'screen' },
        { dist: 3.5, width: 6.4, y: 0 },
        { yaw: 0, pitch: 0 },
        [0, 0, 0],
        16 / 9,
      ),
    ]);
    const height = 6.4 / (16 / 9),
      bottom = -height / 2;
    assert.ok(m[13] > bottom && m[13] < bottom + height * 0.25, 'low on the picture, y = ' + m[13]);
    assert.ok(Math.abs(m[14] - (-3.5 + 0.01)) < 1e-6, 'just in front of the picture');
    assert.ok(Math.abs(m[0] - 6.4 * 0.8) < 1e-6, '80% of the picture wide');
    await page.close();
  },
);
