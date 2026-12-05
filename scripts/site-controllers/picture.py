# The homepage's controller picture: our own drawing of both Steam Frame controllers seen from above
# (outline from outline.js, button spots from SteamVR's layout files), a badge on every button and a
# label beside it. Run: node outline.js, then python picture.py > picture.svg; paste it into site/index.html.
import html, json, os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = json.load(open(os.path.join(HERE, 'outline.json')))
S = 5.4                                  # px per mm
Z0, Z1 = 8, 96                          # the part of the controller shown (mm along it); the handle fades out
W, H = 1600, round((Z1 - Z0) * S) + 90
CX = {'left': 530, 'right': 1070}

def pt(hand, x, z):
    return CX[hand] + x * S, 30 + (z - Z0) * S

# Button spots (mm) from frame_controller_<hand>.json.
POS = {
    'right': {'stick': (-25, 46), 'a': (4, 46), 'b': (12, 38), 'x': (-6, 40), 'y': (2, 32), 'menu': (-13, 32),
              'system': (-5, 59), 'trigger': (-13, 16), 'grip': (-19, 86)},
    'left': {'stick': (25, 46), 'dpad': (-3, 40), 'view': (13, 32), 'system': (5, 59), 'trigger': (13, 16), 'grip': (19, 86)},
}
# Each label: button, badge text, label text, label direction (dx, dy in px from the button).
# Each label: button, what it does (first line, second line). They sit in a column on the outside.
LABELS = {
    'right': [('y', '♡ Favourite', ''), ('b', 'Show / hide menu', 'hold: leave VR'), ('a', 'Play / pause', ''), ('x', '👍 Like', ''),
              ('menu', 'Show / hide menu', 'hold: leave VR'), ('stick', 'Skip 10 s ←→ · volume ↑↓', 'click: reset view'),
              ('trigger', 'Point and click', 'trigger, underneath'), ('grip', 'Hold to look around', 'grip')],
    # The left one's few labels go in this order, which keeps its lines from crossing.
    'left': [('trigger', 'Point and click', 'trigger, underneath'), ('view', 'Controls help', ''),
             ('dpad', '← start again (twice: previous)', '→ next video · ↑↓ format'),
             ('stick', 'Rotate 90° ←→ · size ↑↓', 'click: reset view'), ('grip', 'Hold to look around', 'grip')],
}

def path(hand):
    return 'M' + ' L'.join(f'{x:.1f} {y:.1f}' for x, y in (pt(hand, *p) for p in OUT[hand])) + 'Z'

o = [f'<svg viewBox="0 0 {W} {H}" role="img" aria-labelledby="ctrl-t" class="ctrl-pic">',
     '<title id="ctrl-t">Both Steam Frame controllers from above, with what each button does in Framecast</title>',
     '<defs><linearGradient id="cb" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2a2e38"/><stop offset=".55" stop-color="#191c23"/><stop offset="1" stop-color="#191c23" stop-opacity="0"/></linearGradient>'
     '<linearGradient id="cs" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="rgba(255,255,255,.35)"/><stop offset=".6" stop-color="rgba(255,255,255,.18)"/><stop offset="1" stop-color="rgba(255,255,255,0)"/></linearGradient>'
     '<radialGradient id="bt" cx=".4" cy=".35" r=".7"><stop offset="0" stop-color="#3a3f4b"/><stop offset="1" stop-color="#14161c"/></radialGradient></defs>']
