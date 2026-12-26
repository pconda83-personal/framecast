// Makes site/privacy.html (framecastvr.com/privacy.html) from PRIVACY.md, so the policy is written in one place.
//   node scripts/make-privacy-page.js      after changing PRIVACY.md (tests/homepage-privacy.test.js fails until then)
// Knows only the Markdown the policy uses: headings, paragraphs, "- " lists, bold, italic, code and links.
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');

const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const slug = s =>
  s
    .toLowerCase()
    .replace(/[^\w\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-'); // as GitHub does, for links like #likes
const inline = s =>
  s
    .split(/(`[^`]+`)/)
    .map(part =>
      /^`.*`$/.test(part)
        ? `<code>${esc(part.slice(1, -1))}</code>`
        : esc(part)
            .replace(/&lt;(https:[^\s&]+)&gt;/g, '<a href="$1">$1</a>')
            .replace(/&lt;([\w.]+@[\w.]+)&gt;/g, '<a href="mailto:$1">$1</a>')
            .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2">$1</a>')
            .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')
            .replace(/\*(.+?)\*/g, '<i>$1</i>'),
    )
    .join('');

function toHtml(md) {
  return md
    .replace(/\r\n/g, '\n')
    .trim()
    .split(/\n\s*\n/)
    .flatMap(block => {
      const h = /^(#{1,3}) (.+)$/.exec(block);
      if (h) return `<h${h[1].length} id="${slug(h[2])}">${inline(h[2])}</h${h[1].length}>`;
      const lines = block.split('\n'),
        first = lines.findIndex(l => l.startsWith('- '));
      if (first < 0) return `<p>${inline(lines.join(' '))}</p>`;
      return [
        ...(first ? [`<p>${inline(lines.slice(0, first).join(' '))}</p>`] : []),
        '<ul>\n' +
          lines
            .slice(first)
            .map(l => `  <li>${inline(l.replace(/^- /, ''))}</li>`)
            .join('\n') +
          '\n</ul>',
      ];
    })
    .join('\n');
}

const page = md => `<!DOCTYPE html>
<!-- Made from PRIVACY.md by scripts/make-privacy-page.js. Change PRIVACY.md, not this file. -->
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Privacy policy · Framecast</title>
<meta name="description" content="What the Framecast app and Chrome extension read, what they send, and how to turn it off.">
<link rel="canonical" href="https://framecastvr.com/privacy.html">
<link rel="icon" href="img/icon.png">
<style>
@font-face { font-family: Inter; src: url(fonts/InterVariable.woff2) format('woff2'); font-weight: 100 900; font-display: swap; }
* { box-sizing: border-box; }
body { margin: 0; background: #07080C; color: rgba(236,239,245,.8); font: 17px/1.65 Inter, system-ui, sans-serif; -webkit-font-smoothing: antialiased; overflow-wrap: break-word; }
.wrap { width: min(760px, 100% - 40px); margin: 0 auto; }
header { border-bottom: 1px solid rgba(255,255,255,.09); }
header .wrap { height: 64px; display: flex; align-items: center; justify-content: space-between; }
.brand { display: flex; align-items: center; gap: 10px; font-weight: 700; font-size: 18px; color: #F4F5F7; text-decoration: none; }
.brand img { height: 26px; }
.brand .name { height: 1.25em; }
main { padding: 56px 0 80px; }
h1, h2, h3, b { color: #F4F5F7; }
h1, h2, h3 { line-height: 1.2; letter-spacing: -.02em; scroll-margin-top: 20px; }
h1 { font-size: clamp(36px, 7vw, 52px); margin: 0 0 12px; }
h2 { font-size: 28px; margin: 52px 0 12px; }
h3 { font-size: 20px; margin: 34px 0 8px; }
p, ul { margin: 0 0 16px; }
ul { padding-left: 24px; } li { margin-bottom: 8px; }
a { color: #8AB4FF; }
code { font-size: .88em; padding: 2px 6px; border-radius: 6px; background: rgba(255,255,255,.08); overflow-wrap: anywhere; }
</style>
</head>
<body>
<header><div class="wrap"><a class="brand" href="./"><img src="logo.svg" alt=""><img class="name" src="img/name.webp" alt="Framecast"></a><a href="./">Home</a></div></header>
<main class="wrap">
${toHtml(md)}
</main>
</body>
</html>
`;

const make = () => page(fs.readFileSync(path.join(ROOT, 'PRIVACY.md'), 'utf8'));
module.exports = { make };
if (require.main === module) {
  fs.writeFileSync(path.join(ROOT, 'site', 'privacy.html'), make());
  console.log('made site/privacy.html');
}
