// Every button in the VR menu and on the controllers: each is pressed on a real playing video, and what it changed is checked.
// In a real (hidden) Chrome; skipped if it isn't installed. The pages and the pretend headset: tests/in-browser/.
const test = require('node:test');
const assert = require('node:assert/strict');
const { skip, startVR, press, peek, seekTo, calls, settle } = require('./in-browser/vr');

// What each button must do. Each check gets the page; every button in the menu must have one here.
const CHECKS = {
  async adult18(page) {
    // More → Private video: tells the app, and shows On
    await press(page, 'adult18');
    assert.equal((await peek(page)).adult18, true);
    assert.deepEqual((await calls(page, 'markadultvideo')).at(-1)[1].on, true);
    await press(page, 'adult18');
    assert.equal((await peek(page)).adult18, false);
    assert.deepEqual((await calls(page, 'markadultvideo')).at(-1)[1].on, false);
  },
  async play(page) {
    const before = (await peek(page)).paused;
    await press(page, 'play');
    await settle(200);
    assert.equal((await peek(page)).paused, !before, 'Play flips playing and paused');
    await press(page, 'play');
    await settle(200);
    assert.equal((await peek(page)).paused, before);
  },
  async back(page) {
    await seekTo(page, 30);
    await press(page, 'back');
    await settle(200);
    {
      const s = await peek(page);
      assert.ok(Math.abs(s.t - 20) < 1.5, 'back 10 s: ' + JSON.stringify(s));
    }
  },
  async fwd(page) {
    await seekTo(page, 20);
    await press(page, 'fwd');
    await settle(200);
    {
      const s = await peek(page);
      assert.ok(Math.abs(s.t - 30) < 1.5, 'forward 10 s: ' + JSON.stringify(s));
    }
  },
  async bar(page) {
    await press(page, 'bar', 0.5);
    await settle(200);
    const s = await peek(page);
    assert.ok(Math.abs(s.t - s.d / 2) < 1.5, 'the middle of the bar: ' + JSON.stringify(s));
  },
  async like(page) {
    await press(page, 'like');
    await settle(100);
    assert.equal((await calls(page, 'like')).at(-1)[1].name, 'Test video');
  },
  async hide(page) {
    await press(page, 'more'); // the menu is open (with a sheet)
    await page.evaluate(() => document.querySelector('video').pause());
    await press(page, 'hide');
    const p = await peek(page);
    assert.equal(p.menu, false, 'the menu is gone, even paused');
    assert.equal(p.sheet, null);
    await settle(300);
    assert.equal((await peek(page)).menu, false, 'and stays gone');
    await page.evaluate(() => document.querySelector('video').play());
  },
  async fav(page) {
    await press(page, 'fav');
    await settle(100);
    assert.equal((await calls(page, 'fav')).length, 1);
  },
  async mode(page) {
    // Tapping again and again goes through every format, then back to the first (not just two).
    const seen = [(await peek(page)).mode];
    const count = await page.evaluate(() => window.__xrvp.MODES.length);
    for (let i = 0; i < count; i++) {
      await press(page, 'mode');
      seen.push((await peek(page)).mode);
    }
    assert.equal(new Set(seen).size, count, 'every format once: ' + seen.join(' '));
    assert.equal(seen.at(-1), seen[0], 'and round to the start');
    await press(page, 'fmt:flat');
  },
  async more(page) {
    await press(page, 'more');
    assert.equal((await peek(page)).sheet, 'more');
    await press(page, 'more');
    assert.equal((await peek(page)).sheet, null);
  },
  async leave(page) {
    await press(page, 'leave');
    assert.equal((await peek(page)).sheet, 'leave');
  },
  async stay(page) {
    await press(page, 'leave');
    await press(page, 'stay');
    assert.equal((await peek(page)).sheet, null);
  },
  async formats(page) {
    await press(page, 'formats');
    assert.equal((await peek(page)).sheet, 'formats');
    await press(page, 'formats');
  },
  async fmtauto(page) {
    await press(page, 'fmt:360tb');
    const kept = () => page.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('xrvpPick:')).length);
    assert.equal(await kept(), 1);
    await press(page, 'fmtauto');
    assert.equal(await kept(), 0, 'the pick is forgotten');
    assert.notEqual((await peek(page)).mode, '360tb', 'and the format worked out again');
    await press(page, 'fmt:flat');
  },
  async small(page) {
    const w = (await peek(page)).width;
    await press(page, 'small');
    assert.ok((await peek(page)).width < w);
  },
  async big(page) {
    const w = (await peek(page)).width;
    await press(page, 'big');
    assert.ok((await peek(page)).width > w);
  },
  async dless(page) {
    await press(page, 'fmt:sbs3d');
    await press(page, 'dless');
    assert.ok((await peek(page)).depth < 0);
    await press(page, 'dmore');
    await press(page, 'fmt:flat');
  },
  async dmore(page) {
    await press(page, 'fmt:sbs3d');
    await press(page, 'dmore');
    assert.ok((await peek(page)).depth > 0);
    await press(page, 'dless');
    await press(page, 'fmt:flat');
  },
  async rotate(page) {
    const r = (await peek(page)).rot;
    await press(page, 'rotate');
    assert.equal((await peek(page)).rot, (r + 1) % 4);
  },
  async 'pass:none'(page) {
    await press(page, 'pass:full');
    await press(page, 'pass:none');
    assert.equal((await peek(page)).pass, 'none');
  },
  async 'pass:partial'(page) {
    await press(page, 'pass:partial');
    const s = await peek(page);
    assert.deepEqual([s.pass, s.room, s.see], ['partial', true, false]);
    await press(page, 'pass:partial');
    assert.equal((await peek(page)).pass, 'partial', 'pressed again: stays');
  },
  async 'pass:full'(page) {
    await press(page, 'pass:full');
    const s = await peek(page);
    assert.deepEqual([s.pass, s.room, s.see], ['full', false, true]);
    await press(page, 'pass:none');
  },
  async slower(page) {
    await press(page, 'slower');
    assert.equal((await peek(page)).rate, 0.75);
    await press(page, 'faster');
  },
  async faster(page) {
    await press(page, 'faster');
    assert.equal((await peek(page)).rate, 1.25);
    await press(page, 'slower');
  },
  async subs(page) {
    await press(page, 'subs');
    assert.equal((await peek(page)).subs, true);
    await press(page, 'subs');
    assert.equal((await peek(page)).subs, false);
  },
  async labels(page) {
    // the tag on the player and More → Labels: On / Off, remembered
    const was = (await peek(page)).labels;
    await press(page, 'labels');
    assert.equal((await peek(page)).labels, !was);
    assert.equal(await page.evaluate(() => localStorage.getItem('xrvpLabels')), was ? '0' : '1');
    await press(page, 'labels');
  },
  async screenmode(page) {
    // More → Screen: Normal → Lying down → Locked → Normal, remembered
    const step = async (want, placed) => {
      await press(page, 'screenmode');
      const s = await peek(page);
      assert.deepEqual([s.screen, s.placed], [want, placed]);
      assert.equal(await page.evaluate(() => localStorage.getItem('xrvpScreen')), want);
    };
    await step('lying', true);
    await press(page, 'reset');
    assert.equal((await peek(page)).placed, true, 'reset view: placed again where you look');
    await step('locked', true);
    await step('normal', false);
  },
  // Every format in the list: picking it sets it and closes the list.
  async formatList(page, ids) {
    for (const id of ids) {
      await press(page, 'formats');
      await press(page, id);
      const s = await peek(page);
      assert.equal(s.mode, id.slice(4));
      assert.equal(s.sheet, null);
    }
    await press(page, 'fmt:flat');
  },
};

