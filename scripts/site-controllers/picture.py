# The homepage's controller picture: our own drawing of both Steam Frame controllers seen from above
# (outline from outline.js, button spots from SteamVR's layout files), a badge on every button and a
# label beside it. Run: node outline.js, then python picture.py > picture.svg; paste it into site/index.html.
import html, json, math, os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
OUTLINE = json.load(open(os.path.join(HERE, 'outline.json')))
S = 5.0                                   # px per mm
FLAT, RISE = 0.74, 0.67                   # seen from 48° above: lengths shrink, heights show
YAW = {'left': 0.14, 'right': -0.14}      # tops turned a little outward, as you hold them (radians)
THICK = 22                                # body thickness, mm
W, H = 1600, 760
CX = {'left': 540, 'right': 1060}
TOP = 30

def pt(hand, x, z, h=0):
    """Screen point of (x across, z along, h up) in mm on this controller."""
    c, s = math.cos(YAW[hand]), math.sin(YAW[hand])
    z -= 60   # turn around the middle of the head
    x, z = x * c - z * s, x * s + z * c
    return CX[hand] + x * S, TOP + (z + 60) * S * FLAT - h * S * RISE + THICK * S * RISE

# Button spots (mm) from frame_controller_<hand>.json; the face is the round head the buttons sit in.
POS = {
    'right': {'stick': (-25, 46), 'a': (4, 46), 'b': (12, 38), 'x': (-6, 40), 'y': (2, 32), 'menu': (-13, 32),
              'system': (-5, 59), 'trigger': (-13, 16), 'grip': (-19, 88), 'face': (-11, 45)},
    'left': {'stick': (25, 46), 'dpad': (-3, 40), 'view': (13, 32), 'system': (5, 59), 'trigger': (13, 16),
             'grip': (19, 88), 'face': (11, 45)},
}
# Each label: button, what it does (first line, second line). They sit in a column on the outside.
LABELS = {
    'right': [('y', '♡ Favourite', ''), ('b', 'Show / hide menu', 'hold: leave VR'), ('a', 'Play / pause', ''),
              ('x', '👍 Like', ''), ('menu', 'Show / hide menu', 'hold: leave VR'),
              ('stick', 'Skip 10 s ←→ · volume ↑↓', 'click: reset view'),
              ('trigger', 'Point and click', 'trigger, underneath'), ('grip', 'Hold to look around', 'grip')],
    # The left one's few labels go in this order, which keeps its lines from crossing.
    'left': [('trigger', 'Point and click', 'trigger, underneath'), ('view', 'Controls help', ''),
             ('dpad', '← start again (twice: previous)', '→ next video · ↑↓ format'),
             ('stick', 'Rotate 90° ←→ · size ↑↓', 'click: reset view'), ('grip', 'Hold to look around', 'grip')],
}

def simplify(a, eps):
    """Douglas-Peucker: drop points closer than eps (mm) to the line through their neighbours."""
    if len(a) < 3: return a
    s, f = a[0], a[-1]
    L = math.hypot(f[0] - s[0], f[1] - s[1]) or 1
    d = [abs((f[0] - s[0]) * (s[1] - q[1]) - (s[0] - q[0]) * (f[1] - s[1])) / L for q in a[1:-1]]
    i = max(range(len(d)), key=d.__getitem__) + 1
    return simplify(a[:i + 1], eps)[:-1] + simplify(a[i:], eps) if d[i - 1] > eps else [s, f]

def smooth_path(hand, h=0):
    """The outline as a smooth closed curve (Catmull-Rom through the simplified points)."""
    raw = OUTLINE[hand]
    half = len(raw) // 2
    p = simplify(raw[:half + 1], 1.4)[:-1] + simplify(raw[half:], 1.4)[:-1]
    p = [pt(hand, *q, h) for q in p]
    n, d = len(p), [f'M{p[0][0]:.1f} {p[0][1]:.1f}']
    for i in range(n):
        p0, p1, p2, p3 = p[i - 1], p[i], p[(i + 1) % n], p[(i + 2) % n]
        c1 = (p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6)
        c2 = (p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6)
        d.append(f'C{c1[0]:.1f} {c1[1]:.1f} {c2[0]:.1f} {c2[1]:.1f} {p2[0]:.1f} {p2[1]:.1f}')
    return ' '.join(d) + 'Z'

