// Adds to (or checks) the list of what Framecast never shares or lists (app/blocked.js), without writing any name into the code:
//   node scripts/block.js site <name> ...    a whole site
//   node scripts/block.js part <text> ...    any site with this text in its name (3 to 8 letters)
//   node scripts/block.js word <word> ...    a word in a title or web address
//   node scripts/block.js check <link> [title]   is it blocked?
//   node scripts/block.js                    only writes the like counter's copy again
// Then: npm run verify, and put the counter online (scripts/counter.js deploy). For one video, use scripts/counter.js block.
const fs = require('fs');
const path = require('path');

const FILE = path.join(__dirname, '..', 'app', 'blocked.js');
const COPY = path.join(__dirname, '..', 'cloud', 'likes', 'blocked.mjs');
const LISTS = { site: 'BLOCKED_SITES', part: 'BLOCKED_PARTS', word: 'BLOCKED_WORDS' };

// The counter's copy: the same text, with the exports the way Cloudflare wants them.
const counterCopy = source =>
  '// A copy of app/blocked.js for the like counter, written by scripts/block.js. Change that one, not this.\n' +
  source
    .replace(/\r\n/g, '\n')
    .replace(/\nif \(typeof module[^]*$/, '\nexport { isBlockedSite, isBlocked, canBeShared, hideBlockedSites };\n');

// The source with these names added to one list, as codes.
function add(source, list, names) {
  const { blockedCode } = require('../app/blocked');
  return source.replace(new RegExp(`(const ${list} = new Set\\(\\[)([^\\]]*)`), (all, start, now) => {
    const codes = new Set([...now.matchAll(/'(\w+)'/g)].map(m => m[1]));
    for (const n of names) codes.add(blockedCode(n));
    return (
      start +
      [...codes]
        .sort()
        .map(c => `'${c}'`)
        .join(', ')
    );
  });
}

if (require.main === module) {
  const [what, ...rest] = process.argv.slice(2);
  if (what === 'check') {
    console.log(require('../app/blocked').isBlocked({ url: rest[0], title: rest[1] }) ? 'blocked' : 'not blocked');
  } else if (what && !LISTS[what]) {
    console.log('Use: site, part, word or check (see the top of this file)');
    process.exitCode = 1;
  } else {
    let source = fs.readFileSync(FILE, 'utf8');
    if (what) source = add(source, LISTS[what], rest);
    fs.writeFileSync(FILE, source);
    fs.writeFileSync(COPY, counterCopy(source));
    console.log(what ? `Added ${rest.length} to ${LISTS[what]}` : 'Wrote the copy for the like counter');
  }
}
module.exports = { add, counterCopy, FILE, COPY };
