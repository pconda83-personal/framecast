// Small Windows helpers: the clipboard (Paste link / Copy link) and bringing windows to the front.
const path = require('path');
const { execFile } = require('child_process');
const { PROFILE } = require('./paths');

// Windows clipboard. Text goes through stdin/stdout only, never into a command line.
function clipboard(op, text) {
  const ps = op === 'write'
    ? '[Console]::InputEncoding=[Text.Encoding]::UTF8; Set-Clipboard -Value ([Console]::In.ReadToEnd())'
    : '[Console]::OutputEncoding=[Text.Encoding]::UTF8; Get-Clipboard -Raw';
  return new Promise(resolve => {
    const child = execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps],
      { windowsHide: true, timeout: 5000, encoding: 'utf8' },
      (err, stdout) => resolve(err ? '' : (op === 'write' ? 'ok' : String(stdout || '').trim())));
    if (op === 'write') child.stdin.end(String(text || ''));
    else child.stdin.end();
  });
}

const FOCUS = ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', path.join(__dirname, 'focus-chrome.ps1')];

// Bring the app's own window to the front (fire and forget).
function focusAppWindow() {
  execFile('powershell.exe', [...FOCUS, '-App', '-Profile', PROFILE], { windowsHide: true, timeout: 8000 }, () => {});
}

// Bring your normal Chrome to the front. Resolves 0 = done, 2 = no Chrome window open, else failed.
function focusOwnChrome() {
  return new Promise(resolve => execFile('powershell.exe', FOCUS,
    { windowsHide: true, timeout: 8000 }, err => resolve(err ? (err.code ?? 1) : 0)));
}

// Close the app's own Chrome window left open by an app that stopped (it crashed or was ended), so a
// new start can use the profile again. Only Chrome/Edge started with our profile folder is closed;
// your normal Chrome is never touched. The folder goes in through an environment variable, not the command.
// Quotes are ignored: Chrome writes the folder in quotes when it restarts itself (after an update).
// Resolves '' when done, or what went wrong (after ms: 'timed out').
function closeLeftoverWindow(ms = 30000) {
  const ps = "Get-CimInstance Win32_Process -Filter \"Name='chrome.exe' OR Name='msedge.exe'\" | " +
    "Where-Object { ($_.CommandLine -replace '\"', '') -like ('*--user-data-dir=' + $env:XRVP_PROFILE + '*') } | " +
    'ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }';
  return new Promise(resolve => execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps],
    { windowsHide: true, timeout: ms, env: { ...process.env, XRVP_PROFILE: PROFILE } }, err => resolve(err ? (err.killed ? 'timed out' : err.message) : '')));
}

// Restart your normal Chrome: Cast here lost its link to SteamVR, which only a browser restart mends,
// and Chrome won't let an extension restart it (GitHub issue #21). Chrome can't be asked to close from
// outside, so it is force-closed (anything typed and not sent is lost; the panel's question says so),
// then started again with --restore-last-session, which opens your windows and tabs again.
// Only the Chrome on your default profile (started without --user-data-dir) is closed: never the app's
// window or a Chrome other tools started. dataDir/extra: tests use their own Chrome instead.
// Resolves 'ok', 'notfound' (no such Chrome running) or what went wrong.
function restartOwnChrome({ dataDir = '', extra = '', ms = 30000 } = {}) {
  const ps = [
    "$all = Get-CimInstance Win32_Process -Filter \"Name='chrome.exe'\"",
    // The browser process itself (its helpers have --type=), on the profile asked for.
    "$main = $all | Where-Object { $c = $_.CommandLine -replace '\"', ''; $c -notmatch '--type=' -and $(if ($env:XRVP_DIR) { $c -like ('*--user-data-dir=' + $env:XRVP_DIR + '*') } else { $c -notmatch '--user-data-dir' }) }",
    'if (-not $main) { exit 2 }',
    '$exe = @($main)[0].ExecutablePath',
    '$ids = @($main.ProcessId) + @($all | Where-Object { $main.ProcessId -contains $_.ParentProcessId } | ForEach-Object { $_.ProcessId })',
    '$ids | ForEach-Object { Stop-Process -Id $_ -Force -ErrorAction SilentlyContinue }',
    // Wait until they are gone: Chrome keeps the profile locked until then.
    'for ($i = 0; $i -lt 50 -and (Get-Process -Id $ids -ErrorAction SilentlyContinue); $i++) { Start-Sleep -Milliseconds 200 }',
    "$a = @('--restore-last-session')",
    "if ($env:XRVP_DIR) { $a += '--user-data-dir=\"' + $env:XRVP_DIR + '\"' }",
    "if ($env:XRVP_EXTRA) { $a += $env:XRVP_EXTRA -split ' ' }",
    'Start-Process -FilePath $exe -ArgumentList $a',
  ].join('\n');
  return new Promise(resolve => execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps],
    { windowsHide: true, timeout: ms, env: { ...process.env, XRVP_DIR: dataDir, XRVP_EXTRA: extra } },
    err => resolve(!err ? 'ok' : err.code === 2 ? 'notfound' : err.killed ? 'timed out' : err.message)));
}

// When your normal Chrome (the one restartOwnChrome restarts) started, in ms; null if it isn't running.
function ownChromeStart() {
  const ps = "$m = Get-CimInstance Win32_Process -Filter \"Name='chrome.exe'\" | Where-Object { $_.CommandLine -notmatch '--type=' -and $_.CommandLine -notmatch '--user-data-dir' } | " +
    "Sort-Object CreationDate | Select-Object -First 1; if ($m) { [DateTimeOffset]::new($m.CreationDate).ToUnixTimeMilliseconds() }";
  return new Promise(resolve => execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps],
    { windowsHide: true, timeout: 10000, encoding: 'utf8' }, (err, out) => resolve(!err && Number(out.trim()) || null)));
}

module.exports = { clipboard, focusAppWindow, focusOwnChrome, closeLeftoverWindow, restartOwnChrome, ownChromeStart };