o = [f'<svg viewBox="0 0 {W} {H}" role="img" aria-labelledby="ctrl-t" class="ctrl-pic">',
     '<title id="ctrl-t">Both Steam Frame controllers from above, with what each button does in Framecast</title>',
     '<defs>'
     '<linearGradient id="cg-body" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3b404c"/><stop offset=".45" stop-color="#262a33"/><stop offset="1" stop-color="#16181e"/></linearGradient>'
     '<radialGradient id="cg-sheen" cx=".35" cy=".12" r=".45"><stop offset="0" stop-color="#fff" stop-opacity=".16"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>'
     '<radialGradient id="cg-face" cx=".5" cy=".4" r=".6"><stop offset="0" stop-color="#1f222a"/><stop offset=".85" stop-color="#16181e"/><stop offset="1" stop-color="#0e1014"/></radialGradient>'
     '<radialGradient id="cg-well" cx=".5" cy=".5" r=".5"><stop offset=".7" stop-color="#07080b"/><stop offset="1" stop-color="#1c1f26"/></radialGradient>'
     '<radialGradient id="cg-cap" cx=".4" cy=".3" r=".75"><stop offset="0" stop-color="#4a505d"/><stop offset=".6" stop-color="#2a2e37"/><stop offset="1" stop-color="#15171c"/></radialGradient>'
     '<radialGradient id="cg-blue" cx=".4" cy=".3" r=".8"><stop offset="0" stop-color="#7aa5ff"/><stop offset=".55" stop-color="#3E7BFA"/><stop offset="1" stop-color="#2452c4"/></radialGradient>'
     '<filter id="cg-shadow" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="14"/></filter>'
     '<filter id="cg-drop" x="-50%" y="-50%" width="200%" height="200%"><feDropShadow dx="0" dy="2" stdDeviation="2" flood-color="#000" flood-opacity=".6"/></filter>'
     '</defs>']

def gloss(x, y, rx, ry):
    """A soft highlight on the top of a rounded button."""
    return f'<ellipse cx="{x:.0f}" cy="{y - ry * .45:.0f}" rx="{rx * .62:.0f}" ry="{ry * .38:.0f}" fill="#fff" opacity=".28"/>'

