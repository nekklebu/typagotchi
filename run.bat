@echo off
rem ---- Typing Buddy launcher --------------------------------------
rem  Double-click this to start.
rem
rem  Use this rather than `npm start` in PowerShell: Windows blocks
rem  npm's .ps1 shim under the default Restricted execution policy.
rem  Batch files go through npm.cmd instead, which is unaffected.
cd /d "%~dp0"

rem %~dp0 keeps a trailing backslash, which breaks quoting when passed to
rem `start`; strip it so both arguments below are clean absolute paths.
set "APPDIR=%~dp0"
set "APPDIR=%APPDIR:~0,-1%"
set "ELECTRON=%APPDIR%\node_modules\electron\dist\electron.exe"

rem Once dependencies are installed, launching needs no Node at all — so
rem check for the binary first and only fall back to npm when it's missing.
if exist "%ELECTRON%" goto :launch

echo First run - installing dependencies, this takes a couple of minutes...
echo.
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js was not found on your PATH.
  echo Install it from https://nodejs.org and run this again.
  echo.
  pause
  exit /b 1
)
call npm install
if errorlevel 1 (
  echo.
  echo npm install failed. Scroll up for the reason.
  pause
  exit /b 1
)
if not exist "%ELECTRON%" (
  echo.
  echo Dependencies installed but electron.exe is missing. Try: npm install electron
  pause
  exit /b 1
)

:launch
rem electron.exe is a GUI-subsystem binary, so launching it directly leaves
rem no console window sitting behind your companion.
start "" "%ELECTRON%" "%APPDIR%"
exit /b 0
