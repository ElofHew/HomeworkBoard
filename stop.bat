@echo off
setlocal EnableExtensions
title HomeworkBoard - stop

set "PORT=8642"
set "FOUND="

for /f "tokens=5" %%p in ('netstat -ano ^| findstr ":%PORT% " ^| findstr "LISTENING"') do (
  echo   Stopping PID %%p ...
  taskkill /f /pid %%p >nul 2>nul
  set "FOUND=1"
)

if defined FOUND (echo   Local server stopped.) else (echo   No running server found.)
ping -n 2 127.0.0.1 >nul
endlocal
exit /b 0
