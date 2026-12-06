/* ============================================================
   check-net.js —— GitHub 连通性诊断
   用法：node check-net.js
   ============================================================ */
const { execSync, spawnSync } = require('child_process');
const https = require('https');
const net = require('net');
const fs = require('fs');

const HOSTS = 'C:\\Windows\\System32\\drivers\\etc\\hosts';

function head(t) {
  console.log('');
  console.log('================================================');
  console.log('  ' + t);
  console.log('================================================');
}

function probe(host, port, timeout = 5000) {
  return new Promise(res => {
    const s = new net.Socket();
    const done = ok => { s.destroy(); res(ok); };
    s.setTimeout(timeout);
    s.once('connect', () => done(true));
    s.once('timeout', () => done(false));
    s.once('error', () => done(false));
    s.connect(port, host);
  });
}

function httpsGet(url) {
  return new Promise(res => {
    const req = https.get(url, { timeout: 8000 }, r => {
      res({ ok: true, status: r.statusCode });
      r.destroy();
    });
    req.on('timeout', () => { req.destroy(); res({ ok: false, err: 'timeout' }); });
    req.on('error', e => res({ ok: false, err: e.message }));
  });
}

(async function () {
  head('GitHub 连通性诊断');

  // 1. 代理
  console.log('');
  console.log('[1] 代理设置');
  let proxy = '（无）';
  try { proxy = execSync('netsh winhttp show proxy', { encoding: 'utf8' }).split('\n').slice(2).join(' ').trim(); } catch (e) { }
  console.log('  WinHTTP : ' + proxy);
  const envProxy = Object.keys(process.env).filter(k => /proxy/i.test(k));
  console.log('  环境变量: ' + (envProxy.length ? envProxy.map(k => k + '=' + process.env[k]).join(', ') : '（无）'));
  const gp = spawnSync('git', ['config', '--global', '--get', 'http.proxy'], { encoding: 'utf8' });
  console.log('  git http.proxy: ' + ((gp.stdout || '').trim() || '（无）'));

  // 2. hosts
  console.log('');
  console.log('[2] hosts 文件中的 github 相关条目');
  let pinned = [];
  if (fs.existsSync(HOSTS)) {
    const lines = fs.readFileSync(HOSTS, 'utf8').split(/\r?\n/);
    lines.forEach(l => {
      const t = l.replace(/#.*$/, '').trim();
      if (!t) return;
      const m = t.match(/^(\S+)\s+(.+)$/);
      if (m && /(^|\s)github\.com(\s|$)/.test(m[2])) pinned.push(m[1] + '  ' + m[2]);
    });
  }
  if (pinned.length) {
    pinned.forEach(p => console.log('  ⚠ ' + p));
    console.log('  → hosts 固定了 github.com 的 IP。若连接失败，多半是这个 IP 过期了。');
    console.log('    处理：注释掉该行（改走 DNS），或换成可用的 GitHub IP。');
  } else {
    console.log('  （无固定 IP，走 DNS）');
  }

  // 3. DNS
  console.log('');
  console.log('[3] DNS 解析');
  try {
    const dns = require('dns');
    const addrs = await new Promise(res => dns.resolve4('github.com', (e, a) => res(e ? null : a)));
    console.log('  github.com -> ' + (addrs ? addrs.join(', ') : '解析失败'));
  } catch (e) { console.log('  解析失败: ' + e.message); }

  // 4. 端口
  console.log('');
  console.log('[4] 端口连通性');
  const p443 = await probe('github.com', 443);
  const p22 = await probe('github.com', 22);
  console.log('  443 (HTTPS) : ' + (p443 ? '通' : '不通'));
  console.log('  22  (SSH)   : ' + (p22 ? '通' : '不通'));
  if (!p443) {
    console.log('  → 443 不通：换个网络环境（手机热点），或检查 VPN / 代理 / 防火墙。');
  }

  // 5. HTTPS 请求
  console.log('');
  console.log('[5] HTTPS 请求测试');
  const r1 = await httpsGet('https://github.com');
  console.log('  https://github.com -> ' + (r1.ok ? 'HTTP ' + r1.status : '失败: ' + r1.err));
  const r2 = await httpsGet('https://api.github.com');
  console.log('  https://api.github.com -> ' + (r2.ok ? 'HTTP ' + r2.status : '失败: ' + r2.err));

  // 6. git 实测
  console.log('');
  console.log('[6] git 实测（ls-remote）');
  const t = Date.now();
  const g = spawnSync('git', ['-c', 'http.version=HTTP/1.1', 'ls-remote',
    'https://github.com/Averyfredfd/CSG-interview.git'], { encoding: 'utf8', timeout: 30000 });
  console.log('  耗时 ' + ((Date.now() - t) / 1000).toFixed(1) + 's -> ' +
    (g.status === 0 ? '成功' : '失败: ' + ((g.stderr || '').trim().split('\n').pop() || '')));

  console.log('');
  console.log('  提示：git 推送偶发失败时，直接重跑「部署到GitHub.bat」即可，');
  console.log('        脚本现在会自动重试 5 次并自动切换传输参数。');
  console.log('');
})();
