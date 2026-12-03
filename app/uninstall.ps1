# Removes XR Video Player from this Windows account: everything the app set up on its first run.
# Run it from Settings > Apps > Installed apps, or with "Uninstall XR Video Player.bat".
$ErrorActionPreference = 'SilentlyContinue'
$dir  = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)   # the app folder (this file is in app\)
$data = Join-Path $env:LOCALAPPDATA 'XRVideoPlayer'
$Host.UI.RawUI.WindowTitle = 'Uninstall XR Video Player'

Write-Host ''
Write-Host '  Uninstall XR Video Player' -ForegroundColor Cyan
Write-Host "  App folder: $dir"
Write-Host ''
if ((Read-Host '  Remove XR Video Player from this PC? (Y/N)') -notmatch '^[Yy]') { Write-Host '  Nothing was changed.'; Start-Sleep 2; exit }

# 1. Close the app (its node launcher in this folder and its own Chrome window)
$esc = [regex]::Escape($dir)
Get-CimInstance Win32_Process | Where-Object {
  ($_.Name -eq 'node.exe' -and $_.CommandLine -match $esc) -or
  ($_.Name -match '^(chrome|msedge)\.exe$' -and $_.CommandLine -match 'XRVideoPlayer\\profile')
} | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }
Start-Sleep 1
Write-Host '  - closed the app'

# 2. Registry entries: extension helper, xrplayer:// link, Installed apps entry
'HKCU:\Software\Google\Chrome\NativeMessagingHosts\com.xrvideoplayer.launcher',
'HKCU:\Software\Microsoft\Edge\NativeMessagingHosts\com.xrvideoplayer.launcher',
'HKCU:\Software\Classes\xrplayer',
'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\XRVideoPlayer' | ForEach-Object { Remove-Item $_ -Recurse -Force }
Write-Host '  - removed the extension helper and the xrplayer:// link'

# 3. Shortcuts
(Join-Path ([Environment]::GetFolderPath('Programs')) 'XR Video Player.lnk'),
(Join-Path ([Environment]::GetFolderPath('Desktop')) 'XR Video Player.lnk') | ForEach-Object { Remove-Item -LiteralPath $_ -Force }
Write-Host '  - removed the Start Menu and Desktop shortcuts'

# 4. Settings and the app's own browser data (sign-ins, favourites, history in the app window)
Write-Host ''
if ((Read-Host '  Also delete your settings and the app window''s browsing data? (Y/N)') -match '^[Yy]') {
  Remove-Item -LiteralPath $data -Recurse -Force
  Write-Host '  - deleted settings and browsing data'
} else {
  Remove-Item -LiteralPath (Join-Path $data 'setup.json') -Force   # so a reinstall sets everything up again
  Remove-Item -LiteralPath (Join-Path $data 'instance.json') -Force
  Write-Host "  - kept settings and browsing data in $data"
}

# 5. The Chrome extension can only be removed in Chrome itself
Write-Host ''
Write-Host '  Last step, in Chrome: on the extensions page that opens now, click Remove' -ForegroundColor Yellow
Write-Host '  under "Open in XR Video Player".'
$chrome = @("$env:ProgramFiles\Google\Chrome\Application\chrome.exe", "${env:ProgramFiles(x86)}\Google\Chrome\Application\chrome.exe",
            "$env:LOCALAPPDATA\Google\Chrome\Application\chrome.exe") | Where-Object { Test-Path $_ } | Select-Object -First 1
if ($chrome) { Start-Process $chrome 'chrome://extensions/' }

# 6. The app folder itself (deleted a moment after this window closes)
Write-Host ''
if ((Read-Host '  Delete the app folder too? (Y/N)') -match '^[Yy]') {
  Set-Location $env:TEMP
  Start-Process cmd.exe -WindowStyle Hidden -ArgumentList "/c timeout /t 3 /nobreak >nul & rd /s /q `"$dir`""
  Write-Host '  XR Video Player is removed. This window closes in a few seconds.' -ForegroundColor Green
} else {
  Write-Host "  XR Video Player is removed. You can delete the folder yourself: $dir" -ForegroundColor Green
}
Start-Sleep 4