// These two end VR, so they are checked last, each in its own session.
const LEAVING = {
  apphome: ['home', 'fromvr'],
  chrome: ['browser', a => /\/watch$/.test(a.url) && a.t >= 0], // the Framecast Browser, on this page
};

// Every id you can press in VR: the bar and each sheet.
// Every id you can press in VR: the bar, each sheet, and the help card.
async function allButtons(page) {
  return page.evaluate(() => {
    const X = window.__xrvp;
    const ids = [
      ...X.BUTTONS.map(b => b.id),
      ...Object.keys(X.SHEETS).flatMap(k => X.sheetItems(k).map(b => b.id)),
      'labels',
      'bar',
    ];
    return [...new Set(ids)];
  });
}

test('every VR button does its job on a playing video', { skip }, async t => {
  const page = await startVR();
  const ids = await allButtons(page);
  const formats = ids.filter(id => id.startsWith('fmt:'));
  const missing = ids.filter(id => !id.startsWith('fmt:') && !CHECKS[id] && !LEAVING[id]);
  assert.deepEqual(missing, [], 'every button needs a check in this test');
  for (const id of ids.filter(id => CHECKS[id])) await t.test(id, () => CHECKS[id](page)); // one line each in the report
  await t.test('every format in the list', () => CHECKS.formatList(page, formats));
  await page.close();
});

