// scripts/site-controllers/draw.js: draws the homepage's controller picture. Our own simplified drawing,
// made of plain shapes: no part of Valve's controller model is used, so it isn't under that model's
// non-commercial licence.
// Run:  node scripts/site-controllers/draw.js   (writes the picture into site/index.html)
// What the buttons do comes from page/controls.js; tests/homepage-controls.test.js fails if they differ.
const fs = require('fs');
const path = require('path');

const PAGE = path.join(__dirname, '..', '..', 'site', 'index.html');
const W = 1600, H = 860;
const L = 430, R = W - L, Y0 = 300;   // the middle of each controller's face

const LIKE = 'M7 10v11H4V10zM7 10l4-7a2 2 0 0 1 3 2l-1 5h6a2 2 0 0 1 2 2.3l-1.4 7A2 2 0 0 1 17.6 21H7';
const FAV = 'M12 20s-7-4.5-9-9a4.5 4.5 0 0 1 9-3 4.5 4.5 0 0 1 9 3c-2 4.5-9 9-9 9z';

const text = (x, y, words, anchor = 'middle', cls = 'tt') => `<text x="${x}" y="${y}" text-anchor="${anchor}" class="${cls}">${words}</text>`;
const badge = (x, y, word) => { const w = word.length * 9 + 18; return `<rect x="${x - w / 2}" y="${y - 12}" width="${w}" height="24" rx="12" class="badge"/>${text(x, y + 5, word, 'middle', 'bt xs2')}`; };
// A line from a button through the given points; the last one gets a dot, beside its label.
const line = (...pts) => { const [x, y] = pts.at(-1); return `<path d="M${pts.map(p => p.join(' ')).join('L')}" class="ln"/><circle cx="${x}" cy="${y}" r="3" class="dot2"/>`; };

// The body both hands share, drawn as the left one; the right one is its mirror image.
const body = `<path d="M34 -118C36 -158 52 -172 80 -166C116 -158 138 -128 142 -72Z" class="blue"/>
<path d="M-134 -76A156 140 0 0 1 60 -129" class="bump"/>
<path d="M-70 80C-74 220 -72 340 -58 432C-48 496 48 496 58 432C72 340 74 220 70 80Z" class="body2"/>
<path d="M66 160H78Q92 160 92 176V236Q92 252 78 252H64Z" class="blue"/>
<ellipse rx="150" ry="130" class="body1"/>
<ellipse rx="134" ry="114" cy="-3" class="face"/>
<circle cx="62" cy="14" r="42" class="well"/><circle cx="62" cy="14" r="33" class="blue"/><circle cx="62" cy="10" r="23" class="cap"/>
<circle cx="-44" cy="76" r="15" class="well"/>`;
const icon = (x, y, d) => `<path d="${d}" transform="translate(${x} ${y - 19}) scale(.95)" class="ic"/>`;
const key = (x, y, k) => `<circle cx="${x}" cy="${y}" r="19" class="blue"/>${text(x, y + 7, k, 'middle', 'bt')}`;

// A stick's jobs, at the ends of crossed arrows.
function stick(cx, cy, { up, down, left, right }) {
  const tip = (x, y, turn) => `<path d="M0 0L-8 -6V6Z" transform="translate(${x} ${y}) rotate(${turn})" class="ah"/>`;
  return `<path d="M${cx - 18} ${cy}H${cx + 18}M${cx} ${cy - 18}V${cy + 18}" class="ar"/>` + tip(cx + 24, cy, 0) + tip(cx - 24, cy, 180) + tip(cx, cy - 24, 270) + tip(cx, cy + 24, 90)
    + text(cx, cy - 36, up) + text(cx, cy + 50, down) + text(cx - 34, cy + 7, left, 'end') + text(cx + 34, cy + 7, right, 'start');
}

// The right hand's letter buttons: [letter, x, y] from the middle of the face, and each one's label.
const FACE = [['Y', 72, -50], ['B', 108, -14], ['A', 72, 22], ['X', 36, -14]];

