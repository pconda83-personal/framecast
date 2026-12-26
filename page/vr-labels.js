// page/vr-labels.js: the labels beside the controller buttons (page/controls.js says what each does): a column beside each
// controller, right of the right one and left of the left one, and a line from each label to its button. Only on the real
// controller models, which know where their buttons are.
// One part of the page script: page/index.js joins the parts, in order, into one function.
const LABEL_W_M = 0.2, // metres: a label's width, the space from one to the next, and from the controller
  LABEL_ROW_M = 0.03,
  LABEL_GAP_M = 0.05,
  LABEL_LINE_M = 0.0015;
const LABEL_LINE_COLOR = [0.54, 0.7, 1, 0.85];

const XYZ = [0, 1, 2];
const unit = v => {
  const l = Math.hypot(...v) || 1;
  return v.map(x => x / l);
};
const minus = (a, b) => add(a, b, -1);

// (frame, head) => what to draw this frame: { quads: [{ m, tex }], lines: [{ m }] }
function makeLabels(vr) {
  const { r } = vr;
  const textures = new Map(); // 'right A' -> its picture

  function textureOf(hand, control) {
    const key = hand + ' ' + control.key;
    if (!textures.has(key)) {
      const canvas = document.createElement('canvas');
      canvas.width = CALLOUT_W;
      canvas.height = CALLOUT_H;
      drawCallout(canvas.getContext('2d'), control.key, control.does, hand === 'left', control.icon);
      const tex = r.makeTex(ON_HEADSET);
      r.upload(tex, canvas);
      textures.set(key, tex);
    }
    return textures.get(key);
  }

  function besideController(hand, real, pose, head, out) {
    const controls = controlsOf(hand).filter(c => real.parts[c.part]);
    if (!controls.length) return;
    const model = mul(pose.transform.matrix, real.fromAim);
    const inRoom = p => XYZ.map(i => model[i] * p[0] + model[4 + i] * p[1] + model[8 + i] * p[2] + model[12 + i]);
    const buttons = controls.map(c => inRoom(real.parts[c.part]));
    const middle = XYZ.map(i => buttons.reduce((sum, b) => sum + b[i], 0) / buttons.length);
    // The labels face your eyes (you look down at your hands): toYou from the controller to your
    // head, out and up across it.
    const toYou = unit(minus([head.x, head.y, head.z], middle));
    const right = unit(cross([0, 1, 0], toYou)),
      up = cross(toYou, right);
    const away = hand === 'right' ? right : right.map(x => -x); // away from the other hand
    // Each button's row, so no two lines cross (page/vr-menu.js labelRows).
    const flat = b => [dot(minus(b, middle), away), dot(minus(b, middle), up)];
    const rows = labelRows(buttons.map(flat), LABEL_GAP_M, LABEL_ROW_M);
    const height = (LABEL_W_M * CALLOUT_H) / CALLOUT_W;
    controls.forEach((control, i) => {
      const edge = add(add(middle, away, LABEL_GAP_M), up, rows[i]); // where the line meets the label
      const label = { c: add(edge, away, LABEL_W_M / 2), r: right, u: up, n: toYou };
      out.quads.push({ m: panelMatrix(label, LABEL_W_M, height), tex: textureOf(hand, control) });
      out.lines.push({ m: lineMatrix(buttons[i], edge, toYou) });
    });
  }
  // A thin strip from a to b, facing you.
  function lineMatrix(a, b, toYou) {
    const along = unit(minus(b, a)),
      across = unit(cross(toYou, along));
    const strip = { c: add(a, minus(b, a), 0.5), r: along, u: across, n: cross(along, across) };
    return panelMatrix(strip, Math.hypot(...minus(b, a)), LABEL_LINE_M);
  }

  const labels = (frame, head) => {
    const out = { quads: [], lines: [] };
    for (const src of vr.session.inputSources) {
      const hand = src.handedness === 'left' ? 'left' : 'right',
        real = vr.controllers[hand];
      const pose = real?.parts && src.targetRaySpace && frame.getPose(src.targetRaySpace, vr.ref);
      if (pose) besideController(hand, real, pose, head, out);
    }
    return out;
  };
  labels.redraw = () => textures.clear(); // the font has loaded
  return labels;
}
