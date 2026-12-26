// page/renderer.js: the WebGL renderer: draws the video as a screen or a 180/360 sphere.
// One part of the page script: page/index.js joins the parts, in order, into one function.
// ---------- renderer (works with WebXR views or a plain canvas for testing) ----------
function createRenderer(gl) {
  const vs = `#version 300 es
      precision highp float;
      in vec3 aPos; in vec2 aUV;
      uniform mat4 uMVP;
      out highp vec2 vLocal;
      void main() { vLocal = aUV; gl_Position = uMVP * vec4(aPos, 1.0); }`;
  const fs = `#version 300 es
      precision highp float;
      in highp vec2 vLocal; uniform sampler2D uTex; uniform vec4 uColor; uniform float uUseTex;
      uniform vec4 uUV;      // this eye's part of the picture: offset xy, size zw
      uniform vec2 uAdj;     // x: zoom (1 = normal), y: sideways shift for depth
      out vec4 o;
      void main() {
        if (uUseTex < 0.5) { o = uColor; return; }
        vec2 l = (vLocal - 0.5) / uAdj.x + 0.5;
        l.x += uAdj.y;
        if (l.x < 0.0 || l.y < 0.0 || l.x > 1.0 || l.y > 1.0) { o = vec4(0.0, 0.0, 0.0, 1.0); return; }
        o = texture(uTex, uUV.xy + l * uUV.zw);   // video frames are solid; menu panels have see-through corners
      }`;
  const sh = (type, src) => {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    return s;
  };
  const prog = gl.createProgram();
  gl.attachShader(prog, sh(gl.VERTEX_SHADER, vs));
  gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, fs));
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
  const loc = {
    aPos: gl.getAttribLocation(prog, 'aPos'),
    aUV: gl.getAttribLocation(prog, 'aUV'),
    uMVP: gl.getUniformLocation(prog, 'uMVP'),
    uUV: gl.getUniformLocation(prog, 'uUV'),
    uAdj: gl.getUniformLocation(prog, 'uAdj'),
    uTex: gl.getUniformLocation(prog, 'uTex'),
    uColor: gl.getUniformLocation(prog, 'uColor'),
    uUseTex: gl.getUniformLocation(prog, 'uUseTex'),
  };

  function mesh(pos, uv, idx) {
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const pb = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, pb);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(pos), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(loc.aPos);
    gl.vertexAttribPointer(loc.aPos, 3, gl.FLOAT, false, 0, 0);
    const ub = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, ub);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(uv), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(loc.aUV);
    gl.vertexAttribPointer(loc.aUV, 2, gl.FLOAT, false, 0, 0);
    const ib = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(idx), gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    return { vao, count: idx.length };
  }
  const quad = mesh(
    [-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0],
    [0, 0, 1, 0, 1, 1, 0, 1],
    [0, 1, 2, 0, 2, 3],
  );
  function sphere(fovDeg, r = 20, seg = 128, rings = 64) {
    const pos = [],
      uv = [],
      idx = [];
    const span = (fovDeg * Math.PI) / 180;
    for (let j = 0; j <= rings; j++) {
      const lat = -Math.PI / 2 + (Math.PI * j) / rings;
      for (let i = 0; i <= seg; i++) {
        const lon = -span / 2 + (span * i) / seg;
        pos.push(r * Math.cos(lat) * Math.sin(lon), r * Math.sin(lat), -r * Math.cos(lat) * Math.cos(lon));
        uv.push(i / seg, j / rings);
      }
    }
    for (let j = 0; j < rings; j++)
      for (let i = 0; i < seg; i++) {
        const a = j * (seg + 1) + i,
          b = a + seg + 1;
        idx.push(a, b, a + 1, a + 1, b, b + 1);
      }
    return mesh(pos, uv, idx);
  }
  const sph = { 180: sphere(180), 360: sphere(360) };

  // YouTube's cube map ("equi-angular cubemap", which YouTube calls MESH): many YouTube 360° videos
  // arrive not as one long panorama but as the six sides of a cube packed in a 3×2 grid. The top row
  // is left, front, right (upright); the bottom row is down, back, up, each turned a quarter.
  // Each side is spaced evenly by angle (not by distance on the cube), so the picture is sharp
  // everywhere. This builds a cube around you whose sides take their part of the picture.
  // Each side: which way it faces (dir), its right and up directions, its cell in the grid (col, row
  // from the top), and how many quarter turns its picture is turned there.
  const CUBE_SIDES = [
    { dir: [-1, 0, 0], right: [0, 0, -1], up: [0, 1, 0], col: 0, row: 0, turns: 0 }, // left
    { dir: [0, 0, -1], right: [1, 0, 0], up: [0, 1, 0], col: 1, row: 0, turns: 0 }, // front
    { dir: [1, 0, 0], right: [0, 0, 1], up: [0, 1, 0], col: 2, row: 0, turns: 0 }, // right
    { dir: [0, -1, 0], right: [1, 0, 0], up: [0, 0, -1], col: 0, row: 1, turns: 3 }, // down
    { dir: [0, 0, 1], right: [-1, 0, 0], up: [0, 1, 0], col: 1, row: 1, turns: 1 }, // back
    { dir: [0, 1, 0], right: [1, 0, 0], up: [0, 0, 1], col: 2, row: 1, turns: 3 }, // up
  ];
  const CUBE_INSET = 0.995; // each side reads just inside its cell, so the next cell's edge can't bleed in as a line
  // In 3D each eye has half the picture, with the whole grid in it turned a quarter to the left.
  function cubeMap(turned = false, r = 20, n = 24) {
    const pos = [],
      uv = [],
      idx = [];
    CUBE_SIDES.forEach((s, f) => {
      for (let j = 0; j <= n; j++)
        for (let i = 0; i <= n; i++) {
          // Evenly spaced angles across the side (-45°..45°); the point on the cube is tan(angle).
          const ga = -1 + (2 * i) / n,
            gb = -1 + (2 * j) / n;
          const a = Math.tan((ga * Math.PI) / 4),
            b = Math.tan((gb * Math.PI) / 4);
          const p = [0, 1, 2].map(k => s.dir[k] + a * s.right[k] + b * s.up[k]);
          const len = Math.hypot(...p);
          pos.push(...p.map(c => (c * r) / len));
          // Where in the cell: turned by the side's quarter turns (clockwise as you look at the grid).
          let [x, y] = [ga * CUBE_INSET, gb * CUBE_INSET];
          for (let t = 0; t < s.turns; t++) [x, y] = [y, -x];
          const u = (s.col + (x + 1) / 2) / 3,
            v = (1 - s.row + (y + 1) / 2) / 2; // the picture is flipped: the top row is v 0.5..1
          uv.push(...(turned ? [1 - v, u] : [u, v]));
        }
      const base = f * (n + 1) * (n + 1);
      for (let j = 0; j < n; j++)
        for (let i = 0; i < n; i++) {
          const a = base + j * (n + 1) + i,
            b = a + n + 1;
          idx.push(a, b, a + 1, a + 1, b, b + 1);
        }
    });
    return mesh(pos, uv, idx);
  }
  const cubeSph = { mono: cubeMap(), sbs: cubeMap(true) };
  // A unit cube (-0.5..0.5), face by face, so each face can get its own shade (page/controllers.js).
  // Faces in order: top, bottom, back (+z), front (-z), right, left.
  const CUBE_FACES = [
    [
      [-1, 1, 1],
      [1, 1, 1],
      [1, 1, -1],
      [-1, 1, -1],
    ],
    [
      [-1, -1, -1],
      [1, -1, -1],
      [1, -1, 1],
      [-1, -1, 1],
    ],
    [
      [-1, -1, 1],
      [1, -1, 1],
      [1, 1, 1],
      [-1, 1, 1],
    ],
    [
      [1, -1, -1],
      [-1, -1, -1],
      [-1, 1, -1],
      [1, 1, -1],
    ],
    [
      [1, -1, 1],
      [1, -1, -1],
      [1, 1, -1],
      [1, 1, 1],
    ],
    [
      [-1, -1, -1],
      [-1, -1, 1],
      [-1, 1, 1],
      [-1, 1, -1],
    ],
  ];
  const FACE_SHADE = [1.25, 0.55, 0.95, 0.85, 0.75, 0.75]; // light from above, a little from you
  const cube = mesh(
    CUBE_FACES.flat(2).map(c => c / 2),
    CUBE_FACES.flatMap(() => [0, 0, 1, 0, 1, 1, 0, 1]),
    CUBE_FACES.flatMap((f, i) => [0, 1, 2, 0, 2, 3].map(k => i * 4 + k)),
  );

  const aniso = gl.getExtension('EXT_texture_filter_anisotropic');
  function makeTex(mips) {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mips ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    if (mips && aniso)
      gl.texParameterf(
        gl.TEXTURE_2D,
        aniso.TEXTURE_MAX_ANISOTROPY_EXT,
        Math.min(16, gl.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT)),
      );
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 255]));
    return { t, mips };
  }
  const videoTex = makeTex(true);

  // Throws a SecurityError if the site does not allow its video to be read.
  // Same size as last time: copy into the texture already there instead of making a new one. Not for a video on
  // Linux (the Steam Frame, Framecast Go): there Chromium copies a video frame on the graphics chip only for
  // texImage2D; texSubImage2D goes through the main processor (webgl_rendering_context_base.cc, crbug.com/1181562),
  // which took 25 ms a frame in the headset, 100 ms at 4K.
  function upload(tex, source) {
    const w = source.videoWidth || source.width,
      h = source.videoHeight || source.height;
    gl.bindTexture(gl.TEXTURE_2D, tex.t);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    if (!(ON_HEADSET && source.videoWidth) && tex.w === w && tex.h === h)
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, source);
    else {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
      tex.w = w;
      tex.h = h;
    }
    if (tex.mips) gl.generateMipmap(gl.TEXTURE_2D); // sharp, shimmer-free when a big video is shrunk
  }

  // uv window (offset x, offset y, scale x, scale y) for an eye. Image is flipped, so top half = v 0.5..1.
  function eyeUV(stereo, eye) {
    if (stereo === 'sbs') return eye === 1 ? [0.5, 0, 0.5, 1] : [0, 0, 0.5, 1];
    if (stereo === 'tb') return eye === 1 ? [0, 0, 1, 0.5] : [0, 0.5, 1, 0.5];
    return [0, 0, 1, 1];
  }
  function screenAspect(mode, w, h) {
    if (!w || !h) return 16 / 9;
    if (mode.stereo === 'sbs') {
      const a = w / 2 / h;
      return a < 1.2 ? w / h : a;
    } // half-SBS is squeezed
    if (mode.stereo === 'tb') {
      const a = w / (h / 2);
      return a > 2.5 ? w / h : a;
    }
    return w / h;
  }

  function begin() {
    gl.useProgram(prog);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    // Blend see-through parts over what is behind (panels stay visible over your room too).
    gl.enable(gl.BLEND);
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.activeTexture(gl.TEXTURE0);
    gl.uniform1i(loc.uTex, 0);
  }
  function draw(pv, model, m, uv, tex, color, adj) {
    gl.uniformMatrix4fv(loc.uMVP, false, mul(pv, model));
    gl.uniform4fv(loc.uUV, uv || [0, 0, 1, 1]);
    gl.uniform2fv(loc.uAdj, adj || [1, 0]);
    if (tex) {
      gl.bindTexture(gl.TEXTURE_2D, tex.t);
      gl.uniform1f(loc.uUseTex, 1);
    } else {
      gl.uniform1f(loc.uUseTex, 0);
      gl.uniform4fv(loc.uColor, color);
    }
    gl.bindVertexArray(m.vao);
    gl.drawElements(gl.TRIANGLES, m.count, gl.UNSIGNED_SHORT, 0);
  }
  // Roll by quarter turns, clockwise as you look at it (for videos filmed sideways).
  const rollZ = q => {
    const a = (-(q || 0) * Math.PI) / 2,
      c = Math.cos(a),
      s = Math.sin(a);
    return new Float32Array([c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
  };
  // The video for one eye. headPos keeps 180/360 spheres centred on the viewer.
  // view = { zoom, depth }. Depth moves the two eyes' pictures apart (farther) or together (closer).
  function drawVideo(pv, eye, mode, vw, vh, screen, headPos, view = { zoom: 1, depth: 0 }) {
    const shift = mode.stereo ? (eye === 1 ? -view.depth : view.depth) : 0;
    // Turn (yaw) and tilt (pitch) the picture around you.
    const cy = Math.cos(view.yaw || 0),
      sy = Math.sin(view.yaw || 0),
      cp = Math.cos(view.pitch || 0),
      sp = Math.sin(view.pitch || 0);
    const rotY = new Float32Array([cy, 0, -sy, 0, 0, 1, 0, 0, sy, 0, cy, 0, 0, 0, 0, 1]);
    const rotX = new Float32Array([1, 0, 0, 0, 0, cp, sp, 0, 0, -sp, cp, 0, 0, 0, 0, 1]);
    if (mode.kind === 'sphere') {
      const model = anchored(view, mul(rotY, mul(rotX, rollZ(view.rot))), headPos);
      const m = (view.cube && mode.fov === 360 && cubeSph[mode.stereo || 'mono']) || sph[mode.fov]; // YouTube's cube map, or a panorama
      draw(pv, model, m, eyeUV(mode.stereo, eye), videoTex, null, [view.zoom, shift]);
    } else {
      const ar = screenAspect(mode, vw, vh);
      // Turned a quarter, the picture keeps the screen's width: a sideways phone video becomes a normal
      // wide screen (its long side across), not one as tall as its width would make it.
      const width = (view.rot || 0) % 2 ? screen.width * ar : screen.width;
      // A flat screen swings around you the same way (picture still faces you).
      const model = anchored(
        view,
        mul(
          mul(rotY, rotX),
          mul(trs(0, screen.y, -screen.dist), mul(rollZ(view.rot), trs(0, 0, 0, width, width / ar, 1))),
        ),
      );
      draw(pv, model, quad, eyeUV(mode.stereo, eye), videoTex, null, [1, shift]);
    }
  }
  const drawQuad = (pv, model, tex, color) => draw(pv, model, quad, null, tex, color);
  // A solid shaded box (a controller part, when the real model isn't there). Depth testing is on
  // just for these, so a box's near faces hide its far ones; nothing else writes depth, so they
  // draw over the rest.
  function drawSolid(pv, model, color) {
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.uniformMatrix4fv(loc.uMVP, false, mul(pv, model));
    gl.uniform1f(loc.uUseTex, 0);
    gl.bindVertexArray(cube.vao);
    FACE_SHADE.forEach((s, i) => {
      gl.uniform4fv(loc.uColor, [
        Math.min(1, color[0] * s),
        Math.min(1, color[1] * s),
        Math.min(1, color[2] * s),
        color[3],
      ]);
      gl.drawElements(gl.TRIANGLES, 6, gl.UNSIGNED_SHORT, i * 12);
    });
    gl.disable(gl.DEPTH_TEST);
  }
  // ---------- 3D models (the Steam Frame controllers, page/controllers.js) ----------
  // Their own small shader: the model's texture, lit by a light above and in front of you, with a soft
  // shine and a light edge so the dark plastic still shows its shape against a dark scene.
  const mvs = `#version 300 es
      precision highp float;
      in vec3 aPos; in vec3 aNormal; in vec2 aUV;
      uniform mat4 uMVP; uniform mat4 uModel;
      out vec3 vN; out vec3 vW; out vec2 vUV;
      void main() {
        vN = mat3(uModel) * aNormal; vW = (uModel * vec4(aPos, 1.0)).xyz; vUV = aUV;
        gl_Position = uMVP * vec4(aPos, 1.0);
      }`;
  const mfs = `#version 300 es
      precision highp float;
      in vec3 vN; in vec3 vW; in vec2 vUV;
      uniform sampler2D uTex; uniform vec3 uEye;
      out vec4 o;
      const vec3 LIGHT = vec3(0.3, 1.0, 0.6);   // where the light comes from: above, a little right and toward you
      const float BRIGHTEN = 1.8;    // Valve's texture is near-black; lifted so the shape reads in VR
      const float DARKEST = 0.06;    // no part goes fully black
      const float AMBIENT = 0.45;    // light everywhere, so the side away from the light isn't lost
      const float DIFFUSE = 0.9;     // how much facing the light brightens a part
      const float GLOSS = 40.0;      // how tight the shine is (higher = smaller, sharper highlight)
      const float SHINE = 0.35;      // how bright the shine is
      const float EDGE = 0.18;       // a light outline where the surface turns away from you
      void main() {
        vec3 n = normalize(vN), v = normalize(uEye - vW), l = normalize(LIGHT);
        vec3 base = max(texture(uTex, vUV).rgb * BRIGHTEN, vec3(DARKEST));
        float diff = max(dot(n, l), 0.0);
        float shine = pow(max(dot(n, normalize(l + v)), 0.0), GLOSS) * SHINE;
        float edge = pow(1.0 - max(dot(n, v), 0.0), 3.0) * EDGE;
        o = vec4(base * (AMBIENT + DIFFUSE * diff) + shine + edge, 1.0);
      }`;
  const mprog = gl.createProgram();
  gl.attachShader(mprog, sh(gl.VERTEX_SHADER, mvs));
  gl.attachShader(mprog, sh(gl.FRAGMENT_SHADER, mfs));
  gl.linkProgram(mprog);
  if (!gl.getProgramParameter(mprog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(mprog));
  const mloc = {
    uMVP: gl.getUniformLocation(mprog, 'uMVP'),
    uModel: gl.getUniformLocation(mprog, 'uModel'),
    uTex: gl.getUniformLocation(mprog, 'uTex'),
    uEye: gl.getUniformLocation(mprog, 'uEye'),
  };
  // verts: Float32Array of x y z, nx ny nz, u v per vertex; idx: Uint16Array of triangles.
  function modelMesh(verts, idx) {
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, verts, gl.STATIC_DRAW);
    [
      ['aPos', 3, 0],
      ['aNormal', 3, 12],
      ['aUV', 2, 24],
    ].forEach(([name, size, offset]) => {
      const a = gl.getAttribLocation(mprog, name);
      gl.enableVertexAttribArray(a);
      gl.vertexAttribPointer(a, size, gl.FLOAT, false, 32, offset);
    });
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    return { vao, count: idx.length };
  }
  // Depth testing is on just for models, so their near parts hide their far ones; nothing else
  // writes depth, so they draw over the rest. eye: where this view's eye is, for the shine.
  function drawModel(pv, model, m, tex, eye) {
    gl.useProgram(mprog);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.uniformMatrix4fv(mloc.uMVP, false, mul(pv, model));
    gl.uniformMatrix4fv(mloc.uModel, false, model);
    gl.uniform3fv(mloc.uEye, eye);
    gl.uniform1i(mloc.uTex, 0);
    gl.bindTexture(gl.TEXTURE_2D, tex.t);
    gl.bindVertexArray(m.vao);
    gl.drawElements(gl.TRIANGLES, m.count, gl.UNSIGNED_SHORT, 0);
    gl.disable(gl.DEPTH_TEST);
    gl.useProgram(prog); // back to the main shader for whatever is drawn next
  }

  const end = () => gl.bindVertexArray(null);
  return { makeTex, upload, videoTex, begin, drawVideo, drawQuad, drawSolid, modelMesh, drawModel, screenAspect, end };
}
