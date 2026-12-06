@echo off
title Deploy to GitHub Pages
chcp 65001 >nul
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 goto :nopython

node deploy.js %*
echo.
pause
exit /b

:nopython
echo.
echo [INFO] Node.js not found, trying Python instead...
echo.
where python >nul 2>nul
if errorlevel 1 goto :nofind
python "%~dp0deploy.py" %*
echo.
pause
exit /b

:nofind
echo.
echo [ERROR] Neither Node.js nor Python found.
echo.
echo   Please install Node.js from https://nodejs.org
echo   or Python from https://python.org
echo.
pause