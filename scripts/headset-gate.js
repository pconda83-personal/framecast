// Stops a release nobody tried in a headset, so the homepage can say each Framecast version was. Run by release.yml:
//   node scripts/headset-gate.js v1.3.0-beta.1 docs/HEADSET-TESTS.md
// The Beta must have a line there that says "worked". Only a person who wore the headset adds one.
const fs = require('fs');

const tried = (beta, text) =>
  text.split(/\r?\n/).some(line => {
    const cells = line.split('|').map(c => c.trim());
    return cells[1] === beta.replace(/^v/, '') && /^\d{4}-\d{2}-\d{2}$/.test(cells[2] || '') && cells[3] === 'worked';
  });

if (require.main === module) {
  const [beta, file] = process.argv.slice(2);
  if (tried(beta, fs.readFileSync(file, 'utf8'))) console.log(beta + ' was tried in a headset');
  else {
    console.log(`::error::${beta} has no "worked" line in docs/HEADSET-TESTS.md on main. Try it in the headset first.`);
    process.exitCode = 1;
  }
}
module.exports = { tried };