for (const [id, [call, arg]] of Object.entries(LEAVING)) {
  test(`VR button ${id}: VR ends and the app is asked to go there`, { skip }, async () => {
    const page = await startVR();
    await press(page, id);
    await page.waitForFunction(() => window.__session.ended);
    const c = await calls(page, call);
    assert.equal(c.length, 1);
    if (typeof arg === 'function') assert.ok(arg(c[0][1]), JSON.stringify(c[0][1]));
    else assert.equal(c[0][1] ?? undefined, arg); // "no value" comes back from the page as null
    await page.close();
  });
}

// ---------- the Steam Frame controls (docs/CONTROLS.md, page/controls.js) ----------
// A pretend controller in one hand: WebXR's standard gamepad (6 buttons; axes 2-3 are the stick).
const addHand = (page, hand) =>
  page.evaluate(h => {
    window.__pads = window.__pads || {};
    const gamepad = { buttons: [0, 1, 2, 3, 4, 5].map(() => ({ pressed: false })), axes: [0, 0, 0, 0] };
    window.__pads[h] = gamepad;
    window.__session.inputSources.push({
      handedness: h,
      gamepad,
      targetRaySpace: { hand: true },
      gripSpace: { hand: true },
    });
  }, hand);

// Hold buttons (by number: A 4, B 5, stick click 3) and the stick (x, y: -1..1; y -1 is up) for ms, then let go.
async function hold(page, hand, { buttons = [], x = 0, y = 0 }, ms = 120) {
  await page.evaluate(
    (h, b, x, y) => {
      const g = window.__pads[h];
      for (const i of b) g.buttons[i].pressed = true;
      g.axes[2] = x;
      g.axes[3] = y;
    },
    hand,
    buttons,
    x,
    y,
  );
  await settle(ms);
  await page.evaluate(h => {
    const g = window.__pads[h];
    g.buttons.forEach(b => {
      b.pressed = false;
    });
    g.axes[2] = g.axes[3] = 0;
  }, hand);
  await settle(200); // a few frames to see the let-go, even on a busy test machine
}

const hideMenu = page => press(page, 'hide');

test('controls: A plays and pauses, and says so; the menu stays hidden', { skip }, async () => {
  const page = await startVR();
  await addHand(page, 'right');
  await hideMenu(page);
  const before = (await peek(page)).paused;
  await hold(page, 'right', { buttons: [4] });
  const p = await peek(page);
  assert.equal(p.paused, !before);
  assert.equal(p.menu, false, 'a controller press does not open the menu');
  assert.equal(p.toast, p.paused ? '⏸ Paused' : '▶ Playing', 'the press message');
  assert.ok(await page.evaluate(() => window.__logs.some(l => /control: (⏸ Paused|▶ Playing)/.test(l))), 'logged');
  await page.close();
});

