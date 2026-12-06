/* 无头 Chrome 端到端验证：通过 DevTools Protocol 执行页面 JS 并截图 */
const { spawn } = require('child_process');
const http = require('http');
const fs = require('fs');
const path = require('path');

const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const URL = 'http://127.0.0.1:8788/index.html';
const OUT = path.join(__dirname, 'shot');
const PORT = 9333;

if (!fs.existsSync(OUT)) fs.mkdirSync(OUT);

const chrome = spawn(CHROME, [
  '--headless=new', '--disable-gpu', '--no-sandbox', '--hide-scrollbars',
  '--remote-debugging-port=' + PORT,
  '--window-size=1400,2400',
  '--user-data-dir=' + path.join(__dirname, '.chrome-profile'),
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
  // Node 22+ 内置全局 WebSocket，无需第三方 ws 模块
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
  await send('Page.navigate', { url: URL });
  await sleep(2500);

  console.log('=== 页面加载 ===');
  const meta = await evaluate("document.getElementById('metaLine').textContent");
  console.log('  元信息:', meta);

  const dataOK = await evaluate("!!window.NG_DATA && window.NG_DATA.meta.total");
  console.log('  data.js 注入:', dataOK === 404 ? 'PASS (404)' : 'FAIL ' + dataOK);

  const voiceBtn = await evaluate("!!document.getElementById('btnVoice') && !!document.getElementById('voiceStatus')");
  console.log('  语音输入按钮存在:', voiceBtn ? 'PASS' : 'FAIL');
  const voiceHook = await evaluate("typeof window.SpeechRecognition !== 'undefined' || typeof window.webkitSpeechRecognition !== 'undefined'");
  console.log('  浏览器语音 API:', voiceHook ? 'PASS (可用)' : 'FAIL (浏览器不支持)');

  const x9n = await evaluate("(window.NG_DATA.groups.flatMap(g=>g.items).find(i=>i.code==='X9').questions.length)");
  const x1n = await evaluate("(window.NG_DATA.groups.flatMap(g=>g.items).find(i=>i.code==='X1').questions.length)");
  console.log('  X9 题数:', x9n, x9n === 9 ? 'PASS' : 'FAIL', '| X1 题数:', x1n, x1n === 4 ? 'PASS' : 'FAIL');

  const chips = await evaluate("document.querySelectorAll('#customList .chip').length");
  console.log('  自选分类 chips:', chips, chips >= 30 ? 'PASS' : 'FAIL');

  const opts = await evaluate("document.querySelectorAll('#bankFilter option').length");
  console.log('  题库分类下拉项:', opts, opts >= 34 ? 'PASS' : 'FAIL');

  console.log('\n=== 开始一轮模拟面试 ===');
  await evaluate("document.getElementById('optCount').value='3'; document.getElementById('btnStart').click();");
  await sleep(600);
  const q1 = await evaluate("document.getElementById('qText').textContent");
  const cat1 = await evaluate("document.getElementById('ivCat').textContent");
  const vis = await evaluate("!document.getElementById('ivPanel').classList.contains('hidden')");
  console.log('  抽到题目:', q1.slice(0, 40) + '…');
  console.log('  所属类型:', cat1, '| 面板可见:', vis ? 'PASS' : 'FAIL');

  await evaluate("document.getElementById('btnReveal').click()");
  await sleep(300);
  const tplShown = await evaluate("!document.getElementById('tplPanel').classList.contains('hidden') && document.getElementById('tplPanel').innerHTML.length > 100");
  console.log('  参考模板可展开:', tplShown ? 'PASS' : 'FAIL');

  // 语音输入按钮：点击应切换状态（支持则进入录音，不支持则弹提示，均不应抛错）
  await evaluate("document.getElementById('btnVoice').click();");
  await sleep(700);
  const voiceState = await evaluate("({label: document.getElementById('voiceLabel').textContent, toast: document.getElementById('toast').textContent})");
  console.log('  语音按钮点击后:', JSON.stringify(voiceState), '| 未抛错 PASS');
  await evaluate("document.getElementById('btnVoice').click();");
  await sleep(300);

  // 作答 1
  const answer = '第一，我先稳定情绪，不当场对质，先把手上的工作按节点做完。' +
    '第二，我先自查一遍，看看是不是分工没说清。' +
    '第三，我会私下和他沟通，摆事实讲感受。' +
    '第四，把分工写成清单，用工作成果说话。' +
    '第五，如果是抢功推责，我会先当面提醒，提醒不改再向领导反映。' +
    '最后我会复盘，把经验固化成流程。在电网信通岗位上我也会守住安全第一的原则。';
  await evaluate(`document.getElementById('answerBox').value = ${JSON.stringify(answer)};`);
  await sleep(200);
  await evaluate("document.getElementById('btnSubmit').click();");
  await sleep(500);
  const prog = await evaluate("document.getElementById('ivProgress').textContent");
  console.log('  提交后进度:', prog, prog.includes('2 / 3') ? 'PASS' : 'FAIL');

  // 作答 2（劣质答案，含雷区）
  await evaluate(`document.getElementById('answerBox').value = '我爸妈让我来的，反正我也不想加班，有关系户吗';`);
  await sleep(200);
  await evaluate("document.getElementById('btnSubmit').click();");
  await sleep(500);
  // 作答 3（空）
  await evaluate("document.getElementById('btnSubmit').click();");
  await sleep(800);

  console.log('\n=== 复盘页 ===');
  const reviewVisible = await evaluate("!document.getElementById('reviewPanel').classList.contains('hidden')");
  console.log('  复盘页可见:', reviewVisible ? 'PASS' : 'FAIL');
  const summary = await evaluate("document.getElementById('reviewSummary').innerText.replace(/\\n+/g,' | ')");
  console.log('  统计:', summary.slice(0, 120));
  const rvCount = await evaluate("document.querySelectorAll('#reviewList .rv').length");
  console.log('  逐题卡片:', rvCount, rvCount === 3 ? 'PASS' : 'FAIL');
  const riskShown = await evaluate("document.getElementById('reviewList').innerText.includes('雷区')");
  console.log('  雷区提示出现:', riskShown ? 'PASS' : 'FAIL');
  const tplInReview = await evaluate("document.getElementById('reviewList').innerText.includes('标准模板')");
  console.log('  含标准模板对照:', tplInReview ? 'PASS' : 'FAIL');

  await evaluate("window.scrollTo(0,0)");
  await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true }).then(r => {
    fs.writeFileSync(path.join(OUT, 'review.png'), Buffer.from(r.result.data, 'base64'));
    console.log('  截图: shot/review.png');
  });

  console.log('\n=== 题库页 ===');
  await evaluate("document.querySelector('.tab[data-view=bank]').click();");
  await sleep(500);
  const bankCount = await evaluate("document.getElementById('bankCount').textContent");
  const bankRows = await evaluate("document.querySelectorAll('#bankList .qrow').length");
  console.log('  题目总数:', bankCount, '| 渲染行数:', bankRows, bankRows === 404 ? 'PASS' : 'FAIL');
  await evaluate("document.getElementById('bankSearch').value='领导'; document.getElementById('bankSearch').dispatchEvent(new Event('input'));");
  await sleep(400);
  const filtered = await evaluate("document.getElementById('bankCount').textContent");
  console.log('  搜索"领导"后:', filtered, filtered !== '404 题' ? 'PASS(有过滤)' : 'FAIL');

  console.log('\n=== 模板页 ===');
  await evaluate("document.querySelector('.tab[data-view=templates]').click();");
  await sleep(500);
  const tplCards = await evaluate("document.querySelectorAll('#tplList .tpl-card').length");
  console.log('  模板卡片:', tplCards, tplCards === 32 ? 'PASS' : 'FAIL');
  const steps = await evaluate("(document.querySelector('#tplList .tpl-card .tpl-body ol')||{innerHTML:''}).innerHTML.length");
  console.log('  步骤列表渲染:', steps > 50 ? 'PASS' : 'FAIL');

  console.log('\n=== 记录页 ===');
  await evaluate("document.querySelector('.tab[data-view=history]').click();");
  await sleep(500);
  const histRows = await evaluate("document.querySelectorAll('#histList .hrow').length");
  const histCount = await evaluate("document.getElementById('histCount').textContent");
  console.log('  历史轮次:', histRows, '|', histCount, histRows >= 1 ? 'PASS' : 'FAIL');

  console.log('\n=== JS 错误检查 ===');
  if (logs.length) { logs.forEach(l => console.log('  ' + l)); }
  else console.log('  无 JS 错误 PASS');

  sock.close();
  chrome.kill();
  await sleep(300);
  process.exit(logs.length ? 1 : 0);
})().catch(e => { console.log('FAIL:', e.message); chrome.kill(); process.exit(1); });
