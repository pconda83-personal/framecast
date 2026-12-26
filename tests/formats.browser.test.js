// Working out a video's format, and drawing it the right way.
// In a real (hidden) Chrome; skipped if it isn't installed. The pages and the pretend headset: tests/in-browser/.
const test = require('node:test');
const assert = require('node:assert/strict');
const { skip, open } = require('./in-browser/page');

test('format guess from the title, address and shape', { skip }, async () => {
  const page = await open('/blank');
  const got = await page.evaluate(() => {
    localStorage.clear();
    const { guessMode } = window.__xrvp;
    const v = (title, w, h, src = '') => ({ dataset: { title }, currentSrc: src, videoWidth: w, videoHeight: h });
    return {
      plain: guessMode(v('Holiday clip', 1920, 1080)),
      vr180: guessMode(v('Beach VR180', 5760, 2880)),
      sbs: guessMode(v('Movie SBS', 3840, 1080)),
      tb: guessMode(v('Concert', 3840, 3840, 'https://a.com/show_TB.mp4')),
      t360: guessMode(v('City 360 tour', 3840, 1920)),
      vrShape: guessMode(v('Oculus demo', 5400, 2700)),
      res360p: guessMode(v('Low quality', 640, 360, 'https://a.com/v_360p.mp4')),
    };
  });
  assert.deepEqual(got, {
    plain: 'flat',
    vr180: '180sbs',
    sbs: 'sbs3d',
    tb: '360tb',
    t360: '360mono',
    vrShape: '180sbs',
    res360p: 'flat',
  });
  await page.close();
});

test('format guess from the picture: two matching halves mean 3D', { skip }, async () => {
  const page = await open('/blank');
  const got = await page.evaluate(async () => {
    localStorage.clear();
    // The format code looks at most once every 1.5 s, counted from page load.
    await new Promise(r => setTimeout(r, Math.max(0, 1600 - performance.now())));
    const { lookAtFrame, sampleLooks, pictureLayout, guessMode, formatOrder } = window.__xrvp;
    // A frame of random blocks; for 3D, the same blocks in both halves.
    function frame(w, h, layout) {
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      const g = c.getContext('2d');
      const eyeW = layout === 'sbs' ? w / 2 : w,
        eyeH = layout === 'tb' ? h / 2 : h,
        n = 12;
      let seed = 7;
      const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
      for (let y = 0; y < n; y++)
        for (let x = 0; x < n; x++) {
          const shade = Math.floor(rnd() * 255);
          g.fillStyle = `rgb(${shade},${shade},${shade})`;
          g.fillRect((x * eyeW) / n, (y * eyeH) / n, eyeW / n + 1, eyeH / n + 1);
        }
      if (layout === 'sbs') g.drawImage(c, 0, 0, eyeW, h, eyeW, 0, eyeW, h);
      if (layout === 'tb') g.drawImage(c, 0, 0, w, eyeH, 0, eyeH, w, eyeH);
      // Looks enough like a playing video for the format code.
      Object.assign(c, { videoWidth: w, videoHeight: h, readyState: 4, seeking: false, currentTime: 1 });
      return c;
    }
    const out = {};
    for (const [name, w, h, layout] of [
      ['sbs180', 1920, 960, 'sbs'],
      ['sbsMovie', 1920, 1080, 'sbs'],
      ['tbSquare', 1024, 1024, 'tb'],
      ['flat', 1280, 720, null],
    ]) {
      const c = frame(w, h, layout);
      const a = lookAtFrame(c);
      sampleLooks(c);
      out[name] = { sbs: a.sbs > 0.8, tb: a.tb > 0.8, layout: pictureLayout(c).layout, mode: guessMode(c) };
      if (name === 'sbs180') out.order = formatOrder(c, 'flat');
    }
    return out;
  });
  assert.deepEqual(got.sbs180, { sbs: true, tb: false, layout: 'sbs', mode: '180sbs' });
  assert.deepEqual(got.sbsMovie, { sbs: true, tb: false, layout: 'sbs', mode: 'sbs3d' });
  assert.equal(got.tbSquare.layout, 'tb');
  assert.equal(got.tbSquare.mode, '360tb');
  assert.deepEqual(got.flat, { sbs: false, tb: false, layout: 'mono', mode: 'flat' });
  // The Format button: current first, then the guess, then the other side-by-side formats.
  assert.deepEqual(got.order.slice(0, 4), ['flat', '180sbs', 'sbs3d', '360sbs']);
  await page.close();
});

