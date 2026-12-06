/* 手机版 E2E：用 CDP 模拟 iPhone 视口，验证 m.html 的完整流程 */
const { spawn } = require('child_process');
const http = require('http');
const fs = require('fs');
const path = require('path');

const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const URL = 'http://127.0.0.1:8788/m.html';
const OUT = path.join(__dirname, 'shot');
const PORT = 9334;

if (!fs.existsSync(OUT)) fs.mkdirSync(OUT);

const chrome = spawn(CHROME, [
  '--headless=new', '--disable-gpu', '--no-sandbox', '--hide-scrollbars',
  '--remote-debugging-port=' + PORT,
  '--user-data-dir=' + path.join(__dirname, '.chrome-profile-m'),
  'about:blank'
], { stdio: 'ignore' });

function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }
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

  const ws = tabs.find(t => t.type === 'page').webSocketDebuggerUrl;
  const sock = new WebSocket(ws);
  await new Promise((res, rej) => { sock.onopen = res; sock.onerror = rej; });
  let id = 0;
  const pending = new Map();
  const logs = [];
  sock.onmessage = (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
    if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') {
      logs.push('console.error: ' + m.params.args.map(a => a.value || a.description).join(' '));
    }
    if (m.method === 'Runtime.exceptionThrown') {
      logs.push('EXCEPTION: ' + (m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text));
    }
  };
  function send(method, params) {
    return new Promise(res => {
      const i = ++id; pending.set(i, res);
      sock.send(JSON.stringify({ id: i, method, params }));
    });
  }
  async function evaluate(expr) {
    const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    if (r.result?.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description || 'eval error');
    return r.result?.result?.value;
  }

  await send('Page.enable');
  await send('Runtime.enable');
  // iPhone 14 Pro 视口
  await send('Emulation.setDeviceMetricsOverride', {
    width: 393, height: 852, deviceScaleFactor: 3, mobile: true
  });
  await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await send('Page.navigate', { url: URL });
  await sleep(2500);

  console.log('=== 手机版页面加载 ===');
  const meta = await evaluate("document.getElementById('metaLine').textContent");
  console.log('  元信息:', meta, meta.includes('404') ? 'PASS' : 'FAIL');

  const vp = await evaluate("({w:innerWidth,h:innerHeight,nav:!!document.querySelector('.mnav'),tabbar: getComputedStyle(document.querySelector('.mnav')).position})");
  console.log('  视口:', JSON.stringify(vp), vp.w === 393 && vp.nav ? 'PASS' : 'FAIL');

  const noOverflow = await evaluate("document.documentElement.scrollWidth <= window.innerWidth + 2");
  console.log('  无横向溢出:', noOverflow ? 'PASS' : 'FAIL');

  const chips = await evaluate("document.querySelectorAll('#catChips .chip').length");
  console.log('  分类 chips:', chips, chips >= 30 ? 'PASS' : 'FAIL');

  console.log('\n=== 底部导航 ===');
  for (const v of ['bank', 'tpl', 'hist', 'set']) {
    await evaluate(`document.querySelector('#mnav button[data-v="${v}"]').click();`);
    await sleep(400);
    const shown = await evaluate(`!document.getElementById('v-${v}').classList.contains('hidden')`);
    console.log(`  切到 ${v}:`, shown ? 'PASS' : 'FAIL');
  }

  console.log('\n=== 开始一轮 ===');
  await evaluate("document.querySelector('#mnav button[data-v=home]').click();");
  await sleep(300);
  await evaluate("document.querySelector('#segCount button[data-v=\"3\"]').click();");
  await evaluate("document.getElementById('btnStart').click();");
  await sleep(700);
  const ivVisible = await evaluate("!document.getElementById('v-iv').classList.contains('hidden')");
  const qtext = await evaluate("document.getElementById('qText').textContent");
  console.log('  面试页可见:', ivVisible ? 'PASS' : 'FAIL');
  console.log('  题目:', qtext.slice(0, 30) + '…');

  const timerShow = await evaluate("document.getElementById('ivTimer').textContent");
  console.log('  计时显示:', timerShow);

  await evaluate("document.getElementById('btnReveal').click();");
  await sleep(300);
  const tplOK = await evaluate("!document.getElementById('tplPanel').classList.contains('hidden') && document.getElementById('tplPanel').innerHTML.length > 80");
  console.log('  模板可展开:', tplOK ? 'PASS' : 'FAIL');

  // 语音按钮
  await evaluate("document.getElementById('btnVoice').click();");
  await sleep(700);
  const vState = await evaluate("({cls:document.getElementById('btnVoice').className, toast:document.getElementById('toast').textContent})");
  console.log('  语音按钮:', JSON.stringify(vState), '| 未抛错 PASS');
  await evaluate("document.getElementById('btnVoice').click();");
  await sleep(300);

  const answer = '第一，我先稳定情绪，不当场对质，先把手上的工作按节点做完。' +
    '第二，我先自查一遍，看看是不是分工没说清。' +
    '第三，我会私下和他沟通，摆事实讲感受。' +
    '第四，把分工写成清单，用工作成果说话。' +
    '第五，如果是抢功推责，我会先当面提醒，提醒不改再向领导反映。' +
    '最后我会复盘，把经验固化成流程。在电网信通岗位上我也会守住安全第一的原则。';
  await evaluate(`document.getElementById('mAnswer').value = ${JSON.stringify(answer)}; document.getElementById('mAnswer').dispatchEvent(new Event('input'));`);
  await sleep(200);
  const wc = await evaluate("document.getElementById('mWordCount').textContent");
  console.log('  字数统计:', wc, /\d+ 字/.test(wc) ? 'PASS' : 'FAIL');
  await evaluate("document.getElementById('btnSubmit').click();");
  await sleep(500);
  const prog = await evaluate("document.getElementById('ivProgress').textContent");
  console.log('  提交后进度:', prog, prog.includes('第 2 / 3 题') ? 'PASS' : 'FAIL');

  await evaluate("document.getElementById('btnSubmit').click();");
  await sleep(300);
  await evaluate("document.getElementById('btnSubmit').click();");
  await sleep(900);

  console.log('\n=== 复盘页 ===');
  const revVisible = await evaluate("!document.getElementById('v-review').classList.contains('hidden')");
  console.log('  复盘可见:', revVisible ? 'PASS' : 'FAIL');
  const sum = await evaluate("document.getElementById('reviewSummary').innerText.replace(/\\n+/g,' | ')");
  console.log('  统计:', sum.slice(0, 100));
  const rvN = await evaluate("document.querySelectorAll('#reviewList .rv').length");
  console.log('  逐题卡片:', rvN, rvN === 3 ? 'PASS' : 'FAIL');
  const hasTpl = await evaluate("document.getElementById('reviewList').innerText.includes('标准模板')");
  console.log('  含标准模板:', hasTpl ? 'PASS' : 'FAIL');

  await evaluate("window.scrollTo(0,0)");
  await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true }).then(r => {
    fs.writeFileSync(path.join(OUT, 'mobile-review.png'), Buffer.from(r.result.data, 'base64'));
    console.log('  截图: shot/mobile-review.png');
  });

  console.log('\n=== 题库 / 模板 / 记录 ===');
  await evaluate("document.querySelector('#mnav button[data-v=bank]').click();");
  await sleep(500);
  const bankN = await evaluate("document.getElementById('bankCount').textContent");
  const rows = await evaluate("document.querySelectorAll('#bankList .qrow').length");
  console.log('  题库:', bankN, '| 行数:', rows, rows === 404 ? 'PASS' : 'FAIL');
  await evaluate("document.getElementById('bankSearch').value='领导'; document.getElementById('bankSearch').dispatchEvent(new Event('input'));");
  await sleep(400);
  const filtered = await evaluate("document.getElementById('bankCount').textContent");
  console.log('  搜索后:', filtered, filtered !== '404 题' ? 'PASS' : 'FAIL');

  await evaluate("document.querySelector('#mnav button[data-v=tpl]').click();");
  await sleep(500);
  const tplN = await evaluate("document.querySelectorAll('#tplList .tpl-card').length");
  console.log('  模板卡片:', tplN, tplN === 32 ? 'PASS' : 'FAIL');
  await evaluate("document.querySelector('#tplList .tpl-head').click();");
  await sleep(250);
  const tplOpen = await evaluate("document.querySelector('#tplList .tpl-card').classList.contains('open')");
  console.log('  模板可展开:', tplOpen ? 'PASS' : 'FAIL');

  await evaluate("document.querySelector('#mnav button[data-v=hist]').click();");
  await sleep(500);
  const hN = await evaluate("document.querySelectorAll('#histList .hrow').length");
  console.log('  历史轮次:', hN, hN >= 1 ? 'PASS' : 'FAIL');

  // 底部弹层
  await evaluate("document.querySelector('#histList .hrow').click();");
  await sleep(400);
  const sheetOpen = await evaluate("!document.getElementById('sheet').classList.contains('hidden')");
  console.log('  底部弹层:', sheetOpen ? 'PASS' : 'FAIL');
  await evaluate("document.getElementById('sheetX').click();");
  await sleep(200);

  console.log('\n=== JS 错误检查 ===');
  if (logs.length) logs.forEach(l => console.log('  ' + l));
  else console.log('  无 JS 错误 PASS');

  sock.close();
  chrome.kill();
  await sleep(300);
  process.exit(logs.length ? 1 : 0);
})().catch(e => { console.log('FAIL:', e.message); chrome.kill(); process.exit(1); });
