@echo off
title 南网信通岗 AI 模拟面试系统
cd /d "%~dp0"
setlocal enabledelayedexpansion

echo ============================================
echo   南方电网信通岗 AI 模拟面试系统
echo ============================================
echo.

set PORT=8788

where node >nul 2>nul
if %errorlevel%==0 goto :node
where python >nul 2>nul
if %errorlevel%==0 goto :python
goto :nofind

:node
echo [启动] 使用 Node 启动服务，端口 %PORT%
start "" "http://127.0.0.1:%PORT%/index.html"
node server.js %PORT%
goto end

:python
echo [启动] 使用 Python 启动服务，端口 %PORT%
start "" "http://127.0.0.1:%PORT%/index.html"
python -m http.server %PORT%
goto end

:nofind
echo [错误] 未检测到 Python 或 Node。
echo.
echo 你也可以直接双击 index.html 打开（个别浏览器可能限制 file:// 协议）。
pause

:end
echo.
echo [提示] 关闭此窗口即可停止服务。
pause