test(
  'format from the picture: halves that only look alike are not 3D, and 3D with depth still is',
  { skip },
  async () => {
    const page = await open('/blank');
    const got = await page.evaluate(() => {
      const { lookAtFrame, guessMode } = window.__xrvp;
      const canvas = (w, h, paint) => {
        const c = Object.assign(document.createElement('canvas'), {
          width: w,
          height: h,
          videoWidth: w,
          videoHeight: h,
        });
        paint(c.getContext('2d'), c);
        return c;
      };
      // One eye's picture, as YouTube sends for many VR180 videos: bright water above, dark below, the same on both sides.
      const seabed = canvas(1280, 720, g => {
        const light = g.createLinearGradient(0, 0, 0, 720);
        light.addColorStop(0, '#fff');
        light.addColorStop(0.4, '#2a8');
        light.addColorStop(1, '#010');
        g.fillStyle = light;
        g.fillRect(0, 0, 1280, 720);
        g.fillStyle = '#021';
        g.fillRect(780, 200, 120, 50); // a seal
        g.fillRect(200, 520, 200, 40); // a rock
      });
      // Two eyes: near things (low in the picture) sit further apart than far ones.
      const deep = canvas(1920, 960, g => {
        let seed = 7;
        const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
        for (let i = 0; i < 260; i++) {
          const [x, y, s] = [random() * 900, random() * 900, 25 + random() * 60],
            apart = (y / 900) * 30;
          g.fillStyle = `hsl(${random() * 360} 60% ${random() * 90}%)`;
          for (const eye of [0, 1]) {
            g.save();
            g.beginPath();
            g.rect(eye * 960, 0, 960, 960);
            g.clip();
            g.fillRect(eye * 960 + x + eye * apart, y, s, s);
            g.restore();
          }
        }
      });
      const named = (title, w, h) => guessMode({ dataset: { title }, currentSrc: '', videoWidth: w, videoHeight: h });
      localStorage.clear();
      return {
        seabed: lookAtFrame(seabed).sbs < 0.6,
        deep: lookAtFrame(deep).sbs > 0.8,
        console360: named('Xbox 360 review', 1920, 1080),
        tour: named('City 360 tour', 3840, 1920),
      };
    });
    assert.deepEqual(got, { seabed: true, deep: true, console360: 'flat', tour: '360mono' });
    await page.close();
  },
);

test('a YouTube ad is flat, and nothing seen or picked during it counts for the video after it', { skip }, async () => {
  const page = await open('/blank');
  const got = await page.evaluate(async () => {
    localStorage.clear();
    await new Promise(r => setTimeout(r, Math.max(0, 1600 - performance.now()))); // it looks once every 1.5 s
    const { guessMode, sampleLooks, pictureLayout } = window.__xrvp;
    const player = Object.assign(document.createElement('div'), { id: 'movie_player', className: 'ad-showing' });
    player.getPlayerResponse = () => ({ streamingData: { adaptiveFormats: [{ projectionType: 'EQUIRECTANGULAR' }] } });
    document.body.append(player);
    const v = Object.assign(document.createElement('canvas'), {
      width: 640,
      height: 360,
      videoWidth: 640,
      videoHeight: 360,
    });
    Object.assign(v, { readyState: 4, seeking: false, currentTime: 1 });
    const g = v.getContext('2d');
    for (let i = 0; i < 40; i++) {
      g.fillStyle = `hsl(0 0% ${(i * 37) % 100}%)`;
      g.fillRect((i * 97) % 640, (i * 53) % 360, 90, 60);
    }
    sampleLooks(v);
    const ad = { format: guessMode(v), seen: pictureLayout(v).layout };
    player.className = '';
    return { ad, video: { format: guessMode(v), seen: pictureLayout(v).layout } };
  });
  assert.deepEqual(got, { ad: { format: 'flat', seen: 'mono' }, video: { format: '360mono', seen: null } });
  await page.close();
});

