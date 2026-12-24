// What makes the Beta's extension safe beside plain Framecast's in one Chrome (scripts/build-release.js).
// Both put Framecast's player into every site you allow. With the same names inside the page, one would find
// the other's player and answer its questions. So the Beta's files use names of their own, and its button is purple.
const fs = require('fs');
const path = require('path');

const ICONS = path.join(__dirname, '..', 'design', 'beta-icons'); // the Framecast button in purple
const ownNames = text => text.replace(/xrvp/g, 'xrvpbeta').replace(/framecast-(player|relay)/g, 'framecast-beta-$1');

// dir: the built extension folder, with player.js already made.
function setApart(dir) {
  for (const f of ['background.js', 'relay.js', 'player.js']) {
    const file = path.join(dir, f);
    fs.writeFileSync(
      file,
      ownNames(fs.readFileSync(file, 'utf8')).replace("const TITLE = 'Framecast:", "const TITLE = 'Framecast Beta:"),
    );
  }
  for (const icon of fs.readdirSync(ICONS)) fs.copyFileSync(path.join(ICONS, icon), path.join(dir, icon));
}
module.exports = { ownNames, setApart };
