// Small Windows helpers: the clipboard (Paste link / Copy link) and bringing windows to the front.
const path = require('path');
const { execFile } = require('child_process');
const { PROFILE } = require('./paths');

// Windows clipboard. Text goes through stdin/stdout only, never into a command line.
function clipboard(op, text) {
  const ps =
    op === 'write'
      ? '[Console]::InputEncoding=[Text.Encoding]::UTF8; Set-Clipboard -Value ([Console]::In.ReadToEnd())'
      : '[Console]::OutputEncoding=[Text.Encoding]::UTF8; Get-Clipboard -Raw';
  return new Promise(resolve => {
    const child = execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-Command', ps],
      { windowsHide: true, timeout: 5000, encoding: 'utf8' },
      (err, stdout) => resolve(err ? '' : op === 'write' ? 'ok' : String(stdout || '').trim()),
    );
    if (op === 'write') child.stdin.end(String(text || ''));
    else child.stdin.end();
  });
}

const FOCUS = [
  '-NoProfile',
  '-NonInteractive',
  '-ExecutionPolicy',
  'Bypass',
  '-File',
  path.join(__dirname, 'focus-chrome.ps1'),
];

// Bring the app's own window to the front (fire and forget).
function focusAppWindow() {
  execFile('powershell.exe', [...FOCUS, '-App', '-Profile', PROFILE], { windowsHide: true, timeout: 8000 }, () => {});
}

// Bring your normal Chrome to the front. Resolves 0 = done, 2 = no Chrome window open, else failed.
function focusOwnChrome() {
  return new Promise(resolve =>
    execFile('powershell.exe', FOCUS, { windowsHide: true, timeout: 8000 }, err => resolve(err ? (err.code ?? 1) : 0)),
  );
}

// Every Chrome process, with its command line, which says whose it is. While Chrome starts and stops processes,
// Windows lists some with a blank command line for a moment (seen on a busy PC, 2026-12-24): a window was missed,
// and a blank one looks like your normal Chrome. So: look again until none is blank (about a second at most),
// and never hand out a blank one. PowerShell, put before each script below.
const BROWSERS = `function Browsers($filter = "Name='chrome.exe'") {
  for ($n = 0; $n -lt 8; $n++) {
    $p = @(Get-CimInstance Win32_Process -Filter $filter)
    if (-not @($p | Where-Object { -not $_.CommandLine }).Count) { break }
    Start-Sleep -Milliseconds 150
  }
  $p | Where-Object { $_.CommandLine }
}
`;

// Close the app's own Chrome window left open by an app that stopped (it crashed or was ended), so a
// new start can use the profile again. Only Chrome/Edge started with our profile folder is closed;
// your normal Chrome is never touched. The folder goes in through an environment variable, not the command.
// Quotes are ignored: Chrome writes the folder in quotes when it restarts itself (after an update).
// Windows can take a while to finish closing it (almost a minute on a very busy PC, 2026-12-24), and the profile
// stays in use until then: so it waits, and looks again, until the window is really gone.
// Resolves '' when done, or what went wrong (after ms: 'timed out'). before: PowerShell run first, for tests.
function closeLeftoverWindow(ms = 60000, { before = '' } = {}) {
  const ps =
    before +
    BROWSERS +
    [
      'while ($true) {', // ended by the time limit below
      "  $mine = @(Browsers \"Name='chrome.exe' OR Name='msedge.exe'\" | Where-Object { ($_.CommandLine -replace '\"', '') -like ('*--user-data-dir=' + $env:XRVP_PROFILE + '*') })",
      '  if (-not $mine.Count) { exit 0 }',
      '  $mine | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }',
      '  for ($i = 0; $i -lt 25 -and (Get-Process -Id $mine.ProcessId -ErrorAction SilentlyContinue); $i++) { Start-Sleep -Milliseconds 200 }',
      '}',
    ].join('\n');
  return new Promise(resolve =>
    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-Command', ps],
      { windowsHide: true, timeout: ms, env: { ...process.env, XRVP_PROFILE: PROFILE } },
      err => resolve(err ? (err.killed ? 'timed out' : err.message) : ''),
    ),
  );
}

