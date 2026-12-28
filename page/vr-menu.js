// page/vr-menu.js: the in-VR player, its sheets (More, Leave, Formats) and the
// controller labels: drawing them, and what the pointer is on. The look follows design/prototype.
// One part of the page script: page/index.js joins the parts, in order, into one function.

// ---------- drawing helpers ----------
const FONT = '"Framecast Inter", Segoe UI, sans-serif';
// Inter (the prototype's font): web pages can't read the app's files, so the app sends it once.
// Resolves when it is ready (or at once outside the app); drawings made before then use Segoe UI.
let interLoad = null;
const loadInter = () =>
  interLoad ||
  (interLoad = (async () => {
    if (!window.__xrvpApp) return;
    const b64 = await window.__xrvpApp('font');
    if (!b64) return;
    // Its own name, so a site's own "Inter" is left alone.
    const face = new FontFace(
      'Framecast Inter',
      Uint8Array.from(atob(b64), c => c.charCodeAt(0)),
      { weight: '100 900' },
    );
    document.fonts.add(await face.load());
  })().catch(() => {}));
const WHITE = '#fff',
  DIM = 'rgba(255,255,255,.55)',
  LINE = 'rgba(255,255,255,.10)',
  ACCENT = '#3E7BFA';
const round = (ctx, b, r) => {
  ctx.beginPath();
  ctx.roundRect(b.x, b.y, b.w, b.h, r);
};
const text = (ctx, str, x, y, px, color, weight = 600, align = 'left', maxW = 9999) => {
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillStyle = color;
  do ctx.font = `${weight} ${px}px ${FONT}`;
  while (ctx.measureText(str).width > maxW && (px -= 2) > 14);
  ctx.fillText(str, x, y);
};
// The dark see-through panel every part sits on (rounded; the corners stay see-through).
function panel(ctx, w, h, r = 56) {
  ctx.clearRect(0, 0, w, h);
  round(ctx, { x: 2, y: 2, w: w - 4, h: h - 4 }, r);
  ctx.fillStyle = 'rgba(17,19,25,.88)';
  ctx.fill();
  ctx.strokeStyle = LINE;
  ctx.lineWidth = 3;
  ctx.stroke();
}
// A button's background: quiet, lit when pointed at, blue when switched on, red or white for the special ones.
function face(ctx, b, s, r) {
  const hover = s.hover === b.id,
    on = b.on && b.on(s);
  round(ctx, b, r);
  ctx.fillStyle = b.red
    ? hover
      ? '#E5484D'
      : '#B42318'
    : b.white
      ? WHITE
      : on
        ? 'rgba(62,123,250,.30)'
        : hover
          ? 'rgba(255,255,255,.20)'
          : b.ghost
            ? 'rgba(0,0,0,0)'
            : 'rgba(255,255,255,.09)';
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = on
    ? 'rgba(120,165,255,.75)'
    : hover
      ? 'rgba(255,255,255,.35)'
      : b.outline
        ? 'rgba(255,255,255,.2)'
        : 'rgba(255,255,255,.06)';
  if (!b.red && !b.white && (hover || !b.ghost || b.outline)) ctx.stroke();
  if (hover && b.white) {
    ctx.strokeStyle = 'rgba(255,255,255,.25)';
    ctx.lineWidth = 12;
    ctx.stroke();
  }
}
// Line icons, drawn from 24x24 SVG paths (the same ones the prototype uses). Like and Favourite
// are outlined when off and filled when on (likeon, favon); App home uses the same paths (app/start.html).
const handsIcon = s => ({ tips: 'labels', plain: 'labelsoff' })[s.hands] || 'unseen'; // the controllers' three states
const ICONS = {
  like: 'M7 10v11H4V10zM7 10l4-7a2 2 0 0 1 3 2l-1 5h6a2 2 0 0 1 2 2.3l-1.4 7A2 2 0 0 1 17.6 21H7',
  fav: 'M12 20s-7-4.5-9-9a4.5 4.5 0 0 1 9-3 4.5 4.5 0 0 1 9 3c-2 4.5-9 9-9 9z',
  back: 'M4.5 12a7.5 7.5 0 1 0 2.2-5.3M4.5 3.5v4h4',
  fwd: 'M19.5 12a7.5 7.5 0 1 1-2.2-5.3M19.5 3.5v4h-4',
  more: 'M4 7h9M18 7h2M4 17h3M12 17h8M17.8 7a2.3 2.3 0 1 1-4.6 0a2.3 2.3 0 1 1 4.6 0M11.8 17a2.3 2.3 0 1 1-4.6 0a2.3 2.3 0 1 1 4.6 0',
  leave: 'M6 6l12 12M18 6 6 18',
  apphome: 'M3 10 12 3l9 7v10a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z',
  chrome: 'M5 4h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM8 21h8',
  rotate: 'M20 12a8 8 0 1 1-2.3-5.7M20 4v4h-4',
  pin: 'M12 17v5M9 3h6l-1 7 4 4H6l4-4z',
  // Controllers: with tips, a tag; without, the tag struck through; hidden, an eye struck through (handsIcon)
  labels: 'M3 12V4a1 1 0 0 1 1-1h8l9 9-9 9zM7.5 7.5h.01',
  labelsoff: 'M3 12V4a1 1 0 0 1 1-1h8l9 9-9 9zM7.5 7.5h.01M3 21 21 3',
  unseen: 'M3 12s3.5-6 9-6 9 6 9 6-3.5 6-9 6-9-6-9-6zM14.5 12a2.5 2.5 0 1 1-5 0a2.5 2.5 0 1 1 5 0M4 20 20 4',
  // Screen: Normal (a screen), Lying down (a bed), Locked (a target: fixed in front of your eyes)
  lying: 'M2 19V6M2 15h20v4M22 15v-3a3 3 0 0 0-3-3h-8v6M8.5 12a2 2 0 1 1-4 0a2 2 0 1 1 4 0',
  locked: 'M12 2v4M12 18v4M2 12h4M18 12h4M18 12a6 6 0 1 1-12 0a6 6 0 1 1 12 0M13 12a1 1 0 1 1-2 0a1 1 0 1 1 2 0',
  hide: 'M3 3l18 18M10.6 6.1A10 10 0 0 1 12 6c5 0 9 6 9 6a16 16 0 0 1-2.4 3M6.6 6.6C4.3 8.1 3 12 3 12s4 6 9 6a9 9 0 0 0 4.4-1.2M9.9 9.9a3 3 0 0 0 4.2 4.2',
};
const SOLID = {
  // filled icons
  play: 'M7 4 20 12 7 20z',
  pause: 'M7 4h3v16H7zM14 4h3v16h-3z',
  favon: 'M12 20s-7-4.5-9-9a4.5 4.5 0 0 1 9-3 4.5 4.5 0 0 1 9 3c-2 4.5-9 9-9 9z',
  likeon: 'M7 10v11H4V10zM7 10l4-7a2 2 0 0 1 3 2l-1 5h6a2 2 0 0 1 2 2.3l-1.4 7A2 2 0 0 1 17.6 21H7z',
};
const paths = {};
const path2d = d => paths[d] || (paths[d] = new Path2D(d));
function icon(ctx, name, cx, cy, size, color) {
  const solid = SOLID[name];
  ctx.save();
  ctx.translate(cx - size / 2, cy - size / 2);
  ctx.scale(size / 24, size / 24);
  ctx.strokeStyle = ctx.fillStyle = color;
  ctx.lineWidth = 1.9;
  ctx.lineCap = ctx.lineJoin = 'round';
  solid ? ctx.fill(path2d(solid)) : ctx.stroke(path2d(ICONS[name]));
  ctx.restore();
}
// A small picture of a format: the frame (round for 180/360) and how it is split for the two eyes.
function formatIcon(ctx, m, x, cy, w, color) {
  const h = w * 0.6,
    b = { x, y: cy - h / 2, w, h };
  round(ctx, b, m.kind === 'sphere' ? h / 2 : 6);
  ctx.fillStyle = 'rgba(255,255,255,.12)';
  ctx.fill();
  ctx.strokeStyle = color;
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.beginPath();
  if (m.stereo === 'sbs') {
    ctx.moveTo(x + w / 2, b.y + 4);
    ctx.lineTo(x + w / 2, b.y + h - 4);
  }
  if (m.stereo === 'tb') {
    ctx.moveTo(x + 4, cy);
    ctx.lineTo(x + w - 4, cy);
  }
  ctx.stroke();
}
// What the pointer is on, among a list of boxes; 'panel' for the empty part of the panel.
function pick(items, uv, W, H) {
  if (!uv) return null;
  const x = uv.u * W,
    y = (1 - uv.v) * H;
  const b = items.find(b => b.id && x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h);
  return { id: b ? b.id : 'panel', x, y };
}

