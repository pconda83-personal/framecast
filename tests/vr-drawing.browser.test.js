// What is drawn in VR: the picture, and your controllers.
// In a real (hidden) Chrome; skipped if it isn't installed. The pages and the pretend headset: tests/in-browser/.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { chrome, skip, pageScript, waitOnTimer, startVR, press, calls, settle } = require('./in-browser/vr');

test('your controllers are drawn in VR all the time, and not in Passthrough', { skip }, async () => {
  const page = await startVR();
  const drawn = () =>
    page.evaluate(
      () =>
        new Promise(r => {
          // Count the controller boxes drawn over a few frames (drawSolid's six faces per box).
          const gl2 = WebGL2RenderingContext.prototype,
            orig = gl2.drawElements;
          let faces = 0;
          gl2.drawElements = function (mode, count, type, offset) {
            if (count === 6 && offset % 12 === 0 && this.isEnabled(this.DEPTH_TEST)) faces++;
            return orig.apply(this, arguments);
          };
          setTimeout(() => {
            gl2.drawElements = orig;
            r(faces);
          }, 300);
        }),
    );
  assert.equal(await drawn(), 0, 'no controller, nothing drawn');
  await page.evaluate(() => {
    window.__session.inputSources.push({
      handedness: 'right',
      targetRaySpace: { hand: true },
      gripSpace: { hand: true },
    });
  });
  const parts = await page.evaluate(() => window.__xrvp.CONTROLLER_PARTS.length); // body, handle, thumbstick, trigger
  assert.ok((await drawn()) >= 6 * parts, 'the controller is drawn');
  await press(page, 'pass:full');
  assert.equal(await drawn(), 0, 'in full passthrough you see the real ones');
  await press(page, 'pass:none');
  await page.close();
});

test(
  'with the Steam Frame model from the app, the real controller is drawn instead of the shapes',
  { skip },
  async () => {
    // A one-triangle model, the way app/controller-models.js sends it, with a 1x1 grey picture.
    const verts = new Float32Array([0, 0, 0, 0, 1, 0, 0, 0, 0.05, 0, 0, 0, 1, 0, 1, 0, 0, 0, 0.05, 0, 1, 0, 0, 1]);
    const model = {
      verts: Buffer.from(verts.buffer).toString('base64'),
      idx: Buffer.from(new Uint16Array([0, 1, 2]).buffer).toString('base64'),
      count: 3,
      tex: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAAAAAA6fptVAAAACklEQVR4nGNgAAAAAgABSK+kcQAAAABJRU5ErkJggg==',
      aim: { origin: [0, 0, 0.02], rotate: [-40, 0, 0] },
    };
    const page = await startVR({ models: { right: model } });
    await page.evaluate(() => {
      window.__session.inputSources.push({
        handedness: 'right',
        targetRaySpace: { hand: true },
        gripSpace: { hand: true },
      });
    });
    const drawn = await page.evaluate(
      () =>
        new Promise(r => {
          const gl2 = WebGL2RenderingContext.prototype,
            orig = gl2.drawElements;
          let model = 0,
            boxes = 0;
          gl2.drawElements = function (mode, count, type, offset) {
            if (this.isEnabled(this.DEPTH_TEST)) {
              if (count === 3) model++;
              else if (count === 6) boxes++;
            }
            return orig.apply(this, arguments);
          };
          setTimeout(() => {
            gl2.drawElements = orig;
            r({ model, boxes });
          }, 300);
        }),
    );
    assert.ok(drawn.model > 0, 'the model is drawn');
    assert.equal(drawn.boxes, 0, 'no simple shapes');
    assert.deepEqual(await calls(page, 'controllermodel'), [
      ['controllermodel', 'left'],
      ['controllermodel', 'right'],
    ]);
    await page.close();
  },
);

