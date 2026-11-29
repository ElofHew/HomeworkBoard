@echo off
rem ===================================================================
rem  HomeworkBoard launcher
rem  Double-click this file. The local service keeps running after the
rem  browser is closed; run it again any time to just open the browser.
rem  To shut the service down, run stop.bat.
rem ===================================================================
setlocal EnableExtensions
set "ROOT=%~dp0"

where pythonw >nul 2>nul
if not errorlevel 1 (
  start "" /min pythonw "%ROOT%serve.py"
  exit /b 0
)

where python >nul 2>nul
if errorlevel 1 (
  echo.
  echo   [ERROR] Python 3 not found in PATH.
  echo   Install Python 3, then run this file again.
  echo.
  pause
  exit /b 1
)

start "" /min python "%ROOT%serve.py"
exit /b 0
