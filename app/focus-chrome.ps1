# Brings a Chrome window to the front: your normal Chrome, or with -App XR Video Player's own window.
# Exit code 0: done. Exit code 2: no such window is open.
param([switch]$App)
Add-Type @"
using System;
using System.Runtime.InteropServices;
public static class XrvpWin {
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int cmd);
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
  [DllImport("user32.dll")] public static extern void keybd_event(byte vk, byte scan, uint flags, UIntPtr extra);
}
"@
$ids = Get-CimInstance Win32_Process -Filter "Name='chrome.exe'" |
  Where-Object { ($_.CommandLine -match 'XRVideoPlayer') -eq [bool]$App } | ForEach-Object { $_.ProcessId }
$win = if ($ids) { Get-Process -Id $ids -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -First 1 }
if (-not $win) { exit 2 }
$h = $win.MainWindowHandle
if ([XrvpWin]::IsIconic($h)) { [XrvpWin]::ShowWindow($h, 9) | Out-Null }   # restore if minimised
# Windows only lets the active app change the foreground window; a tap of Alt allows it.
[XrvpWin]::keybd_event(0x12, 0, 0, [UIntPtr]::Zero)
[XrvpWin]::SetForegroundWindow($h) | Out-Null
[XrvpWin]::keybd_event(0x12, 0, 2, [UIntPtr]::Zero)
exit 0
