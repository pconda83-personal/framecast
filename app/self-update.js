// The Update button on the home page: gets the new version, checks it, and puts it in this app's folder.
//
//   1. install(), in the running app: downloads the release's ZIP from GitHub, checks it is exactly the file GitHub
//      published (its SHA-256), unpacks it in <app folder>\.update\new, and has the new exe check itself.
//   2. It starts that new exe with --finish-update=<app folder> and closes.
//   3. finish(), in the new exe: swaps the files, then starts the app from its usual folder. If a file can't be
//      moved, everything goes back as it was and the old version opens again.
//   4. cleanUp(), at the next start: deletes .update, the old version with it.
//
// The folder stays the same, so shortcuts, the extension's helper and the folder Chrome reads the extension from
// (extension/background.js reloads it) all keep working. Your settings are in %LOCALAPPDATA%, not here.
// Nothing is downloaded until you press Update.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { spawn } = require('child_process');
const { CHANNEL, ROOT } = require('./paths');
const { log } = require('./log');
const { run } = require('./run');
const updates = require('./updates');

const WORK = '.update'; // in the app's folder: files can only be swapped quickly on the same disk
const LONGEST_MS = 20 * 60000; // for the whole download
const HELD_MS = 15000; // how long a file that is still in use may hold things up
const TAR = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe'); // Windows' own; it reads ZIPs
const wait = ms => new Promise(r => setTimeout(r, ms));

// What the home page shows while it works (the app's 'updateprogress').
let now = { step: 'idle', percent: 0 };
const progress = () => now;

// Downloads file ({ url, size, sha256 }: app/updates.js) to `to`. Throws unless it is exactly the published file.
async function download(file, to, { get = fetch } = {}) {
  const res = await get(file.url, { signal: AbortSignal.timeout(LONGEST_MS) });
  if (!res.ok) throw new Error('GitHub answered ' + res.status);
  const hash = crypto.createHash('sha256');
  const out = await fs.promises.open(to, 'w');
  let got = 0;
  try {
    for await (const chunk of res.body) {
      got += chunk.length;
      if (got > file.size) break; // not the file GitHub described
      hash.update(chunk);
      await out.writeFile(chunk);
      now = { step: 'download', percent: Math.floor((100 * got) / file.size) };
    }
  } finally {
    await out.close();
  }
  if (got !== file.size || hash.digest('hex') !== file.sha256)
    throw new Error('the download is not the file GitHub published');
}

// Unpacks the ZIP into dir, and answers the new app's folder in it.
async function unpack(zip, dir) {
  fs.mkdirSync(dir, { recursive: true });
  const { code, why } = await run(TAR, ['-xf', zip, '-C', dir], { ms: 3 * 60000 });
  if (code) throw new Error('could not unpack it: ' + why);
  return path.join(dir, CHANNEL.name);
}

const exeIn = dir => path.join(dir, CHANNEL.name + '.exe');

// The new exe looks at itself (app/starter.js --selftest): the right version, and it runs on this PC.
async function checkItself(dir, version) {
  const { out, why } = await run(exeIn(dir), ['--selftest'], { ms: 60000 });
  let found = {};
  try {
    found = JSON.parse(out);
  } catch {}
  if (!found.ok || found.version !== version || found.channel !== CHANNEL.id)
    throw new Error('the new version did not pass its self-check ' + (found.error || why));
}

const startExe = (exe, args, env = process.env) =>
  spawn(exe, args, { detached: true, stdio: 'ignore', windowsHide: true, cwd: path.dirname(exe), env }).unref();

// Pressed: gets latest ({ version, file }) ready and starts it. Answers 'restarting' (this copy must close now),
// 'busy', or why it didn't work: nothing has changed then. The options stand in for GitHub and the exe in tests.
async function install(latest, { root = ROOT, get, check = checkItself, start = startExe } = {}) {
  if (now.step !== 'idle') return 'busy';
  const work = path.join(root, WORK);
  now = { step: 'download', percent: 0 };
  try {
    log('update: downloading', latest.version);
    fs.rmSync(work, { recursive: true, force: true });
    fs.mkdirSync(work);
    const zip = path.join(work, 'new.zip');
    await download(latest.file, zip, { get });
    now = { step: 'check', percent: 100 };
    const fresh = await unpack(zip, path.join(work, 'new'));
    await check(fresh, latest.version);
    log('update: downloaded and checked; closing so it can take over');
    now = { step: 'restart', percent: 100 };
    // It writes to this app's log, not to one in a folder that is about to go.
    const env = { ...process.env, XRVP_LOG: process.env.XRVP_LOG || path.join(root, 'launcher.log') };
    start(exeIn(fresh), ['--finish-update=' + root, '--after=' + process.pid], env);
    return 'restarting';
  } catch (e) {
    now = { step: 'idle', percent: 0 };
    log('update failed, nothing was changed:', e.message);
    fs.rmSync(work, { recursive: true, force: true, maxRetries: 5 });
    return e.message;
  }
}

// Moves a file or folder, waiting while another program still has it open.
async function move(from, to, ms) {
  for (const end = Date.now() + ms; ; await wait(250)) {
    try {
      return fs.renameSync(from, to);
    } catch (e) {
      if (!['EBUSY', 'EPERM', 'EACCES'].includes(e.code) || Date.now() > end) throw e;
    }
  }
}

// Puts everything in `fresh` into root; what was there goes to `old`. All of it or none: a failure is undone
// and thrown. Files the release doesn't have (the log) stay where they are.
async function swap(fresh, root, old, { ms = HELD_MS } = {}) {
  fs.mkdirSync(old, { recursive: true });
  const undo = [];
  try {
    for (const name of fs.readdirSync(fresh)) {
      const [next, here, before] = [fresh, root, old].map(dir => path.join(dir, name));
      if (fs.existsSync(here)) {
        await move(here, before, ms);
        undo.unshift([before, here]);
      }
      await move(next, here, ms);
      undo.unshift([here, next]);
    }
  } catch (e) {
    for (const [from, to] of undo) await move(from, to, ms);
    throw e;
  }
}

// In the new exe, once the old app has closed. Loads nothing more from here on: its own files move too.
async function finish(root, { from = ROOT, start = startExe, ms } = {}) {
  let problem = '';
  try {
    if (path.resolve(from, '..', '..') !== path.resolve(root, WORK)) throw new Error('not started by an update');
    await swap(from, root, path.join(root, WORK, 'old'), { ms });
    log('update: the new version is in place');
  } catch (e) {
    problem = e.message;
    log('update: could not replace the files, so the old version stays:', problem);
  }
  updates.setProblem(problem);
  start(exeIn(root), []);
}

// At a start: the last update's leftovers go, once the exe that finished it has closed.
async function cleanUp(root = ROOT) {
  const work = path.join(root, WORK);
  if (!fs.existsSync(work)) return;
  await fs.promises
    .rm(work, { recursive: true, force: true, maxRetries: 10, retryDelay: 500 })
    .catch(e => log('update: could not delete', WORK + ':', e.message));
}

module.exports = { install, finish, cleanUp, progress, download, swap, WORK };
