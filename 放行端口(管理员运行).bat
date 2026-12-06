@echo off
title 放行端口 8788（南网面试系统手机访问）
cd /d "%~dp0"

net session >nul 2>&1
if %errorlevel% neq 0 (
    echo.
    echo   [需要管理员权限]
    echo.
    echo   请这样操作：
    echo     1. 右键点击本文件
    echo     2. 选择「以管理员身份运行」
    echo     3. 出现提示时点「是」
    echo.
    pause
    exit /b 1
)

echo.
echo   正在放行 TCP 8788 端口（内网）...
netsh advfirewall firewall delete rule name="南网面试系统 8788" >nul 2>&1
netsh advfirewall firewall add rule name="南网面试系统 8788" dir=in action=allow protocol=TCP localport=8788 profile=any

if %errorlevel%==0 (
    echo.
    echo   [完成] 端口 8788 已放行，现在可以关掉本窗口。
) else (
    echo.
    echo   [失败] 未能添加规则，请手动操作：
    echo     控制面板 -^> Windows Defender 防火墙 -^> 高级设置
    echo     -^> 入站规则 -^> 新建规则 -^> 端口 -^> TCP 8788 -^> 允许连接
)

echo.
pause
