// scripts/site-controllers/render.js: makes the homepage's controller picture from Valve's own Steam
// Frame controller CAD (CC BY-NC-SA 4.0, © Valve: https://gitlab.steamos.cloud/SteamHardware/SteamFrame).
//
// Once:  download documents-controller/Valve_Steam_Frame_Controller_*.zip from that repository, unzip
//        the two Valve_Steam_Frame_Controller_{L,R}_*.stp files into scripts/site-controllers/valve/
//        (git ignores that folder), then: npm i --no-save occt-import-js && node scripts/site-controllers/convert.js
// Then:  node scripts/site-controllers/render.js
// Writes site/img/controllers.webp (the render, transparent), and the render plus a label for each button into
// site/index.html and picture.svg beside this file. Valve's licence for both: extension/controllers/LICENSE.txt.
// What the buttons do comes from page/controls.js; tests/homepage-controls.test.js fails if they differ.
const fs = require('fs');
const path = require('path');
const puppeteer = require('puppeteer-core');
const { findBrowser } = require('../../app/paths');

const VALVE = path.join(__dirname, 'valve');
const W = 1600,
  H = 860,
  SCALE = 2; // picture size (the render is twice that, for sharpness)

// Where each button is on Valve's model, read off its face (mm: x across, y along, the head up).
// r: radius; pill: half width and height; arm: the D-pad's half arm width and arm length.
// wordInLabel: its blue word goes above its label, not on the button (the triggers and bumpers, on the front, out of sight).
// level: its label sits this far below the button (above, if less than 0), the dots just beside the words (the triggers).
// below: its label sits at least this far below the button (px), so it's near the button, not up top.
// z: how high its badge sits (mm; default: on top of the button; edge: low on the side).
// side: where its label goes, 'out' (outer column), 'in' (the middle), 'top' (above the controller) or
// 'below' (under it, toward the middle: the sticks); by default the side of the
// controller the button is on in the picture, so no line crosses a controller.
const BUTTONS = {
  R: {
    y: { at: [15, 5.8], r: 4.5, key: 'Y' },
    x: { at: [6.1, -3.1], r: 4.5, key: 'X', side: 'out' },
    b: { at: [23.9, -3.1], r: 4.5, key: 'B' },
    a: { at: [15, -12], r: 4.5, key: 'A' },
    stick: { at: [-13.1, -10.1], r: 8.7, side: 'below' },
    trigger: { at: [-24, 22], z: -14, word: 'TRIGGERS', wordInLabel: true, level: -55 },
    grip: { at: [-18.8, -40.8], edge: true, word: 'GRIP', below: 160 },
    bumper: { at: [13, 30], z: -4, word: 'BUMPER', wordInLabel: true, side: 'out' }, // a bar across the front, above the trigger: the line meets its outer end
  },
  L: {
    dpad: { at: [-15, -3.25], arm: [4.4, 12.5] }, // coloured blue; its four ends below get the labels
    dup: { at: [-15, 5.5], side: 'out' },
    ddown: { at: [-15, -12], side: 'out' },
    dleft: { at: [-23.75, -3.25], side: 'out' },
    dright: { at: [-6.25, -3.25], side: 'out' },
    bumper: { at: [-13, 30], z: -4, word: 'BUMPER', wordInLabel: true, side: 'out' },
    stick: { at: [13.1, -10.1], r: 8.7, side: 'below' },
    trigger: { at: [24, 22], z: -14, word: 'TRIGGERS', wordInLabel: true, level: -55 },
    grip: { at: [16.9, -40.8], edge: true, word: 'GRIP', below: 160 },
  },
};
// What each button does: [first line, second line, icon (from ICONS)]. For a stick: each direction's job,
// drawn around crossed arrows, and click: what clicking it does (a label in the middle).
// The Like and Favourite icons: the same outlines as the VR player (page/vr-menu.js) and app home (app/start.html).
const ICONS = {
  like: 'M7 10v11H4V10zM7 10l4-7a2 2 0 0 1 3 2l-1 5h6a2 2 0 0 1 2 2.3l-1.4 7A2 2 0 0 1 17.6 21H7',
  fav: 'M12 20s-7-4.5-9-9a4.5 4.5 0 0 1 9-3 4.5 4.5 0 0 1 9 3c-2 4.5-9 9-9 9z',
};
const LABELS = {
  R: {
    trigger: ['Point and click', ''],
    bumper: ['Show / hide menu', 'hold: leave VR'],
    y: ['Favourite', '', 'fav'],
    x: ['Like', '', 'like'],
    b: ['Show / hide menu', 'hold: leave VR'],
    a: ['Play / pause', ''],
    stick: {
      up: '🔊 Volume up',
      down: '🔉 Volume down',
      left: '⏪ 10 s',
      right: '10 s ⏩',
      click: ['Reset view', 'Click stick'],
    },
    grip: ['Hold to look around', 'grips'],
  },
  L: {
    trigger: ['Point and click', ''],
    dup: ['↑ Next format', ''],
    ddown: ['↓ Previous format', ''],
    dleft: ['← → Turn 90°', 'sideways videos'],
    bumper: ['Full passthrough', 'hide / show video'],
    stick: { up: 'Larger screen', down: 'Smaller screen', click: ['Reset view', 'Click stick'] },
    grip: ['Hold to look around', 'grips'],
  },
};