for hand, p in POS.items():
    o.append(f'<path d="{path(hand)}" fill="url(#cb)" stroke="url(#cs)" stroke-width="2"/>')
    lines_at = len(o)   # leader lines go here: over the body, under the buttons
    sx, sy = pt(hand, *p['stick'])
    o.append(f'<circle cx="{sx:.0f}" cy="{sy:.0f}" r="{12*S:.0f}" class="well"/><circle cx="{sx:.0f}" cy="{sy:.0f}" r="{8*S:.0f}" fill="url(#bt)" class="cap"/>'
             f'<circle cx="{sx:.0f}" cy="{sy:.0f}" r="{8*S:.0f}" class="bring"/>')
    for k, word in (('trigger', 'TRIGGER'), ('grip', 'GRIP')):
        x, y = pt(hand, *p[k]); w = len(word) * 9 + 18
        o.append(f'<rect x="{x-w/2:.0f}" y="{y-12:.0f}" width="{w}" height="24" rx="12" class="badge"/><text x="{x:.0f}" y="{y+5:.0f}" class="bt xs2">{word}</text>')
    x, y = pt(hand, *p['system']); o.append(f'<circle cx="{x:.0f}" cy="{y:.0f}" r="{4*S:.0f}" fill="url(#bt)" class="cap dim"/>')
    for k in ('a', 'b', 'x', 'y'):
        if k in p:
            x, y = pt(hand, *p[k]); o.append(f'<circle cx="{x:.0f}" cy="{y:.0f}" r="{4.4*S:.0f}" class="badge"/><text x="{x:.0f}" y="{y+7:.0f}" class="bt">{k.upper()}</text>')
    for k, sym in (('menu', '☰'), ('view', '⧉')):
        if k in p:
            x, y = pt(hand, *p[k]); o.append(f'<rect x="{x-17:.0f}" y="{y-11:.0f}" width="34" height="22" rx="11" class="badge"/><text x="{x:.0f}" y="{y+6:.0f}" class="bt sm">{sym}</text>')
    if 'dpad' in p:
        x, y = pt(hand, *p['dpad']); a, w = 30, 13
        o.append(f'<path d="M{x-w:.0f} {y-a-w:.0f}h{2*w}v{a}h{a}v{2*w}h{-a}v{a}h{-2*w}v{-a}h{-a}v{-2*w}h{a}z" class="badge"/>')
        for dx, dy, s in ((0, -27, '▲'), (0, 33, '▼'), (-29, 5, '◀'), (29, 5, '▶')):
            o.append(f'<text x="{x+dx:.0f}" y="{y+dy:.0f}" class="bt xs">{s}</text>')
    # Labels: top to bottom; buttons further from the column go lower, so lines cross less.
    edge = CX[hand] + (-25 * S - 70 if hand == 'left' else 25 * S + 70)
    items = [(pt(hand, *p[k]), t1, t2) for k, t1, t2 in LABELS[hand]]
    if hand == 'right': items.sort(key=lambda i: i[0][1] + 0.5 * abs(edge - i[0][0]))
    lines, ys = [], []
    for (_, by), t1, t2 in items:
        ys.append(max(by, ys[-1] + 64) if ys else max(by, 40))
    shift = max(0, ys[-1] - (H - 70)); ys = [y - shift for y in ys]
    for ((bx, by), t1, t2), y in zip(items, ys):
        anchor = 'end' if hand == 'left' else 'start'
        tx = edge - 16 if hand == 'left' else edge + 16
        lines.append(f'<path d="M{bx:.0f} {by:.0f} L{edge:.0f} {y:.0f}" class="ln"/><circle cx="{edge:.0f}" cy="{y:.0f}" r="3" class="dot2"/>')
        o.append(f'<text x="{tx:.0f}" y="{y+7:.0f}" text-anchor="{anchor}" class="tt">{html.escape(t1)}</text>')
        if t2: o.append(f'<text x="{tx:.0f}" y="{y+31:.0f}" text-anchor="{anchor}" class="t2">{html.escape(t2)}</text>')
    o[lines_at:lines_at] = lines
    o.append(f'<text x="{CX[hand] + (10 if hand == 'left' else -10) * S:.0f}" y="{H-14}" class="hd">{"LEFT" if hand == "left" else "RIGHT · RUNS THE PLAYER"}</text>')
o.append('</svg>')
sys.stdout.reconfigure(encoding='utf-8')
print('\n'.join(o))
