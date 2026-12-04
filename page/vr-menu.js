// page/vr-menu.js: the in-VR menu and help card: drawing and what you point at.
// One part of the page script: page/index.js joins the parts, in order, into one function.
  // ---------- in-VR menu (drawn on a 2D canvas, shown as a panel) ----------
  const MENU_W = 1700, MENU_H = 420;
  // Two rows: playback on top, view settings below. Like and Favourite are quiet icons by the time.
  const BUTTONS = [
    { id: 'prev',   label: '⏮',          row: 0 },   // restart; twice quickly: previous video
    { id: 'back',   label: '⏪ 10s',      row: 0 },
    { id: 'play',   label: '⏯',          row: 0 },
    { id: 'fwd',    label: '10s ⏩',      row: 0 },
    { id: 'next',   label: '⏭',          row: 0 },
    { id: 'mode',   label: 'Format',     row: 0 },   // tap: next format; hold: pick from all
    { id: 'rotate', label: '⟳ Rotate',   row: 0 },
    { id: 'room',   label: '🏠 Room',     row: 0 },
    { id: 'see',    label: '👁 Passthrough', row: 0 },
    { id: 'small',  label: '➖ Size',     row: 1 },
    { id: 'big',    label: '➕ Size',     row: 1 },
    { id: 'dless',  label: '◀ Depth −',  row: 1 },
    { id: 'dmore',  label: 'Depth + ▶',  row: 1 },
    { id: 'help',   label: '❔ Help',     row: 1 },
    { id: 'apphome', label: '🏠 App',     row: 1 },
    { id: 'exit',   label: '✕ Exit VR',  row: 1 },
    { id: 'chrome', label: '↩ Chrome',   row: 1 },
    { id: 'like',   label: '👍',          row: -1, x: MENU_W - 560, y: 30, w: 84, h: 64 },
    { id: 'fav',    label: '♡',          row: -1, x: MENU_W - 466, y: 30, w: 84, h: 64 },
  ];
  const BAR = { x: 40, y: 120, w: MENU_W - 80, h: 34 };
  // Lays out boxes in rows across the menu, below the progress bar.
  const layRows = (items, rowOf) => [0, 1].forEach(row => {
    const inRow = items.filter(b => rowOf(b) === row);
    const gap = 16, w = (MENU_W - 80 - gap * (inRow.length - 1)) / inRow.length;
    inRow.forEach((b, i) => Object.assign(b, { x: 40 + i * (w + gap), y: 180 + row * 116, w, h: 96 }));
  });
  layRows(BUTTONS, b => b.row);
  // The format picker (hold Format): every format, four per row, in place of the buttons.
  const PICKS = MODES.map(m => ({ id: 'fmt:' + m.id, label: m.short }));
  layRows(PICKS, b => Math.floor(PICKS.indexOf(b) / 4));

  // The Framecast logo, top left of the menu. Shapes copied from design/brand/framecast-logo.svg
  // (lines are drawn 68 wide in its own units; it spans x 150-1595, y 150-960).
  const LOGO = {
    lines: new Path2D('M846 642C930 610 960 690 1010 780C1035 820 1050 824 1080 824H1310Q1474 824 1474 660V370Q1474 201 1310 201H434Q270 201 270 370V660Q270 710 292 742'
      + 'M354 653A205 205 0 0 1 559 858M354 528A330 330 0 0 1 684 858M354 403A455 455 0 0 1 809 858'),
    shapes: new Path2D('M477 843A95 95 0 1 1 287 843A95 95 0 1 1 477 843Z'
      + 'M226 373H270V660H226A58 58 0 0 1 168 602V431A58 58 0 0 1 226 373Z'
      + 'M1474 373H1518A58 58 0 0 1 1576 431V602A58 58 0 0 1 1518 660H1474Z'),
    width: 110,   // on the menu, in pixels; the height follows
  };
  function drawLogo(ctx, x, y) {
    const scale = LOGO.width / 1445;
    ctx.save();
    ctx.translate(x - 150 * scale, y - 150 * scale); ctx.scale(scale, scale);
    const colors = ctx.createLinearGradient(170, 0, 1580, 0);
    colors.addColorStop(0, '#22d3ee'); colors.addColorStop(0.5, '#6366f1'); colors.addColorStop(1, '#d946ef');
    ctx.strokeStyle = ctx.fillStyle = colors; ctx.lineWidth = 68;
    ctx.stroke(LOGO.lines); ctx.fill(LOGO.shapes);
    ctx.restore();
  }
  const fmt = s => {
    if (!isFinite(s)) return '--:--';
    s = Math.max(0, Math.floor(s));
    const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, ss = String(s % 60).padStart(2, '0');
    return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
  };
  function drawMenu(ctx, s) {
    ctx.fillStyle = '#16181d'; ctx.fillRect(0, 0, MENU_W, MENU_H);
    ctx.strokeStyle = '#3c4043'; ctx.lineWidth = 6; ctx.strokeRect(3, 3, MENU_W - 6, MENU_H - 6);
    ctx.textBaseline = 'middle';
    if (s.notice) {
      ctx.fillStyle = '#ffb74d'; ctx.font = 'bold 44px Segoe UI, sans-serif'; ctx.textAlign = 'center';
      ctx.fillText(s.notice[0], MENU_W / 2, 110);
      ctx.fillStyle = '#e8e8ea'; ctx.font = '36px Segoe UI, sans-serif';
      ctx.fillText(s.notice[1], MENU_W / 2, 190);
      return;
    }
    ctx.fillStyle = '#e8e8ea'; ctx.font = 'bold 40px Segoe UI, sans-serif'; ctx.textAlign = 'left';
    const turned = s.kind === 'sphere' ? Math.round((((s.yaw || 0) * 180 / Math.PI) % 360 + 540) % 360 - 180) : 0;
    const extra = (s.kind === 'sphere' && Math.abs(s.zoom - 1) > 0.01 ? `   ·   Zoom ${Math.round(s.zoom * 100)}%` : '')
      + (turned ? `   ·   Turned ${turned > 0 ? turned + '° right' : -turned + '° left'}` : '')
      + (s.rot ? `   ·   Rotated ${s.rot * 90}°` : '')
      + (s.stereo && Math.abs(s.depth) > 0.0001 ? `   ·   Depth ${s.depth > 0 ? '+' : ''}${Math.round(s.depth / 0.004)}` : '');
    drawLogo(ctx, 40, 32);
    const status = s.flash || (s.picking ? 'Pick a format' : null) || (s.paused ? '⏸  Paused' : '▶  Playing') + '   ·   ' + s.modeLabel + extra;
    const left = 40 + LOGO.width + 24, room = MENU_W - 600 - left;   // up to the Like button
    for (let px = 40; px > 24 && ctx.measureText(status).width > room; px -= 2) ctx.font = `bold ${px}px Segoe UI, sans-serif`;
    ctx.fillText(status, left, 62);
    ctx.textAlign = 'right'; ctx.font = '38px Segoe UI, sans-serif';
    ctx.fillText(`${fmt(s.time)} / ${fmt(s.duration)}`, MENU_W - 40, 62);
    ctx.fillStyle = s.hover === 'bar' ? '#4a4f58' : '#33363d'; ctx.fillRect(BAR.x, BAR.y, BAR.w, BAR.h);
    ctx.fillStyle = '#1a73e8'; ctx.fillRect(BAR.x, BAR.y, BAR.w * Math.min(1, s.fraction || 0), BAR.h);
    ctx.textAlign = 'center';
    for (const b of BUTTONS.filter(b => b.row < 0)) drawIcon(ctx, b, s, !s.saved);   // !saved: only in the app, on a web page
    if (s.picking) return drawPicker(ctx, s);
    for (const b of BUTTONS.filter(b => b.row >= 0)) {
      const off = (!s.stereo && (b.id === 'dless' || b.id === 'dmore'))   // depth needs a 3D video
        || (!s.canSee && (b.id === 'room' || b.id === 'see'));          // passthrough needs SteamVR support
      const red = b.id === 'exit' || b.id === 'chrome';
      ctx.fillStyle = off ? '#1d1f24' : s.hover === b.id ? (red ? '#c5221f' : '#1a73e8') : (red ? '#5c1f1f' : '#2a2d35');
      ctx.fillRect(b.x, b.y, b.w, b.h);
      const on = (b.id === 'room' && s.room) || (b.id === 'see' && s.see);
      if (on && !off && s.hover !== b.id) { ctx.fillStyle = '#137333'; ctx.fillRect(b.x, b.y, b.w, b.h); }
      ctx.fillStyle = off ? '#555a63' : '#fff'; ctx.font = 'bold 30px Segoe UI, sans-serif';
      const label = b.id === 'play' ? (s.paused ? '▶ Play' : '⏸ Pause')
        : b.id === 'room' ? (s.room ? '🏠 Room: on' : '🏠 Room: off')
        : b.id === 'see' ? (s.see ? '▶ Show video' : '👁 Passthrough')
        : s.sphere && b.id === 'small' ? '➖ Zoom' : s.sphere && b.id === 'big' ? '➕ Zoom' : b.label;
      for (let px = 30; px > 20 && ctx.measureText(label).width > b.w - 24; px -= 2) ctx.font = `bold ${px}px Segoe UI, sans-serif`;
      ctx.fillText(label, b.x + b.w / 2, b.y + b.h / 2);
    }
  }
  // Like / Favourite: no box, just the icon; blue (liked) or red (saved) when on, a soft box on hover.
  function drawIcon(ctx, b, s, off) {
    const on = s.saved && s.saved[b.id];
    if (s.hover === b.id && !off) { ctx.fillStyle = '#2a2d35'; ctx.fillRect(b.x, b.y, b.w, b.h); }
    ctx.fillStyle = off ? '#3c4043' : on ? (b.id === 'like' ? '#7fa6ff' : '#ff5c6c') : '#c8cad0';
    ctx.font = 'bold 44px Segoe UI Symbol, Segoe UI Emoji, sans-serif';
    ctx.fillText(b.id === 'fav' && on ? '♥' : b.label, b.x + b.w / 2, b.y + b.h / 2);
  }
  // The format picker: the current format is outlined.
  function drawPicker(ctx, s) {
    for (const b of PICKS) {
      const current = b.id === 'fmt:' + s.modeId;
      ctx.fillStyle = s.hover === b.id ? '#1a73e8' : '#2a2d35'; ctx.fillRect(b.x, b.y, b.w, b.h);
      if (current) { ctx.strokeStyle = '#8ab4f8'; ctx.lineWidth = 6; ctx.strokeRect(b.x + 3, b.y + 3, b.w - 6, b.h - 6); }
      ctx.fillStyle = '#fff'; ctx.font = 'bold 32px Segoe UI, sans-serif';
      ctx.fillText(b.label, b.x + b.w / 2, b.y + b.h / 2);
    }
  }
  // ---------- controls help card (VR menu ❔ Help, and the ❔ Controls button on the page) ----------
  const HELP_ROWS = [
    ['Point + trigger', 'Click a menu button'],
    ['Trigger (menu hidden)', 'Show this menu'],
    ['Left stick ↑ / ↓', 'Zoom (180°/360°) or screen size'],
    ['Left stick ← / →', 'Back / forward 10 seconds'],
    ['Right stick ← / →', 'Turn the view 30° (180°/360°)'],
    ['Right stick ↑ / ↓', 'Tilt the view up / down (180°/360°)'],
    ['Hold trigger/grip + move', 'Grab the picture and drag it around'],
    ['Click right stick', 'Face the front of the video again'],
    ['⏮ / ⏭', 'Start again (twice quickly: previous video) / next video'],
    ['Format', 'Picture looks wrong? Tap: next format. Hold: pick one'],
    ['👍 / ♡', 'Like / save to Favourites (top right of the menu)'],
    ['⟳ Rotate', 'Sideways picture? Turn it 90° per click'],
    ['Depth − / +', '3D closer / farther'],
    ['🏠 Room', 'Show your room around the video (on / off)'],
    ['👁 Passthrough', 'Hide the video and see only your room'],
    ['✕ Exit VR / ↩ Chrome', 'Leave VR / go to Chrome to send another video'],
    ['🏠 App', 'Back to the app home (your sites and favourites)'],
  ];
  const HELP_W = 1400, HELP_H = 120 + HELP_ROWS.length * 62 + 150;
  const PIN = { x: 50, y: HELP_H - 120, w: 560, h: 84 };   // the "Pin on controllers" switch at the bottom
  function drawHelp(ctx, pinned) {
    ctx.fillStyle = '#16181d'; ctx.fillRect(0, 0, HELP_W, HELP_H);
    ctx.strokeStyle = '#1a73e8'; ctx.lineWidth = 6; ctx.strokeRect(3, 3, HELP_W - 6, HELP_H - 6);
    ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
    ctx.fillStyle = '#fff'; ctx.font = 'bold 50px Segoe UI, sans-serif';
    ctx.fillText('Controls', 50, 70);
    HELP_ROWS.forEach(([k, v], i) => {
      const y = 150 + i * 62;
      if (i % 2 === 0) { ctx.fillStyle = '#1d2027'; ctx.fillRect(30, y - 31, HELP_W - 60, 62); }
      ctx.fillStyle = '#8ab4f8'; ctx.font = 'bold 34px Segoe UI, sans-serif'; ctx.fillText(k, 50, y);
      ctx.fillStyle = '#e8e8ea'; ctx.font = '34px Segoe UI, sans-serif'; ctx.fillText(v, 520, y);
    });
    ctx.fillStyle = pinned ? '#1a73e8' : '#2a2d35'; ctx.fillRect(PIN.x, PIN.y, PIN.w, PIN.h);
    ctx.fillStyle = '#fff'; ctx.font = 'bold 34px Segoe UI, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText(pinned ? '📌 Pinned on controllers: on' : '📌 Pin on controllers', PIN.x + PIN.w / 2, PIN.y + PIN.h / 2);
    ctx.fillStyle = '#9aa0a6'; ctx.font = '28px Segoe UI, sans-serif'; ctx.textAlign = 'right';
    ctx.fillText('Click anywhere else to close', HELP_W - 50, PIN.y + PIN.h / 2);
  }
  // What the pointer is on, on the help card: the pin switch, or anywhere else (closes it).
  function helpTarget(uv) {
    const x = uv.u * HELP_W, y = (1 - uv.v) * HELP_H;
    return { id: x >= PIN.x && x <= PIN.x + PIN.w && y >= PIN.y && y <= PIN.y + PIN.h ? 'pin' : 'helpclose' };
  }

  // ---------- labels pinned on the controllers (Help → Pin on controllers) ----------
  // A small card floating just above each controller, saying what its buttons do right now.
  const LABEL_W = 760, LABEL_H = 300;
  // The lines for one controller. role: 'zoom' (left stick), 'move' (right stick) or 'both' (only one
  // controller). s: what's happening (menu open, picking a format, 180/360 video, dragging).
  function controllerLines(role, s) {
    const trigger = s.picking ? 'Pick a format' : s.menu ? 'Click a button' : 'Show the menu';
    const lines = [['Trigger', trigger], ['Grip', s.dragging ? 'Move your hand to drag' : s.menu ? 'Hide the menu' : 'Show the menu · hold to drag']];
    const zoom = s.sphere ? 'Zoom' : 'Screen size';
    if (role === 'zoom') lines.push(['Stick ↑↓', zoom], ['Stick ←→', 'Back / forward 10 s']);
    if (role === 'move') lines.push(['Stick', s.sphere ? '←→ turn · ↑↓ tilt' : 'Not used here'], ['Stick click', s.sphere ? 'Face the front' : 'Show the menu']);
    if (role === 'both') lines.push(['Stick ↑↓', zoom], ['Stick ←→', s.sphere ? 'Turn the view' : 'Back / forward 10 s']);
    return lines;
  }
  function drawLabel(ctx, lines) {
    ctx.clearRect(0, 0, LABEL_W, LABEL_H);
    ctx.fillStyle = 'rgba(22,24,29,0.92)'; ctx.fillRect(0, 0, LABEL_W, LABEL_H);
    ctx.fillStyle = '#1a73e8'; ctx.fillRect(0, 0, 8, LABEL_H);
    ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
    lines.forEach(([k, v], i) => {
      const y = 40 + i * 72;
      ctx.fillStyle = '#8ab4f8'; ctx.font = 'bold 34px Segoe UI, sans-serif'; ctx.fillText(k, 30, y);
      ctx.fillStyle = '#fff'; ctx.font = '34px Segoe UI, sans-serif'; ctx.fillText(v, 230, y);
    });
  }

  // The help card sits just above the menu, facing you the same way.
  const helpPanel = menu => {
    const w = 1.25, h = w * HELP_H / HELP_W;
    return { c: add(menu.c, menu.u, menu.h / 2 + 0.04 + h / 2), r: menu.r, u: menu.u, n: menu.n, w, h };
  };

  // What the pointer is on: the progress bar, a button (or a format, while picking), or the panel.
  function menuTarget(uv, picking) {
    if (!uv) return null;
    const x = uv.u * MENU_W, y = (1 - uv.v) * MENU_H;
    if (x >= BAR.x && x <= BAR.x + BAR.w && y >= BAR.y - 20 && y <= BAR.y + BAR.h + 20)
      return { id: 'bar', frac: (x - BAR.x) / BAR.w };
    const b = (picking ? [...PICKS, ...BUTTONS.filter(b => b.row < 0)] : BUTTONS).find(b => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h);
    return b ? { id: b.id } : { id: 'panel' };
  }