test("the controllers that come with Framecast (Valve's CAD) are drawn in VR, both hands", { skip }, async () => {
  const carried = hand =>
    JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'extension', 'controllers', hand + '.json'), 'utf8'));
  const models = { left: carried('left'), right: carried('right') };
  const page = await startVR({ models });
  await page.evaluate(() => {
    for (const handedness of ['left', 'right'])
      window.__session.inputSources.push({ handedness, targetRaySpace: { hand: true }, gripSpace: { hand: true } });
  });
  const drawn = await page.evaluate(
    () =>
      new Promise(r => {
        const gl2 = WebGL2RenderingContext.prototype,
          orig = gl2.drawElements,
          counts = new Set();
        gl2.drawElements = function (mode, count) {
          if (this.isEnabled(this.DEPTH_TEST)) counts.add(count);
          return orig.apply(this, arguments);
        };
        setTimeout(() => {
          gl2.drawElements = orig;
          r([...counts]);
        }, 1000);
      }),
  );
  assert.ok(drawn.includes(models.left.count) && drawn.includes(models.right.count), 'both models: ' + drawn);
  assert.ok(!drawn.includes(6), 'no simple shapes');
  assert.ok(!(await page.evaluate(() => window.__logs.some(l => /controller model failed/.test(l)))));
  await page.close();
});

// During VR the headset doesn't draw the page, so nothing here may wait for that, as an <img>'s decode() can.
test(
  'HANDS: every video starts with tips; the right bumper takes them off, then hides the controllers',
  { skip },
  async () => {
    const read = f => JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'extension', 'controllers', f), 'utf8'));
    const right = read('right.json');
    const page = await startVR({ models: { right } });
    await page.evaluate(() => {
      window.__session.inputSources.push({
        handedness: 'right',
        targetRaySpace: { hand: true },
        gripSpace: { hand: true },
      });
    });
    await page.waitForFunction(() => window.__logs.some(l => /controller model right ready/.test(l)), {
      timeout: 20000,
    });
    // What one second of drawing has: the controller itself, and flat pictures (its tips and their lines).
    const seen = () =>
      page.evaluate(
        count =>
          new Promise(r => {
            const gl2 = WebGL2RenderingContext.prototype,
              { drawElements, clear } = gl2;
            let models = 0,
              flat = 0,
              frames = 0;
            gl2.drawElements = function (mode, n) {
              if (this.isEnabled(this.DEPTH_TEST)) models += n === count;
              else flat++;
              return drawElements.apply(this, arguments);
            };
            gl2.clear = function () {
              frames++;
              return clear.apply(this, arguments);
            };
            setTimeout(() => {
              Object.assign(gl2, { drawElements, clear });
              r({ controller: models > 0, flat: Math.round(flat / frames) });
            }, 1000);
          }),
        right.count,
      );
    const bumper = async () => {
      await page.evaluate(() => [true, false].forEach(down => window.__xrvp.onButton('menu', down)));
      await settle(2500); // its message has gone again
    };
    const tips = await seen();
    await bumper();
    const plain = await seen();
    await bumper();
    const hidden = await seen();
    await bumper();
    const again = await seen();
    assert.deepEqual(
      [tips.controller, plain.controller, hidden.controller, again.controller],
      [true, true, false, true],
    );
    assert.ok(tips.flat >= plain.flat + 8, `a tip and a line for each button: ${tips.flat}, without ${plain.flat}`);
    assert.ok(Math.abs(hidden.flat - plain.flat) <= 1); // an average, of frames cut off at both ends
    assert.ok(again.flat >= plain.flat + 8);
    await page.close();
  },
);