// The Framecast logo (in place of the prototype's video thumbnail). Shapes from design/brand/framecast-logo.svg.
const LOGO_PATHS = {
  // the logo, drawn in VR
  lines:
    'M846 642C930 610 960 690 1010 780C1035 820 1050 824 1080 824H1310Q1474 824 1474 660V370Q1474 201 1310 201H434Q270 201 270 370V660Q270 710 292 742' +
    'M354 653A205 205 0 0 1 559 858M354 528A330 330 0 0 1 684 858M354 403A455 455 0 0 1 809 858',
  shapes:
    'M477 843A95 95 0 1 1 287 843A95 95 0 1 1 477 843Z' +
    'M226 373H270V660H226A58 58 0 0 1 168 602V431A58 58 0 0 1 226 373Z' +
    'M1474 373H1518A58 58 0 0 1 1576 431V602A58 58 0 0 1 1518 660H1474Z',
};
const LOGO = { lines: new Path2D(LOGO_PATHS.lines), shapes: new Path2D(LOGO_PATHS.shapes) };
function drawLogo(ctx, x, y, width) {
  const scale = width / 1445;
  ctx.save();
  ctx.translate(x - 150 * scale, y - 150 * scale);
  ctx.scale(scale, scale);
  const colors = ctx.createLinearGradient(170, 0, 1580, 0);
  colors.addColorStop(0, '#22d3ee');
  colors.addColorStop(0.5, '#6366f1');
  colors.addColorStop(1, '#d946ef');
  ctx.strokeStyle = ctx.fillStyle = colors;
  ctx.lineWidth = 68;
  ctx.stroke(LOGO.lines);
  ctx.fill(LOGO.shapes);
  ctx.restore();
}
const fmt = s => {
  if (!isFinite(s)) return '--:--';
  s = Math.max(0, Math.floor(s));
  const h = Math.floor(s / 3600),
    m = Math.floor(s / 60) % 60,
    ss = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
};