// Runs in the page: draw both controllers with lighting, and report where each button landed.
function inPage({ models, BUTTONS, W, H, SCALE }) {
  const PLACE = { L: { dx: -64, yaw: 0.2 }, R: { dx: 64, yaw: -0.2 } }; // mm apart, tops turned outward
  const sub = (a, b) => a.map((v, i) => v - b[i]),
    cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const norm = a => {
    const l = Math.hypot(...a) || 1;
    return a.map(v => v / l);
  };
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  function mul(a, b) {
    const r = new Float32Array(16);
    for (let i = 0; i < 4; i++)
      for (let j = 0; j < 4; j++) {
        let s = 0;
        for (let k = 0; k < 4; k++) s += a[k * 4 + j] * b[i * 4 + k];
        r[i * 4 + j] = s;
      }
    return r;
  }
  function persp(fov, asp, n, f) {
    const t = 1 / Math.tan(fov / 2);
    return new Float32Array([
      t / asp,
      0,
      0,
      0,
      0,
      t,
      0,
      0,
      0,
      0,
      (f + n) / (n - f),
      -1,
      0,
      0,
      (2 * f * n) / (n - f),
      0,
    ]);
  }
  function lookAt(e, c) {
    const z = norm(sub(e, c)),
      x = norm(cross([0, 1, 0], z)),
      y = cross(z, x);
    return new Float32Array([
      x[0],
      y[0],
      z[0],
      0,
      x[1],
      y[1],
      z[1],
      0,
      x[2],
      y[2],
      z[2],
      0,
      -dot(x, e),
      -dot(y, e),
      -dot(z, e),
      1,
    ]);
  }
  // Valve's axes (x across, y along with the head up, z out of the face) to the world's (y up, the
  // handle toward the camera), turned and moved into place.
  function place(hand, [x, y, z]) {
    const { dx, yaw } = PLACE[hand],
      c = Math.cos(yaw),
      s = Math.sin(yaw);
    const wz = -y; // the handle (low y) comes toward the camera
    return [x * c - wz * s + dx, z + 80, x * s + wz * c];
  }
  const turn = (hand, v) => {
    const p = place(hand, v),
      o = place(hand, [0, 0, 0]);
    return [p[0] - o[0], p[1] - o[1], p[2] - o[2]];
  };

  // Which colour a triangle gets: blue on the buttons (a badge on each), dark plastic elsewhere.
  function onButton(hand, cx, cy) {
    for (const b of Object.values(BUTTONS[hand])) {
      const dx = cx - b.at[0],
        dy = cy - b.at[1],
        d = Math.hypot(dx, dy);
      if (b.r && d < b.r + 0.2) return b.r > 6 ? (d > b.r - 1.6 ? 'blue' : 'cap') : 'blue'; // the stick: a blue rim
      if (b.pill && Math.abs(dx) < b.pill[0] && Math.abs(dy) < b.pill[1] + 0.3) return 'blue';
      if (
        b.arm &&
        ((Math.abs(dx) < b.arm[0] && Math.abs(dy) < b.arm[1]) || (Math.abs(dy) < b.arm[0] && Math.abs(dx) < b.arm[1]))
      )
        return 'blue';
    }
    return 'body';
  }
  const COLOR = { body: [0.15, 0.16, 0.19, 0.4], blue: [0.22, 0.46, 1.0, 0.9], cap: [0.2, 0.21, 0.24, 0.5] };

  const canvas = document.createElement('canvas');
  canvas.width = W * SCALE;
  canvas.height = H * SCALE;
  document.body.append(canvas);
  const gl = canvas.getContext('webgl', {
    antialias: true,
    premultipliedAlpha: false,
    preserveDrawingBuffer: true,
    alpha: true,
  });
  const prog = (vs, fs) => {
    const p = gl.createProgram();
    for (const [type, src] of [
      [gl.VERTEX_SHADER, vs],
      [gl.FRAGMENT_SHADER, fs],
    ]) {
      const s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      gl.attachShader(p, s);
    }
    gl.linkProgram(p);
    return p;
  };
  // Lighting: a soft sky/ground fill, a warm key light from the upper left, a cool rim light from behind, gloss.
  const shade = prog(
    `attribute vec3 p, n; attribute vec4 c; uniform mat4 pv; varying vec3 vn, vp; varying vec4 vc;
    void main() { vn = n; vp = p; vc = c; gl_Position = pv * vec4(p, 1.0); }`,
    `precision highp float; varying vec3 vn, vp; varying vec4 vc; uniform vec3 eye;
    void main() {
      vec3 n = normalize(vn), v = normalize(eye - vp);
      if (dot(n, v) < 0.0) n = -n;
      vec3 key = normalize(vec3(-0.5, 0.9, 0.4)), rim = normalize(vec3(0.6, 0.45, -0.9));
      vec3 fill = mix(vec3(0.05, 0.05, 0.07), vec3(0.34, 0.38, 0.48), n.y * 0.5 + 0.5);
      vec3 col = vc.rgb * (fill + vec3(1.0, 0.97, 0.92) * max(dot(n, key), 0.0) * 1.1 + vec3(0.45, 0.6, 1.0) * max(dot(n, rim), 0.0) * 0.55);
      float spec = pow(max(dot(n, normalize(key + v)), 0.0), 50.0) * vc.a;
      float fres = pow(1.0 - max(dot(n, v), 0.0), 3.0) * 0.22;
      gl_FragColor = vec4(col + spec * 0.8 + fres * vec3(0.6, 0.7, 1.0), 1.0);
    }`,
  );
  const shadowProg = prog(
    `attribute vec3 p; attribute vec2 uv; uniform mat4 pv; varying vec2 vuv; void main() { vuv = uv; gl_Position = pv * vec4(p, 1.0); }`,
    `precision mediump float; varying vec2 vuv; uniform sampler2D tex; void main() { gl_FragColor = vec4(0.0, 0.0, 0.0, texture2D(tex, vuv).a * 0.7); }`,
  );

  const eye = [0, 330, 300],
    target = [0, 40, 40];
  const pv = mul(persp(0.42, W / H, 10, 3000), lookAt(eye, target));
  gl.viewport(0, 0, canvas.width, canvas.height);
  gl.clearColor(0, 0, 0, 0);
  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
  const project = q => {
    const v = [...q, 1],
      o = [0, 0, 0, 0];
    for (let i = 0; i < 4; i++) o[i] = pv[i] * v[0] + pv[4 + i] * v[1] + pv[8 + i] * v[2] + pv[12 + i] * v[3];
    return [((o[0] / o[3] + 1) / 2) * W, ((1 - o[1] / o[3]) / 2) * H];
  };

  const spots = {};
  for (const hand of ['L', 'R']) {
    const m = models[hand].meshes[0],
      pos = m.pos,
      idx = m.idx,
      lowZ = models[hand].lo[2];
    // Smooth normals: average the faces around each vertex (CAD faces keep their own vertices, so edges stay crisp).
    const vn = new Float32Array(pos.length);
    for (let t = 0; t < idx.length; t += 3) {
      const a = idx[t] * 3,
        b = idx[t + 1] * 3,
        c = idx[t + 2] * 3;
      const n = cross(
        [pos[b] - pos[a], pos[b + 1] - pos[a + 1], pos[b + 2] - pos[a + 2]],
        [pos[c] - pos[a], pos[c + 1] - pos[a + 1], pos[c + 2] - pos[a + 2]],
      );
      for (const k of [a, b, c]) {
        vn[k] += n[0];
        vn[k + 1] += n[1];
        vn[k + 2] += n[2];
      }
    }
    // Soft shadow: the controller's footprint, blurred, on the floor.
    let x0 = 1e9,
      x1 = -1e9,
      y0 = 1e9,
      y1 = -1e9;
    for (let i = 0; i < pos.length; i += 3) {
      x0 = Math.min(x0, pos[i]);
      x1 = Math.max(x1, pos[i]);
      y0 = Math.min(y0, pos[i + 1]);
      y1 = Math.max(y1, pos[i + 1]);
    }
    const PAD = 30;
    x0 -= PAD;
    x1 += PAD;
    y0 -= PAD;
    y1 += PAD;
    const sc = document.createElement('canvas');
    sc.width = sc.height = 512;
    const ctx = sc.getContext('2d');
    const sx = 512 / (x1 - x0),
      sy = 512 / (y1 - y0);
    ctx.fillStyle = '#000';
    for (let t = 0; t < idx.length; t += 3) {
      const a = idx[t] * 3,
        b = idx[t + 1] * 3,
        c = idx[t + 2] * 3;
      ctx.beginPath();
      ctx.moveTo((pos[a] - x0 + 3) * sx, (y1 - pos[a + 1] + 5) * sy);
      ctx.lineTo((pos[b] - x0 + 3) * sx, (y1 - pos[b + 1] + 5) * sy);
      ctx.lineTo((pos[c] - x0 + 3) * sx, (y1 - pos[c + 1] + 5) * sy);
      ctx.fill();
    }
    const blur = document.createElement('canvas');
    blur.width = blur.height = 512;
    const bctx = blur.getContext('2d');
    bctx.filter = 'blur(14px)';
    bctx.drawImage(sc, 0, 0);
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, blur);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const floor = (x, y) => {
      const p = place(hand, [x, y, lowZ]);
      return [p[0], p[1] - 1, p[2]];
    };
    const quad = [
      [x0, y1, 0, 0],
      [x1, y1, 1, 0],
      [x1, y0, 1, 1],
      [x0, y1, 0, 0],
      [x1, y0, 1, 1],
      [x0, y0, 0, 1],
    ].flatMap(([x, y, u, v]) => [...floor(x, y), u, v]);
    gl.useProgram(shadowProg);
    gl.disable(gl.DEPTH_TEST);
    gl.depthMask(false);
    const qb = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, qb);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(quad), gl.STATIC_DRAW);
    const lp = gl.getAttribLocation(shadowProg, 'p'),
      luv = gl.getAttribLocation(shadowProg, 'uv');
    gl.enableVertexAttribArray(lp);
    gl.vertexAttribPointer(lp, 3, gl.FLOAT, false, 20, 0);
    gl.enableVertexAttribArray(luv);
    gl.vertexAttribPointer(luv, 2, gl.FLOAT, false, 20, 12);
    gl.uniformMatrix4fv(gl.getUniformLocation(shadowProg, 'pv'), false, pv);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
    gl.disableVertexAttribArray(luv);

    // The controller: every triangle with its own colour (so a button's edge is crisp).
    const P = [],
      N = [],
      C = [];
    for (let t = 0; t < idx.length; t += 3) {
      const ks = [idx[t] * 3, idx[t + 1] * 3, idx[t + 2] * 3];
      const cx = (pos[ks[0]] + pos[ks[1]] + pos[ks[2]]) / 3,
        cy = (pos[ks[0] + 1] + pos[ks[1] + 1] + pos[ks[2] + 1]) / 3,
        cz = (pos[ks[0] + 2] + pos[ks[1] + 2] + pos[ks[2] + 2]) / 3;
      const col =
        COLOR[
          cz > (Math.hypot(cx - BUTTONS[hand].stick.at[0], cy - BUTTONS[hand].stick.at[1]) < 14 ? 3 : -6)
            ? onButton(hand, cx, cy)
            : 'body'
        ];
      for (const k of ks) {
        P.push(...place(hand, [pos[k], pos[k + 1], pos[k + 2]]));
        N.push(...norm(turn(hand, [vn[k], vn[k + 1], vn[k + 2]])));
        C.push(...col);
      }
    }
    gl.useProgram(shade);
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    const attr = (name, data, size) => {
      const b = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, b);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW);
      const l = gl.getAttribLocation(shade, name);
      gl.enableVertexAttribArray(l);
      gl.vertexAttribPointer(l, size, gl.FLOAT, false, 0, 0);
    };
    attr('p', P, 3);
    attr('n', N, 3);
    attr('c', C, 4);
    gl.uniformMatrix4fv(gl.getUniformLocation(shade, 'pv'), false, pv);
    gl.uniform3fv(gl.getUniformLocation(shade, 'eye'), eye);
    gl.drawArrays(gl.TRIANGLES, 0, P.length / 3);

    // Where each button's top lands: the highest point of the model there.
    const topAt = (x, y) => {
      let best = -1e9;
      for (let i = 0; i < pos.length; i += 3)
        if (Math.abs(pos[i] - x) < 1 && Math.abs(pos[i + 1] - y) < 1) best = Math.max(best, pos[i + 2]);
      return best;
    };
    spots[hand] = {};
    for (const [k, b] of Object.entries(BUTTONS[hand]))
      spots[hand][k] = project(place(hand, [b.at[0], b.at[1], b.z ?? (b.edge ? lowZ * 0.4 : topAt(b.at[0], b.at[1]))]));
    spots[hand].bottom = project(place(hand, [0, y0 + PAD, lowZ]));
    spots[hand].center = project(place(hand, [0, -30, 0]));
  }
  return { image: canvas.toDataURL('image/webp', 0.92), spots };
}

