/* ============================================================
   fix-hosts.js —— 修复 hosts 中失效的 github.com 解析
   用法（需管理员）：node fix-hosts.js
   原理：hosts 里的 IP 若 443 端口不通，说明已失效，
        删掉那行让系统走 DNS，或替换成当前可用的 IP。
   ============================================================ */
const fs = require('fs');
const net = require('net');
const https = require('https');
const dns = require('dns');

const HOSTS = 'C:\\Windows\\System32\\drivers\\etc\\hosts';

function probe(host, port, timeout = 6000) {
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

function tlsOk(ip, host) {
  return new Promise(res => {
    try {
      const s = net.connect({ host: ip, port: 443 }, () => {
        const ssl = require('tls').connect({
          socket: s, servername: host, rejectUnauthorized: false, timeout: 6000
        }, () => { ssl.end(); res(true); });
        ssl.on('error', () => { s.destroy(); res(false); });
        ssl.on('timeout', () => { ssl.destroy(); res(false); });
      });
      s.on('error', () => res(false));
    } catch (e) { res(false); }
  });
}

(async function () {
  console.log('  Hosts file: ' + HOSTS);
  if (!fs.existsSync(HOSTS)) { console.log('  [ERROR] hosts file not found.'); process.exit(1); }

  let content;
  try { content = fs.readFileSync(HOSTS, 'utf8'); }
  catch (e) { console.log('  [ERROR] cannot read hosts: ' + e.message); process.exit(1); }

  const lines = content.split(/\r?\n/);
  const hits = [];
  lines.forEach((l, i) => {
    const code = l.replace(/#.*$/, '').trim();
    if (!code) return;
    const m = code.match(/^(\S+)\s+(.+)$/);
    if (m && /(^|\s)github\.com(\s|$)/.test(m[2])) hits.push({ idx: i, raw: l, ip: m[1] });
  });

  if (!hits.length) {
    console.log('  [OK] No github.com entry in hosts - system DNS is used.');
    console.log('       Nothing to fix.');
    process.exit(0);
  }

  console.log('  Found github.com entry:');
  hits.forEach(h => console.log('    line ' + (h.idx + 1) + ': ' + h.raw.trim()));

  const ip = hits[0].ip;
  console.log('');
  console.log('  Testing ' + ip + ':443 ...');
  const reachable = await probe(ip, 443);
  const tls = reachable ? await tlsOk(ip, 'github.com') : false;

  if (reachable && tls) {
    console.log('  [OK] ' + ip + ' works fine. Nothing to fix.');
    process.exit(0);
  }

  console.log('  [BAD] ' + ip + ' is unreachable (443 ' + (reachable ? 'TLS failed' : 'connection failed') + ')');
  console.log('');

  // 找可用的 GitHub IP
  console.log('  Looking for a working GitHub IP ...');
  const cands = new Set();
  try {
    const a = await new Promise(res => dns.resolve4('github.com', (e, r) => res(e ? [] : r)));
    a.forEach(x => cands.add(x));
  } catch (e) { }
  try {
    const a2 = await new Promise(res => dns.resolve4('api.github.com', (e, r) => res(e ? [] : r)));
    a2.forEach(x => cands.add(x));
  } catch (e) { }
  // 常见 GitHub 官方节点作为备选
  ['140.82.112.4', '140.82.113.4', '140.82.114.4', '140.82.116.4',
    '20.205.243.166', '20.6.7.17'].forEach(x => cands.add(x));

  // 优先使用 GitHub 官方 IP 段（140.82.x.x / 20.205.x.x），其次 20.x，最后其他
  const priority = ip => {
    if (/^140\.82\./.test(ip)) return 0;
    if (/^20\.205\./.test(ip)) return 1;
    if (/^20\./.test(ip)) return 2;
    return 3;
  };
  const list = Array.from(cands).sort((a, b) => priority(a) - priority(b));

  const working = [];
  for (const c of list) {
    if (await tlsOk(c, 'github.com')) { working.push(c); console.log('    works: ' + c); }
  }

  if (!working.length) {
    console.log('');
    console.log('  [ERROR] No working GitHub IP found.');
    console.log('          Network may be blocked entirely. Try a different network');
    console.log('          (mobile hotspot) or a VPN.');
    process.exit(1);
  }

  const chosen = working[0];
  console.log('');
  console.log('  Will replace ' + ip + ' -> ' + chosen);

  // 写回 hosts
  const out = lines.map(l => {
    const code = l.replace(/#.*$/, '').trim();
    if (!code) return l;
    const m = code.match(/^(\S+)\s+(.+)$/);
    if (m && /(^|\s)github\.com(\s|$)/.test(m[2])) {
      return chosen + '\t' + m[2] + '\t# fixed by fix-hosts.js ' + new Date().toISOString().slice(0, 10);
    }
    return l;
  });

  try {
    fs.writeFileSync(HOSTS, out.join('\r\n'), 'utf8');
    console.log('  [OK] hosts updated -> ' + chosen);
    console.log('       Close and reopen the terminal, then run deploy again.');
    process.exit(0);
  } catch (e) {
    console.log('  [ERROR] Cannot write hosts: ' + e.message);
    console.log('          Make sure you ran this as administrator.');
    process.exit(1);
  }
})();