// ---------- the player bar ----------
// Top: logo, title, what's playing, time, Hide, Like and Favourite. Then the progress track.
// Bottom: Format on the left; back 10 s, play, forward 10 s in the middle; More and ✕ on the right.
const MENU_W = 1700,
  MENU_H = 380;
const BAR = { x: 48, y: 150, w: MENU_W - 96, h: 12 };
const circle = (id, cx, d, extra) => ({ id, x: cx - d / 2, y: 270 - d / 2, w: d, h: d, r: d / 2, ...extra });
const BUTTONS = [
  { id: 'hands', x: MENU_W - 412, y: 28, w: 84, h: 84, r: 26, ghost: true }, // your controllers: with tips, plain, hidden
  { id: 'hide', x: MENU_W - 320, y: 28, w: 84, h: 84, r: 26, ghost: true }, // hide the menu (paused too), to look around
  { id: 'like', x: MENU_W - 228, y: 28, w: 84, h: 84, r: 26, ghost: true },
  { id: 'fav', x: MENU_W - 136, y: 28, w: 84, h: 84, r: 26, ghost: true },
  { id: 'mode', x: 48, y: 222, w: 340, h: 96, r: 32 }, // tap: next format; hold: pick from all
  circle('back', 710, 100),
  circle('play', 850, 128, { white: true }),
  circle('fwd', 990, 100),
  { id: 'more', x: 1270, y: 222, w: 250, h: 96, r: 32 },
  circle('leave', 1604, 96, { red: true }),
];
function drawMenu(ctx, s) {
  panel(ctx, MENU_W, MENU_H);
  if (s.notice) {
    text(ctx, s.notice[0], MENU_W / 2, 130, 46, '#FFB224', 700, 'center');
    text(ctx, s.notice[1], MENU_W / 2, 220, 36, WHITE, 500, 'center', MENU_W - 100);
    return;
  }
  // Top row
  drawLogo(ctx, 48, 40, 110);
  const turned = s.kind === 'sphere' ? Math.round(((((((s.yaw || 0) * 180) / Math.PI) % 360) + 540) % 360) - 180) : 0;
  const sub =
    s.flash ||
    [
      s.paused ? 'Paused' : 'Playing',
      s.modeLabel,
      s.kind === 'sphere' && Math.abs(s.zoom - 1) > 0.01 && `Zoom ${Math.round(s.zoom * 100)}%`,
      turned && `Turned ${Math.abs(turned)}° ${turned > 0 ? 'right' : 'left'}`,
      s.rot && `Rotated ${s.rot * 90}°`,
      s.rate && s.rate !== 1 && `${s.rate}×`,
    ]
      .filter(Boolean)
      .join('  ·  ');
  const time = `${fmt(s.time)} / ${fmt(s.duration)}`;
  ctx.font = `600 30px ${FONT}`;
  const timeX = MENU_W - 444,
    textW = timeX - ctx.measureText(time).width - 40 - 184;
  text(ctx, s.title || 'Framecast', 184, 56, 38, WHITE, 650, 'left', textW);
  text(ctx, sub, 184, 98, 26, s.flash ? '#FFB224' : DIM, 500, 'left', textW);
  text(ctx, time, timeX, 70, 30, 'rgba(255,255,255,.7)', 600, 'right');
  // Progress track and knob
  const f = Math.min(1, s.fraction || 0),
    hot = s.hover === 'bar';
  round(ctx, BAR, 6);
  ctx.fillStyle = 'rgba(255,255,255,.16)';
  ctx.fill();
  round(ctx, { ...BAR, w: Math.max(12, BAR.w * f) }, 6);
  ctx.fillStyle = WHITE;
  ctx.fill();
  ctx.beginPath();
  ctx.arc(BAR.x + BAR.w * f, BAR.y + 6, hot ? 26 : 20, 0, 7);
  ctx.fill();
  // Buttons
  for (const b of BUTTONS) {
    const off = (b.id === 'like' || b.id === 'fav') && !s.saved; // only in the app, on a web page
    ctx.globalAlpha = off ? 0.35 : 1;
    face(ctx, b, off ? {} : s, b.r);
    const cx = b.x + b.w / 2,
      cy = b.y + b.h / 2,
      on = s.saved && s.saved[b.id];
    if (b.id === 'like') icon(ctx, on ? 'likeon' : 'like', cx, cy, 42, on ? '#7fa6ff' : 'rgba(255,255,255,.75)');
    else if (b.id === 'hands')
      icon(ctx, handsIcon(s), cx, cy, 38, s.hands === 'tips' ? '#7fa6ff' : 'rgba(255,255,255,.75)');
    else if (b.id === 'fav') icon(ctx, on ? 'favon' : 'fav', cx, cy, 42, on ? '#ff5c6c' : 'rgba(255,255,255,.75)');
    else if (b.id === 'mode') {
      const m = MODES.find(m => m.id === s.modeId) || MODES[0];
      formatIcon(ctx, m, b.x + 26, cy, 54, WHITE);
      text(ctx, s.modeLabel, b.x + 100, cy, 30, WHITE, 600, 'left', b.w - 120);
    } else if (b.id === 'more') {
      icon(ctx, 'more', b.x + 62, cy, 38, WHITE);
      text(ctx, 'More', b.x + 98, cy, 30, WHITE);
    } else if (b.id === 'play') icon(ctx, s.paused ? 'play' : 'pause', cx, cy, 52, '#0A0B0F');
    else if (b.id === 'back' || b.id === 'fwd') {
      icon(ctx, b.id, cx, cy, 60, WHITE);
      text(ctx, '10', cx, cy + 2, 17, WHITE, 700, 'center');
    } else icon(ctx, b.id, cx, cy, b.id === 'leave' ? 40 : 36, WHITE);
  }
  ctx.globalAlpha = 1;
  // A thin line between More and ✕
  ctx.fillStyle = 'rgba(255,255,255,.12)';
  ctx.fillRect(1540, 235, 2, 70);
}
// What the pointer is on: the progress track (with where along it), a button, or the panel.
function menuTarget(uv) {
  const t = pick(BUTTONS, uv, MENU_W, MENU_H);
  if (t && t.x >= BAR.x - 20 && t.x <= BAR.x + BAR.w + 20 && Math.abs(t.y - (BAR.y + 6)) < 30)
    return { id: 'bar', frac: Math.min(1, Math.max(0, (t.x - BAR.x) / BAR.w)) };
  return t && { id: t.id };
}