test('SHARED: the real controllers come even when the page is not drawn, the right way up', { skip }, async () => {
  const page = waitOnTimer(await chrome.browser.newPage());
  await page.evaluateOnNewDocument(pageScript);
  await page.goto(chrome.base + '/watch');
  const model = JSON.parse(
    fs.readFileSync(path.join(__dirname, '..', 'extension', 'controllers', 'left.json'), 'utf8'),
  );
  const { wrong, size } = await page.evaluate(async m => {
    HTMLImageElement.prototype.decode = () => new Promise(() => {});
    const pixels = (img, turn) => {
      const c = new OffscreenCanvas(img.width, img.height),
        x = c.getContext('2d');
      if (turn) x.setTransform(1, 0, 0, -1, 0, img.height);
      x.drawImage(img, 0, 0);
      return x.getImageData(0, 0, img.width, img.height).data;
    };
    const uploaded = [],
      renderer = { makeTex: () => ({}), upload: (tex, img) => uploaded.push(img), modelMesh: () => ({}) },
      late = new Promise((_, no) => setTimeout(() => no(new Error('the model never came')), 3000));
    await Promise.race([window.__xrvp.loadController(async () => m, renderer, 'left'), late]);
    const original = new Image();
    await new Promise(done => Object.assign(original, { onload: done, src: m.tex }));
    const got = pixels(uploaded[0]),
      want = pixels(original, true);
    return { wrong: got.filter((v, i) => Math.abs(v - want[i]) > 2).length, size: got.length };
  }, model);
  assert.ok(size > 0);
  assert.equal(wrong, 0, 'WebGL reads pictures from the bottom up');
  await page.close();
});

// The fixes found on the headset with Framecast Go, which uses this same player.
for (const linux of [true, false])
  test(
    `SHARED: ${linux ? 'on the headset itself (Linux) every video frame is copied on the graphics chip' : 'on Windows a video frame still reuses its texture'}`,
    { skip },
    async () => {
      const page = await startVR({ linux });
      const copies = await page.evaluate(
        () =>
          new Promise(r => {
            const n = { texImage2D: 0, texSubImage2D: 0 },
              gl2 = WebGL2RenderingContext.prototype;
            for (const how of Object.keys(n)) {
              const real = gl2[how];
              gl2[how] = function (...a) {
                if (a.at(-1) instanceof HTMLVideoElement) n[how]++;
                return real.apply(this, a);
              };
            }
            setTimeout(() => r(n), 1500);
          }),
      );
      assert.ok(copies[linux ? 'texImage2D' : 'texSubImage2D'] > 3, JSON.stringify(copies));
      assert.equal(copies[linux ? 'texSubImage2D' : 'texImage2D'], 0, JSON.stringify(copies));
      await page.close();
    },
  );

for (const linux of [true, false])
  test(
    `SHARED: ${linux ? 'on the headset itself the page stops drawing during VR, the video goes on, and the page comes back' : 'on Windows the page keeps drawing during VR'}`,
    { skip },
    async () => {
      const page = await startVR({ linux });
      // A page that draws all the time, as YouTube's 360° player does.
      const look = () =>
        page.evaluate(async () => {
          if (window.__drawn === undefined) {
            window.__drawn = 0;
            (function draw() {
              window.__drawn++;
              requestAnimationFrame(draw);
            })();
          }
          const video = document.querySelector('video'),
            from = { drawn: window.__drawn, time: video.currentTime };
          await new Promise(r => setTimeout(r, 800));
          const middle = document.elementFromPoint(innerWidth / 2, innerHeight / 2);
          return {
            drawn: window.__drawn - from.drawn,
            plays: video.currentTime !== from.time,
            covered: !!document.querySelector('#framecast-cover:popover-open'),
            clicksPass: !middle || middle.id !== 'framecast-cover',
          };
        });
      const during = await look();
      assert.equal(during.plays, true, 'the video goes on');
      assert.equal(during.covered, linux);
      assert.equal(during.clicksPass, true, 'a click still reaches the page (Skip on an ad)');
      assert.ok(linux ? during.drawn === 0 : during.drawn > 3, 'drawn during VR: ' + during.drawn);
      await page.evaluate(async () => {
        window.__xrvp.vrActive().session.end();
        await window.__vrDone;
      });
      const after = await look();
      assert.ok(after.drawn > 3, 'drawn after VR: ' + after.drawn);
      assert.equal(after.covered, false);
      await page.close();
    },
  );

test('SHARED: on the headset itself edges are smoothed; a PC draws bigger and shrinks instead', { skip }, async () => {
  for (const linux of [true, false]) {
    const page = await startVR({ linux });
    assert.equal(await page.evaluate(() => window.__layerOptions.antialias), linux);
    await page.close();
  }
});