// The SVG: the render, letters on the buttons, and the labels in columns: left, middle (both hands'
// inner buttons: the left hand's first) and right. Each column runs top to bottom, so no lines cross.
function svg(spots) {
  const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const o = [
    `<svg viewBox="0 0 ${W} ${H}" role="img" aria-labelledby="ctrl-t" class="ctrl-pic">`,
    '<title id="ctrl-t">Both Steam Frame controllers, with what each button does in Framecast</title>',
    `<image href="img/controllers.webp" x="0" y="0" width="${W}" height="${H}"/>`,
  ];
  const lines = [],
    text = [];
  // One label per job. A job both hands share (the triggers, the grips) gets one label in the middle
  // with a line to each controller; the rest go on the side of the controller their button is on.
  // Each label has links: { at, hand, b } for every button it points to.
  const columns = { left: [], middle: [], right: [] },
    above = [],
    under = [];
  const same = k => BUTTONS.L[k] && BUTTONS.R[k] && JSON.stringify(LABELS.L[k]) === JSON.stringify(LABELS.R[k]);
  for (const hand of ['L', 'R'])
    for (const [k, b] of Object.entries(BUTTONS[hand])) {
      const at = spots[hand][k];
      if (!LABELS[hand][k]) continue; // the D-pad itself: its ends have the labels
      if (same(k)) {
        const links = ['L', 'R'].map(h => ({ at: spots[h][k], hand: h, b: BUTTONS[h][k] }));
        if (hand === 'L') columns.middle.push({ words: LABELS.L[k], links });
        continue;
      }
      if (b.side === 'top') {
        above.push({ words: LABELS[hand][k], at, b });
        continue;
      }
      if (b.side === 'below') {
        // a stick: its directions float under it; clicking it gets a label in the middle
        under.push({ words: LABELS[hand][k], at, hand });
        if (hand === 'L')
          columns.middle.push({
            words: LABELS.L[k].click,
            links: ['L', 'R'].map(h => ({ at: spots[h][k], hand: h, b: { level: 25 } })),
          });
        continue;
      }
      const outer = hand === 'L' ? at[0] < spots[hand].center[0] : at[0] > spots[hand].center[0];
      const out = b.side ? b.side === 'out' : outer;
      columns[out ? (hand === 'L' ? 'left' : 'right') : 'middle'].push({
        words: LABELS[hand][k],
        links: [{ at, hand, b }],
      });
    }
  // The dots: just outside the controllers, and the middle's two edges (left hand's lines on the left).
  const xs = h => Object.keys(BUTTONS[h]).map(k => spots[h][k][0]);
  const dotX = { left: Math.min(...xs('L')) - 85, right: Math.max(...xs('R')) + 85 };
  const dotOf = (name, link, it) => {
    if (name !== 'middle') return dotX[name];
    const gap = it && it.links.some(l => l.b.level !== undefined) ? it.words[0].length * 4.8 + 14 : 170; // level: just beside the words
    return W / 2 + (link.hand === 'L' ? -gap : gap);
  };
  // Each column's order: of every order, the one with no lines crossing and no line over another
  // button, then the shortest lines. A column has at most 7 labels, so trying them all is quick.
  const allSpots = ['L', 'R'].flatMap(h => Object.keys(BUTTONS[h]).map(k => spots[h][k]));
  const crosses = ([a, b], [c, d]) => {
    const side = (p, q, r) => Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]));
    return side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0;
  };
  const nearLine = ([a, b], p) => {
    // how close p comes to the segment a-b
    const t = Math.max(
      0,
      Math.min(
        1,
        ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) /
          ((b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2 || 1),
      ),
    );
    return Math.hypot(p[0] - a[0] - t * (b[0] - a[0]), p[1] - a[1] - t * (b[1] - a[1]));
  };
  const orders = list =>
    list.length <= 1
      ? [list]
      : list.flatMap((x, i) => orders([...list.slice(0, i), ...list.slice(i + 1)]).map(r => [x, ...r]));
  const TOP = 70,
    ROW = 72; // every column's labels sit on these rows, so they line up across the picture
  const place = order => {
    let row = 0;
    for (const it of order) {
      if (it.links.some(l => l.b.level !== undefined)) {
        it.y = it.links.reduce((s, l) => s + l.at[1] + l.b.level, 0) / it.links.length;
        continue;
      }
      const low = Math.max(...it.links.map(l => (l.b.below ? l.at[1] + l.b.below : 0)));
      row = Math.max(row, Math.ceil((low - TOP) / ROW));
      it.y = TOP + row * ROW;
      row += 1;
    }
  };
  function arrange(name) {
    let best = null;
    for (const order of orders(columns[name])) {
      place(order);
      const segs = order.flatMap(it => it.links.map(l => ({ it, seg: [l.at, [dotOf(name, l, it), it.y]] })));
      let score = 0;
      segs.forEach(({ it, seg }, i) => {
        score += Math.hypot(seg[1][0] - seg[0][0], seg[1][1] - seg[0][1]);
        for (let j = i + 1; j < segs.length; j++) if (segs[j].it !== it && crosses(seg, segs[j].seg)) score += 1e6;
        for (const p of allSpots) if (!it.links.some(l => l.at === p) && nearLine(seg, p) < 16) score += 1e4;
      });
      if (!best || score < best.score) best = { score, order };
    }
    place(best.order);
    if (best.score >= 1e4)
      console.warn('labels: a line crosses or passes a button in the', name, 'column; check the picture');
  }
  for (const name of Object.keys(columns)) arrange(name);
  // Above the controller: centred over its button, a short line straight down to it.
  for (const {
    words,
    at: [bx, by],
    b,
  } of above) {
    text.push(`<text x="${bx.toFixed(0)}" y="24" text-anchor="middle" class="tt">${esc(words[0])}</text>`);
    if (words[1])
      text.push(`<text x="${bx.toFixed(0)}" y="46" text-anchor="middle" class="t2">${esc(words[1])}</text>`);
    lines.push(
      `<path d="M${bx.toFixed(0)} ${by.toFixed(0)} V56" class="ln"/><circle cx="${bx.toFixed(0)}" cy="56" r="3" class="dot2"/>`,
    );
    text.push(`<text x="${bx.toFixed(0)}" y="${(by + 6).toFixed(0)}" class="bt sm">${b.key}</text>`);
  }
  // A stick's captions: crossed double-headed arrows, each direction's job at the end it points to. Centred on cx, cy. Text widths are estimated (about 12 px a letter at this size).
  function cross(w, cx, cy) {
    const L = 20,
      arm = L + 12; // L: arrow half length
    const t = (x, y, a, words, cls = 'tt') =>
      `<text x="${x.toFixed(0)}" y="${y.toFixed(0)}" text-anchor="${a}" class="${cls}">${esc(words)}</text>`;
    const tip = (px, py, dx, dy) =>
      `<path d="M${px} ${py}l${-dx * 7 - dy * 5} ${-dy * 7 - dx * 5}l${dy * 10} ${dx * 10}z" class="ah"/>`;
    const arrows =
      `<path d="${w.left ? `M${cx - L} ${cy}H${cx + L}` : ''}M${cx} ${cy - L}V${cy + L}" class="ar"/>` + // a stick with no job sideways has no arrows there
      (w.left ? tip(cx + L, cy, 1, 0) + tip(cx - L, cy, -1, 0) : '') +
      tip(cx, cy - L, 0, -1) +
      tip(cx, cy + L, 0, 1);
    return [
      arrows,
      t(cx, cy - L - 12, 'middle', w.up),
      t(cx, cy + L + 28, 'middle', w.down),
      ...(w.left ? [t(cx - arm, cy + 7, 'end', w.left), t(cx + arm, cy + 7, 'start', w.right)] : []),
    ].join('');
  }
  // Below each stick, in the clear space between the two handles, no line.
  for (const { words, hand } of under) text.push(cross(words, W / 2 + (hand === 'L' ? -124 : 144), 440));
  const badge = (word, x, y) => {
    const w = word.length * 9 + 18;
    return `<rect x="${(x - w / 2).toFixed(0)}" y="${(y - 12).toFixed(0)}" width="${w}" height="24" rx="12" class="badge"/><text x="${x.toFixed(0)}" y="${(y + 5).toFixed(0)}" class="bt xs2">${word}</text>`;
  };
  // The outer columns' text edge: as far out as their widest label needs (widths estimated per letter).
  const widest = list =>
    Math.max(...list.map(it => Math.max(it.words[0].length * 10.5, (it.words[1] || '').length * 7.8)));
  const leftX = dotX.left - 16 - widest(columns.left),
    rightX = dotX.right + 16 + widest(columns.right);
  for (const [name, list] of Object.entries(columns))
    for (const it of list) {
      const y = it.y;
      // Left column: left-aligned (the D-pad's arrows line up); right column: right-aligned, its mirror;
      // the middle: centred.
      const tx = name === 'middle' ? W / 2 : name === 'left' ? leftX : rightX;
      const inLabel = it.links.find(l => l.b.wordInLabel);
      if (inLabel) {
        // its blue word above the label, lined up with it
        const bw = inLabel.b.word.length * 9 + 18;
        text.push(
          badge(inLabel.b.word, name === 'middle' ? W / 2 : name === 'left' ? tx + bw / 2 : tx - bw / 2, it.y - 26),
        );
      }
      const anchor = name === 'middle' ? 'middle' : name === 'left' ? 'start' : 'end';
      text.push(
        `<text x="${tx.toFixed(0)}" y="${(y + 7).toFixed(0)}" text-anchor="${anchor}" class="tt">${esc(it.words[0])}</text>`,
      );
      if (it.words[2]) {
        // its icon, just before the words (their width estimated: about 9.6 px a letter)
        const w = it.words[0].length * 9.6,
          start = anchor === 'end' ? tx - w : anchor === 'middle' ? tx - w / 2 : tx;
        text.push(
          `<path d="${ICONS[it.words[2]]}" transform="translate(${(start - 30).toFixed(0)} ${(y - 12).toFixed(0)}) scale(0.95)" class="ic"/>`,
        );
      }
      if (it.words[1])
        text.push(
          `<text x="${tx.toFixed(0)}" y="${(y + 30).toFixed(0)}" text-anchor="${anchor}" class="t2">${esc(it.words[1])}</text>`,
        );
      for (const {
        at: [bx, by],
        b,
        hand,
      } of it.links) {
        const dx = dotOf(name, { hand }, it);
        lines.push(
          `<path d="M${bx.toFixed(0)} ${by.toFixed(0)} L${dx.toFixed(0)} ${y.toFixed(0)}" class="ln"/><circle cx="${dx.toFixed(0)}" cy="${y.toFixed(0)}" r="3" class="dot2"/>`,
        );
        if (b.key)
          text.push(
            `<text x="${bx.toFixed(0)}" y="${(by + 12).toFixed(0)}" class="bt${'ABXY'.includes(b.key) ? '' : ' sm'}">${b.key}</text>`,
          );
        if (b.word && !b.wordInLabel) text.push(badge(b.word, bx, by));
      }
    }
  for (const hand of ['L', 'R'])
    text.push(
      `<text x="${spots[hand].bottom[0].toFixed(0)}" y="${H - 14}" class="hd">${hand === 'L' ? 'LEFT' : 'RIGHT · RUNS THE PLAYER'}</text>`,
    );
  text.push(
    `<text x="${W / 2}" y="${H - 14}" text-anchor="middle" class="cr">Controller model © Valve, CC BY-NC-SA 4.0 · not affiliated with Valve</text>`,
  );
  o.push(...lines, ...text, '</svg>');
  return o.join('\n');
}