test('controls: B shows and hides the menu; held, it warns, then opens Leave VR', { skip }, async () => {
  const page = await startVR();
  await addHand(page, 'right');
  await hideMenu(page);
  await hold(page, 'right', { buttons: [5] });
  assert.equal((await peek(page)).menu, true, 'short press: menu');
  await hold(page, 'right', { buttons: [5] });
  assert.equal((await peek(page)).menu, false, 'again: hidden');
  await hold(page, 'right', { buttons: [5] }, 1100);
  const p = await peek(page);
  assert.equal(p.sheet, 'leave', 'held: the Leave VR menu');
  assert.equal(p.menu, true);
  assert.ok(
    await page.evaluate(
      () =>
        window.__logs.some(l => /Keep holding to leave VR/.test(l)) &&
        window.__logs.some(l => /control: B held: leave/.test(l)),
    ),
  );
  await page.close();
});

test('ads: nothing in VR jumps past an ad: not the stick, the skip buttons or the time bar', { skip }, async () => {
  const page = await startVR({ answers: { settings: { skipads: false } } });
  await addHand(page, 'right');
  await seekTo(page, 20);
  const ad = on =>
    page.evaluate(on => {
      if (on) document.body.insertAdjacentHTML('beforeend', '<div id="movie_player" class="ad-showing"></div>');
      else document.getElementById('movie_player').className = '';
    }, on);
  const moves = {
    'right stick': () => hold(page, 'right', { x: 1 }),
    'forward button': () => press(page, 'fwd'),
    'time bar': () => press(page, 'bar', 0.8),
  };
  await ad(true);
  for (const [name, move] of Object.entries(moves)) {
    const before = (await peek(page)).t;
    await move();
    const { t, flash } = await peek(page);
    assert.ok(Math.abs(t - before) < 5, `${name}: moved from ${before} to ${t} during an ad`);
    assert.match(flash, /^Ad: /, name + ': says why');
  }
  await ad(false);
  const before = (await peek(page)).t;
  await press(page, 'fwd');
  assert.ok((await peek(page)).t - before > 8, 'after the ad it moves again');
  await page.close();
});

test('controls: right stick skips 10 s (30 s after holding 2 s) and changes the volume', { skip }, async () => {
  const page = await startVR();
  await addHand(page, 'right');
  await seekTo(page, 20);
  await hold(page, 'right', { x: 1 });
  assert.ok(Math.abs((await peek(page)).t - 30) < 1, 'forward 10 s');
  await hold(page, 'right', { x: -1 });
  assert.ok(Math.abs((await peek(page)).t - 20) < 1, 'back 10 s');
  await hold(page, 'right', { x: 1 }, 2500);
  assert.ok(await page.evaluate(() => window.__logs.some(l => /control: \+30 s/.test(l))), 'faster after 2 s');
  await page.evaluate(() => {
    document.querySelector('video').volume = 0.5;
  });
  await hold(page, 'right', { y: -1 }, 100);
  // Volume steps 5% every 120 ms while held: a slow machine may hold it for two steps.
  const v = await page.evaluate(() => document.querySelector('video').volume);
  assert.ok(v >= 0.55 && v <= 0.65, `up: louder (${v})`);
  assert.equal((await peek(page)).flash, `🔊 ${Math.round(v * 100)}%`);
  await page.close();
});

test(
  'controls: left stick sizes, and ←→ does nothing (the D-pad turns the video); a stick click resets the view',
  { skip },
  async () => {
    const page = await startVR();
    await addHand(page, 'left');
    await hold(page, 'left', { x: 1 }, 600);
    await hold(page, 'left', { x: -1 }, 600);
    await hold(page, 'left', { x: -1 }, 600);
    assert.equal((await peek(page)).rot, 0, 'not turned by the stick');
    const w = (await peek(page)).width;
    await hold(page, 'left', { y: -1 }, 300);
    assert.ok((await peek(page)).width > w, 'up: bigger');
    await hold(page, 'left', { buttons: [3] });
    assert.equal((await peek(page)).width, 6.5, 'stick click: normal size again');
    await page.close();
  },
);

