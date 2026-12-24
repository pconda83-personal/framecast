// Moving over from the old name. Before Framecast the app was called XR Video Player, kept its data in
// %LOCALAPPDATA%\XRVideoPlayer (XRVideoPlayer-Beta for the Beta) and had its own Installed apps entry and
// shortcuts. On the first start under the new name this moves that folder over (history, favourites,
// settings and the app window's sign-ins) and removes the old entry and shortcuts, once.
// Delete this file a few versions after 1.1 (docs/history/RENAME.md).
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { CHANNEL } = require('./channel');

const OLD = CHANNEL.old;
const local = name => path.join(process.env.LOCALAPPDATA || '', name);
const quiet = { windowsHide: true, stdio: 'ignore', timeout: 30000 };

// Moves the old data folder to the new name. Returns 'moved', 'none' (nothing to move, or already
// moved) or 'busy' (its files are in use: the old app is still open). Tests pass cleanUp: false.
function moveOldData({ cleanUp = true } = {}) {
  const from = local(OLD.data),
    to = local(CHANNEL.data);
  if (!process.env.LOCALAPPDATA || !fs.existsSync(from) || fs.existsSync(to)) return 'none';
  try {
    fs.renameSync(from, to);
  } catch {
    return 'busy';
  }
  if (cleanUp) removeOldEntries();
  return 'moved';
}

// The old Installed apps entry and shortcuts. (The old helper and link stay: setup.js points them at
// the new app, so an old extension can still start it.)
function removeOldEntries() {
  const appsKey = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\' + OLD.appsKey;
  try {
    execFileSync('reg', ['delete', appsKey, '/f'], quiet);
  } catch {
    /* already gone */
  }
  const link = `'${OLD.name.replace(/'/g, "''")}.lnk'`;
  try {
    execFileSync(
      'powershell.exe',
      [
        '-NoProfile',
        '-NonInteractive',
        '-Command',
        `foreach ($f in 'Programs','Desktop') { Remove-Item -LiteralPath (Join-Path ([Environment]::GetFolderPath($f)) ${link}) -ErrorAction SilentlyContinue }`,
      ],
      quiet,
    );
  } catch {
    /* nothing to remove */
  }
}

// Tells the user, in a Windows message box, to close the old app first.
function askToCloseOldApp() {
  const text = `${OLD.name} is now called ${CHANNEL.name}. Close ${OLD.name} (and its window), then start ${CHANNEL.name} again: your history, favourites and settings will come along.`;
  try {
    execFileSync(
      'powershell.exe',
      [
        '-NoProfile',
        '-NonInteractive',
        '-Command',
        `Add-Type -AssemblyName PresentationFramework; [System.Windows.MessageBox]::Show('${text.replace(/'/g, "''")}', '${CHANNEL.name}') | Out-Null`,
      ],
      { windowsHide: false, stdio: 'ignore' },
    );
  } catch {
    /* no message box available: the log still says why */
  }
}

module.exports = { moveOldData, askToCloseOldApp };
