// Runs another program without a window: SteamVR's tools, Windows' own, and PowerShell scripts.
// Never throws. Answers { code, out, why }: code 0 is success, why says what went wrong ('timed out', or the error).
const { execFile } = require('child_process');

// env: extra environment variables, the safe way to pass text to a script. input: text for its stdin.
const run = (exe, args, { ms = 5000, env, input } = {}) =>
  new Promise(resolve => {
    const options = { windowsHide: true, timeout: ms, encoding: 'utf8', env: { ...process.env, ...env } };
    const done = (err, out) => {
      const code = Number.isInteger(err?.code) ? err.code : 1;
      resolve({
        code: err ? code : 0,
        out: String(out || ''),
        why: err ? (err.killed ? 'timed out' : err.message) : '',
      });
    };
    try {
      const child = execFile(exe, args, options, done);
      if (input !== undefined) child.stdin.end(input);
    } catch (e) {
      done(e); // Node throws straight away for a file that isn't a program
    }
  });

const powershell = (script, options) =>
  run('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], options);

module.exports = { run, powershell };
