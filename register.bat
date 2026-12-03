@echo off
rem Registers XR Video Player with Windows and Chrome (for your user account only):
rem  - the helper that lets the Chrome extension start the app
rem  - the xrplayer:// link
rem Run it again if you move this folder.
set "D=%~dp0"
set "D=%D:~0,-1%"
rem Find Node.js: on the PATH, or in the usual install folders (Explorer may have an old PATH).
set "NODE="
for /f "delims=" %%N in ('where node 2^>nul') do if not defined NODE set "NODE=%%N"
for %%N in ("%NVM_SYMLINK%\node.exe" "%ProgramFiles%\nodejs\node.exe" "%LOCALAPPDATA%\Programs\nodejs\node.exe" "C:\nvm4w\nodejs\node.exe") do if not defined NODE if exist "%%~N" set "NODE=%%~N"
if not defined NODE (echo Node.js was not found. Install it from https://nodejs.org and run this again. & pause & exit /b 1)
"%NODE%" "%D%\setup-host.js" > "%D%\register.log" 2>&1 || (type "%D%\register.log" & pause & exit /b 1)
reg add "HKCU\Software\Google\Chrome\NativeMessagingHosts\com.xrvideoplayer.launcher" /ve /t REG_SZ /d "%D%\com.xrvideoplayer.launcher.json" /f >nul
reg add "HKCU\Software\Classes\xrplayer" /ve /t REG_SZ /d "URL:XR Video Player" /f >nul
reg add "HKCU\Software\Classes\xrplayer" /v "URL Protocol" /t REG_SZ /d "" /f >nul
reg add "HKCU\Software\Classes\xrplayer\DefaultIcon" /ve /t REG_SZ /d "%D%\xr-player.ico,0" /f >nul
reg add "HKCU\Software\Classes\xrplayer\shell\open\command" /ve /t REG_SZ /d "\"%SystemRoot%\System32\wscript.exe\" \"%D%\XR Video Player.vbs\" \"%%1\"" /f >nul
reg query "HKCU\Software\Google\Chrome\NativeMessagingHosts\com.xrvideoplayer.launcher" /ve >> "%D%\register.log" 2>&1
reg query "HKCU\Software\Classes\xrplayer\shell\open\command" /ve >> "%D%\register.log" 2>&1
echo registered at %DATE% %TIME% >> "%D%\register.log"