const OUT = 250, IN = OUT + 14;   // the left column's text edge, and its dots; the right column mirrors them
const picture = () => [
  `<svg viewBox="0 0 ${W} ${H}" role="img" aria-labelledby="ctrl-t" class="ctrl-pic">`,
  '<title id="ctrl-t">Both Steam Frame controllers, with what each button does in Framecast</title>',
  '<defs><linearGradient id="cg1" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#4A5266"/><stop offset="1" stop-color="#1B202B"/></linearGradient>',
  '<linearGradient id="cg2" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#1A1F2A"/><stop offset=".4" stop-color="#3B4354"/><stop offset="1" stop-color="#141821"/></linearGradient>',
  '<linearGradient id="cg3" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#5A8FFF"/><stop offset="1" stop-color="#2F66DE"/></linearGradient></defs>',
  `<g transform="translate(${L} ${Y0})">${body}`,
  '<path d="M-86 -52H-58V-24H-30V4H-58V32H-86V4H-114V-24H-86Z" class="blue pad"/><rect x="4" y="-84" width="40" height="17" rx="8.5" class="well"/></g>',
  `<g transform="translate(${R} ${Y0})"><g transform="scale(-1 1)">${body}</g>`,
  `<rect x="-44" y="-84" width="40" height="17" rx="8.5" class="blue"/>${text(-24, -70, '☰', 'middle', 'bt xs2')}`,
  FACE.map(([k, x, y]) => key(x, y, k)).join('') + '</g>',
  // left hand
  line([L - 70, 176], [IN, 90]), badge(OUT - 36, 56, 'BUMPER'), text(OUT, 90, 'Full passthrough', 'end'), text(OUT, 113, 'hide / show video', 'end', 't2'),
  line([L - 100, 290], [IN, 262]), badge(OUT - 31.5, 192, 'D-PAD'), text(OUT, 230, '↑ Next format', 'end'), text(OUT, 262, '↓ Previous format', 'end'),
  text(OUT, 294, '← Start over', 'end'), text(OUT, 317, 'twice: previous video', 'end', 't2'), text(OUT, 349, '→ Next video', 'end'),
  // right hand
  line([R + 70, 176], [W - IN, 90]), badge(W - OUT + 36, 56, 'BUMPER'), text(W - OUT, 90, 'Background passthrough', 'start'), text(W - OUT, 113, 'your room, on / off', 'start', 't2'),
  line([R + 72, 250], [W - IN, 205]), icon(W - OUT, 212, FAV), text(W - OUT + 30, 212, 'Favourite', 'start'),
  line([R + 108, 286], [W - IN, 271]), text(W - OUT, 278, 'Show / hide menu', 'start'), text(W - OUT, 301, 'hold: leave VR', 'start', 't2'),
  line([R + 72, 322], [W - IN, 347]), text(W - OUT, 354, 'Play / pause', 'start'),
  line([R + 36, 305], [R + 36, 413], [W - IN, 413]), icon(W - OUT, 420, LIKE), text(W - OUT + 30, 420, 'Like', 'start'),
  // both, in the middle
  badge(W / 2, 82, 'TRIGGERS'), text(W / 2, 117, 'Point and click'), line([L + 96, 152], [712, 110]), line([R - 96, 152], [W - 712, 110]),
  text(W / 2, 217, 'Show / hide menu'), text(W / 2, 240, 'hold: leave VR', 'middle', 't2'), line([R - 46, 224], [896, 212]),
  text(W / 2, 312, 'Reset view'), text(W / 2, 335, 'click stick', 'middle', 't2'), line([L + 62, 310], [732, 306]), line([R - 62, 310], [W - 732, 306]),
  stick(676, 440, { up: 'Larger screen', down: 'Smaller screen', left: '⟲ Turn 90°', right: '⟳ Turn 90°' }),
  stick(944, 440, { up: '🔊 Volume up', down: '🔉 Volume down', left: '⏪ 10 s', right: '10 s ⏩' }),
  badge(W / 2, 600, 'GRIPS'), text(W / 2, 635, 'Hold to look around'), line([L + 88, 510], [690, 628]), line([R - 88, 510], [W - 690, 628]),
  text(L, 840, 'LEFT', 'middle', 'hd'), text(R, 840, 'RIGHT · RUNS THE PLAYER', 'middle', 'hd'),
  '</svg>',
].join('\n');

module.exports = { picture };
if (require.main === module) {
  const page = fs.readFileSync(PAGE, 'utf8'), old = /<svg [^>]*class="ctrl-pic">[\s\S]*?<\/svg>/;
  if (!old.test(page)) throw new Error('no controller picture in site/index.html');
  fs.writeFileSync(PAGE, page.replace(old, () => picture()));
  console.log('wrote the controller picture into site/index.html');
}