// Restart your normal Chrome: Cast here lost its link to SteamVR, which only a browser restart mends,
// and Chrome won't let an extension restart it (GitHub issue #21). Chrome can't be asked to close from
// outside, so it is force-closed (anything typed and not sent is lost; the panel's question says so),
// then started again with --restore-last-session, which opens your windows and tabs again.
// Only the Chrome on your default profile (started without --user-data-dir) is closed: never the app's
// window or a Chrome other tools started. dataDir/extra: tests use their own Chrome instead.
// Resolves 'ok', 'notfound' (no such Chrome running) or what went wrong.
function restartOwnChrome({ dataDir = '', extra = '', ms = 30000 } = {}) {
  const ps =
    BROWSERS +
    [
      '$all = Browsers',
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
  return new Promise(resolve =>
    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-Command', ps],
      { windowsHide: true, timeout: ms, env: { ...process.env, XRVP_DIR: dataDir, XRVP_EXTRA: extra } },
      err => resolve(!err ? 'ok' : err.code === 2 ? 'notfound' : err.killed ? 'timed out' : err.message),
    ),
  );
}

// Reconnect your normal Chrome to VR without restarting it. Chrome talks to SteamVR from a helper process of its
// own (XRDeviceService); one started before SteamVR never notices it (headset test, 2026-12-23). Ending only
// that helper makes Chrome start a new one: your windows, tabs and anything typed stay. Which Chrome: as above.
// onlyOlder: only a helper older than the running SteamVR (a newer one sees it already): else 'fresh'.
// Resolves 'ok', 'fresh', 'notfound' (no such Chrome, or it has no VR helper) or what went wrong.
function reconnectOwnChromeVR({ dataDir = '', onlyOlder = false, ms = 15000 } = {}) {
  const ps =
    BROWSERS +
    [
      '$all = Browsers',
      "$main = $all | Where-Object { $c = $_.CommandLine -replace '\"', ''; $c -notmatch '--type=' -and $(if ($env:XRVP_DIR) { $c -like ('*--user-data-dir=' + $env:XRVP_DIR + '*') } else { $c -notmatch '--user-data-dir' }) }",
      "$vr = $all | Where-Object { $main -and @($main.ProcessId) -contains $_.ParentProcessId -and $_.CommandLine -match '--utility-sub-type=device\\.mojom\\.XRDeviceService' }",
      'if (-not $vr) { exit 2 }',
      ...(onlyOlder
        ? [
            '$s = Get-Process vrserver -ErrorAction SilentlyContinue | Sort-Object StartTime | Select-Object -First 1',
            '$vr = $vr | Where-Object { $s -and $_.CreationDate -lt $s.StartTime }',
            'if (-not $vr) { exit 3 }',
          ]
        : []),
      '$vr | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction Stop }',
    ].join('\n');
  return new Promise(resolve =>
    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-Command', ps],
      { windowsHide: true, timeout: ms, env: { ...process.env, XRVP_DIR: dataDir } },
      err =>
        resolve(
          !err ? 'ok' : err.code === 2 ? 'notfound' : err.code === 3 ? 'fresh' : err.killed ? 'timed out' : err.message,
        ),
    ),
  );
}

// When your normal Chrome (the one restartOwnChrome restarts) started, in ms; null if it isn't running.
function ownChromeStart({ before = '' } = {}) {
  const ps =
    before +
    BROWSERS +
    "$m = Browsers | Where-Object { $_.CommandLine -notmatch '--type=' -and $_.CommandLine -notmatch '--user-data-dir' } | " +
    'Sort-Object CreationDate | Select-Object -First 1; if ($m) { [DateTimeOffset]::new($m.CreationDate).ToUnixTimeMilliseconds() }';
  return new Promise(resolve =>
    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-Command', ps],
      { windowsHide: true, timeout: 10000, encoding: 'utf8' },
      (err, out) => resolve((!err && Number(out.trim())) || null),
    ),
  );
}