(async () => {
  const models = {
    L: JSON.parse(fs.readFileSync(path.join(VALVE, 'controller_L.json'), 'utf8')),
    R: JSON.parse(fs.readFileSync(path.join(VALVE, 'controller_R.json'), 'utf8')),
  };
  const browser = await puppeteer.launch({
    executablePath: findBrowser(),
    headless: 'new',
    protocolTimeout: 600000,
    args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  });
  const page = await browser.newPage();
  await page.goto('about:blank');
  const { image, spots } = await page.evaluate(inPage, { models, BUTTONS, W, H, SCALE });
  await browser.close();
  fs.writeFileSync(
    path.join(__dirname, '..', '..', 'site', 'img', 'controllers.webp'),
    Buffer.from(image.split(',')[1], 'base64'),
  );
  const picture = svg(spots),
    home = path.join(__dirname, '..', '..', 'site', 'index.html');
  fs.writeFileSync(path.join(__dirname, 'picture.svg'), picture + '\n');
  const html = fs.readFileSync(home, 'utf8'),
    old = /<svg [^>]*class="ctrl-pic">[\s\S]*?<\/svg>/;
  if (!old.test(html)) throw new Error('no controller picture in site/index.html');
  fs.writeFileSync(
    home,
    html.replace(old, () => picture),
  );
  console.log('wrote site/img/controllers.webp, picture.svg and the picture in site/index.html');
})().catch(e => {
  console.error(e);
  process.exit(1);
});