// ---------- sheets that open above the bar: More, Leave and Formats ----------
// A row is a button with a label and a value on the right; a stepper has − and + at its ends.
const onOff = v => (v ? 'On' : 'Off');
const SCREEN_LABELS = { normal: 'Normal', lying: 'Lying down', locked: 'Locked' };
const row = (id, label, value, x, y, w, extra) => ({ id, label, value, x, y, w, h: 100, r: 30, ...extra });
const stepper = (minus, plus, label, value, x, y, w, off) => ({
  step: true,
  label,
  value,
  off,
  x,
  y,
  w,
  h: 100,
  r: 30,
  parts: [
    { id: minus, sign: '−', x: x + 10, y: y + 10, w: 80, h: 80 },
    { id: plus, sign: '+', x: x + w - 90, y: y + 10, w: 80, h: 80 },
  ],
});
const COL = 452,
  GAP = 32,
  cx = i => 40 + i * (COL + GAP);
const sizeText = s => `${Math.round((s.kind === 'sphere' ? s.zoom : s.size || 1) * 100)}%`;
const SHEETS = {
  more: {
    w: 1532,
    h: 620,
    title: null,
    sections: ['Picture', 'Passthrough', 'Playback'],
    items: [
      stepper('small', 'big', 'Size', sizeText, cx(0), 90, COL),
      stepper(
        'dless',
        'dmore',
        'Depth',
        s => String(Math.round((s.depth || 0) / 0.004)),
        cx(0),
        210,
        COL,
        s => !s.stereo,
      ),
      row('rotate', 'Rotate 90°', s => (s.rot ? `${s.rot * 90}°` : ''), cx(0), 330, COL, { icon: 'rotate' }),
      // Passthrough: one of three (page/vr-actions.js)
      ...[
        ['none', 'None', () => ''],
        ['partial', 'Partial', s => (s.fills ? 'not in 360°' : 'room around video')],
        ['full', 'Full', () => 'video hidden'],
      ].map(([id, label, value], i) =>
        row('pass:' + id, label, value, cx(1), 90 + i * 77, COL, {
          h: 66,
          r: 24,
          on: s => s.pass === id,
          off: s => id !== 'none' && (!s.canSee || (id === 'partial' && s.fills)),
        }),
      ),
      row('screenmode', 'Screen', s => SCREEN_LABELS[s.screenMode], cx(1), 330, COL, {
        on: s => s.screenMode !== 'normal',
        icon: s => ({ normal: 'chrome', lying: 'lying', locked: 'locked' })[s.screenMode],
      }),
      row('formats', 'Format', s => s.modeLabel, cx(2), 90, COL),
      stepper('slower', 'faster', 'Speed', s => `${s.rate || 1}×`, cx(2), 210, COL),
      row('subs', 'Subtitles', s => (s.subsOff ? 'None' : onOff(s.subs)), cx(2), 330, COL, {
        on: s => s.subs,
        off: s => s.subsOff,
      }),
      row('hands', 'Controllers', s => ({ tips: 'With tips', plain: 'Plain' })[s.hands] || 'Hidden', cx(0), 490, COL, {
        on: s => s.hands === 'tips',
        icon: handsIcon,
      }),
      row('adult18', 'Private video', s => onOff(s.adult18), cx(1), 490, COL, { on: s => s.adult18 }),
    ],
  },
  leave: {
    w: 830,
    h: 440,
    title: 'Leave VR and go to…',
    note: 'video pauses',
    items: [
      { id: 'apphome', label: 'App home', x: 36, y: 110, w: 369, h: 180, r: 42, tile: true },
      {
        id: 'chrome',
        label: window.__xrvpCastHere ? 'Computer Browser' : 'Framecast Browser',
        x: 425,
        y: 110,
        w: 369,
        h: 180,
        r: 42,
        tile: true,
      },
      {
        id: 'stay',
        label: 'Keep watching',
        x: 36,
        y: 316,
        w: 758,
        h: 88,
        r: 44,
        ghost: true,
        outline: true,
        center: true,
      },
    ],
  },
  formats: {
    w: 1240,
    h: 140 + (Math.ceil(MODES.length / 4) + 1) * 106,
    title: 'Pick a format',
    note: 'how the video was filmed',
    items: [
      ...MODES.map((m, i) => ({
        id: 'fmt:' + m.id,
        mode: m,
        label: m.short,
        x: 36 + (i % 4) * 296,
        y: 110 + Math.floor(i / 4) * 106,
        w: 280,
        h: 90,
        r: 26,
        on: s => s.modeId === m.id,
      })),
      {
        id: 'fmtauto',
        label: 'Auto: work it out from the picture',
        x: 36,
        y: 110 + Math.ceil(MODES.length / 4) * 106,
        w: 1168,
        h: 90,
        r: 26,
        center: true,
        on: s => s.autoFormat,
      },
    ],
  },
};
// Every box you can point at on a sheet (a stepper's − and +, not the stepper itself).
const sheetItems = kind => SHEETS[kind].items.flatMap(b => b.parts || [b]);
const NO_ADULT_LIKES = '18+ videos can’t be liked: likes are shared. Favourite it instead, only you see those.';
function drawSheet(ctx, kind, s) {
  const sh = SHEETS[kind];
  panel(ctx, sh.w, sh.h, 52);
  if (sh.title) {
    text(ctx, sh.title, 40, 60, 36, WHITE, 700);
    text(ctx, sh.note, sh.w - 40, 62, 24, DIM, 500, 'right');
  }
  (sh.sections || []).forEach((t, i) => text(ctx, t.toUpperCase(), cx(i) + 6, 58, 20, 'rgba(255,255,255,.45)', 650));
  if (kind === 'more') {
    ctx.fillStyle = LINE;
    ctx.fillRect(40, 458, sh.w - 80, 2);
  }
  for (const b of sh.items) {
    const off = b.off && b.off(s),
      value = b.value ? b.value(s) : '';
    ctx.globalAlpha = off ? 0.35 : 1;
    const cy = b.y + b.h / 2;
    if (b.step) {
      round(ctx, b, b.r);
      ctx.fillStyle = 'rgba(255,255,255,.05)';
      ctx.fill();
      for (const p of b.parts) {
        face(ctx, p, off ? {} : s, 22);
        text(ctx, p.sign, p.x + 40, p.y + 38, 44, WHITE, 500, 'center');
      }
      text(ctx, b.label, b.x + b.w / 2, cy - 16, 30, WHITE, 600, 'center');
      text(ctx, value, b.x + b.w / 2, cy + 22, 24, DIM, 600, 'center');
    } else if (b.tile) {
      face(ctx, b, s, b.r);
      icon(ctx, b.id, b.x + b.w / 2, b.y + 64, 52, WHITE);
      text(ctx, b.label, b.x + b.w / 2, b.y + 130, 32, WHITE, 600, 'center');
    } else {
      face(ctx, b, off ? {} : s, b.r);
      if (b.mode) formatIcon(ctx, b.mode, b.x + 22, cy, 48, WHITE);
      if (b.icon) icon(ctx, typeof b.icon === 'function' ? b.icon(s) : b.icon, b.x + 50, cy, 38, WHITE); // a function: the icon for now
      const left = b.x + (b.mode ? 90 : b.icon ? 88 : 32);
      text(ctx, b.label, b.center ? b.x + b.w / 2 : left, cy, 30, WHITE, 600, b.center ? 'center' : 'left', b.w - 130);
      if (value) text(ctx, value, b.x + b.w - 32, cy, 26, b.on && b.on(s) ? '#B9CEFF' : DIM, 600, 'right');
    }
  }
  ctx.globalAlpha = 1;
}
const sheetTarget = (kind, uv) => pick(sheetItems(kind), uv, SHEETS[kind].w, SHEETS[kind].h);