// Two buttons Framecast presses in your own Chrome, and no others: a page can't use this to press anything else.
//   - YouTube's Skip, while you cast (page/ads.js).
//   - Framecast's own Cast in VR, once for a video you just picked in Framecast (app/actions.js 'presscast').
const SKIP_BUTTON = /(^| )(ytp-skip-ad-button|ytp-ad-skip-button|ytp-ad-skip-button-modern)( |$)/;
const CAST_BUTTON = /^xrvp(beta)?-cast-[0-9a-f]{16}$/; // its id, made at random just before, so it can only be that one
// className: the button's class, as the page read it.
async function pressSkipAd(className, options) {
  const name = String(className || '').trim();
  return SKIP_BUTTON.test(name) ? pressInChrome(name, options) : 'not a Skip button';
}
// id: by its id, not its class, which the panel changes as the video gets ready.
async function pressCast(id, options) {
  const name = String(id || '');
  // Looks for longer than for Skip: the page has just loaded, and on a busy PC Chrome took over 1.5 s to list its
  // buttons (2026-12-24). Within the 15 s the player waits for an answer (page/index.js).
  return CAST_BUTTON.test(name)
    ? pressInChrome(name, { by: 'AutomationId', ms: 14000, lookMs: 9000, ...options })
    : 'not the Cast button';
}

// The press goes through Windows' accessibility tools: Chrome counts it as a real one (it ignores clicks made
// by page code for skipping ads and starting VR), and your mouse isn't moved. The name goes in through an
// environment variable. Resolves 'pressed', 'no button' or what went wrong. dataDir: tests use their own Chrome.
function pressInChrome(name, { dataDir = '', ms = 10000, lookMs = 3000, by = 'ClassName' } = {}) {
  if (!/^[\w -]{1,150}$/.test(name)) return Promise.resolve('not a button name');
  const ps =
    BROWSERS +
    [
      'Add-Type -AssemblyName UIAutomationClient,UIAutomationTypes',
      "$ids = Browsers | Where-Object { $c = $_.CommandLine -replace '\"', ''; $c -notmatch '--type=' -and $(if ($env:XRVP_DIR) { $c -like ('*--user-data-dir=' + $env:XRVP_DIR + '*') } else { $c -notmatch '--user-data-dir' }) } | ForEach-Object { $_.ProcessId }",
      '$A = [System.Windows.Automation.AutomationElement]; $T = [System.Windows.Automation.TreeScope]',
      `$is = New-Object System.Windows.Automation.PropertyCondition($A::${by}Property, $env:XRVP_NAME)`,
      // Chrome builds its accessibility tree when first asked, so the first look can come back empty.
      '$clock = [Diagnostics.Stopwatch]::StartNew()',
      'do {',
      '  foreach ($id in $ids) { foreach ($w in $A::RootElement.FindAll($T::Children, (New-Object System.Windows.Automation.PropertyCondition($A::ProcessIdProperty, [int]$id)))) {',
      '    $b = $w.FindFirst($T::Descendants, $is)',
      '    if ($b) { $b.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke(); exit 0 }',
      '  } }',
      '  Start-Sleep -Milliseconds 250',
      `} while ($clock.ElapsedMilliseconds -lt ${Number(lookMs)})`,
      'exit 2',
    ].join('\n');
  return new Promise(resolve =>
    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-Command', ps],
      { windowsHide: true, timeout: ms, env: { ...process.env, XRVP_DIR: dataDir, XRVP_NAME: name } },
      err => resolve(!err ? 'pressed' : err.killed ? 'timed out' : err.code === 2 ? 'no button' : 'failed'),
    ),
  );
}

module.exports = {
  pressSkipAd,
  pressCast,
  clipboard,
  focusAppWindow,
  focusOwnChrome,
  closeLeftoverWindow,
  restartOwnChrome,
  reconnectOwnChromeVR,
  ownChromeStart,
};
