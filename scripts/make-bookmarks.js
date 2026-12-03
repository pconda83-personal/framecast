// Writes "VR videos bookmarks.html" (Chrome: Bookmarks > Import bookmarks and settings > Bookmarks HTML file).
const fs = require('fs');
const path = require('path');
const { VR_SITES, VR_TOP } = require('../app/vr-videos.js');
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const now = Math.floor(Date.now() / 1000);
const folder = (name, groups, pad) => {
  let s = `${pad}<DT><H3 ADD_DATE="${now}">${esc(name)}</H3>\n${pad}<DL><p>\n`;
  for (const g of groups) {
    s += `${pad}    <DT><H3 ADD_DATE="${now}">${esc(g.group)}</H3>\n${pad}    <DL><p>\n`;
    for (const [n, url] of g.items) s += `${pad}        <DT><A HREF="${esc(url)}" ADD_DATE="${now}">${esc(n)}</A>\n`;
    s += `${pad}    </DL><p>\n`;
  }
  return s + `${pad}</DL><p>\n`;
};
const out = `<!DOCTYPE NETSCAPE-Bookmark-file-1>
<META HTTP-EQUIV="Content-Type" CONTENT="text/html; charset=UTF-8">
<TITLE>Bookmarks</TITLE>
<H1>Bookmarks</H1>
<DL><p>
    <DT><H3 ADD_DATE="${now}">VR Videos</H3>
    <DL><p>
${folder('VR video websites', VR_SITES, '        ')}${folder('Top quality VR videos', VR_TOP, '        ')}    </DL><p>
</DL><p>
`;
const file = path.join(__dirname, '..', 'VR videos bookmarks.html');
fs.writeFileSync(file, out);
console.log('wrote', file);
