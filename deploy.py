# -*- coding: utf-8 -*-
"""deploy.js 的 Python 等价实现（没装 Node.js 时的备用路径）。"""
import os
import re
import subprocess
import sys
import time

DIR = os.path.dirname(os.path.abspath(__file__))


def run(args, capture=False):
    return subprocess.run(args, cwd=DIR, capture_output=capture, text=True,
                          encoding='utf-8', errors='replace')


def git(args, capture=False):
    return run(['git'] + args, capture=capture)


def head(t):
    print()
    print('=' * 48)
    print('  ' + t)
    print('=' * 48)


def main():
    head('部署 南网信通岗模拟面试系统 到 GitHub Pages')

    if run(['git', '--version'], capture=True).returncode != 0:
        print('\n[错误] 没有找到 git 命令。')
        print('       请先安装 Git for Windows：https://git-scm.com/download/win')
        return 1

    repo = (sys.argv[1] if len(sys.argv) > 1 else os.environ.get('REPO_URL', '')).strip()
    if not repo:
        print()
        print('请粘贴你的 GitHub 仓库地址')
        print('  形如：https://github.com/你的用户名/nanhai-interview')
        print()
        repo = input('  粘贴地址后按回车（直接回车取消）: ').strip()
    if not repo:
        print('\n[取消] 未输入仓库地址。')
        return 1

    repo = repo.rstrip('/')
    if not repo.endswith('.git'):
        repo += '.git'
    if not re.match(r'^https?://github\.com/[^/]+/[^/]+(\.git)?$', repo):
        print('\n[错误] 仓库地址格式不对：' + repo)
        print('       正确形如：https://github.com/你的用户名/nanhai-interview')
        return 1
    repo_name = repo.split('/')[-1].replace('.git', '')
    user_name = repo.split('/')[3]

    print('\n[1/4] 准备本地仓库 ...')
    if not os.path.isdir(os.path.join(DIR, '.git')):
        print('  首次部署，正在创建本地仓库 ...')
        git(['init'])
        git(['branch', '-M', 'main'])
    git(['add', '-A'])
    c = git(['commit', '-m', 'feat: 南网信通岗 AI 模拟面试系统（桌面版 + 手机版）'], capture=True)
    if c.returncode != 0:
        s = git(['status', '--short'], capture=True)
        if s.stdout.strip():
            git(['commit', '-m', 'chore: 更新面试系统'])
        else:
            print('  没有需要提交的改动（已是最新）。')
    print('  本地提交完成。')

    print('\n[2/4] 设置远程仓库 ...')
    run(['git', 'remote', 'remove', 'origin'])
    git(['remote', 'add', 'origin', repo])
    print('  origin -> ' + repo)

    print('\n[3/4] 推送到 GitHub ...')
    print('  （首次推送会弹出浏览器窗口，登录并授权即可）')
    print()
    # 网络不稳定时自动重试：国内访问 GitHub 常出现 Connection reset
    push_opts = [
        ['-c', 'http.version=HTTP/1.1'],
        ['-c', 'http.version=HTTP/1.1', '-c', 'http.postBuffer=524288000'],
        [],
    ]
    max_try = 5
    p = None
    for attempt in range(1, max_try + 1):
        if attempt > 1:
            print('  网络异常，正在重试 (%d/%d) ...' % (attempt, max_try))
            time.sleep(attempt * 3)
        p = git(push_opts[(attempt - 1) % len(push_opts)] + ['push', '-u', 'origin', 'main'])
        if p.returncode == 0:
            break
    if p.returncode != 0:
        print()
        print('=' * 48)
        print('  推送失败，按下面的方法排查：')
        print('=' * 48)
        print()
        print("  情况 1：Connection was reset / Couldn't connect to server")
        print('    这是网络问题，不是账号问题。脚本已自动重试 %d 次。' % max_try)
        print('    解决：')
        print('      a) 换个网络环境，或改用手机热点再试')
        print('      b) 检查 hosts 里 github.com 的 IP 是否过期：')
        print('         C:\\Windows\\System32\\drivers\\etc\\hosts')
        print('         注释掉那行改走 DNS，或换成可用的 GitHub IP')
        print('      c) 关掉 VPN / 代理后再试')
        print()
        print('  情况 2：Authentication failed / 403')
        print('    解决：弹出登录窗口时用 GitHub 账号登录并授权。')
        print('    若没弹窗，先执行：git config --global credential.helper manager')
        print()
        print('  情况 3：repository not found')
        print('    解决：地址拼错，或私有仓库未授权。')
        print()
        print('  情况 4：Updates were rejected')
        print('    解决：git push -u origin main --force')
        print()
        return 1

    head('推送成功！还剩最后一步（网页点两下）')
    print()
    print('  1. 打开仓库页面：' + repo[:-4])
    print('  2. 顶栏 Settings -> 左侧最下面 Pages')
    print('  3. Build and deployment -> Source 选 "GitHub Actions" -> 保存')
    print('  4. 等 1-2 分钟，Actions 里出现绿色对勾即成功')
    print()
    print('  完成后访问：')
    print('     桌面版：https://%s.github.io/%s/' % (user_name, repo_name))
    print('     手机版：https://%s.github.io/%s/m.html' % (user_name, repo_name))
    print()
    return 0


if __name__ == '__main__':
    sys.exit(main())
