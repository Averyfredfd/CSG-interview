/* ============================================================
   deploy.js —— 一键部署到 GitHub Pages
   用法：node deploy.js [仓库地址]
   仓库地址可省略（省略时会交互询问），也可用环境变量 REPO_URL。
   ============================================================ */
const { execSync, spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const readline = require('readline');

const DIR = __dirname;

function run(cmd, args, opts) {
  return spawnSync(cmd, args, Object.assign({
    cwd: DIR, stdio: 'inherit', shell: false
  }, opts || {}));
}

function git(args, opts) {
  return spawnSync('git', args, Object.assign({
    cwd: DIR, stdio: 'inherit', shell: false
  }, opts || {}));
}

function hasGit() {
  const r = spawnSync('git', ['--version'], { stdio: 'ignore', shell: false });
  return r.status === 0;
}

function line(ch) { console.log('  ' + ch); }
function head(t) {
  console.log('');
  console.log('================================================');
  console.log('  ' + t);
  console.log('================================================');
}

async function ask(question) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  return new Promise(res => rl.question(question, a => { rl.close(); res(a.trim()); }));
}

(async function main() {
  head('部署 南网信通岗模拟面试系统 到 GitHub Pages');

  if (!hasGit()) {
    console.log('');
    console.log('[错误] 没有找到 git 命令。');
    console.log('       请先安装 Git for Windows：https://git-scm.com/download/win');
    console.log('       安装后重新运行本脚本。');
    process.exit(1);
  }
  console.log('');
  console.log('[检查] git 可用：' + execSync('git --version').toString().trim());

  // ---- 取得仓库地址 ----
  let repo = (process.argv[2] || process.env.REPO_URL || '').trim();
  if (!repo) {
    console.log('');
    console.log('请粘贴你的 GitHub 仓库地址');
    console.log('  获取方法：https://github.com/new 新建仓库后，页面上会显示地址');
    console.log('  形如：https://github.com/你的用户名/nanhai-interview');
    console.log('');
    repo = await ask('  粘贴地址后按回车（直接回车取消）: ');
  }
  if (!repo) {
    console.log('');
    console.log('[取消] 未输入仓库地址。');
    process.exit(1);
  }
  // 规范化：去掉结尾斜杠、补 .git
  repo = repo.replace(/\/+$/, '');
  if (!/\.git$/.test(repo)) repo += '.git';

  // ---- 检查仓库地址合理性 ----
  if (!/^(https?:\/\/github\.com\/[^/]+\/[^/]+(\.git)?|file:\/\/.+)$/.test(repo)) {
    console.log('');
    console.log('[错误] 仓库地址格式不对：' + repo);
    console.log('       正确形如：https://github.com/你的用户名/nanhai-interview');
    console.log('       若用 SSH 地址（git@github.com:...），请改成上面的 https 形式。');
    process.exit(1);
  }
  const repoName = repo.split('/').pop().replace(/\.git$/, '');
  const userName = repo.split('/')[3];

  // ---- 1. 本地仓库 ----
  console.log('');
  console.log('[1/4] 准备本地仓库 ...');
  if (!fs.existsSync(path.join(DIR, '.git'))) {
    console.log('  首次部署，正在创建本地仓库 ...');
    git(['init']);
    git(['branch', '-M', 'main']);
  }
  git(['add', '-A']);
  const st = git(['commit', '-m', 'feat: 南网信通岗 AI 模拟面试系统（桌面版 + 手机版）']);
  if (st.status !== 0) {
    const d = git(['status', '--short'], { stdio: 'pipe' });
    if (d.stdout && d.stdout.toString().trim()) {
      git(['commit', '-m', 'chore: 更新面试系统']);
    } else {
      console.log('  没有需要提交的改动（已是最新）。');
    }
  }
  console.log('  本地提交完成。');

  // ---- 2. 远程仓库 ----
  console.log('');
  console.log('[2/4] 设置远程仓库 ...');
  git(['remote', 'remove', 'origin'], { stdio: 'ignore' });
  git(['remote', 'add', 'origin', repo]);
  console.log('  origin -> ' + repo);

  // ---- 3. 推送 ----
  console.log('');
  console.log('[3/4] 推送到 GitHub ...');
  console.log('  （首次推送会弹出浏览器窗口，登录并授权即可）');
  console.log('');
  // 网络不稳定时自动重试：国内访问 GitHub 常出现 Connection reset
  const PUSH_OPTS = [
    ['-c', 'http.version=HTTP/1.1'],
    ['-c', 'http.version=HTTP/1.1', '-c', 'http.postBuffer=524288000'],
    []
  ];
  const MAX = 5;
  let push = { status: 1, stderr: '' };
  for (let attempt = 1; attempt <= MAX; attempt++) {
    if (attempt > 1) {
      console.log('  网络异常，正在重试 (' + attempt + '/' + MAX + ') ...');
      // 递增等待，避免连续快速重连
      const t = Date.now() + attempt * 3000;
      while (Date.now() < t) { /* 忙等 3s*n */ }
    }
    push = git(PUSH_OPTS[(attempt - 1) % PUSH_OPTS.length].concat(['push', '-u', 'origin', 'main']));
    if (push.status === 0) break;
  }

  if (push.status !== 0) {
    console.log('');
    console.log('================================================');
    console.log('  推送失败，按下面的方法排查：');
    console.log('================================================');
    console.log('');
    console.log('  情况 1：Connection was reset / Couldn\'t connect to server');
    console.log('    这是网络问题，不是账号问题。脚本已自动重试 ' + MAX + ' 次。');
    console.log('');
    console.log('    最常见原因：hosts 里 github.com 的 IP 已过期。');
    console.log('    一键诊断 + 修复（需要管理员权限）：');
    console.log('      右键「修复hosts(管理员运行).bat」');
    console.log('    只看诊断结果（不需要权限）：');
    console.log('      node check-net.js');
    console.log('');
    console.log('    其他办法：');
    console.log('      a) 换个网络环境，或改用手机热点再试');
    console.log('      b) 注释掉 hosts 里 github.com 那一行，改走 DNS');
    console.log('      c) 关掉 VPN / 代理后再试');
    console.log('');
    console.log('  情况 2：提示 Authentication failed / 403');
    console.log('    解决：弹出登录窗口时用 GitHub 账号登录并授权。');
    console.log('    若没弹窗，先执行下面这行再重试：');
    console.log('      git config --global credential.helper manager');
    console.log('');
    console.log('  情况 3：提示 repository not found');
    console.log('    解决：地址拼错了，或者仓库是私有的且未授权。');
    console.log('          确认仓库确实存在：浏览器能打开这个地址即可。');
    console.log('');
    console.log('  情况 4：提示 Updates were rejected（非快进）');
    console.log('    解决：远端已有内容，执行：');
    console.log('      git push -u origin main --force');
    console.log('');
    console.log('  情况 5：SSH 密钥相关错误');
    console.log('    解决：改用 https 地址重新运行本脚本。');
    console.log('');
    process.exit(1);
  }

  // ---- 4. 完成 ----
  head('推送成功！还剩最后一步（网页点两下）');
  console.log('');
  console.log('  1. 打开你的仓库页面：');
  console.log('     ' + repo.replace(/\.git$/, ''));
  console.log('');
  console.log('  2. 点顶栏 Settings，左侧菜单最下面点 Pages');
  console.log('');
  console.log('  3. Build and deployment -> Source 选 "GitHub Actions"');
  console.log('');
  console.log('  4. 保存，等 1-2 分钟（Actions 标签页能看到绿色对勾即成功）');
  console.log('');
  console.log('  完成后可以这样访问：');
  console.log('');
  console.log('     桌面版：https://' + userName + '.github.io/' + repoName + '/');
  console.log('     手机版：https://' + userName + '.github.io/' + repoName + '/m.html');
  console.log('');
  console.log('  手机打开后 -> 浏览器菜单 -> 分享 -> 添加到主屏幕');
  console.log('');
  console.log('  以后更新内容：');
  console.log('     git add . && git commit -m "更新" && git push');
  console.log('     Actions 会自动重新部署。');
  console.log('');
  process.exit(0);
})();