// Its D-pad can't be read there, so changing the format did nothing (headset, 2026-12-26).
test(
  'controls in Framecast Go: left stick →← changes the format, once a push, and never while sizing; labels name only what works',
  { skip },
  async () => {
    const page = await startVR();
    await addHand(page, 'left');
    await page.evaluate(() => {
      window.__xrvpAlone = true;
    });
    const mode = async () => (await peek(page)).mode;
    const [first, width] = [await mode(), (await peek(page)).width];
    await hold(page, 'left', { x: 1 }, 700);
    const next = await mode();
    assert.notEqual(next, first, 'right: the next format');
    assert.equal(
      await page.evaluate(() => window.__logs.filter(l => /control: left stick, format/.test(l)).length),
      1,
      'held: still one change',
    );
    await hold(page, 'left', { x: -1, y: 0.35 });
    assert.equal(await mode(), first, 'left: back again');
    assert.equal((await peek(page)).width, width, 'the size stayed');
    await page.evaluate(() => {
      window.__pads.left.axes[3] = -1;
    });
    await settle(100);
    await hold(page, 'left', { x: 1, y: 0 });
    assert.equal(await mode(), first, 'a push that began as a size change stays one');
    assert.ok((await peek(page)).width > width, 'which it made');
    await page.evaluate(() => window.__xrvp.vrActive().press('reset'));
    await hold(page, 'left', { buttons: [3] });
    assert.equal((await peek(page)).sheet, 'more', 'clicked: More opens, where Passthrough is');
    const keys = await page.evaluate(() =>
      ['right', 'left'].map(hand =>
        window.__xrvp.controlsOf(hand).map(c => c.key + (/format/.test(c.does) ? ' format' : '')),
      ),
    );
    assert.deepEqual(keys, [
      ['B', 'A', 'Stick', 'Trigger', 'Grip'],
      ['Stick format', 'Trigger', 'Grip'],
    ]);
    // Its own helper runs (window.__xrvpButtons): the rest too, but not X, since it shares no likes.
    assert.deepEqual(
      await page.evaluate(() => {
        window.__xrvpButtons = true;
        return ['right', 'left'].map(hand => window.__xrvp.controlsOf(hand).map(c => c.key));
      }),
      [
        ['Y', 'B', 'A', 'Stick', 'Bumper', 'Trigger', 'Grip'],
        ['D-pad', 'Stick', 'Bumper', 'Trigger', 'Grip'],
      ],
    );
    await page.close();
  },
);