for hand, p in POS.items():
    body = smooth_path(hand, THICK)
    o.append(f'<path d="{smooth_path(hand, 0)}" fill="#000" opacity=".7" filter="url(#cg-shadow)" transform="translate(0 18)"/>')
    for i in range(0, THICK, 2):   # the side wall, darker toward the bottom
        g = 14 + i * 1.1
        o.append(f'<path d="{smooth_path(hand, i)}" fill="rgb({g:.0f},{g + 2:.0f},{g + 6:.0f})"/>')
    o.append(f'<path d="{body}" fill="url(#cg-body)" stroke="rgba(255,255,255,.28)" stroke-width="1.5"/>')
    o.append(f'<path d="{body}" fill="url(#cg-sheen)"/>')
    T = THICK
    fx, fy = pt(hand, *p['face'], T)
    o.append(f'<ellipse cx="{fx:.0f}" cy="{fy:.0f}" rx="{30 * S:.0f}" ry="{27 * S * FLAT:.0f}" fill="url(#cg-face)" stroke="rgba(0,0,0,.6)" stroke-width="2"/>'
             f'<ellipse cx="{fx:.0f}" cy="{fy + 2:.0f}" rx="{30 * S:.0f}" ry="{27 * S * FLAT:.0f}" fill="none" stroke="rgba(255,255,255,.07)" stroke-width="1.5"/>')
    lines_at = len(o)   # leader lines go here: over the body, under the buttons
    # Buttons stand up from the face as short cylinders: a dark side, then the lit top.
    def cylinder(x, z, r, h, top, side='#0b0c10', extra=''):
        bx, by = pt(hand, x, z, T)
        tx, ty = pt(hand, x, z, T + h)
        ry = r * S * FLAT
        return (f'<path d="M{bx - r * S:.1f} {by:.1f} L{tx - r * S:.1f} {ty:.1f} A{r * S:.1f} {ry:.1f} 0 0 1 {tx + r * S:.1f} {ty:.1f} '
                f'L{bx + r * S:.1f} {by:.1f} A{r * S:.1f} {ry:.1f} 0 0 1 {bx - r * S:.1f} {by:.1f}Z" fill="{side}"/>'
                f'<ellipse cx="{tx:.1f}" cy="{ty:.1f}" rx="{r * S:.1f}" ry="{ry:.1f}" fill="{top}" {extra}/>'), (tx, ty)
    tops = {}
    # Thumbstick: a well in the face, a tall cap with a grip ring, a blue ring marking it.
    sx, sz = p['stick']
    wx, wy = pt(hand, sx, sz, T)
    o.append(f'<ellipse cx="{wx:.1f}" cy="{wy:.1f}" rx="{12.5 * S:.0f}" ry="{12.5 * S * FLAT:.0f}" fill="url(#cg-well)"/>')
    shaft, _ = cylinder(sx, sz, 4, 6, '#111318')
    cap, (cx2, cy2) = cylinder(sx, sz, 9, 6, 'url(#cg-cap)', '#1a1d24', 'stroke="#3E7BFA" stroke-width="4"')
    o.append(shaft + cap)
    o.append(f'<ellipse cx="{cx2:.1f}" cy="{cy2:.1f}" rx="{6.4 * S:.0f}" ry="{6.4 * S * FLAT:.0f}" fill="none" stroke="rgba(0,0,0,.45)" stroke-width="3" stroke-dasharray="2 4"/>')
    tops['stick'] = (cx2, cy2)
    # Steam button: SteamVR's, so it stays plain.
    c, tops['system'] = cylinder(*p['system'], 4, 2, 'url(#cg-cap)'); o.append(c)
    for k in ('a', 'b', 'x', 'y'):
        if k in p:
            c, (x, y) = cylinder(*p[k], 4.6, 3.5, 'url(#cg-blue)', '#1d3f9a')
            o.append(c + gloss(x, y, 4.6 * S, 4.6 * S * FLAT) + f'<text x="{x:.0f}" y="{y + 6:.0f}" class="bt">{k.upper()}</text>')
            tops[k] = (x, y)
    for k, sym in (('menu', '☰'), ('view', '⧉')):
        if k in p:
            c, (x, y) = cylinder(*p[k], 3.2, 2, 'url(#cg-blue)', '#1d3f9a')
            o.append(c + f'<text x="{x:.0f}" y="{y + 5:.0f}" class="bt sm">{sym}</text>'); tops[k] = (x, y)
    if 'dpad' in p:
        dx, dz = p['dpad']; a, w = 5.4, 2.4   # mm: arm length, half width
        cross = [(-w, -a - w), (w, -a - w), (w, -w), (a + w, -w), (a + w, w), (w, w), (w, a + w), (-w, a + w), (-w, w), (-a - w, w), (-a - w, -w), (-w, -w)]
        for h, fill in ((T, '#1d3f9a'), (T + 1, '#1d3f9a'), (T + 2, '#1d3f9a'), (T + 3, 'url(#cg-blue)')):
            o.append('<path d="M' + ' L'.join('{:.1f} {:.1f}'.format(*pt(hand, dx + u, dz + v, h)) for u, v in cross) + f'Z" fill="{fill}"/>')
        for u, v, sym in ((0, -a, '▲'), (0, a, '▼'), (-a, 0, '◀'), (a, 0, '▶')):
            x, y = pt(hand, dx + u, dz + v, T + 3); o.append(f'<text x="{x:.0f}" y="{y + 4:.0f}" class="bt xs">{sym}</text>')
        tops['dpad'] = pt(hand, dx, dz, T + 3)
    # Trigger (under the front) and grip (on the side): badges on the edge.
    for k, word, h in (('trigger', 'TRIGGER', T), ('grip', 'GRIP', T * 0.5)):
        x, y = pt(hand, p[k][0], 11 if k == 'trigger' else p[k][1], h); w = len(word) * 9 + 18
        o.append(f'<rect x="{x - w / 2:.0f}" y="{y - 12:.0f}" width="{w}" height="24" rx="12" fill="url(#cg-blue)" filter="url(#cg-drop)"/>'
                 f'<text x="{x:.0f}" y="{y + 5:.0f}" class="bt xs2">{word}</text>')
        tops[k] = (x, y)
    # Labels: a column on the outside; lines run from each button to its label.
    edge = CX[hand] + (-25 * S - 80 if hand == 'left' else 25 * S + 80)
    items = [(tops[k], t1, t2) for k, t1, t2 in LABELS[hand]]
    if hand == 'right': items.sort(key=lambda i: i[0][1] + 0.5 * abs(edge - i[0][0]))
    lines, ys = [], []
    for (_, by), *_ in items:
        ys.append(max(by, ys[-1] + 60) if ys else max(by, 40))
    for ((bx, by), t1, t2), y in zip(items, ys):
        anchor = 'end' if hand == 'left' else 'start'
        tx = edge - 16 if hand == 'left' else edge + 16
        lines.append(f'<path d="M{bx:.0f} {by:.0f} L{edge:.0f} {y:.0f}" class="ln"/><circle cx="{edge:.0f}" cy="{y:.0f}" r="3" class="dot2"/>')
        o.append(f'<text x="{tx:.0f}" y="{y + 7:.0f}" text-anchor="{anchor}" class="tt">{html.escape(t1)}</text>')
        if t2: o.append(f'<text x="{tx:.0f}" y="{y + 31:.0f}" text-anchor="{anchor}" class="t2">{html.escape(t2)}</text>')
    o[lines_at:lines_at] = lines
    o.append(f'<text x="{CX[hand]:.0f}" y="{H - 12}" class="hd">{"LEFT" if hand == "left" else "RIGHT · RUNS THE PLAYER"}</text>')
o.append('</svg>')
sys.stdout.reconfigure(encoding='utf-8')
print('\n'.join(o))
