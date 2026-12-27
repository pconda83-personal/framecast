# Removes Framecast from this Windows account: everything the app set up on its first run.
# Run it from Settings > Apps > Installed apps, or with "Uninstall Framecast.bat".
$ErrorActionPreference = 'SilentlyContinue'
$dir  = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)   # the app folder (this file is in app\)
# The normal app or the Beta (channel.json, written by the build): each has its own names, so removing
# one leaves the other alone. Keep these in step with app/channel.js.
$beta = $false
try { $beta = (Get-Content -Raw (Join-Path $dir 'channel.json') | ConvertFrom-Json).channel -eq 'beta' } catch {}
if ($beta) { $name = 'Framecast Beta'; $dataName = 'Framecast-Beta'; $hostName = 'com.framecast.launcher.beta'; $scheme = 'framecast-beta'; $old = 'xrvideoplayer.launcher.beta', 'xrplayer-beta' }
else       { $name = 'Framecast';      $dataName = 'Framecast';      $hostName = 'com.framecast.launcher';      $scheme = 'framecast';      $old = 'xrvideoplayer.launcher', 'xrplayer' }
$data = Join-Path $env:LOCALAPPDATA $dataName
$Host.UI.RawUI.WindowTitle = "Uninstall $name"

Write-Host ''
Write-Host "  Uninstall $name" -ForegroundColor Cyan
Write-Host "  App folder: $dir"
Write-Host ''
if ((Read-Host "  Remove $name from this PC? (Y/N)") -notmatch '^[Yy]') { Write-Host '  Nothing was changed.'; Start-Sleep 2; exit }

# 1. Close the app (its node launcher in this folder and its own Chrome window)
$esc = [regex]::Escape($dir)
Get-CimInstance Win32_Process | Where-Object {
  ($_.Name -eq 'node.exe' -and $_.CommandLine -match $esc) -or
  ($_.ExecutablePath -and $_.ExecutablePath.StartsWith("$dir\", [StringComparison]::OrdinalIgnoreCase)) -or   # Framecast.exe
  ($_.Name -match '^(chrome|msedge)\.exe$' -and $_.CommandLine -match [regex]::Escape("$dataName\profile"))
} | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }
Start-Sleep 1
Write-Host '  - closed the app'

# 2. Registry entries: extension helper, framecast:// link, Installed apps entry, plus the helper and link
#    under the old name (XR Video Player), which the app also registers so an old extension can start it
"HKCU:\Software\Google\Chrome\NativeMessagingHosts\$hostName",   # Edge: versions up to 1.4.0-beta.1 added it there too
"HKCU:\Software\Microsoft\Edge\NativeMessagingHosts\$hostName",
"HKCU:\Software\Classes\$scheme",
"HKCU:\Software\Google\Chrome\NativeMessagingHosts\com.$($old[0])",
"HKCU:\Software\Microsoft\Edge\NativeMessagingHosts\com.$($old[0])",
"HKCU:\Software\Classes\$($old[1])",
"HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\$dataName" | ForEach-Object { Remove-Item $_ -Recurse -Force }
Remove-ItemProperty 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Run' -Name $name -Force   # app/autostart.js
Write-Host "  - removed the extension helper and the ${scheme}:// link"

# 3. Shortcuts
(Join-Path ([Environment]::GetFolderPath('Programs')) "$name.lnk"),
(Join-Path ([Environment]::GetFolderPath('Desktop')) "$name.lnk") | ForEach-Object { Remove-Item -LiteralPath $_ -Force }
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
Write-Host $(if ($beta) { '  under "Open in Framecast (Beta)".' } else { '  under "Open in Framecast".' })
$chrome = @("$env:ProgramFiles\Google\Chrome\Application\chrome.exe", "${env:ProgramFiles(x86)}\Google\Chrome\Application\chrome.exe",
            "$env:LOCALAPPDATA\Google\Chrome\Application\chrome.exe") | Where-Object { Test-Path $_ } | Select-Object -First 1
if ($chrome) { Start-Process $chrome 'chrome://extensions/' }

# 6. The app folder itself (deleted a moment after this window closes)
Write-Host ''
if ((Read-Host '  Delete the app folder too? (Y/N)') -match '^[Yy]') {
  Set-Location $env:TEMP
  Start-Process cmd.exe -WindowStyle Hidden -ArgumentList "/c timeout /t 3 /nobreak >nul & rd /s /q `"$dir`""
  Write-Host "  $name is removed. This window closes in a few seconds." -ForegroundColor Green
} else {
  Write-Host "  $name is removed. You can delete the folder yourself: $dir" -ForegroundColor Green
}
Start-Sleep 4
