// Makes "<app name>.exe" for a release (scripts/build-release.js calls it):
//  1. a copy of the Node.js running this script, its old signature removed (it no longer matches),
//     with app/starter.js built in, as a Node "single executable application"
//     (nodejs.org/api/single-executable-applications.html);
//  2. our icon, name and version in its file details (what Explorer and Task Manager show);
//  3. marked as a Windows (not console) program, so no black window opens.
// In this order: the tool that builds the starter in (postject) misreads an exe whose file details
// changed ("Relocation corrupted") or that still has its signature ("signature seems corrupted").
// Unsigned: Windows SmartScreen may say "unknown publisher" for a download (code signing costs money:
// the owner's decision, docs/history/HARDENING.md step 3).
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.join(__dirname, '..');

async function makeExe({ out, name, version, icon = path.join(ROOT, 'app', 'framecast.ico') }) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'xrvp-exe-'));
  try {
    // 1: the starter script, built into a copy of Node without its signature
    const ResEdit = await require('resedit/cjs').load();
    fs.writeFileSync(
      out,
      Buffer.from(ResEdit.NtExecutable.from(fs.readFileSync(process.execPath), { ignoreCert: true }).generate()),
    );
    const blob = path.join(tmp, 'starter.blob');
    fs.writeFileSync(
      path.join(tmp, 'sea.json'),
      JSON.stringify({
        main: path.join(ROOT, 'app', 'starter.js'),
        output: blob,
        disableExperimentalSEAWarning: true,
      }),
    );
    execFileSync(process.execPath, ['--experimental-sea-config', path.join(tmp, 'sea.json')], { stdio: 'ignore' });
    await require('postject').inject(out, 'NODE_SEA_BLOB', fs.readFileSync(blob), {
      sentinelFuse: 'NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2',
    });

    // 2: icon and file details
    const exe = ResEdit.NtExecutable.from(fs.readFileSync(out), { ignoreCert: true });
    const res = ResEdit.NtExecutableResource.from(exe);
    const group = ResEdit.Resource.IconGroupEntry.fromEntries(res.entries)[0];
    const iconFile = ResEdit.Data.IconFile.from(fs.readFileSync(icon));
    ResEdit.Resource.IconGroupEntry.replaceIconsForResource(
      res.entries,
      group.id,
      group.lang,
      iconFile.icons.map(i => i.data),
    );
    const info = ResEdit.Resource.VersionInfo.fromEntries(res.entries)[0];
    const [a, b, c] = version.split(/[.-]/).map(Number);
    const beta = Number((/-beta\.(\d+)$/.exec(version) || [])[1] || 0);
    for (const lang of info.getAllLanguagesForStringValues()) {
      info.setStringValues(lang, {
        FileDescription: name,
        ProductName: name,
        CompanyName: 'Framecast contributors',
        OriginalFilename: name + '.exe',
        InternalName: name,
        FileVersion: version,
        ProductVersion: version,
        LegalCopyright: 'MIT License; includes Node.js (MIT License)',
      });
    }
    info.setFileVersion(a, b, c, beta);
    info.setProductVersion(a, b, c, beta);
    info.outputToResourceEntries(res.entries);
    res.outputResource(exe);
    fs.writeFileSync(out, Buffer.from(exe.generate()));

    // 3: Windows program, not console (the "Subsystem" field of the PE header: 3 console → 2 Windows)
    const fd = fs.openSync(out, 'r+');
    try {
      const head = Buffer.alloc(4096);
      fs.readSync(fd, head, 0, 4096, 0);
      const pe = head.readUInt32LE(0x3c);
      if (head.toString('latin1', pe, pe + 4) !== 'PE\0\0') throw new Error('not a Windows program');
      const subsystem = pe + 24 + 68;
      if (head.readUInt16LE(subsystem) !== 3) throw new Error('unexpected subsystem ' + head.readUInt16LE(subsystem));
      const two = Buffer.alloc(2);
      two.writeUInt16LE(2);
      fs.writeSync(fd, two, 0, 2, subsystem);
    } finally {
      fs.closeSync(fd);
    }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
  return out;
}

module.exports = { makeExe };

// By hand: node scripts/make-exe.js "<out.exe>"   (a test exe, for trying it out)
if (require.main === module) {
  const out = process.argv[2] || path.join(ROOT, 'dist', 'Framecast.exe');
  fs.mkdirSync(path.dirname(out), { recursive: true });
  makeExe({ out, name: 'Framecast', version: require('../package.json').version }).then(
    f => console.log('made', f),
    e => {
      console.error(e);
      process.exit(1);
    },
  );
}
