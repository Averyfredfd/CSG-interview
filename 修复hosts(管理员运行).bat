@echo off
title Fix hosts for GitHub (run as administrator)
cd /d "%~dp0"

net session >nul 2>&1
if %errorlevel% neq 0 (
    echo.
    echo   [NEED ADMIN] Please right-click this file and choose
    echo   "Run as administrator".
    echo.
    pause
    exit /b 1
)

echo.
echo   Checking github.com in hosts file...
echo.

node fix-hosts.js
if errorlevel 1 (
    echo.
    echo   [FAILED] See the message above.
    echo.
    pause
    exit /b 1
)

echo.
echo   [DONE] hosts file updated.
echo   Close and reopen the terminal, then run deploy again.
echo.
pause