test(
  'controls: the helper buttons (X, Y, bumpers, D-pad) do their jobs; the helper runs only during VR',
  { skip },
  async () => {
    const page = await startVR();
    assert.deepEqual(
      (await calls(page, 'buttons')).map(c => c[1]),
      ['on'],
      'helper started with VR',
    );
    const btn = (a, down = true) => page.evaluate((a, d) => window.__xrvp.onButton(a, d), a, down);
    const before = (await peek(page)).mode;
    await btn('formatnext');
    await settle(50);
    assert.notEqual((await peek(page)).mode, before, 'D-pad up: next format');
    await btn('formatprev');
    await settle(50);
    assert.equal((await peek(page)).mode, before, 'D-pad down: back');
    await btn('like');
    await btn('favourite');
    await settle(100);
    assert.equal((await calls(page, 'like')).length, 1);
    assert.equal((await calls(page, 'fav')).length, 1);
    await btn('rotateright');
    await settle(50);
    assert.equal((await peek(page)).rot, 1, 'D-pad right: a quarter turn');
    assert.equal(
      await page.evaluate(() => localStorage.getItem('xrvpRot:' + location.href)),
      '1',
      'remembered for this video',
    );
    await btn('rotateleft');
    await settle(50);
    assert.equal((await peek(page)).rot, 0, 'D-pad left: back');
    {
      const seen = [(await peek(page)).pass];
      for (let i = 0; i < 3; i++) {
        await btn('fullpassthrough');
        await settle(50);
        const s = await peek(page);
        seen.push(s.pass);
        assert.match(s.flash, { none: /^No pass/, partial: /^Partial pass/, full: /^Full pass/ }[s.pass], 'says so');
      }
      const order = ['none', 'partial', 'full'];
      const at = order.indexOf(seen[0]);
      assert.deepEqual(
        seen,
        [0, 1, 2, 3].map(i => order[(at + i) % 3]),
        'left bumper: none, partial, full, and round',
      );
    }
    await hideMenu(page);
    // Chrome adds a click to a bumper press, a moment before or after it. Sent in one go, so a slow machine can't pull them apart.
    const together = (...steps) =>
      page.evaluate(list => {
        for (const s of list) {
          if (s === 'click')
            window.__session.dispatchEvent(
              Object.assign(new Event('select'), { inputSource: window.__session.inputSources[0] }),
            );
          else window.__xrvp.onButton('menu', s === 'down');
        }
      }, steps);
    const chromeClick = () => together('click');
    const room = (await peek(page)).room;
    await together('down', 'up', 'click');
    await settle(50);
    assert.equal((await peek(page)).menu, true, 'right bumper: shows the menu, and its click does not hide it again');
    await together('down', 'up', 'click');
    await settle(50);
    assert.equal((await peek(page)).menu, false, 'right bumper again: hides it');
    assert.equal((await peek(page)).room, room, 'the room behind the video is left alone');
    await settle(1100);
    await together('click', 'down', 'up');
    await settle(50);
    assert.equal((await peek(page)).menu, true, 'its click arriving first (your own Chrome): the menu still shows');
    await btn('menu');
    await settle(1500);
    await together('click', 'up', 'click');
    await settle(50);
    assert.equal((await peek(page)).sheet, 'leave', 'right bumper held: Leave VR stays open when you let go');
    await btn('fullpassthrough');
    await btn('fullpassthrough', false);
    await btn('fullpassthrough'); // its "let go" never arrives
    await settle(5200);
    await chromeClick();
    await settle(50);
    assert.equal((await peek(page)).sheet, null, 'a lost "let go": the trigger works again within 5 s');
    await page.evaluate(() => window.__session.end());
    await settle(100);
    assert.deepEqual(
      (await calls(page, 'buttons')).map(c => c[1]),
      ['on', 'off'],
      'helper stopped with VR',
    );
    await page.close();
  },
);

test(
  'controls, Cast here: the helper presses reach the player through the app; collecting stops with VR',
  { skip },
  async () => {
    const page = await startVR({ castHere: true });
    const press = list => page.evaluate(l => window.__presses.push(...l), list);
    await press([
      ['rotateright', true],
      ['rotateright', false],
    ]);
    await settle(300);
    assert.equal((await peek(page)).rot, 1, 'D-pad right: a quarter turn');
    await press([['like', true]]);
    await settle(300);
    assert.equal((await calls(page, 'like')).length, 1, 'X: like');
    await page.evaluate(() => window.__session.end());
    await settle(300);
    const asked = (await calls(page, 'buttonpresses')).length;
    await settle(500);
    assert.equal((await calls(page, 'buttonpresses')).length, asked, 'no more collecting after VR');
    await page.close();
  },
);

test('Cast here: Leave → Computer Browser goes back to your tab', { skip }, async () => {
  const page = await startVR({ castHere: true, room: false });
  await page.evaluate(() => window.__xrvp.vrActive().press('chrome'));
  await settle(100);
  assert.equal((await calls(page, 'backtotab')).length, 1, 'back to this tab in your own Chrome');
  assert.equal((await calls(page, 'browser')).length, 0, 'not the Framecast Browser');
  await page.close();
});