// The page's ❔ Controls list (page/panel.js); the rows come from page/controls.js.
const HELP_ROWS = HELP_SECTIONS.flatMap(s => s.rows);

// ---------- labels beside the controller buttons ----------
// One small label per button (page/controls.js), floating beside the controller with a line to the
// button. Shown always while Labels on controllers is On (More, or ⧉).
const CALLOUT_W = 1000,
  CALLOUT_H = 104;
// Which row each button's label goes in, so no two lines cross (as on the homepage's controller picture).
// buttons: [toward the label column, up] for each (metres, from the controller's middle); the column is
// gap away, its rows row apart and centred. From the top row down, each row takes the button that leaves
// every other button below its line, so the next lines all run underneath. Returns each button's row height.
function labelRows(buttons, gap, row) {
  const rows = [],
    left = buttons.map((b, i) => i);
  for (let n = 0; n < buttons.length; n++) {
    const k = ((buttons.length - 1) / 2 - n) * row;
    const climb = i => Math.atan2(buttons[i][1] - k, gap - buttons[i][0]);
    const pick = left.reduce((b, i) => (climb(i) > climb(b) ? i : b));
    rows[pick] = k;
    left.splice(left.indexOf(pick), 1);
  }
  return rows;
}
// A blue key ("A"), the menu's icon for the job if it has one, and what it does, on a dark pill;
// right: pill against the right edge (for labels on the left of the left controller, so the line
// meets the pill's near end).
function drawCallout(ctx, key, does, right, iconName) {
  ctx.clearRect(0, 0, CALLOUT_W, CALLOUT_H);
  const iw = iconName ? 56 : 0; // room for the icon
  ctx.font = `700 40px ${FONT}`;
  const kw = ctx.measureText(key).width + 40;
  ctx.font = `500 40px ${FONT}`;
  const dw = Math.min(ctx.measureText(does).width, CALLOUT_W - kw - iw - 60);
  const w = kw + iw + dw + 52,
    x = right ? CALLOUT_W - w - 2 : 2;
  const pill = { x, y: 4, w, h: CALLOUT_H - 8 };
  round(ctx, pill, pill.h / 2);
  ctx.fillStyle = 'rgba(14,17,24,.9)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,.2)';
  ctx.lineWidth = 3;
  ctx.stroke();
  const chip = { x: x + 10, y: 14, w: kw, h: CALLOUT_H - 28 };
  round(ctx, chip, chip.h / 2);
  ctx.fillStyle = ACCENT;
  ctx.fill();
  text(ctx, key, chip.x + kw / 2, CALLOUT_H / 2, 40, WHITE, 700, 'center');
  if (iconName) icon(ctx, iconName, chip.x + kw + 40, CALLOUT_H / 2, 44, WHITE);
  text(ctx, does, chip.x + kw + 18 + iw, CALLOUT_H / 2, 40, WHITE, 500, 'left', dw + 4);
}

