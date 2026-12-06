/* 手机版截图：首页 / 面试中 / 题库 */
const { spawn } = require('child_process');
const http = require('http');
const fs = require('fs');
const path = require('path');

const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const URL = 'http://127.0.0.1:8788/m.html';
const OUT = path.join(__dirname, 'shot');
const PORT = 9335;

if (!fs.existsSync(OUT)) fs.mkdirSync(OUT);
const chrome = spawn(CHROME, [
  '--headless=new', '--disable-gpu', '--no-sandbox', '--hide-scrollbars',
  '--remote-debugging-port=' + PORT,
  '--user-data-dir=' + path.join(__dirname, '.chrome-profile-m2'),
  'about:blank'
], { stdio: 'ignore' });

const sleep = ms => new Promise(r => setTimeout(r, ms));
function getJSON(url) {
  return new Promise((res, rej) => {
    http.get(url, r => { let d = ''; r.on('data', c => d += c); r.on('end', () => { try { res(JSON.parse(d)); } catch (e) { rej(e); } }); }).on('error', rej);
  });
}

(async () => {
  let tabs = null;
  for (let i = 0; i < 40; i++) {
    try { tabs = await getJSON(`http://127.0.0.1:${PORT}/json/list`); break; }
    catch (e) { await sleep(300); }
  }
  if (!tabs) { console.log('FAIL: chrome 未就绪'); chrome.kill(); process.exit(1); }
  const sock = new WebSocket(tabs.find(t => t.type === 'page').webSocketDebuggerUrl);
  await new Promise((res, rej) => { sock.onopen = res; sock.onerror = rej; });
  let id = 0; const pending = new Map();
  sock.onmessage = ev => { const m = JSON.parse(ev.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } };
  const send = (method, params) => new Promise(res => { const i = ++id; pending.set(i, res); sock.send(JSON.stringify({ id: i, method, params })); });
  const evaluate = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (r.result?.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description || 'eval error');
    return r.result?.result?.value;
  };
  const shot = async (name) => {
    const r = await send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(OUT, name), Buffer.from(r.result.data, 'base64'));
    console.log('  截图:', 'shot/' + name);
  };

  await send('Page.enable'); await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 393, height: 852, deviceScaleFactor: 2, mobile: true });
  await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await send('Page.navigate', { url: URL });
  await sleep(2500);

  await evaluate("window.scrollTo(0,0)");
  await shot('mobile-home.png');

  await evaluate("document.querySelector('#segCount button[data-v=\"5\"]').click(); document.querySelector('#segScope button[data-v=core]').click(); document.getElementById('btnStart').click();");
  await sleep(900);
  await evaluate("window.scrollTo(0,0)");
  await shot('mobile-interview.png');

  await evaluate("document.getElementById('btnReveal').click();");
  await sleep(500);
  await shot('mobile-template.png');

  await evaluate("document.querySelector('#mnav button[data-v=bank]').click();");
  await sleep(700);
  await evaluate("window.scrollTo(0,0)");
  await shot('mobile-bank.png');

  sock.close(); chrome.kill(); await sleep(300);
  process.exit(0);
})().catch(e => { console.log('FAIL:', e.message); chrome.kill(); process.exit(1); });
