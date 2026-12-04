@echo off
rem Removes Framecast (also available in Settings ^> Apps ^> Installed apps).
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0app\uninstall.ps1"