// ---------- the press message ----------
// A short message after a controller press while the menu is hidden ("⏸ Paused", "+10 s").
// With the menu open, the same words show in its top line instead.
const TOAST_W = 900,
  TOAST_H = 120;
function drawToast(ctx, words) {
  ctx.clearRect(0, 0, TOAST_W, TOAST_H);
  const pill = { x: 4, y: 4, w: TOAST_W - 8, h: TOAST_H - 8 };
  round(ctx, pill, pill.h / 2);
  ctx.fillStyle = 'rgba(14,17,24,.88)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,.18)';
  ctx.lineWidth = 3;
  ctx.stroke();
  text(ctx, words, TOAST_W / 2, TOAST_H / 2, 46, WHITE, 600, 'center', TOAST_W - 80);
}

// Where the sheets float: just above the bar, facing you the same way.
// Leave lines up with the bar's right end (under it sits the ✕); the others are centred.
const metres = MENU_W / 1.3; // canvas pixels per metre (the bar is 1.3 m wide)
function abovePanel(menu, W, H, right) {
  const w = W / metres,
    h = H / metres;
  const side = right ? (menu.w - w) / 2 : 0;
  return {
    c: add(add(menu.c, menu.u, menu.h / 2 + 0.03 + h / 2), menu.r, side),
    r: menu.r,
    u: menu.u,
    n: menu.n,
    w,
    h,
  };
}
const sheetPanel = (menu, kind) => abovePanel(menu, SHEETS[kind].w, SHEETS[kind].h, kind === 'leave');