test('a model that fails to load leaves the simple shapes (VR keeps working)', { skip }, async () => {
  const page = await startVR({
    models: {
      right: {
        verts: '',
        idx: '',
        count: 0,
        tex: 'data:image/png;base64,bad',
        aim: { origin: [0, 0, 0], rotate: [0, 0, 0] },
      },
    },
  });
  await page.evaluate(() => {
    window.__session.inputSources.push({
      handedness: 'right',
      targetRaySpace: { hand: true },
      gripSpace: { hand: true },
    });
  });
  const boxes = await page.evaluate(
    () =>
      new Promise(r => {
        const gl2 = WebGL2RenderingContext.prototype,
          orig = gl2.drawElements;
        let n = 0;
        gl2.drawElements = function (mode, count) {
          if (count === 6 && this.isEnabled(this.DEPTH_TEST)) n++;
          return orig.apply(this, arguments);
        };
        setTimeout(() => {
          gl2.drawElements = orig;
          r(n);
        }, 300);
      }),
  );
  assert.ok(boxes > 0, 'the shapes are drawn');
  assert.ok(
    await page.evaluate(() => window.__logs.some(l => /controller model failed right/.test(l))),
    'and the log says why',
  );
  await page.close();
});

test(
  'while you pick a format both eyes see the same picture, so a wrong one is easy to look at',
  { skip },
  async () => {
    const page = await startVR({ room: false });
    await page.evaluate(() => (window.__bothEyes = true));
    await press(page, 'fmt:180sbs');
    const rightEye = () =>
      page.evaluate(
        () =>
          new Promise(done => {
            const gl2 = WebGL2RenderingContext.prototype,
              original = gl2.uniform4fv;
            let seen = false;
            gl2.uniform4fv = function (where, value) {
              if (value[0] === 0.5 && value[2] === 0.5) seen = true; // the right half of the picture
              return original.apply(this, arguments);
            };
            setTimeout(() => {
              gl2.uniform4fv = original;
              done(seen);
            }, 300);
          }),
      );
    assert.equal(await rightEye(), true, 'watching: each eye its own half');
    await press(page, 'formats');
    assert.equal(await rightEye(), false, 'picking: the same for both');
    await page.close();
  },
);

test('a YouTube cube-map 360° video is drawn on a cube (and says so in the log)', { skip }, async () => {
  const page = await startVR({ mode: '360mono', cubeMap: true });
  const drawn = await page.evaluate(
    () =>
      new Promise(r => {
        // The cube: 6 sides of 24×24 squares, 2 triangles each, 3 corners: 20736. The panorama sphere is 128×64×6 = 49152.
        const gl2 = WebGL2RenderingContext.prototype,
          orig = gl2.drawElements,
          counts = new Set();
        gl2.drawElements = function (mode, count) {
          counts.add(count);
          return orig.apply(this, arguments);
        };
        setTimeout(() => {
          gl2.drawElements = orig;
          r([...counts]);
        }, 300);
      }),
  );
  assert.ok(drawn.includes(6 * 24 * 24 * 6), 'the cube: ' + drawn);
  assert.ok(!drawn.includes(128 * 64 * 6), 'not the panorama sphere');
  assert.ok(await page.evaluate(() => window.__logs.some(l => /YouTube cube map/.test(l))));
  await page.close();
});

test('the controller model sits so the pointing pose lands on its aim point', { skip }, async () => {
  const page = await startVR();
  const at = await page.evaluate(() => {
    const m = window.__xrvp.fromAim({ origin: [0.01, -0.02, 0.03], rotate: [-40, 0, 0] });
    const p = [0.01, -0.02, 0.03]; // the aim point, in the model: should come out at the pose itself
    return [0, 1, 2].map(r => m[r] * p[0] + m[4 + r] * p[1] + m[8 + r] * p[2] + m[12 + r]);
  });
  for (const c of at) assert.ok(Math.abs(c) < 1e-6, 'at the pose: ' + at);
  await page.close();
});