test("YouTube's 3D 360° video: each eye gets its own half, the right way round", { skip }, async () => {
  const page = await open('/blank');
  const got = await page.evaluate(() => {
    const { createRenderer, MODES } = window.__xrvp;
    const gl = Object.assign(document.createElement('canvas'), { width: 100, height: 100 }).getContext('webgl2', {
      preserveDrawingBuffer: true,
    });
    if (!gl) return null;
    // As YouTube sends it (seen 2026-12-25). Each half: left, front, right up the first column, lying on their left
    // side; down, back, up in the second. Front: its sky half (to the left) and its ground half differ, and so do the eyes.
    const picture = Object.assign(document.createElement('canvas'), { width: 400, height: 300 }),
      g = picture.getContext('2d');
    g.fillStyle = '#000';
    g.fillRect(0, 0, 400, 300);
    for (const [eye, sky, ground] of [
      [0, '#f00', '#0f0'],
      [1, '#00f', '#ff0'],
    ]) {
      g.fillStyle = sky;
      g.fillRect(eye * 200, 100, 50, 100);
      g.fillStyle = ground;
      g.fillRect(eye * 200 + 50, 100, 50, 100);
    }
    const r = createRenderer(gl);
    r.upload(r.videoTex, picture);
    const ahead = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, -1, -1, 0, 0, -0.2, 0]); // looking ahead, 90° wide
    const at = (eye, y) => {
      gl.viewport(0, 0, 100, 100);
      r.begin();
      const view = { zoom: 1, depth: 0, cube: true };
      r.drawVideo(
        ahead,
        eye,
        MODES.find(m => m.id === '360sbs'),
        400,
        300,
        { y: 0, dist: 1, width: 1 },
        [0, 0, 0],
        view,
      );
      r.end();
      const px = new Uint8Array(4);
      gl.readPixels(50, y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
      return [...px.slice(0, 3)].map(c => (c > 128 ? 1 : 0)).join('');
    };
    return { left: [at(0, 70), at(0, 30)], right: [at(1, 70), at(1, 30)] }; // above the middle, below it
  });
  if (got) assert.deepEqual(got, { left: ['100', '010'], right: ['001', '110'] });
  await page.close();
});

