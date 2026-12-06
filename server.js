/* 面试系统本地静态服务器
   用法：node server.js [端口]
   默认 8788，绑定 0.0.0.0 以便手机访问 */
const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = parseInt(process.argv[2], 10) || 8788;
const ROOT = __dirname;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8'
};

const server = http.createServer((req, res) => {
  let u = decodeURIComponent(req.url.split('?')[0]);
  if (u === '/') u = '/index.html';
  const file = path.join(ROOT, path.normalize(u).replace(/^([/\\])+/, ''));
  if (!file.startsWith(ROOT)) { res.writeHead(403); return res.end('403'); }

  fs.readFile(file, (err, data) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end('404 Not Found: ' + u);
    }
    res.writeHead(200, {
      'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream',
      'Cache-Control': 'no-cache'
    });
    res.end(data);
  });
});

server.listen(PORT, '0.0.0.0', () => {
  const nets = require('os').networkInterfaces();
  const ips = [];
  Object.keys(nets).forEach(n => {
    nets[n].forEach(a => {
      if (a.family === 'IPv4' && !a.internal && !/Loopback|TAP|VPN|VMware|VirtualBox/i.test(n)) {
        ips.push(a.address);
      }
    });
  });
  const L = [];
  L.push('');
  L.push('  服务已启动，端口 ' + PORT);
  L.push('');
  L.push('  桌面版： http://127.0.0.1:' + PORT + '/index.html');
  L.push('  手机版： http://127.0.0.1:' + PORT + '/m.html');
  if (ips.length) {
    L.push('');
    L.push('  === 手机请用下面的地址 ===');
    ips.forEach(ip => L.push('    http://' + ip + ':' + PORT + '/m.html'));
    L.push('  （手机须与本机连同一个 Wi-Fi）');
  }
  L.push('');
  L.push('  按 Ctrl+C 停止服务');
  L.push('');
  // Windows 控制台默认 GBK，避免中文乱码
  process.stdout.write(L.join('\n'));
});
