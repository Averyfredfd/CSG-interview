@echo off
title 部署到 GitHub Pages
chcp 65001 >nul
cd /d "%~dp0"

echo ============================================
echo   部署 南网信通岗模拟面试系统 到 GitHub Pages
echo ============================================
echo.

set REPO_URL=
set /p REPO_URL="请粘贴你的 GitHub 仓库地址（例如 https://github.com/用户名/仓库名）: "

if "%REPO_URL%"=="" (
    echo.
    echo [错误] 未输入仓库地址，已取消。
    pause
    exit /b 1
)

echo.
echo [1/4] 检查本地仓库...
if not exist ".git" (
    git init
    git branch -M main
    git add .
    git commit -m "feat: 南网信通岗 AI 模拟面试系统（桌面版 + 手机版）"
    echo       已创建本地仓库并完成首次提交。
) else (
    git add .
    git commit -m "chore: 更新面试系统" 2>nul
    echo       已提交本地改动。
)

echo.
echo [2/4] 设置远程仓库...
git remote remove origin 2>nul
git remote add origin %REPO_URL%

echo.
echo [3/4] 推送到 GitHub...
git push -u origin main
if errorlevel 1 (
    echo.
    echo [推送失败] 常见原因：
    echo    1. 仓库是私有的 / 没有推送权限 -^> GitHub 网页上建一个空仓库再试
    echo    2. 需要登录 -^> 会弹出浏览器窗口，登录并授权 Git Credential Manager
    echo    3. 仓库已有提交 -^> 用 git push -u origin main --force
    echo.
    pause
    exit /b 1
)

echo.
echo [4/4] 完成！
echo.
echo   接下来在 GitHub 网页上做最后一步：
echo     1. 打开你的仓库 -^> Settings
echo     2. 左侧点 Pages
echo     3. Source 选 "GitHub Actions"
echo     4. 保存，等 1-2 分钟
echo.
echo   之后手机/电脑都能用这个网址访问：
echo     https://用户名.github.io/仓库名/
echo     https://用户名.github.io/仓库名/m.html   <-- 手机版
echo.
pause