test('the video is drawn the right way up, and Rotate turns it', { skip }, async () => {
  const page = await open('/blank');
  const got = await page.evaluate(() => {
    const { createRenderer, MODES } = window.__xrvp;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 400;
    const gl = canvas.getContext('webgl2', { preserveDrawingBuffer: true });
    if (!gl) return { noWebGL: true };
    const r = createRenderer(gl);
    // A test picture: red on one side, blue on the other.
    const pic = split => {
      const c = document.createElement('canvas');
      c.width = c.height = 64;
      const g = c.getContext('2d');
      g.fillStyle = 'blue';
      g.fillRect(0, 0, 64, 64);
      g.fillStyle = 'red';
      if (split === 'top') g.fillRect(0, 0, 64, 32);
      else g.fillRect(0, 0, 32, 64);
      return c;
    };
    const I = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
    const flat = MODES.find(m => m.id === 'flat');
    // Colour near the top middle of the drawn picture (readPixels counts rows from the bottom).
    const topColour = (split, rot) => {
      r.upload(r.videoTex, pic(split));
      gl.viewport(0, 0, 400, 400);
      gl.clearColor(0, 0, 0, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
      r.begin();
      r.drawVideo(I, 0, flat, 64, 64, { y: 0, dist: 0.5, width: 1 }, [0, 0, 0], { zoom: 1, depth: 0, rot });
      r.end();
      const px = new Uint8Array(4);
      gl.readPixels(200, 260, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
      return px[0] > 128 && px[2] < 128 ? 'red' : px[2] > 128 && px[0] < 128 ? 'blue' : `other ${[...px]}`;
    };
    return {
      upright: topColour('top', 0),
      upsideDown: topColour('top', 2),
      quarter: topColour('left', 1),
      back: topColour('left', 3),
    };
  });
  if (got.noWebGL) return; // no WebGL2 on this machine
  assert.deepEqual(got, { upright: 'red', upsideDown: 'blue', quarter: 'red', back: 'blue' });
  await page.close();
});

test("the extension's format: a guess is used once, a choice is remembered", { skip }, async () => {
  const page = await open('/blank');
  const result = await page.evaluate(() => {
    const v = document.createElement('video');
    window.__xrvpGuessMode = '360mono';
    const guess = window.__xrvp.guessMode(v);
    const keptGuess = localStorage.getItem('xrvpModeSite');
    window.__xrvpGuessMode = null;
    window.__xrvpWantMode = '180sbs';
    const choice = window.__xrvp.guessMode(v);
    return { guess, keptGuess, choice, keptChoice: localStorage.getItem('xrvpModeSite') };
  });
  assert.deepEqual(result, { guess: '360mono', keptGuess: null, choice: '180sbs', keptChoice: '180sbs' });
  await page.close();
});

test('a saved Flat gives way on a page that says it is 360°; other saved formats still win', { skip }, async () => {
  const page = await open('/blank');
  const result = await page.evaluate(() => {
    const v = document.createElement('video');
    document.title = '360° VR Gameplay in 360 VR Video';
    localStorage.clear();
    const key = 'xrvpMode:' + location.origin + location.pathname + location.search;
    localStorage.setItem(key, 'flat');
    const flat = window.__xrvp.guessMode(v);
    localStorage.setItem(key, '360tb');
    const other = window.__xrvp.guessMode(v);
    localStorage.removeItem(key);
    document.title = '';
    return { flat, other };
  });
  assert.deepEqual(result, { flat: '360mono', other: '360tb' });
  await page.close();
});

// YouTube's player says how a video is laid out (seen 2026-12-05): MESH for its cube-map 360° videos
// (AirPano) and for VR180 (marked partialSpherical), EQUIRECTANGULAR_THREED_TOP_BOTTOM for 360° 3D.
test(
  'YouTube says the format: a cube map or VR180 is 3D only when the picture is, 3D 360° is top/bottom',
  { skip },
  async () => {
    const page = await open('/blank');
    const got = await page.evaluate(() => {
      const { youTubeFormat, guessMode } = window.__xrvp,
        video = document.createElement('video');
      const player = document.createElement('div');
      player.id = 'movie_player';
      document.body.append(player);
      const as = (projectionType, vrConfig) => {
        player.getPlayerResponse = () => ({
          streamingData: { adaptiveFormats: [{ projectionType: 'RECTANGULAR' }, { projectionType }] },
          playerConfig: vrConfig ? { vrConfig } : {},
        });
        return { ...youTubeFormat(), guess: guessMode(video), in3d: youTubeFormat('sbs').mode };
      };
      localStorage.clear();
      localStorage.setItem('xrvpModeSite', '360tb'); // a format picked before, while it looked wrong
      return {
        cube: as('MESH'),
        vr180: as('MESH', { partialSpherical: true }),
        tb: as('EQUIRECTANGULAR_THREED_TOP_BOTTOM'),
        pano: as('EQUIRECTANGULAR'),
        normal: as('RECTANGULAR'),
      };
    });
    assert.deepEqual(got.cube, { mode: '360mono', cube: true, guess: '360mono', in3d: '360sbs' });
    assert.deepEqual(got.vr180, { mode: '180mono', cube: false, guess: '180mono', in3d: '180sbs' });
    assert.deepEqual(got.tb, { mode: '360tb', cube: false, guess: '360tb', in3d: '360tb' });
    assert.deepEqual(got.pano, { mode: '360mono', cube: false, guess: '360mono', in3d: '360mono' });
    assert.equal(got.normal.mode, null, 'a normal video: YouTube says nothing, the usual guessing decides');
    await page.close();
  },
);
